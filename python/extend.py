"""Append new IDs to a prior 30-column class export. No overwrite of baseline."""
import json,csv,argparse,hashlib
from pathlib import Path
from scripts import fetch,clean
p=argparse.ArgumentParser()
p.add_argument('--baseline',required=True,type=Path,help='Prior 10,874-paper data folder')
p.add_argument('--cache',type=Path,default=Path(__file__).resolve().parent / Path('runs/third'))
p.add_argument('--out',type=Path,default=Path(__file__).resolve().parent / Path('runs/new/data'))
p.add_argument('--online',action='store_true')
a=p.parse_args()
assert a.out.resolve()!=a.baseline.resolve()
fetch.CAP,fetch.SEED=2600,491
hits,queries=fetch.retrieve(a.cache,a.online)
j=json.loads((a.baseline/'manifest.json').read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
assert j['row_counts']['publications']==10874
t={}
for key in clean.SCHEMAS:
 f=a.baseline/(key+'.csv')
 assert sha(f)==j['csv_sha256'][f.name]
 t[key]=list(csv.DictReader(f.open(encoding='utf8',newline='')))
old={r['work_id'] for r in t['publications']}
extra=clean.transform((g,w) for g,w in hits if clean.short_id(w['id']) not in old)
for k in t:
 t[k].extend(extra[k])
 assert len(t[k])==len({tuple(r[f] for f in clean.KEYS[k]) for r in t[k]})
clean.write_tables(t,a.out)
j['passes'].append(dict(seed=491,max_hits_per_search=2600,queries=queries))
j.update(retrieval_last_utc=max(x['retrieved_utc'] for q in queries for x in q['pages']),scope='Six English title expressions. Two original passes plus a third append-only draw of articles and reviews. Bounded sample.',theme_assignment='Original records and links retained exactly. Ignore repeat IDs from pass three against the original. For new IDs use first sampled theme in query order, record all pass-three matches.',deduplication='Original ID wins in full. For new works preserve first available scalar and union unique links.',row_counts={k:len(v) for k,v in t.items()},csv_sha256={f.name:sha(f) for f in a.out.glob('*.csv')},feature_coverage={k:sum(r[k] not in (None,'') for r in t['publications']) for k in clean.SCHEMAS['publications']},added=len(extra['publications']))
(a.out/'manifest.json').write_text(json.dumps(j,indent=2,ensure_ascii=False),encoding='utf8')
print(j['row_counts'])
