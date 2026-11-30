import type { CorridorForecastModel } from './corridorForecast';
import { runForecastPair, type ForecastCase } from './corridorForecastRun';

self.onmessage = (event: MessageEvent<{ config: ForecastCase; model: CorridorForecastModel }>) => {
  try {
    const { config, model } = event.data;
    self.postMessage({ result: runForecastPair(config, model, true) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
