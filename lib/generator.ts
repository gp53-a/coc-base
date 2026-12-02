
import rawBuildingData from "../data/buildings.json";

import type {
  Base,
  BaseType,
  BuildingDef,
  BuildingRotation,
  BuildingTarget,
  BuildingsDataset,
  GeneratedBase,
  PlacedBuilding,
  TownHallLevel,
} from "../types";

import { scoreBase } from "./scoring";
import { validateGeneratedBases } from "./validation";
import { normalizeTownHallDefender } from "./townHallDefenders";

const GRID_SIZE = 44;
const CANDIDATES_PER_STRATEGY = 200;

const CENTER = GRID_SIZE / 2;

// The three independent generation strategies.
const STRATEGIES: BaseType[] = [
  "loot",
  "war",
  "balanced",
];

const dataset = rawBuildingData as unknown as BuildingsDataset;

const BUILDINGS = dataset.buildings;

interface Position {
  x: number;
  y: number;
}

interface BuildingInstance {
  definition: BuildingDef;
  ordinal: number;
}

interface InstanceData {
  instances: BuildingInstance[];
  totalRequested: number;
  skippedDimensions: {
    name: string;
    count: number;
  }[];
}

type RandomSource = () => number;

// Use a run-local PRNG when a seed is supplied. The default path deliberately
// keeps Math.random so normal app generations remain fresh and unpredictable.
function createRandomSource(seed?: number): RandomSource {
  if (seed === undefined) return Math.random;

  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// Create a shuffled copy of an array using the generation run's random source.
function shuffle<T>(items: T[], random: RandomSource): T[] {

  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {

    const j = Math.floor(random() * (i + 1));

    [result[i], result[j]] = [
      result[j],
      result[i],
    ];
  }

  return result;
}

// Read all buildings available at the selected Town Hall.
function createInstances(th: TownHallLevel): InstanceData {

  const instances: BuildingInstance[] = [];

  const skippedDimensions: {
    name: string;
    count: number;
  }[] = [];

  let totalRequested = 0;

  for (const definition of BUILDINGS) {

    const count = definition.count[th] ?? 0;

    if (count <= 0) continue;

    totalRequested += count;

    // Never guess an unknown building footprint.
    if (
      definition.width === null ||
      definition.height === null ||
      definition.width <= 0 ||
      definition.height <= 0
    ) {

      skippedDimensions.push({
        name: definition.name,
        count,
      });

      continue;
    }

    for (let i = 0; i < count; i++) {

      instances.push({
        definition,
        ordinal: i,
      });

    }
  }

  return {
    instances,
    totalRequested,
    skippedDimensions,
  };
}

// Check whether a rectangular building fits.
function canOccupy(
  occupied: Uint8Array,
  x: number,
  y: number,
  width: number,
  height: number
): boolean {

  if (
    x < 0 ||
    y < 0 ||
    x + width > GRID_SIZE ||
    y + height > GRID_SIZE
  ) {
    return false;
  }

  for (let row = y; row < y + height; row++) {

    for (let col = x; col < x + width; col++) {

      if (occupied[row * GRID_SIZE + col] !== 0) {
        return false;
      }

    }
  }

  return true;
}

// Mark building cells as occupied.
function markOccupied(
  occupied: Uint8Array,
  x: number,
  y: number,
  width: number,
  height: number
): void {

  for (let row = y; row < y + height; row++) {

    for (let col = x; col < x + width; col++) {

      occupied[row * GRID_SIZE + col] = 1;

    }
  }
}

// Decide how far from the center a building should be.
function getTargetRadius(
  definition: BuildingDef,
  type: BaseType
): number {

  if (definition.id === "town_hall") {

    if (type === "war") return 2;
    if (type === "loot") return 16;

    return 6;
  }

  if (definition.id === "clan_castle") {

    if (type === "war") return 4;
    if (type === "loot") return 11;

    return 8;
  }

  if (definition.category === "storage") {

    if (type === "loot") return 8;
    if (type === "war") return 17;

    return 11;
  }

  if (definition.category === "defense") {

    if (type === "war") return 11;

    return 13;
  }

  if (definition.category === "trap") return 15;

  if (definition.category === "wall") return 16;

  if (definition.category === "resource") return 19;

  if (definition.category === "army") return 19;

  return 19;
}

// Find a free location close to the preferred ring.
function findPosition(
  definition: BuildingDef,
  type: BaseType,
  occupied: Uint8Array,
  random: RandomSource
): Position | null {

  const width = definition.width!;
  const height = definition.height!;

  const targetRadius = Math.max(
    1,
    Math.min(
      22,
      getTargetRadius(definition, type) +
      (random() - 0.5) * 3
    )
  );

  let bestPosition: Position | null = null;
  let bestCost = Infinity;

  // Random search first.
  for (let attempt = 0; attempt < 64; attempt++) {

    const x = Math.floor(
      random() * (GRID_SIZE - width + 1)
    );

    const y = Math.floor(
      random() * (GRID_SIZE - height + 1)
    );

    if (
      !canOccupy(
        occupied,
        x,
        y,
        width,
        height
      )
    ) {
      continue;
    }

    const centerX = x + width / 2;
    const centerY = y + height / 2;

    const currentRadius = Math.hypot(
      centerX - CENTER,
      centerY - CENTER
    );

    const cost =
      Math.abs(currentRadius - targetRadius) +
      random() * 2;

    if (cost < bestCost) {

      bestCost = cost;

      bestPosition = { x, y };

    }
  }

  if (bestPosition !== null) {
    return bestPosition;
  }

  // Fallback: scan every possible grid position.
  for (
    let y = 0;
    y <= GRID_SIZE - height;
    y++
  ) {

    for (
      let x = 0;
      x <= GRID_SIZE - width;
      x++
    ) {

      if (
        !canOccupy(
          occupied,
          x,
          y,
          width,
          height
        )
      ) {
        continue;
      }

      const currentRadius = Math.hypot(
        x + width / 2 - CENTER,
        y + height / 2 - CENTER
      );

      const cost = Math.abs(
        currentRadius - targetRadius
      );

      if (cost < bestCost) {

        bestCost = cost;

        bestPosition = { x, y };

      }
    }
  }

  return bestPosition;
}

// Add one building to a base.
function addBuilding(
  base: Base,
  occupied: Uint8Array,
  instance: BuildingInstance,
  position: Position
): void {

  const definition = instance.definition;

  const width = definition.width!;
  const height = definition.height!;

  markOccupied(
    occupied,
    position.x,
    position.y,
    width,
    height
  );

  base.buildings.push({

    id: `${definition.id}-${instance.ordinal}`,

    buildingId: definition.id,

    name: definition.name,

    category: definition.category,

    x: position.x,
    y: position.y,

    w: width,
    h: height,

  });
}

// Firespitters aim toward the weighted strategic core. Air Sweepers face
// outward toward the nearest attacker approach side so their gust pushes troops back.
// Zero degrees points north; headings increase clockwise.
function getDirectionalRotation(
  base: Base,
  building: PlacedBuilding,
  targets: PlacedBuilding[]
): BuildingRotation {
  let weightedX = 0;
  let weightedY = 0;
  let totalWeight = 0;

  for (const target of targets) {
    let weight = 1;
    if (base.type === "loot") {
      weight = target.category === "storage" ? 3 :
        target.buildingId === "town_hall" ? 1.5 : 1;
    } else if (base.type === "war") {
      weight = target.buildingId === "town_hall" ? 3 :
        target.buildingId === "clan_castle" ? 1.5 : 0.5;
    } else {
      weight = target.buildingId === "town_hall" ? 2 :
        target.buildingId === "clan_castle" ? 1 : 1.5;
    }

    weightedX += (target.x + target.w / 2) * weight;
    weightedY += (target.y + target.h / 2) * weight;
    totalWeight += weight;
  }

  if (totalWeight === 0) return 0;

  const targetX = weightedX / totalWeight;
  const targetY = weightedY / totalWeight;
  const sourceX = building.x + building.w / 2;
  const sourceY = building.y + building.h / 2;
  const pointsOutward = building.buildingId === "air_sweeper";
  const dx = pointsOutward ? sourceX - targetX : targetX - sourceX;
  const dy = pointsOutward ? sourceY - targetY : targetY - sourceY;
  if (dx === 0 && dy === 0) return 0;

  const degrees = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
  const step = building.buildingId === "air_sweeper" ? 45 : 90;
  return (Math.round(degrees / step) * step % 360) as BuildingRotation;
}

function orientDirectionalDefenses(base: Base): void {
  const targets = base.buildings.filter((building) =>
    building.buildingId === "town_hall" ||
    building.buildingId === "clan_castle" ||
    building.category === "storage"
  );
  if (targets.length === 0) return;

  for (const building of base.buildings) {
    if (building.buildingId !== "air_sweeper" && building.buildingId !== "firespitter") {
      continue;
    }
    building.rotation = getDirectionalRotation(base, building, targets);
  }
}

// Place a building using its strategic radius.
function tryPlace(
  base: Base,
  occupied: Uint8Array,
  instance: BuildingInstance,
  random: RandomSource
): boolean {

  const position = findPosition(
    instance.definition,
    base.type,
    occupied,
    random
  );

  if (!position) return false;

  addBuilding(
    base,
    occupied,
    instance,
    position
  );

  return true;
}

const TRAP_ENTRY_POINTS: Position[] = [
  { x: CENTER, y: 0 },
  { x: CENTER, y: GRID_SIZE - 1 },
  { x: 0, y: CENTER },
  { x: GRID_SIZE - 1, y: CENTER },
];

function distanceBetween(a: Position, b: Position): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function distanceToSegment(point: Position, start: Position, end: Position): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distanceBetween(point, start);

  const projection = Math.max(0, Math.min(
    1,
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared
  ));
  return Math.hypot(
    point.x - (start.x + projection * dx),
    point.y - (start.y + projection * dy)
  );
}

