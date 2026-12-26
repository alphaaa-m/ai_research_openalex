"""Turn ordered (reporting theme, OpenAlex work) hits into four import tables.

Adapted short_id, clean_text, clean_doi, safe_date and nested record handling
from 02_clean_openalex.py in the original pipeline. No database or network IO.

countries.json uses alpha_2 plus common_name, falling back to name, from
Debian iso-codes, https://salsa.debian.org/iso-codes-team/iso-codes (LGPL-2.1+).
We shortened BN, CD, CG, FK, FM, MF, PS, RU, SX, VA, VG and VI for display
and added XK as a practical lookup. See the credits in README.md.
"""
from __future__ import annotations

import csv
from collections import defaultdict
from datetime import date
from itertools import combinations
import json
import os
from pathlib import Path
import re
from tempfile import TemporaryDirectory


COUNTRIES = json.loads(Path(__file__).with_name("countries.json").read_text("utf-8"))
SCHEMAS = {
    "publications": (
        "work_id", "title", "publication_date", "publication_year", "work_type",
        "venue", "citations", "primary_topic", "oa_status", "theme", "doi",
        "openalex_url", "country_count", "matched_themes",
        "primary_topic_id",
        "primary_field",
        "primary_subfield",
        "primary_domain",
        "publication_month",
        "listed_author_count",
        "topic_count",
        "institution_count",
        "query_theme_count",
        "collaboration_scope",
        "language",
        "reference_count",
        "fwci",
        "oa_route",
        "venue_type",
        "venue_id",
    ),
    "publication_topics": ("work_id", "topic_id", "topic", "field", "is_primary"),
    "publication_affiliations": (
        "work_id", "institution_id", "institution", "country_code", "country",
    ),
    "country_pairs": ("work_id", "country_a", "country_b", "pair"),
}
KEYS = {
    "publications": ("work_id",),
    "publication_topics": ("work_id", "topic_id"),
    "publication_affiliations": ("work_id", "institution_id"),
    "country_pairs": ("work_id", "country_a", "country_b"),
}


def clean_text(value):
    if value is None:
        return None
    return re.sub(r"\s+", " ", str(value).replace("\x00", " ")).strip() or None


def short_id(value):
    value = clean_text(value)
    return (value.rstrip("/").split("/")[-1] or None) if value else None


def clean_doi(value):
    value = clean_text(value)
    if value:
        return re.sub(r"^https?://(dx\.)?doi\.org/", "", value, flags=re.I).strip().lower() or None
    return None


def safe_date(value):
    try:
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def count(value):
    """A missing or malformed count must never become zero."""
    if isinstance(value, int) and not isinstance(value, bool) and value >= 0:
        return value
    if isinstance(value, str) and value.strip().isdecimal():
        return int(value.strip())
    return None


def _fill(row, **values):
    """Prefer the first non-null value, including False and 0."""
    for key, value in values.items():
        if row.get(key) is None:
            row[key] = value


def _labels(names):
    """One label per ID. Distinguish names shared by multiple IDs in Power BI."""
    ids = defaultdict(set)
    for ident, name in names.items():
        if name:
            ids[name.casefold()].add(ident)
    return {
        ident: f"{name} [{ident}]" if name and len(ids[name.casefold()]) > 1 else name
        for ident, name in names.items()
    }


