import {create} from 'zustand';
import {Simulation, type Car, type Mode, type Reroute, type Scenario} from './simulation';
import {advanceDayClock, type DaylightMode} from './dayCycle';
import type {ReplayFrame, ReplaySide} from './pairedSceneReplay';

type VehicleInspection = {
  sim: Simulation;
  id: number;
  path: number[];
  speed: number;
  wait: number;
  entryWait: number;
  trip: number;
  arrived: boolean;
  reroute?: Reroute;
};
type State = {
  sim: Simulation;
  running: boolean;
  rate: number;
  revision: number;
  selected: number;
  selectedRoad: string;
  route: number[];
  inspection: VehicleInspection | null;
  replay: {id: string; side: ReplaySide; seed: number; frame: ReplayFrame} | null;
  following: boolean;
  dayElapsed: number;
  daylightMode: DaylightMode;
  labOpen: boolean;
  advance: (seconds: number) => void;
  advanceDay: (seconds: number) => void;
  selectVehicle: (id: number | null) => void;
  setFollowing: (following: boolean) => void;
  setDaylightMode: (mode: DaylightMode) => void;
  reset: (scenario: Scenario) => void;
  setMode: (mode: Mode) => void;
  tick: () => void;
};

export const selectedVehicle = (s: State) => s.inspection?.sim === s.sim ? s.inspection : null;

function inspect(sim: Simulation, car: Car, arrived = false, previous?: VehicleInspection | null): VehicleInspection {
  return {
    sim, id: car.id, path: car.path, speed: arrived ? 0 : car.speed,
    wait: car.wait + car.entryWait, entryWait: car.entryWait, trip: sim.time - car.born, arrived,
    reroute: sim.rerouteLog.find(r => r.carId === car.id) ?? previous?.reroute,
  };
}

// Stable primitive selector: lane rendering updates only when the visible event changes.
export function roadHighlights(sim: Simulation) {
  const highlights = new Map<string, 'speed' | 'closure'>();
  if (sim.incident('12-13')) {
    highlights.set('12-13', 'speed');
    highlights.set('13-12', 'speed');
  }
  for (const event of sim.activeEvents()) {
    if (highlights.get(event.key) !== 'closure') highlights.set(event.key, event.type);
  }
  return [...highlights].sort(([a], [b]) => a.localeCompare(b)).map(([key, kind]) => key + ':' + kind).join(',');
}

export const useCity = create<State>((set, get) => ({
  sim: new Simulation(), running: true, rate: 1, revision: 0,
  selected: 12, selectedRoad: '12-13', route: [], inspection: null, following: false, replay: null,
  dayElapsed: 0, daylightMode: 'auto', labOpen: false,
  advance(seconds) {
    const s = get();
    if (!s.running) return;
    const {sim} = s;
    let inspection = selectedVehicle(s);
    let car = inspection && !inspection.arrived ? sim.cars.find(c => c.id === inspection?.id) : undefined;
    for (let i = 0; i < s.rate; i++) {
      sim.step(.1);
      if (car && !sim.cars.includes(car)) {
        inspection = inspect(sim, car, true, inspection);
        car = undefined;
      }
    }
    if (car) inspection = inspect(sim, car, false, inspection);
    set({
      inspection, following: s.following && Boolean(inspection && !inspection.arrived),
      dayElapsed: advanceDayClock(s.dayElapsed, seconds), revision: s.revision + 1,
    });
  },
  selectVehicle(id) {
    const {sim} = get();
    const car = id === null ? undefined : sim.cars.find(c => c.id === id);
    set({inspection: car ? inspect(sim, car) : null, following: false});
  },
  setFollowing(following) {
    const car = selectedVehicle(get());
    set({following: following && Boolean(car && !car.arrived)});
  },
  advanceDay: seconds => set(s => ({dayElapsed: s.running ? advanceDayClock(s.dayElapsed, seconds) : s.dayElapsed})),
  setDaylightMode: daylightMode => set({daylightMode}),
  reset(scenario) {
    const old = get().sim;
    const sim = new Simulation(scenario, old.mode, old.initialSeed, old.routing);
    sim.junctionMode = old.junctionMode;
    sim.junctionFollowing = old.junctionFollowing;
    sim.turnFairness = old.turnFairness;
    sim.exitReservation = old.exitReservation;
    sim.adaptiveRule = old.adaptiveRule;
    sim.followingModel = old.followingModel;
    sim.tidalDemand = old.tidalDemand;
    set({sim, route: [], revision: 0, dayElapsed: 0, daylightMode: 'auto', inspection: null, following: false});
  },
  setMode(mode) {
    get().sim.mode = mode;
    get().tick();
  },
  tick: () => set(s => ({revision: s.revision + 1})),
}));
