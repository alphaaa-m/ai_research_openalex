"""OpenAlex → compact page checkpoints. No credentials and no third-party packages."""
import datetime as dt
import email.utils
import gzip
import hashlib
import json
import os
from pathlib import Path
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

ENDPOINT = "https://api.openalex.org/works"
START, END = 2015, 2025
CAP, PER_PAGE, SEED = 1200, 200, 237
# Order is also the attribution priority for overlapping sampled IDs.
SEARCHES = [
    ("AI agents", '"AI agents" OR "agentic AI"'),
    ("LLMs", '"large language models"'),
    ("Explainable AI", '"explainable AI" OR "explainable artificial intelligence" OR "XAI"'),
    ("Computer vision", '"computer vision"'),
    ("Deep learning", '"deep learning"'),
    ("Machine learning", '"machine learning"'),
]
FIELDS = ("id,title,publication_date,publication_year,cited_by_count,primary_topic,topics,"
          "primary_location,authorships,open_access,type,doi,language,referenced_works_count,fwci,is_retracted")


def parameters(expression, page):
    return {
        "filter": (f"from_publication_date:{START}-01-01,to_publication_date:{END}-12-31,"
                   f"type:article|review,title.search:{expression}"),
        "sample": CAP, "seed": SEED, "per_page": PER_PAGE, "page": page, "select": FIELDS
    }


def compact(record):
    """Keep only the metadata the normalizer needs, omitting author names and full text."""
    def select(obj, fields):
        return {k: (obj or {}).get(k) for k in fields.split()}
    def topic(t):
        if not t:
            return None
        return dict(select(t, "id display_name"), field=select(t.get("field"), "display_name"), subfield=select(t.get("subfield"), "display_name"), domain=select(t.get("domain"), "display_name"))
    item = select(record, "id title publication_date publication_year cited_by_count type doi language referenced_works_count fwci is_retracted")
    source = (record.get("primary_location") or {}).get("source")
    item.update(primary_topic=topic(record.get("primary_topic")),
                topics=[topic(t) for t in record.get("topics") or [] if t],
                primary_location={"source": select(source, "display_name type id")},
                open_access=select(record.get("open_access"), "is_oa oa_status"),
                authorships=[{"institutions": [select(i, "id display_name country_code")
                                                for i in a.get("institutions") or [] if i]}
                             for a in record.get("authorships") or [] if a])
    return item


def retry_seconds(headers, attempt):
    value = headers.get("Retry-After", "")
    try:
        delay = float(value)
    except ValueError:
        try:
            delay = email.utils.parsedate_to_datetime(value).timestamp() - time.time()
        except (TypeError, ValueError, OverflowError):
            delay = 0
    return max(2 ** (attempt + 1), delay)


def download(params):
    url = ENDPOINT + "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={"User-Agent": "AIResearchPowerBI/2.0"})
    for attempt in range(4):
        time.sleep(1.1)  # serial, below one call per second, including retries
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                payload = json.load(response)
                meta = payload["meta"]
                if meta["page"] != params["page"] or meta["per_page"] != PER_PAGE:
                    raise ValueError("Unexpected server pagination")
                return {"params": params, "retrieved_utc": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                        "sample_count": meta.get("count"),
                        "works": [compact(w) for w in payload["results"]]}
        except urllib.error.HTTPError as exc:
            if exc.code not in (429, 500, 502, 503, 504):
                raise RuntimeError(f"OpenAlex HTTP {exc.code}. No CSVs replaced.") from None
            delay = retry_seconds(exc.headers, attempt)
            if delay > 90 or (exc.code == 429 and exc.headers.get("X-RateLimit-Remaining") == "0"):
                raise RuntimeError("API paused. Resume the same batch after the free limit resets.") from None
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ConnectionError):
            delay = 2 ** (attempt + 1)
        if attempt < 3:
            time.sleep(delay)
    raise RuntimeError("Page unavailable. Resume this batch later. Completed checkpoints are safe.")


def page_data(path, params, online):
    if path.exists():
        with gzip.open(path, "rt", encoding="utf-8") as f:
            data = json.load(f)  # gzip CRC also catches damaged downloads
        if data["params"] != params:
            raise ValueError(f"{path.name} belongs to another query. Use a new batch folder.")
    elif online:
        data = download(params)
    else:
        raise FileNotFoundError(f"Missing checkpoint {path}. Offline mode never calls the API.")
    if not isinstance(data["works"], list) or len(data["works"]) > PER_PAGE:
        raise ValueError(f"Unexpected page size in {path}")
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        blob = gzip.compress(json.dumps(data, ensure_ascii=False, sort_keys=True).encode(), mtime=0)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
            f.write(blob)
            temp = Path(f.name)
        os.replace(temp, path)
    return data


def retrieve(folder, online=False):
    hits, queries = [], []
    for n, (theme, expression) in enumerate(SEARCHES, 1):
        pages, seen = [], set()
        for page in range(1, CAP // PER_PAGE + 1):
            name = f"q{n:02d}-p{page:02d}.json.gz"
            path = folder / name
            data = page_data(path, parameters(expression, page), online)
            rows = data["works"]
            pages.append({"checkpoint": name, "retrieved_utc": data["retrieved_utc"], "rows": len(rows),
                          "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
            for w in rows:
                date = dt.date.fromisoformat(w["publication_date"])
                if not (START <= date.year <= END and date.year == w["publication_year"]
                        and w["type"] in ("article", "review") and w["id"]):
                    raise ValueError(f"Unexpected year, ID or type on {name}. Check the source.")
                seen.add(w["id"])
                hits.append((theme, w))
            if len(rows) < PER_PAGE:
                if (page-1)*PER_PAGE + len(rows) < min(data.get("sample_count") or 0, CAP):
                    raise RuntimeError(f"Incomplete response in {name}. Inspect before rebuilding.")
                break
        queries.append({"theme": theme, "parameters_page_one": parameters(expression, 1),
                        "returned_rows": sum(p["rows"] for p in pages), "unique_ids": len(seen), "pages": pages})
        print(f"{theme:20s} {queries[-1]['returned_rows']:4d} hits   {len(seen):4d} IDs", flush=True)
        if not seen:
            raise RuntimeError("A query returned no records. Recheck API filters before updating.")
    return hits, queries
