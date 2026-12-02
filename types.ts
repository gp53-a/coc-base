
// All supported Town Hall levels.
export const TOWN_HALL_LEVELS = [
  "TH7",
  "TH8",
  "TH9",
  "TH10",
  "TH11",
  "TH12",
  "TH13",
  "TH14",
  "TH15",
  "TH16",
  "TH17",
  "TH18",
  "TH19",
] as const;

export type TownHallLevel =
  (typeof TOWN_HALL_LEVELS)[number];

// Building categories from buildings.json.
export type BuildingCategory =
  | "defense"
  | "trap"
  | "wall"
  | "storage"
  | "resource"
  | "army"
  | "other";

// Possible building targets.
export type BuildingTarget =
  | "ground"
  | "air"
  | "both"
  | "none";

// Individual building definition.
export interface BuildingDef {
  id: string;
  name: string;
  category: BuildingCategory;

  // Null dimensions represent unverified footprints.
  width: number | null;
  height: number | null;

  range: number | null;
  targets: BuildingTarget;

  // Maximum available quantity at each Town Hall.
  count: Record<TownHallLevel, number>;

  specialNotes: string[];
  sources: string[];
}

// Complete building database structure.
export interface BuildingsDataset {
  metadata: {
    game: string;
    village: string;
    town_hall_range: TownHallLevel[];
    dataset_version: string;
    reference_update?: string;
    merge_accounting_convention?: string;
  };

  buildings: BuildingDef[];
}

// Available base generation types.
export type BaseType =
  | "loot"
  | "war"
  | "balanced";
// Building facing direction. Zero degrees points north and values increase clockwise.
export type BuildingRotation = 0 | 45 | 90 | 135 | 180 | 225 | 270 | 315;

// Town Hall 19 defender appearance and garrison choice, saved independently per layout.
export type TownHallDefender = "original" | "barbarian" | "archer" | "wizard";

// An individual building placed on the grid.
export interface PlacedBuilding {
  id: string;
  buildingId: string;
  name: string;
  category: BuildingCategory;

  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: BuildingRotation;
}

// Complete base layout.
export interface Base {
  th: TownHallLevel;
  type: BaseType;
  grid: number;
  buildings: PlacedBuilding[];
  townHallDefender?: TownHallDefender;
}
export interface GeneratedBase extends Base {
  score: number;
  warnings: string[];
}