function getTrapSector(position: Position): number {
  const angle = Math.atan2(position.y - CENTER, position.x - CENTER) + Math.PI;
  return Math.floor(angle / (Math.PI / 4)) % 8;
}

function getTrapAnchors(
  base: Base,
  strategy: BaseType,
  targetMode: BuildingTarget
): Array<{ building: PlacedBuilding; priority: number }> {
  const criticalBuildings = base.buildings.filter((building) =>
    building.buildingId === "town_hall" ||
    building.buildingId === "clan_castle" ||
    building.category === "storage"
  );

  const critical = criticalBuildings.map((building) => {
    let priority = 1;
    if (strategy === "loot") {
      priority = building.category === "storage" ? 0 : building.buildingId === "town_hall" ? 1.5 : 2;
    } else if (strategy === "war") {
      priority = building.buildingId === "town_hall" ? 0 : building.buildingId === "clan_castle" ? 0.75 : 1.75;
    } else {
      priority = building.buildingId === "town_hall" ? 0.75 : building.buildingId === "clan_castle" ? 1.25 : 1;
    }
    return { building, priority };
  });

  if (targetMode !== "air" && targetMode !== "both") return critical;

  const airDefenses = base.buildings
    .filter((building) => {
      if (building.category !== "defense") return false;
      const definition = BUILDINGS.find((item) => item.id === building.buildingId);
      return definition?.targets === "air" || definition?.targets === "both";
    })
    .sort((a, b) => {
      const priority = (building: PlacedBuilding) =>
        building.buildingId === "air_defense" ? 0 :
        building.buildingId === "air_sweeper" ? 1 :
        building.buildingId === "firespitter" ? 2 : 3;
      return priority(a) - priority(b) || a.y - b.y || a.x - b.x;
    })
    .slice(0, 5)
    .map((building) => ({ building, priority: 1.5 }));

  return [...critical, ...airDefenses];
}