def transform(hits):
    """Combine all hits per ID. The first observed theme is the reporting theme.

    Caller supplies hits in query priority order and validates the time window.
    Missing IDs cannot form keys. A malformed link never drops its parent work.
    """
    works = {}
    themes = defaultdict(dict)
    primary_ids = {}
    topic_links = defaultdict(set)
    topic_names, topic_fields, institutions = {}, {}, {}
    country_codes = defaultdict(lambda: defaultdict(set))

    for theme, raw in hits:
        wid = short_id(raw.get("id"))
        if not wid:
            continue
        themes[wid][theme] = None
        work = works.setdefault(wid, {
            "work_id": wid, "theme": theme, "openalex_url": f"https://openalex.org/{wid}"
        })
        primary = raw.get("primary_topic") or {}
        primary_id = short_id(primary.get("id"))
        if primary_id:
            primary_ids.setdefault(wid, primary_id)
        location = raw.get("primary_location") or {}
        published = safe_date(raw.get("publication_date"))
        access = raw.get("open_access") or {}
        is_oa = access.get("is_oa")
        source = location.get("source") or {}
        listed = raw.get("authorships") or []
        fwci = raw.get("fwci")
        _fill(
            work,
            title=clean_text(raw.get("title")),
            publication_date=published.isoformat() if published else None,
            publication_year=published.year if published else count(raw.get("publication_year")),
            work_type=clean_text(raw.get("type")),
            venue=clean_text((location.get("source") or {}).get("display_name"))
                  or clean_text(location.get("raw_source_name")),
            citations=count(raw.get("cited_by_count")),
            primary_topic=clean_text(primary.get("display_name")),
            oa_status="Open" if is_oa is True else "Closed" if is_oa is False else None,
            doi=clean_doi(raw.get("doi")),
            primary_field=clean_text((primary.get("field") or {}).get("display_name")),
            primary_subfield=clean_text((primary.get("subfield") or {}).get("display_name")),
            primary_domain=clean_text((primary.get("domain") or {}).get("display_name")),
            publication_month=published.month if published else None,
            listed_author_count=len(listed) if listed else None,
            language=clean_text(raw.get("language")),
            reference_count=count(raw.get("referenced_works_count")),
            fwci=fwci if isinstance(fwci, (int,float)) and fwci >= 0 else None,
            oa_route=clean_text(access.get("oa_status")),
            venue_type=clean_text(source.get("type")),
            venue_id=short_id(source.get("id")),
        )

        # Include a primary topic even if omitted from the topics array.
        for topic in [primary, *(raw.get("topics") or [])]:
            tid = short_id((topic or {}).get("id"))
            if tid:
                topic_links[wid].add(tid)
                topic_names[tid] = topic_names.get(tid) or clean_text(topic.get("display_name"))
                topic_fields[tid] = topic_fields.get(tid) or clean_text(
                    (topic.get("field") or {}).get("display_name")
                )

        for author in raw.get("authorships") or []:
            for inst in (author or {}).get("institutions") or []:
                iid = short_id((inst or {}).get("id"))
                if iid:
                    institutions[iid] = institutions.get(iid) or clean_text(inst.get("display_name"))
                    # Keep the work-institution link even if there is no usable country.
                    codes = country_codes[wid][iid]
                    code = (clean_text(inst.get("country_code")) or "").upper()
                    if code in COUNTRIES:
                        codes.add(code)

    topics = _labels(topic_names)
    institutions = _labels(institutions)
    tables = {stem: [] for stem in SCHEMAS}
    for wid, work in sorted(works.items()):
        pid = primary_ids.get(wid)
        for tid in sorted(topic_links[wid]):
            tables["publication_topics"].append({
                "work_id": wid, "topic_id": tid, "topic": topics[tid],
                "field": topic_fields[tid],
                "is_primary": str(pid == tid).lower() if pid else None,
            })
        countries = set()
        for iid, codes in sorted(country_codes[wid].items()):
            # A conflict is ambiguous. Never borrow countries from other works or venues.
            code = next(iter(codes)) if len(codes) == 1 else None
            country = COUNTRIES.get(code)
            if country:
                countries.add(country)
            tables["publication_affiliations"].append({
                "work_id": wid, "institution_id": iid, "institution": institutions[iid],
                "country_code": code, "country": country,
            })
        for a, b in combinations(sorted(countries), 2):
            tables["country_pairs"].append({
                "work_id": wid, "country_a": a, "country_b": b, "pair": f"{a} × {b}",
            })

        work["primary_topic"] = topics.get(pid) or work["primary_topic"]
        work["oa_status"] = work["oa_status"] or "Unknown"
        work["country_count"] = len(countries)
        work["primary_topic_id"] = pid
        work["topic_count"] = len(topic_links[wid])
        work["institution_count"] = len(country_codes[wid])
        work["query_theme_count"] = len(themes[wid])
        work["collaboration_scope"] = ("Multiple observed countries" if len(countries) > 1 else
                                       "One observed country" if countries else "Unknown")
        work["matched_themes"] = " | ".join(themes[wid])
        tables["publications"].append(work)
    return tables


def write_tables(tables, folder):
    """Stage all exports before replacing files. Empty tables still get headers."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=folder) as staging:
        for stem, fields in SCHEMAS.items():
            path = Path(staging) / f"{stem}.csv"
            with path.open("w", newline="", encoding="utf-8") as stream:
                writer = csv.DictWriter(stream, fieldnames=fields)
                writer.writeheader()
                for row in sorted(tables[stem], key=lambda r: tuple(r[k] for k in KEYS[stem])):
                    if row.keys() != set(fields):
                        raise ValueError(f"Unexpected columns in {stem}")
                    writer.writerow(row)
        for stem in SCHEMAS:
            os.replace(Path(staging) / f"{stem}.csv", folder / f"{stem}.csv")

