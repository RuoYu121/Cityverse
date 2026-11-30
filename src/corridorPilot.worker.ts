import { runCorridorPilot } from './corridorPilot';

self.onmessage = (event: MessageEvent<unknown>) => {
  try {
    const result = runCorridorPilot(event.data, (done, total) => self.postMessage({ type: 'progress', done, total }));
    self.postMessage({ type: 'done', result });
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
