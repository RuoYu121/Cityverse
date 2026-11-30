import type {Routing} from './simulation';

export const liveRoutingLabels: Record<Routing, string> = {
  distance:'距离优先',
  dynamic:'动态改道',
  'pure-distance':'纯距离',
  'travel-time':'预计行程时间',
};
