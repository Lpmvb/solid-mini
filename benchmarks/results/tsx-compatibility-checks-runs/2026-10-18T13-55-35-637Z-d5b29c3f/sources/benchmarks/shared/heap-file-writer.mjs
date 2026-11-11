export function createHeapFileWriter(fs, hash, fd, toBytes) {
  let state = 'running', bytes = 0, chunks = 0, sha256, error, closed = false;
  const close = () => { if (!closed) { closed = true; fs.closeSync(fd); } };
  const status = () => ({ state, bytes, chunks, sha256, error, closed });
  const fail = reason => {
    state = 'failed'; error = String(reason);
    try { close(); } catch (cleanup) { error += `; close: ${cleanup}`; }
    return status();
  };
  return {
    status,
    accept(chunk) {
      if (state !== 'running') return status();
      try {
        if (typeof chunk !== 'string') throw new TypeError('Heap chunk must be a string');
        const buffer = toBytes(chunk);
        let offset = 0;
        while (offset < buffer.length) {
          const written = fs.writeSync(fd, buffer, offset, buffer.length - offset);
          if (!Number.isInteger(written) || written <= 0 || written > buffer.length - offset)
            throw new Error('Heap file write made invalid progress');
          offset += written; bytes += written;
        }
        hash.update(buffer); chunks++;
      } catch (reason) { fail(reason); }
      return status();
    },
    finish() {
      if (state !== 'running') return status();
      try {
        fs.fsyncSync(fd); close(); sha256 = hash.digest('hex'); state = 'complete';
      } catch (reason) { fail(reason); }
      return status();
    },
    fail,
  };
}
