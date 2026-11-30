import { predictTrees, type TreeEnsemble } from './forecastTrees';

export const forecastHorizon = 20;
export const forecastHistory = 6;
export const queueTailTolerance = 5;

export type ForecastObservation = {
  time: number;
  queueMeters: number;
  spillback: boolean;
  arrivals: number;
  outletVehicles: number;
  outletGreen: boolean;
  outletPhaseSeconds: number;
  upstreamGreen: boolean;
  upstreamQueue: number;
  upstreamArrivals: number;
};

export type ForecastRow = { time: number; features: number[]; maxQueueMeters: number; spillback: boolean; onset: number | null };
export type ForecastMeterPlan = { outgoing: '11-12' | '12-13' | '13-14'; holdSeconds: number };
export type CorridorForecastModel = {
  schema: 'cityverse-forecast-v1';
  horizon: typeof forecastHorizon;
  riskThreshold: number;
  maxQueue: TreeEnsemble;
  risk: TreeEnsemble;
  meter: ForecastMeterPlan;
};

export function measureQueue(vehicles: readonly { distance: number; speed: number }[], laneMeters: number) {
  let queueMeters = 0;
  for (const car of [...vehicles].sort((a, b) => a.distance - b.distance)) {
    // Follow the contiguous slow platoon from the downstream stop line toward the inlet.
    if (car.speed >= 1 || car.distance > queueMeters + 8) break;
    queueMeters = car.distance;
  }
  return { queueMeters, spillback: queueMeters > 0 && queueMeters >= laneMeters - queueTailTolerance };
}

export const localFeatureNames = ['queueNow', 'queueLag5', 'queueRecentMax', 'recentArrivals',
  'outletVehicles', 'outletGreen', 'outletPhaseSeconds'] as const;
export const forecastFeatureNames = [...localFeatureNames, 'upstreamGreen', 'upstreamQueue', 'upstreamArrivals'] as const;

export function forecastFeatures(observations: readonly ForecastObservation[], index: number) {
  const recent = observations.slice(index + 1 - forecastHistory, index + 1);
  const current = recent.at(-1)!;
  return [current.queueMeters, recent[0].queueMeters, Math.max(...recent.map(row => row.queueMeters)),
    recent.reduce((sum, row) => sum + row.arrivals, 0), current.outletVehicles, Number(current.outletGreen),
    current.outletPhaseSeconds, Number(current.upstreamGreen), current.upstreamQueue,
    recent.reduce((sum, row) => sum + row.upstreamArrivals, 0)];
}

export function buildForecastRows(observations: readonly ForecastObservation[]): ForecastRow[] {
  const rows: ForecastRow[] = [];
  for (let index = forecastHistory - 1; index + forecastHorizon < observations.length; index++) {
    const future = observations.slice(index + 1, index + 1 + forecastHorizon);
    const onset = future.find(row => row.spillback)?.time ?? null;
    rows.push({ time: observations[index].time, features: forecastFeatures(observations, index),
      maxQueueMeters: Math.max(...future.map(row => row.queueMeters)), spillback: onset !== null, onset });
  }
  return rows;
}

export function predictCorridor(model: CorridorForecastModel, features: readonly number[], laneMeters: number) {
  const maxQueueMeters = Math.min(laneMeters, Math.max(0, predictTrees(model.maxQueue, features)));
  const risk = Math.min(1, Math.max(0, predictTrees(model.risk, features)));
  return { maxQueueMeters, risk, alert: risk >= model.riskThreshold };
}
