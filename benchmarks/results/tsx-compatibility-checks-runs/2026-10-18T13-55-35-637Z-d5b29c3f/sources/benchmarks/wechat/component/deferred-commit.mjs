const pages = new Map();

// The deferred native control must batch its queued writes just as the bridge
// batches settled writes; each row still owns its patch and callback.
export function deferCommit(host, commit) {
  const grouped = typeof host.groupSetData === 'function' && typeof host.getPageId === 'function';
  const key = grouped ? host.getPageId() ?? host : host;
  let batch = pages.get(key);
  if (!batch) {
    batch = { host, grouped, commits: new Set() };
    pages.set(key, batch);
    queueMicrotask(() => {
      pages.delete(key);
      const run = () => { for (const callback of batch.commits) callback(); };
      if (batch.grouped && batch.commits.size > 1) batch.host.groupSetData(run);
      else run();
    });
  }
  batch.commits.add(commit);
}
