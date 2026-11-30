import {runScenarioReplay, type ReplayRequest, type ReplayWorkerMessage} from './pairedSceneReplay';

self.onmessage = (event: MessageEvent<ReplayRequest>) => {
  const send = (message: ReplayWorkerMessage) => self.postMessage(message);
  try {
    const result = runScenarioReplay(event.data, (done, total) => send({type:'progress', done, total}));
    send({type:'done', result});
  } catch (error) {
    send({type:'error', message:error instanceof Error ? error.message : '回放生成失败'});
  }
};
