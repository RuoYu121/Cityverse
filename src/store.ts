import {create} from 'zustand';
import {Simulation,clearSimulationCaches,type Car,type Mode,type Reroute,type Scenario} from './simulation';
import {activeHeroNode,activeHeroRoad,activeIncidentRoads,setActiveNetwork} from './network';
import type {MapId} from './maps/types';
import {clearRoutePolylineCache} from './routeGeometry';
import {advanceDayClock, DAY_CYCLE_SECONDS, INITIAL_HOUR, type DaylightMode} from './dayCycle';
import type {ReplayFrame, ReplaySide} from './pairedSceneReplay';

export type ActiveDemoInfo = {
  id: string;
  title: string;
  subtitle: string;
  focusRoad?: string;
  focusNode?: number;
};

export type CameraFocusRequest = {
  pos: [number, number, number];
  target: [number, number, number];
  nonce: number;
};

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
  mapId: MapId;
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
  labTarget: string | null;
  labTargetNonce: number;
  theaterMode: boolean;
  hudHidden: boolean;
  autoOrbit: boolean;
  timelapse: boolean;
  spawnMode: boolean;
  spawnStart: number | null;
  heatmap3D: boolean;
  recordingFrame169: boolean;
  junctionCardOpen: boolean;
  activeDemo: ActiveDemoInfo | null;
  cameraTargetRequest: CameraFocusRequest | null;
  advance: (seconds: number) => void;
  advanceDay: (seconds: number) => void;
  selectVehicle: (id: number | null) => void;
  setFollowing: (following: boolean) => void;
  setDaylightMode: (mode: DaylightMode) => void;
  setCityHour: (hour: number) => void;
  setTimelapse: (timelapse: boolean) => void;
  setTheaterMode: (theaterMode: boolean) => void;
  setHudHidden: (hudHidden: boolean) => void;
  setAutoOrbit: (autoOrbit: boolean) => void;
  setSpawnMode: (spawnMode: boolean) => void;
  setSpawnStart: (nodeId: number | null) => void;
  spawnManualCar: (start: number, end: number) => number | null;
  setHeatmap3D: (heatmap3D: boolean) => void;
  setRecordingFrame169: (recordingFrame169: boolean) => void;
  setJunctionCardOpen: (open: boolean) => void;
  setActiveDemo: (demo: ActiveDemoInfo | null) => void;
  setMap: (mapId: MapId) => void;
  focusCamera: (pos: [number, number, number], target: [number, number, number]) => void;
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
  const [incA, incB] = activeIncidentRoads;
  if (sim.incident(incA)) {
    highlights.set(incA, 'speed');
    highlights.set(incB, 'speed');
  }
  for (const event of sim.activeEvents()) {
    if (highlights.get(event.key) !== 'closure') highlights.set(event.key, event.type);
  }
  return [...highlights].sort(([a], [b]) => a.localeCompare(b)).map(([key, kind]) => key + ':' + kind).join(',');
}

export const useCity = create<State>((set, get) => ({
  mapId: 'organic',
  sim: new Simulation(), running: true, rate: 1, revision: 0,
  selected: 12, selectedRoad: '12-13', route: [], inspection: null, following: false, replay: null,
  dayElapsed: 0, daylightMode: 'auto', labOpen: false, labTarget: null, labTargetNonce: 0,
  theaterMode: false, hudHidden: false, autoOrbit: false,
  timelapse: false, spawnMode: false, spawnStart: null, heatmap3D: false,
  recordingFrame169: false, junctionCardOpen: false, activeDemo: null, cameraTargetRequest: null,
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
    const dayRate = s.timelapse ? 20 : 1;
    set({
      inspection, following: s.following && Boolean(inspection && !inspection.arrived),
      dayElapsed: advanceDayClock(s.dayElapsed, seconds * dayRate), revision: s.revision + 1,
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
  advanceDay: seconds => set(s => ({dayElapsed: s.running ? advanceDayClock(s.dayElapsed, seconds * (s.timelapse ? 20 : 1)) : s.dayElapsed})),
  setDaylightMode: daylightMode => set({daylightMode, timelapse: false}),
  setCityHour: hour => {
    const wrapped = (((hour - INITIAL_HOUR) % 24) + 24) % 24;
    set({dayElapsed: (wrapped / 24) * DAY_CYCLE_SECONDS, daylightMode: 'auto'});
  },
  setTimelapse: timelapse => set(s => ({timelapse, daylightMode: timelapse ? 'auto' : s.daylightMode})),
  setTheaterMode: theaterMode => set({theaterMode, hudHidden: false}),
  setHudHidden: hudHidden => set({hudHidden}),
  setAutoOrbit: autoOrbit => set({autoOrbit}),
  setSpawnMode: spawnMode => set({spawnMode, spawnStart: null}),
  setSpawnStart: spawnStart => set({spawnStart}),
  spawnManualCar(start, end) {
    const id = get().sim.spawnManualCar(start, end);
    if (id === null) return null;
    const car = get().sim.cars.find(c => c.id === id);
    set(s => ({
      inspection: car ? inspect(s.sim, car) : s.inspection,
      spawnStart: null,
      revision: s.revision + 1,
    }));
    return id;
  },
  setHeatmap3D: heatmap3D => set({heatmap3D}),
  setRecordingFrame169: recordingFrame169 => set({recordingFrame169}),
  setJunctionCardOpen: junctionCardOpen => set({junctionCardOpen}),
  setActiveDemo: activeDemo => set({activeDemo}),
  setMap(mapId) {
    const old = get();
    setActiveNetwork(mapId);
    clearRoutePolylineCache();
    clearSimulationCaches();
    const prev = old.sim;
    const sim = new Simulation(prev.scenario, prev.mode, prev.initialSeed, prev.routing);
    sim.junctionMode = prev.junctionMode;
    sim.junctionFollowing = prev.junctionFollowing;
    sim.turnFairness = prev.turnFairness;
    sim.exitReservation = prev.exitReservation;
    sim.adaptiveRule = prev.adaptiveRule;
    sim.followingModel = prev.followingModel;
    sim.tidalDemand = prev.tidalDemand;
    set({
      mapId,
      sim,
      selected: activeHeroNode,
      selectedRoad: activeHeroRoad,
      route: [],
      inspection: null,
      following: false,
      replay: null,
      spawnMode: false,
      spawnStart: null,
      junctionCardOpen: false,
      activeDemo: null,
      dayElapsed: 0,
      daylightMode: 'auto',
      timelapse: false,
      revision: old.revision + 1,
    });
  },
  focusCamera: (pos, target) => set(s => ({
    cameraTargetRequest: {pos, target, nonce: (s.cameraTargetRequest?.nonce ?? 0) + 1},
    autoOrbit: false,
  })),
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
    set({sim, route: [], revision: 0, dayElapsed: 0, daylightMode: 'auto', timelapse: false, inspection: null, following: false, spawnStart: null, activeDemo: null});
  },
  setMode(mode) {
    get().sim.mode = mode;
    get().tick();
  },
  tick: () => set(s => ({revision: s.revision + 1})),
}));
