"""Remove superseded benchmark data; keep current report-linked runs intact."""
import argparse
import collections
import datetime
import gzip
import hashlib
import json
import os
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--apply', action='store_true')
args = parser.parse_args()
record = Path(__file__).resolve().parent
root = record.parents[3]
results = root / 'benchmarks/results'
assert results.is_dir() and (root / 'AGENTS.md').is_file()

keep_runs = {
    'device-lab-comparison-runs/2026-10-19T01-57-53-806Z-e3cad7b4',
    'device-lab-prepare-runs/2026-10-19T01-38-47-429Z-177d558d',
    'device-lab-prepare-runs/2026-10-19T01-43-43-459Z-46b64acf',
    'device-lab-prepare-runs/2026-10-19T01-51-07-244Z-d55c4f95',
    'public-runtime-checks-runs/2026-10-18T13-55-35-635Z-d71322e4',
    'tsx-compatibility-checks-runs/2026-10-18T13-55-35-637Z-d5b29c3f',
    'tsx-current-static-acceptance-runs/2026-10-18T14-01-23-862Z-3ecaeb1e',
    'tsx-static-dom-audit-runs/2026-10-18T12-46-48-799Z-0a4c7373',
    'tsx-template-boundaries-audit-runs/2026-10-18T13-26-25-379Z-c2b89b82',
    'tsx-template-boundary-formal-recovery-runs/2026-10-18T13-54-01-890Z-8bd30047',
    'tsx-template-boundary-formal-runs/2026-10-18T13-28-03-865Z-df8659b9',
    'tsx-template-depth-audit-runs/2026-10-18T13-59-04-216Z-4520f9a6',
    'upstream-standard-audit-runs/2026-10-18T13-54-02-260Z-e5528b63',
    'upstream-tsx-runs/2026-10-18T13-28-27-430Z-0dac4e0a',
    'wechat-all-authorized-release-runs/2026-10-18T13-54-05-061Z-e392fdb8',
    'wechat-all-authorized-release-runs/2026-10-18T14-01-37-561Z-d5596c8f',
}
for run in keep_runs:
    assert (results / run).is_dir(), run

def sha(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def preserved(path):
    rel = path.relative_to(results)
    parts = rel.parts
    if path.is_relative_to(record):
        return True
    if '/'.join(parts[:2]) in keep_runs:
        return True
    if parts[0] in ('benchmark-prune-runs', 'benchmark-cleanup-runs'):
        return path.name != 'temporary-workspaces.tar.gz'
    # Keep human-readable conclusions and original terminal states, not snapshots.
    return (len(parts) <= 3 and path.suffix == '.md') or (
        len(parts) == 3 and path.name == 'run.json'
    )

retained = []
deleted = []
for directory, dirs, names in os.walk(results, followlinks=False):
    for name in names:
        file = Path(directory) / name
        if file.is_relative_to(record):
            continue
        (retained if preserved(file) else deleted).append(file)

sizes = collections.Counter()
for file in deleted:
    if not file.is_symlink():
        sizes[file.relative_to(results).parts[0]] += file.stat().st_size
plan = {
    'authorization': 'User: 历史数据删掉吧 (2026-10-20). No payload backup.',
    'scope': 'Historical raw data, failed/interrupted snapshots, source/artifact copies and obsolete temporary archive. Keep current formal/Android report-linked runs, historical Markdown summaries and root run states.',
    'keepRuns': sorted(keep_runs),
    'deletedFiles': len(deleted),
    'deletedRegularBytes': sum(sizes.values()),
    'deletedBytesByGroup': dict(sizes.most_common()),
    'historicalReplay': 'Removed raw data is unavailable. Historical passed audits describe the pre-cleanup state only; remaining reports can link to removed files.',
}
print(json.dumps(plan, ensure_ascii=False, indent=2), flush=True)
if not args.apply:
    raise SystemExit(0)

agent_hash = sha(root / 'AGENTS.md')
previous = {}
if (record / 'cleanup.json').exists():
    plan = json.loads((record / 'cleanup.json').read_text())
    assert plan['state'] == 'running', 'This cleanup already completed.'
    hashes = json.loads((record / 'retained-hashes.json').read_text())
    with gzip.open(record / 'removed-files.jsonl.gz', 'rt') as manifest:
        previous = {row['path']: row for row in map(json.loads, manifest)}
    plan['executionNote'] = 'Resumed after initial metadata guard included access time. Content guards now exclude access time; original deletion inventory and retained hashes remain unchanged.'
else:
    hashes = {}
    for file in retained:
        assert not file.is_symlink(), f'Unexpected preserved alias: {file}'
        if file.name != 'PRUNED.md':
            hashes[str(file.relative_to(root))] = sha(file)
    (record / 'retained-hashes.json').write_text(json.dumps(hashes, indent=2) + '\n')
    plan.update(state='running', startedAt=datetime.datetime.now(datetime.timezone.utc).isoformat())
    (record / 'cleanup.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n')

affected = set()
for name in previous:
    rel = (root / name).relative_to(results)
    if len(rel.parts) >= 3:
        affected.add(results.joinpath(*rel.parts[:2]))

def stable_stat(stat):
    return stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns, stat.st_ino, stat.st_dev

with gzip.open(record / 'removed-files.jsonl.gz', 'at' if previous else 'wt', encoding='utf-8') as manifest:
    for file in deleted:
        rel = file.relative_to(results)
        stat = file.lstat()
        entry = {'path': str(file.relative_to(root)), 'bytes': stat.st_size}
        if file.is_symlink():
            entry['symlink'] = os.readlink(file)
        else:
            entry['sha256'] = sha(file)
        if entry['path'] in previous:
            assert previous[entry['path']] == entry, f'Content changed since interrupted cleanup: {file}'
        else:
            manifest.write(json.dumps(entry) + '\n')
        assert stable_stat(file.lstat()) == stable_stat(stat), f'File changed during cleanup: {file}'
        file.unlink()
        if len(rel.parts) >= 3:
            affected.add(results.joinpath(*rel.parts[:2]))

for directory, dirs, files in os.walk(results, topdown=False):
    path = Path(directory)
    if path != results and not path.is_relative_to(record) and not any(path.iterdir()):
        path.rmdir()

verified = 0
for name, expected in hashes.items():
    assert sha(root / name) == expected, name
    verified += 1
assert sha(root / 'AGENTS.md') == agent_hash

# Deliberately replace old pruning notices so the current loss of replay is clear.
for directory in affected:
    if directory.is_dir():
        notice = (
            '# Historical data removed\n\n'
            '2026-10-20: user requested deletion of historical benchmark data. '
            'Raw payloads, archived sources/artifacts and detailed audit inputs '
            'for this run were removed without a backup. Remaining Markdown '
            'conclusions and run states describe the original run; they do not '
            'claim that its measurements can still be replayed. Links to raw '
            'files may no longer resolve.\n\n'
            f'Cleanup record: [cleanup.json]({os.path.relpath(record / "cleanup.json", directory)}).\n'
        )
        (directory / 'PRUNED.md').write_text(notice)

plan.update(state='complete', completedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),
            retainedFilesVerified=verified, historicalDirectoriesMarked=sum(p.is_dir() for p in affected),
            agentsSha256=agent_hash)
(record / 'cleanup.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({k: v for k, v in plan.items() if k != 'deletedBytesByGroup'}, ensure_ascii=False, indent=2))
