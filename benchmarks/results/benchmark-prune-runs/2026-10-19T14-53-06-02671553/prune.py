from pathlib import Path
from collections import defaultdict
from datetime import datetime, timezone
import json,hashlib,os,uuid

ROOT=Path('/Users/lpmvb/ai-code/solid-mini')
RESULTS=ROOT/'benchmarks/results'
os.chdir(ROOT)

def read(p):return json.loads(p.read_text())
def rel(p):return str(p.relative_to(ROOT))
def digest(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def completed_audits(group):
 sources={}
 for p in (RESULTS/group).glob('*/audit.json'):
  j=read(p)
  if j.get('state') not in ('complete','passed') or not isinstance(j.get('source'),str):continue
  source=Path(j['source']);source=source if source.is_absolute() else ROOT/source
  sources[source.resolve()]=p
 return sources

selected={};runs=[]
child_audits=completed_audits('inspector-child-list-audit-runs')
upstream_audits=completed_audits('upstream-standard-audit-runs')
column_audits=completed_audits('logical-observation-matrix-audit-runs')
keep_child={'2026-10-16T03-01-19-552Z-ce3c2aac','2026-10-16T03-05-24-274Z-eb201fe3','2026-10-16T03-09-53-722Z-a712a9b3'}
keep_tsx='2026-10-18T13-28-27-430Z-0dac4e0a'

def add(d,files,reason,audit):
 files=list(files)
 if not files:return
 assert read(d/'run.json')['state']=='complete'
 assert read(audit).get('state') in ('complete','passed')
 runs.append({'directory':rel(d),'reason':reason,'audit':rel(audit),'files':len(files),'bytes':sum(p.stat().st_size for p in files),'replayAvailable':False})
 for p in files:
  assert p.is_file() and not p.is_symlink()
  selected[p]=reason

for d in (RESULTS/'wechat-inspector-child-list-runs').iterdir():
 if not d.is_dir() or d.name in keep_child or read(d/'run.json').get('state')!='complete':continue
 audit=child_audits.get((d/'probe.json').resolve())
 if not audit:continue
 files=[p for p in d.iterdir() if p.is_file() and p.suffix=='.json' and p.name.startswith(('check-','checkpoint-','job-'))]
 add(d,files,'Completed and audited historical Inspector detail; keep three original baseline/candidate/message runs intact, all summaries, all failed runs.',audit)
for d in (RESULTS/'upstream-tsx-runs').iterdir():
 if not d.is_dir() or d.name==keep_tsx or read(d/'run.json').get('state')!='complete':continue
 audit=upstream_audits.get(d.resolve())
 if not audit:continue
 add(d,(p for p in (d/'checks').rglob('*') if p.is_file()),'Audited superseded TSX full-view checks; retain results/timings/artifacts/screenshots and current formal run intact.',audit)
for d in (RESULTS/'wechat-column-component-runs').iterdir():
 if not d.is_dir() or read(d/'run.json').get('state')!='complete':continue
 audit=column_audits.get((d/'results.json').resolve())
 if not audit:continue
 add(d,d.glob('job-*.json'),'Audited historical component task payloads; retain all 1053 timings, 1599 correctness records, summaries, artifacts and audit conclusions.',audit)

# Snapshot copies of immutable result files can refer to the original instead.
# Never point at current source files or at details selected for deletion.
duplicates=[]
for p in RESULTS.glob('*-runs/*/sources/benchmarks/results/**/*'):
 if not p.is_file() or p.is_symlink() or p in selected:continue
 parts=p.parts;idx=parts.index('sources')
 target=ROOT.joinpath(*parts[idx+1:])
 if not target.is_file() or target.is_symlink() or target in selected or p==target:continue
 if p.stat().st_size<1024*1024 or p.stat().st_size!=target.stat().st_size:continue
 duplicates.append((p,target))
print(json.dumps({'plannedRuns':len(runs),'plannedFiles':len(selected),'detailGiB':round(sum(p.stat().st_size for p in selected)/1073741824,3),'possibleDuplicateCopies':len(duplicates),'possibleDuplicateGiB':round(sum(p.stat().st_size for p,_ in duplicates)/1073741824,3),'retainedInspectorRuns':sorted(keep_child),'retainedCurrentTSX':keep_tsx},indent=2),flush=True)
if '--apply' not in __import__('sys').argv:raise SystemExit(0)

run_id=datetime.now(timezone.utc).strftime('%Y-%m-%dT%H-%M-%S-')+uuid.uuid4().hex[:8]
out=RESULTS/'benchmark-prune-runs'/run_id;out.mkdir(parents=True)
def save(name,obj):
 (out/name).write_text(json.dumps(obj,indent=2,ensure_ascii=False)+'\n')
run={'runId':run_id,'state':'running','startedAt':datetime.now(timezone.utc).isoformat()}
save('run.json',run)
(out/'prune.py').write_text(Path(__file__).read_text())
# Large original reports and all ordinary result files must remain byte-identical.
stat_before={p:(p.stat().st_size,p.stat().st_mtime_ns,p.stat().st_ino) for p in RESULTS.rglob('*') if p.is_file() and not p.is_symlink() and out not in p.parents and p not in selected}
protected=[p for p in stat_before if p.name in ('results.json','probe.json','audit.json') or p.suffix=='.md']
protected_hashes={rel(p):digest(p) for p in protected}
records=[{'path':rel(p),'bytes':p.stat().st_size,'sha256':digest(p)} for p in sorted(selected)]
links=[]
for p,target in duplicates:
 h=digest(p)
 if h!=digest(target):continue
 links.append({'path':rel(p),'target':rel(target),'bytes':p.stat().st_size,'sha256':h})
manifest={'runId':run_id,'state':'running','authorization':'2026-10-19 user: 哪些没用了就删了吧; explicitly permits pruning useless historical benchmark details.','scope':'Remove only audited successful historical diagnostic details and superseded TSX full-view checks; preserve all final reports, timing samples, audit conclusions, failed/incomplete runs, original Inspector comparison trio, current formal benchmark and device evidence.','limitation':'Pruned historical runs cannot be fully replayed offline; their existing successful audits are historical conclusions, not checks rerun after pruning.','runs':runs,'deletedFiles':records,'deduplicatedCopies':links,'protectedReportHashes':protected_hashes}
save('prune.json',manifest)
# Check source file identities immediately before mutation; do not delete active/changing data.
for r in records:
 p=ROOT/r['path'];assert p.stat().st_size==r['bytes'] and digest(p)==r['sha256'],r['path']
for r in links:
 assert digest(ROOT/r['path'])==r['sha256']==digest(ROOT/r['target'])
print('Verified hashes; applying selected deletions and replacing identical audit copies with relative links.',flush=True)
for r in records:(ROOT/r['path']).unlink()
for r in links:
 p=ROOT/r['path'];target=ROOT/r['target'];tmp=p.with_name(p.name+'.prune-link')
 assert not tmp.exists()
 tmp.symlink_to(os.path.relpath(target,p.parent));tmp.replace(p)
for d in (RESULTS/'upstream-tsx-runs').glob('*/checks'):
 for p in sorted((x for x in d.rglob('*') if x.is_dir()),key=lambda x:len(x.parts),reverse=True):
  if not any(p.iterdir()):p.rmdir()
 if not any(d.iterdir()):d.rmdir()
linked={ROOT/r['path'] for r in links}
for p,st in stat_before.items():
 assert p.is_file(),rel(p)
 if p not in linked:assert (p.stat().st_size,p.stat().st_mtime_ns,p.stat().st_ino)==st,rel(p)
for p,h in protected_hashes.items():assert digest(ROOT/p)==h,p
for r in links:assert digest(ROOT/r['path'])==r['sha256'],r['path']
for r in records:assert not (ROOT/r['path']).exists(),r['path']
manifest.update(state='complete',deletedBytes=sum(r['bytes'] for r in records),deduplicatedBytes=sum(r['bytes'] for r in links),protectedReportCount=len(protected_hashes),protectedFileCount=len(stat_before))
save('prune.json',manifest)
run.update(state='complete',finishedAt=datetime.now(timezone.utc).isoformat());save('run.json',run)
Path('/tmp/solid-mini-benchmark-prune/latest.txt').write_text(str(out))
print(json.dumps({k:v for k,v in manifest.items() if k not in ['runs','deletedFiles','deduplicatedCopies','protectedReportHashes']},indent=2),flush=True)