function getTrapPositionCost(
  position: Position,
  width: number,
  height: number,
  anchors: Array<{ building: PlacedBuilding; priority: number }>,
  sectorCounts: number[],
  targetRadius: number,
  random: RandomSource
): number {
  const center = { x: position.x + width / 2, y: position.y + height / 2 };
  const nearestEntry = TRAP_ENTRY_POINTS.reduce((best, entry) =>
    distanceBetween(center, entry) < distanceBetween(center, best) ? entry : best
  );

  let bestAnchorCost = Infinity;
  for (const anchor of anchors) {
    const anchorCenter = {
      x: anchor.building.x + anchor.building.w / 2,
      y: anchor.building.y + anchor.building.h / 2,
    };
    const anchorDistance = distanceBetween(center, anchorCenter);
    const laneDistance = distanceToSegment(center, nearestEntry, anchorCenter);
    const cost = laneDistance * 1.7 +
      Math.abs(anchorDistance - 7) * 0.65 +
      anchor.priority;
    bestAnchorCost = Math.min(bestAnchorCost, cost);
  }

  const radius = distanceBetween(center, { x: CENTER, y: CENTER });
  const sectorPenalty = sectorCounts[getTrapSector(center)] * 2.25;
  return (Number.isFinite(bestAnchorCost) ? bestAnchorCost : 12) +
    Math.abs(radius - targetRadius) * 0.18 +
    sectorPenalty +
    random() * 0.7;
}

