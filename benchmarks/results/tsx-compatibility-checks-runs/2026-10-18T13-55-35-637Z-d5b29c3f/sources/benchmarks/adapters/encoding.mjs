import { definePage, createStore } from '../../src/index.ts';

export function registerEncodingPage() {
  definePage(() => {
    const [state, setState] = createStore({ payload: null });
    return { data: {
      payload: () => {
        globalThis.__encodingReads = (globalThis.__encodingReads ?? 0) + 1;
        return state.payload;
      },
    }, methods: {
      // Reset is setup, never measured; both methods assign a whole new payload.
      resetBenchmark(value) { setState(draft => { draft.payload = value; }); },
      applyBenchmark(value) { setState(draft => { draft.payload = value; }); },
      encodingStats() { return { reads: globalThis.__encodingReads ?? 0 }; },
    } };
  }, { onError(error) { throw error; } });
}

