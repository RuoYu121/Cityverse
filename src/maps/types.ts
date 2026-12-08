import type {Point} from '../network';
import type {Surface} from '../cityLayout';
import type {Kind, Part} from '../cityModels';

export type MapId = 'organic' | 'zhujiang';

export type CameraPreset = 'perspective' | 'overview' | 'top' | 'closeup';

export type CameraPresetSpec = {
  pos: [number, number, number];
  target: [number, number, number];
  fitBase: number;
};

export type NetworkNodeDef = Point & {
  id: number;
  name: string;
};

export type NetworkDefinition = {
  id: MapId;
  label: string;
  subtitle: string;
  headingTitle: string;
  headingSub: string;
  version: string;
  halfExtent: number;
  nodes: NetworkNodeDef[];
  links: Array<[number, number]>;
  heroNode: number;
  heroRoad: string;
  incidentRoads: [string, string];
  incidentLabel: string;
  closureCorridorRoads?: string[];
  warningCorridorRoads?: string[];
  defaultRoute: [number, number];
  expresswayLinks?: string[];
};

export type UnderlayFeature = {
  points: Point[];
  kind: 'park' | 'water';
  color?: string;
};

export type CitySceneData = {
  mapId: MapId;
  districtModels: Record<Kind, Part[]>;
  citySurfaces: Surface[];
  buildingFootprints: Array<{parcelId: number; points: Point[]}>;
  terrainOutline: Point[];
  underlays: UnderlayFeature[];
  cameraPresets: Record<CameraPreset, CameraPresetSpec>;
  presetLabels: Record<CameraPreset, string>;
  expresswayKeys: Set<string>;
};