// Place traps near likely entry paths to the strategy's important buildings.
// This is a geometric heuristic, not a simulation of attacker behaviour.
function findTrapPosition(
  instance: BuildingInstance,
  base: Base,
  occupied: Uint8Array,
  sectorCounts: number[],
  random: RandomSource
): Position | null {
  const definition = instance.definition;
  const width = definition.width;
  const height = definition.height;
  if (width === null || height === null) return null;

  const anchors = getTrapAnchors(base, base.type, definition.targets);
  const targetRadius = base.type === "loot" ? 15 : base.type === "war" ? 16 : 15.5;
  let bestPosition: Position | null = null;
  let bestCost = Infinity;

  const consider = (x: number, y: number) => {
    if (!canOccupy(occupied, x, y, width, height)) return;
    const cost = getTrapPositionCost(
      { x, y }, width, height, anchors, sectorCounts, targetRadius, random
    );
    if (cost < bestCost) {
      bestCost = cost;
      bestPosition = { x, y };
    }
  };

  // Random sampling keeps candidate generation responsive. A complete scan
  // is the fallback when this sample cannot find a free footprint.
  for (let attempt = 0; attempt < 96; attempt++) {
    const x = Math.floor(random() * (GRID_SIZE - width + 1));
    const y = Math.floor(random() * (GRID_SIZE - height + 1));
    consider(x, y);
  }

  if (bestPosition) return bestPosition;

  for (let y = 0; y <= GRID_SIZE - height; y++) {
    for (let x = 0; x <= GRID_SIZE - width; x++) {
      consider(x, y);
    }
  }
  return bestPosition;
}

function tryPlaceTrap(
  base: Base,
  occupied: Uint8Array,
  instance: BuildingInstance,
  sectorCounts: number[],
  random: RandomSource
): boolean {
  const position = findTrapPosition(instance, base, occupied, sectorCounts, random);
  if (!position) return false;
  addBuilding(base, occupied, instance, position);
  const center = {
    x: position.x + instance.definition.width! / 2,
    y: position.y + instance.definition.height! / 2,
  };
  sectorCounts[getTrapSector(center)]++;
  return true;
}

// Create square wall ring coordinates.
function createSquareRing(radius: number): Position[] {

  const min = Math.max(
    0,
    Math.floor(CENTER - radius)
  );

  const max = Math.min(
    GRID_SIZE - 1,
    Math.ceil(CENTER + radius)
  );

  const positions: Position[] = [];

  for (let x = min; x <= max; x++) {

    positions.push({ x, y: min });
    positions.push({ x, y: max });

  }

  for (let y = min + 1; y < max; y++) {

    positions.push({ x: min, y });
    positions.push({ x: max, y });

  }

  return positions;
}

// Build closed, nested wall compartments before placing buildings.
// Each strategy uses different compartment radii so the generated layouts
// do not share the same wall skeleton.
function getWallRadii(type: BaseType): number[] {
  if (type === "loot") return [8, 13, 18, 21];
  if (type === "war") return [6, 11, 16, 21];
  return [7, 12, 17, 21];
}

function rotateRing(positions: Position[], random: RandomSource): Position[] {
  if (positions.length < 2) return positions;
  const start = Math.floor(random() * positions.length);
  return [...positions.slice(start), ...positions.slice(0, start)];
}

