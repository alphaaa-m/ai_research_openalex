"""Package the checked-in OpenAlex sample for the static GitHub Pages site."""
import csv
import gzip
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def rows(name):
    with (ROOT / "data" / f"{name}.csv").open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def build():
    papers = {}
    for row in rows("publications"):
        paper_id = row["work_id"]
        if not paper_id or paper_id in papers:
            raise ValueError(f"Missing or duplicate Work ID: {paper_id}")
        papers[paper_id] = {
            "id": paper_id,
            "title": row["title"],
            "year": int(row["publication_year"]),
            "area": row["theme"],
            "type": row["work_type"],
            "field": row["primary_field"],
            "source": row["venue"],
            "sourceType": row["venue_type"],
            "access": row["oa_status"],
            "citations": int(row["citations"]) if row["citations"] else None,
            "countries": [],
            "institutions": [],
            "topics": [],
            "pairs": [],
        }

    # Keep each paper once and attach the related rows by OpenAlex work ID.
    institutions = {}
    institution_countries = {}
    topics = {}
    for row in rows("publication_affiliations"):
        paper = papers[row["work_id"]]
        country = row["country"]
        if country and country not in paper["countries"]:
            paper["countries"].append(country)
        key = row["institution_id"]
        if key:
            institutions[key] = row["institution"]
            institution_countries[key] = country
            paper["institutions"].append(key)

    for row in rows("publication_topics"):
        key = row["topic_id"]
        if key:
            topics[key] = row["topic"]
            papers[row["work_id"]]["topics"].append(key)

    for row in rows("country_pairs"):
        papers[row["work_id"]]["pairs"].append(row["pair"])

    for paper in papers.values():
        count = len(paper["countries"])
        if len(paper["pairs"]) != count * (count - 1) // 2:
            raise ValueError(f"Check country pairs for {paper['id']}")

    payload = {"papers": list(papers.values()), "institutions": institutions,
               "institutionCountries": institution_countries, "topics": topics}
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
    target = ROOT / "docs" / "research.json.gz"
    temporary = target.with_suffix(".tmp")
    temporary.write_bytes(gzip.compress(raw, compresslevel=7, mtime=0))
    temporary.replace(target)
    print(f"{len(papers):,} papers, {len(topics):,} topics, {len(institutions):,} institutions")


if __name__ == "__main__":
    build()
