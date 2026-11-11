import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { verifyHashes } from './evidence.mjs';

const fileFor = index => `submissions/${String(index).padStart(5, '0')}.json`;

// Persist the active task before its target can be released. Completed task
// graphs are written once, instead of being serialized at every later stage.
export function createIncrementalProbeWriter(directory) {
  let latest = -1;
  const files = {};
  const atomic = async (file, text) => {
    const target = path.join(directory, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target + '.pending', text);
    await rename(target + '.pending', target);
  };
  return async result => {
    const submissions = result.submissions ?? [];
    const index = submissions.length - 1;
    assert(index >= latest && index <= latest + 1, 'Submission journal must advance one task at a time');
    if (index >= 0) {
      const file = fileFor(index), text = JSON.stringify(submissions[index]) + '\n';
      await atomic(file, text);
      files[file] = createHash('sha256').update(text).digest('hex');
      latest = index;
    }
    result.submissionJournal = { protocol: 'atomic-active-submission-v1', files: { ...files } };
    const { submissions: omitted, ...progress } = result;
    const snapshot = result.state === 'running'
      ? { ...progress, submissionCount: submissions.length } : result;
    await atomic('probe.json', JSON.stringify(snapshot, null, 2) + '\n');
  };
}

export async function auditSubmissionJournal(directory, result) {
  assert.equal(result.submissionJournal?.protocol, 'atomic-active-submission-v1');
  const files = result.submissionJournal.files;
  assert.deepEqual(Object.keys(files), result.submissions.map((_, index) => fileFor(index)));
  await verifyHashes(directory, files);
  for (const [index, submission] of result.submissions.entries()) {
    assert.deepEqual(JSON.parse(await readFile(path.join(directory, fileFor(index)))), submission);
  }
}