// Return radial wall connectors between the first two closed rings.
// The three groups add increasingly fine divisions around the central core.
function createCompartmentDividerGroups(
  innerRadius: number,
  outerRadius: number
): Position[][][] {
  const innerMin = Math.floor(CENTER - innerRadius);
  const innerMax = Math.ceil(CENTER + innerRadius);
  const outerMin = Math.floor(CENTER - outerRadius);
  const outerMax = Math.ceil(CENTER + outerRadius);

  const makeGroup = (offsets: [number, number, number, number]): Position[][] => {
    const [north, east, south, west] = offsets;
    const paths: Position[][] = [[], [], [], []];

    for (let y = outerMin + 1; y < innerMin; y++) {
      paths[0].push({ x: CENTER + north, y });
    }
    for (let x = innerMax + 1; x < outerMax; x++) {
      paths[1].push({ x, y: CENTER + east });
    }
    for (let y = innerMax + 1; y < outerMax; y++) {
      paths[2].push({ x: CENTER + south, y });
    }
    for (let x = outerMin + 1; x < innerMin; x++) {
      paths[3].push({ x, y: CENTER + west });
    }

    return paths;
  };

  return [
    makeGroup([0, 0, 0, 0]),
    makeGroup([-2, 2, 2, -2]),
    makeGroup([2, -2, -2, 2]),
  ];
}

function getCompartmentGroupCount(type: BaseType): number {
  if (type === "loot") return 1;
  if (type === "balanced") return 2;
  return 3;
}

// Place wall pieces as closed rings, then add complete divider groups before
// spending the remaining wall budget on the outer perimeter.
function placeWalls(
  base: Base,
  occupied: Uint8Array,
  wallInstances: BuildingInstance[],
  random: RandomSource
): number {
  if (wallInstances.length === 0) return 0;

  let placedCount = 0;
  const radii = getWallRadii(base.type);

  for (let ringIndex = 0; ringIndex < radii.length; ringIndex++) {
    const radius = radii[ringIndex];
    const ring = rotateRing(createSquareRing(radius), random);

    for (const position of ring) {
      if (placedCount >= wallInstances.length) break;
      if (!canOccupy(occupied, position.x, position.y, 1, 1)) continue;

      addBuilding(base, occupied, wallInstances[placedCount], position);
      placedCount++;
    }

    // Connect the inner and second ring to split the defensive annulus into
    // compartments. Keep a small wall reserve for the next outer perimeter.
    if (ringIndex === 1 && radii.length > 2) {
      const groups = createCompartmentDividerGroups(radii[0], radii[1]);
      const reserveForOuterRing = Math.min(40, createSquareRing(radii[2]).length);

      for (const group of groups.slice(0, getCompartmentGroupCount(base.type))) {
        const positions = group.flat();
        if (positions.length === 0) continue;

        if (wallInstances.length - placedCount - positions.length < reserveForOuterRing) {
          break;
        }

        if (positions.some((position) =>
          !canOccupy(occupied, position.x, position.y, 1, 1)
        )) {
          continue;
        }

        for (const position of positions) {
          addBuilding(base, occupied, wallInstances[placedCount], position);
          placedCount++;
        }
      }
    }

    if (placedCount >= wallInstances.length) break;
  }

  return wallInstances.length - placedCount;
}

// Give important buildings priority over fillers.
function getCorePriority(
  definition: BuildingDef,
  type: BaseType
): number {

  if (definition.id === "town_hall") return 0;

  if (
    type === "loot" &&
    definition.category === "storage"
  ) return 1;

  if (definition.id === "clan_castle") return 2;

  if (definition.category === "defense") return 3;

  if (definition.category === "storage") return 4;

  return 5;
}

