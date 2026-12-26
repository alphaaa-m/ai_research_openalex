"""Build the expanded OpenAlex CSVs without PostgreSQL or third-party packages."""
import argparse
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import re

from scripts import fetch
from scripts.clean import KEYS, SCHEMAS, transform, write_tables

HERE = Path(__file__).resolve().parent
LEGACY = (800, 100, 136, 'id,title,publication_date,publication_year,cited_by_count,primary_topic,topics,primary_location,authorships,open_access,type,doi')

@contextmanager
def baseline_parameters():
    old = fetch.CAP, fetch.PER_PAGE, fetch.SEED, fetch.FIELDS
    fetch.CAP, fetch.PER_PAGE, fetch.SEED, fetch.FIELDS = LEGACY
    try:
        yield
    finally:
        fetch.CAP, fetch.PER_PAGE, fetch.SEED, fetch.FIELDS = old

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--online', action='store_true', help='Download any missing pages; checkpoints allow resuming.')
    p.add_argument('--baseline-snapshot', type=Path, default=HERE/'runs/baseline/snapshot',
                   help='Optional exact baseline snapshot from the original full project.')
    p.add_argument('--output', type=Path, default=HERE/'runs/regenerated/data',
                   help='Default builds separately from the supplied class CSVs.')
    a = p.parse_args()
    with baseline_parameters():
        old, baseline_queries = fetch.retrieve(a.baseline_snapshot, a.online)
    new, expansion_queries = fetch.retrieve(HERE/'runs/expansion/snapshot', a.online)
    order = {name: index for index,(name,_) in enumerate(fetch.SEARCHES)}
    hits = sorted(old + new, key=lambda pair: order[pair[0]])
    tables = transform(hits)
    works = tables['publications']
    work_ids = {w['work_id'] for w in works}
    if len(works) < 10001 or len(SCHEMAS['publications']) < 26:
        raise SystemExit(f'Threshold not met: {len(works)} works and {len(SCHEMAS["publications"])} columns. No CSVs replaced.')
    for name, rows in tables.items():
        keys = {tuple(row[k] for k in KEYS[name]) for row in rows}
        if len(keys) != len(rows) or any(not row['work_id'] or row['work_id'] not in work_ids for row in rows):
            raise SystemExit(f'Duplicate keys or orphan works in {name}. No CSVs replaced.')
    write_tables(tables, a.output)
    stamp = sorted(page['retrieved_utc'] for q in baseline_queries+expansion_queries for page in q['pages'])
    manifest = dict(source=fetch.ENDPOINT, license='OpenAlex metadata, CC0', retrieval_first_utc=stamp[0],
        retrieval_last_utc=stamp[-1], publication_years_inclusive=[fetch.START,fetch.END],
        scope='Six English title searches for OpenAlex articles and reviews, two seeded sample passes; not a global census.',
        passes=[dict(seed=136, max_hits_per_search=800, queries=baseline_queries),
                dict(seed=fetch.SEED, max_hits_per_search=fetch.CAP, queries=expansion_queries)],
        theme_assignment='First observed theme in the declared query order; matches may overlap. Compare timing within themes, not global prevalence.',
        deduplication='Unique OpenAlex work ID and unique bridge keys. Use first available scalar, preserving zero and false; reuse matching associations.',
        nulls='Blank means unavailable. New OpenAlex metadata fields are generally blank for baseline-only records from the old, compact snapshot.',
        listed_author_count='Count of authorships returned by OpenAlex; very large author lists can be incomplete.',
        affiliation_geography='Based on observed institutional affiliations, not author nationality. Missing affiliations limit coverage.',
        publications_columns=list(SCHEMAS['publications']), row_counts={k:len(v) for k,v in tables.items()},
        feature_coverage={k:sum(w[k] is not None and w[k] != '' for w in works) for k in SCHEMAS['publications']},
        csv_sha256={f'{k}.csv':hashlib.sha256((a.output/f'{k}.csv').read_bytes()).hexdigest() for k in tables})
    (a.output/'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n',encoding='utf-8')
    print(f'Built {len(works):,} unique publications × {len(SCHEMAS["publications"])} columns.')

if __name__ == '__main__':
    main()
