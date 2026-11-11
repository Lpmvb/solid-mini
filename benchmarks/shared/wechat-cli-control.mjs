import assert from 'node:assert/strict';

// This CLI can report an application error while exiting successfully.
export function requireWeChatCliSuccess(output) {
  assert.equal(typeof output, 'string');
  const lines = output.split(/\r?\n/);
  const failures = lines.filter((line, index) => {
    if (!line.startsWith('✖')) return false;
    const warning = /^✖ IDE may already started at port (\d+), trying to connect$/.exec(line);
    if (!warning) return true;
    const connected = lines.indexOf(`✔ IDE server started successfully, listening on http://127.0.0.1:${warning[1]}`, index + 1);
    return connected < 0 || !lines.slice(connected + 1).includes('✔ auto');
  });
  assert(!/\[error\]/u.test(output) && failures.length === 0, output);
  return output;
}

export async function waitForAbsentWeChatTargets(snapshot, ids, {
  timeout = 15000, now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)),
} = {}) {
  assert(ids.length > 0 && ids.every(Number.isInteger));
  const deadline = now() + timeout;
  do {
    const contents = await snapshot();
    if (!contents.some(v => ids.includes(v.id))) return contents;
    await wait(100);
  } while (now() < deadline);
  throw new Error(`Close acknowledged but exact targets still present: ${ids.join(',')}`);
}
