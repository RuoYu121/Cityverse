export type PressureMovement = {
  axis: 0 | 1;
  upstreamQueue: number;
  upstreamCapacity: number;
  downstreamQueue: number;
  downstreamCapacity: number;
  available: boolean;
};

export type PressureDecision = {
  node: number;
  time: number;
  mode: 'shadow' | 'active';
  current: 0 | 1;
  requested: 0 | 1 | null;
  scores: [number, number] | null;
  originalWouldSwitch: boolean;
  switched: boolean;
};

export function pressureRequest(current: 0 | 1, movements: readonly PressureMovement[]) {
  const scores: [number, number] = [0, 0];
  const serviceable = [false, false];
  for (const movement of movements) {
    const { axis, upstreamQueue, upstreamCapacity, downstreamQueue, downstreamCapacity, available } = movement;
    if ((axis !== 0 && axis !== 1) ||
        ![upstreamQueue, upstreamCapacity, downstreamQueue, downstreamCapacity].every(Number.isFinite) ||
        upstreamCapacity <= 0 || downstreamCapacity <= 0 || upstreamQueue < 0 || downstreamQueue < 0) return null;
    if (!available || downstreamQueue >= downstreamCapacity || upstreamQueue === 0) continue;
    scores[axis] += upstreamQueue / upstreamCapacity - downstreamQueue / downstreamCapacity;
    serviceable[axis] = true;
  }
  const other = current === 0 ? 1 : 0;
  const requested = serviceable[other] && scores[other] > scores[current] + 1e-8 ? other : current;
  return { requested, scores };
}