// Build one randomized candidate.
function buildCandidate(
  th: TownHallLevel,
  type: BaseType,
  random: RandomSource
): GeneratedBase {

  const townHallDefender = normalizeTownHallDefender(th, undefined);
  const base: Base = {
    th,
    type,
    grid: GRID_SIZE,
    buildings: [],
    ...(townHallDefender ? { townHallDefender } : {}),
  };

  const occupied = new Uint8Array(
    GRID_SIZE * GRID_SIZE
  );

  const data = createInstances(th);

  const instances = shuffle(data.instances, random);

  const core = instances
    .filter((item) =>
      item.definition.id === "town_hall" ||
      item.definition.id === "clan_castle" ||
      item.definition.category === "storage" ||
      item.definition.category === "defense"
    )
    .sort(
      (a, b) =>
        getCorePriority(a.definition, type) -
        getCorePriority(b.definition, type)
    );

  const walls = instances.filter(
    (item) => item.definition.category === "wall"
  );

  const traps = shuffle(
    instances.filter((item) => item.definition.category === "trap"),
    random
  );

  const remaining = shuffle(
    instances.filter(
      (item) =>
        item.definition.id !== "town_hall" &&
        item.definition.id !== "clan_castle" &&
        item.definition.category !== "storage" &&
        item.definition.category !== "defense" &&
        item.definition.category !== "wall" &&
        item.definition.category !== "trap"
    ),
    random
  ).sort((a, b) =>
    (b.definition.width! * b.definition.height!) -
    (a.definition.width! * a.definition.height!)
  );

  let unplacedCount = data.skippedDimensions.reduce(
    (total, item) => total + item.count,
    0
  );

  // Phase 1: Establish the strategy-specific wall compartments.
  // Placing walls first reserves continuous defensive boundaries.
  unplacedCount += placeWalls(
    base,
    occupied,
    walls,
    random
  );

  // Phase 2: Place the Town Hall, Clan Castle, storages and defenses
  // in the free compartments using their strategy-specific target radii.
  for (const instance of core) {
    if (!tryPlace(base, occupied, instance, random)) {
      unplacedCount++;
    }
  }

  // Phase 3: Place larger resource, army and utility buildings before 1x1 traps
  // so small placements do not fragment the remaining grid.
  for (const instance of remaining) {
    if (!tryPlace(base, occupied, instance, random)) {
      unplacedCount++;
    }
  }

  // Phase 4: Place traps along different approach sectors around priority targets.
  const trapSectorCounts = Array.from({ length: 8 }, () => 0);
  for (const instance of traps) {
    if (!tryPlaceTrap(base, occupied, instance, trapSectorCounts, random)) {
      unplacedCount++;
    }
  }

  // All strategic targets now exist, so aim directional defenses using the final layout.
  orientDirectionalDefenses(base);

  const warnings: string[] = [];

  if (data.skippedDimensions.length > 0) {

    const names = data.skippedDimensions
      .map((item) => `${item.name} (${item.count})`)
      .join(", ");

    warnings.push(
      `Skipped buildings with unknown dimensions: ${names}.`
    );
  }

  if (unplacedCount > data.skippedDimensions.reduce(
    (total, item) => total + item.count,
    0
  )) {

    warnings.push(
      `${unplacedCount - data.skippedDimensions.reduce(
        (total, item) => total + item.count,
        0
      )} buildings could not be placed because of grid space or collisions.`
    );

  }

  const score = scoreBase(
    base,
    unplacedCount,
    data.totalRequested
  );

  return {
    ...base,
    score,
    warnings,
  };
}

// Generate one best result for each strategy.
export async function generateBases(
  th: TownHallLevel,
  candidatesPerStrategy = CANDIDATES_PER_STRATEGY,
  seed?: number
): Promise<GeneratedBase[]> {
  if (
    !Number.isInteger(candidatesPerStrategy) ||
    candidatesPerStrategy < 1 ||
    candidatesPerStrategy > CANDIDATES_PER_STRATEGY
  ) {
    throw new Error(`Candidate count must be a whole number between 1 and ${CANDIDATES_PER_STRATEGY}.`);
  }

  if (seed !== undefined && !Number.isSafeInteger(seed)) {
    throw new Error("Seed must be a safe whole number.");
  }

  const results: GeneratedBase[] = [];

  for (let strategyIndex = 0; strategyIndex < STRATEGIES.length; strategyIndex++) {
    const strategy = STRATEGIES[strategyIndex];
    // Separate streams keep each strategy reproducible even if another
    // strategy's implementation later consumes a different number of values.
    const strategySeed = seed === undefined
      ? undefined
      : ((seed >>> 0) + strategyIndex) >>> 0;
    const random = createRandomSource(strategySeed);

    let bestBase: GeneratedBase | null = null;

    for (
      let candidate = 0;
      candidate < candidatesPerStrategy;
      candidate++
    ) {

      const current = buildCandidate(
        th,
        strategy,
        random
      );

      if (
        bestBase === null ||
        current.score > bestBase.score
      ) {
        bestBase = current;
      }

      // Let the browser update the loading indicator.
      if (candidate % 5 === 4) {

        await new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        });

      }
    }

    if (bestBase === null) {
      throw new Error(
        `Could not generate a ${strategy} base.`
      );
    }

    results.push(bestBase);
  }

  const validationIssues = validateGeneratedBases(results, th);
  if (validationIssues.length > 0) {
    throw new Error(
      `Generated layouts failed validation: ${validationIssues.slice(0, 8).join(" ")}`
    );
  }

  return results;
}
