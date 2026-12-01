import rawBuildingData from "../data/buildings.json";

import type {
  Base,
  BuildingDef,
  BuildingsDataset,
  PlacedBuilding,
} from "../types";

// Strategy weights emphasize the different objectives.
// Every strategy's weights sum to 1.
const SCORE_WEIGHTS = {
  loot: {
    storageGroundIsolation: 0.24,
    storageGroundCoverage: 0.17,
    storageAirCoverage: 0.22,
    trapPositioning: 0.06,
    wallContinuity: 0.08,
    storageSpacing: 0.08,
    townHallGroundIsolation: 0.08,
    townHallAirCoverage: 0.05,
    edgeSafety: 0.02,
  },
  war: {
    townHallGroundIsolation: 0.26,
    townHallGroundCoverage: 0.18,
    townHallAirCoverage: 0.22,
    trapPositioning: 0.06,
    defenseSpread: 0.10,
    wallContinuity: 0.06,
    townHallDepth: 0.08,
    edgeSafety: 0.04,
  },
  balanced: {
    storageGroundIsolation: 0.18,
    storageGroundCoverage: 0.12,
    storageAirCoverage: 0.17,
    townHallGroundIsolation: 0.14,
    townHallGroundCoverage: 0.10,
    townHallAirCoverage: 0.12,
    trapPositioning: 0.06,
    storageSpacing: 0.04,
    townHallDepth: 0.04,
    wallContinuity: 0.02,
    edgeSafety: 0.01,
  },
};

const dataset = rawBuildingData as unknown as BuildingsDataset;

const buildingDefinitions = new Map<string, BuildingDef>(
  dataset.buildings.map((building) => [building.id, building])
);

type AttackMode = "ground" | "air";

interface Point {
  x: number;
  y: number;
}

interface DefenseProfile {
  range: number;
  targets: "ground" | "air" | "both";
}

function getCenter(building: PlacedBuilding): Point {
  return {
    x: building.x + building.w / 2,
    y: building.y + building.h / 2,
  };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

// Use only defenses with known, non-directional range profiles.
// Firespitter is deliberately excluded until building rotation is represented
// in the layout model. Spiky Tower is reactive, not a ranged attacker.
// Crafting Station has phase-dependent defenses and no fixed range in the dataset.
function getDefenseProfile(
  building: PlacedBuilding,
  base: Base
): DefenseProfile | null {
  if (building.buildingId === "firespitter") return null;

  // Town Hall weapons existed at TH12-TH16. The TH17 range is unverified,
  // while TH18-TH19 use different defensive mechanics.
  if (building.buildingId === "town_hall") {
    const level = Number(base.th.slice(2));
    if (level >= 12 && level <= 16) {
      return { range: 10, targets: "both" };
    }
    return null;
  }

  const definition = buildingDefinitions.get(building.buildingId);
  if (!definition || definition.range === null || definition.targets === "none") {
    return null;
  }

  return {
    range: definition.range,
    targets: definition.targets,
  };
}

function canTargetMode(
  profile: DefenseProfile,
  mode: AttackMode
): boolean {
  return profile.targets === "both" || profile.targets === mode;
}

// Average the share of important targets covered by at least four suitable
// defenses within their documented range. Ground and air coverage are separate.
function calculateCoverage(
  targets: PlacedBuilding[],
  defenses: PlacedBuilding[],
  base: Base,
  mode: AttackMode
): number {
  if (targets.length === 0) return 0;

  let totalScore = 0;

  for (const target of targets) {
    const targetCenter = getCenter(target);
    let coveringDefenses = 0;

    for (const defense of defenses) {
      if (defense.id === target.id) continue;

      const profile = getDefenseProfile(defense, base);
      if (!profile || !canTargetMode(profile, mode)) continue;

      if (distance(targetCenter, getCenter(defense)) <= profile.range) {
        coveringDefenses++;
      }
    }

    totalScore += clamp(coveringDefenses / 4);
  }

  return totalScore / targets.length;
}

// Mark all building footprints, including walls, as blocked cells and flood
// fill from the outside edge. A protected target has no reachable walkable
// tile directly beside its footprint. This is a ground-path heuristic, not a
// simulation of Wall Breakers, Jump Spells, Root Riders or troop AI.
function getGroundReachability(base: Base): Uint8Array {
  const size = base.grid;
  const cellCount = size * size;
  const blocked = new Uint8Array(cellCount);
  const reachable = new Uint8Array(cellCount);

  for (const building of base.buildings) {
    for (let y = building.y; y < building.y + building.h; y++) {
      for (let x = building.x; x < building.x + building.w; x++) {
        if (x >= 0 && y >= 0 && x < size && y < size) {
          blocked[y * size + x] = 1;
        }
      }
    }
  }

  const queue = new Int32Array(cellCount);
  let head = 0;
  let tail = 0;

  const enqueue = (x: number, y: number) => {
    const index = y * size + x;
    if (blocked[index] || reachable[index]) return;
    reachable[index] = 1;
    queue[tail++] = index;
  };

  for (let coordinate = 0; coordinate < size; coordinate++) {
    enqueue(coordinate, 0);
    enqueue(coordinate, size - 1);
    enqueue(0, coordinate);
    enqueue(size - 1, coordinate);
  }

  while (head < tail) {
    const index = queue[head++];
    const x = index % size;
    const y = Math.floor(index / size);

    if (x > 0) enqueue(x - 1, y);
    if (x < size - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < size - 1) enqueue(x, y + 1);
  }

  return reachable;
}

function hasReachableAdjacentTile(
  target: PlacedBuilding,
  reachable: Uint8Array,
  gridSize: number
): boolean {
  const isReachable = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < gridSize &&
    y < gridSize &&
    reachable[y * gridSize + x] === 1;

  for (let x = target.x; x < target.x + target.w; x++) {
    if (isReachable(x, target.y - 1)) return true;
    if (isReachable(x, target.y + target.h)) return true;
  }

  for (let y = target.y; y < target.y + target.h; y++) {
    if (isReachable(target.x - 1, y)) return true;
    if (isReachable(target.x + target.w, y)) return true;
  }

  return false;
}

function calculateGroundIsolation(
  targets: PlacedBuilding[],
  reachable: Uint8Array,
  gridSize: number
): number {
  if (targets.length === 0) return 0;

  const isolatedCount = targets.filter(
    (target) => !hasReachableAdjacentTile(target, reachable, gridSize)
  ).length;

  return isolatedCount / targets.length;
}

function averageNearestDistance(buildings: PlacedBuilding[]): number {
  if (buildings.length < 2) return 0;

  let totalDistance = 0;

  for (let i = 0; i < buildings.length; i++) {
    const current = getCenter(buildings[i]);
    let nearest = Infinity;

    for (let j = 0; j < buildings.length; j++) {
      if (i === j) continue;
      nearest = Math.min(nearest, distance(current, getCenter(buildings[j])));
    }

    totalDistance += nearest;
  }

  return totalDistance / buildings.length;
}

function spacingScore(
  actualDistance: number,
  idealDistance: number,
  tolerance: number
): number {
  return clamp(1 - Math.abs(actualDistance - idealDistance) / tolerance);
}

function calculateTownHallDepth(base: Base): number {
  const townHall = base.buildings.find(
    (building) => building.buildingId === "town_hall"
  );
  if (!townHall) return 0;

  const nearestEdge = Math.min(
    townHall.x,
    townHall.y,
    base.grid - (townHall.x + townHall.w),
    base.grid - (townHall.y + townHall.h)
  );

  return clamp(nearestEdge / (base.grid / 2 - 2));
}

function calculateEdgeSafety(
  base: Base,
  defenses: PlacedBuilding[]
): number {
  if (defenses.length === 0) return 0;

  const edgeBuildings = defenses.filter((building) =>
    building.x <= 1 ||
    building.y <= 1 ||
    building.x + building.w >= base.grid - 1 ||
    building.y + building.h >= base.grid - 1
  ).length;

  return clamp(1 - edgeBuildings / defenses.length);
}

// Reward wall pieces that form connected runs rather than isolated dots.
function calculateWallContinuity(base: Base): number {
  const walls = base.buildings.filter(
    (building) => building.category === "wall"
  );
  if (walls.length === 0) return 0;

  const occupied = new Set(
    walls.map((wall) => `${wall.x},${wall.y}`)
  );

  const connectedWalls = walls.filter((wall) =>
    occupied.has(`${wall.x - 1},${wall.y}`) ||
    occupied.has(`${wall.x + 1},${wall.y}`) ||
    occupied.has(`${wall.x},${wall.y - 1}`) ||
    occupied.has(`${wall.x},${wall.y + 1}`)
  ).length;

  return connectedWalls / walls.length;
}

function distanceToSegment(
  point: Point,
  start: Point,
  end: Point
): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distance(point, start);
  const projection = clamp(
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared
  );
  return distance(point, {
    x: start.x + projection * dx,
    y: start.y + projection * dy,
  });
}

// Reward traps that sit near a likely edge-to-target approach and avoid
// stacking every hidden trap in the same sector. This remains a layout heuristic.
function calculateTrapPositioning(base: Base): number {
  const traps = base.buildings.filter((building) => building.category === "trap");
  if (traps.length === 0) return 0;

  const criticalTargets = base.buildings.filter((building) =>
    building.buildingId === "town_hall" ||
    building.buildingId === "clan_castle" ||
    building.category === "storage"
  );
  const airDefenses = base.buildings.filter((building) => {
    if (building.category !== "defense") return false;
    const definition = buildingDefinitions.get(building.buildingId);
    return definition?.targets === "air" || definition?.targets === "both";
  });

  const entries: Point[] = [
    { x: base.grid / 2, y: 0 },
    { x: base.grid / 2, y: base.grid - 1 },
    { x: 0, y: base.grid / 2 },
    { x: base.grid - 1, y: base.grid / 2 },
  ];

  const sectorCounts = Array.from({ length: 8 }, () => 0);
  let anchorTotal = 0;
  let laneTotal = 0;

  for (const trap of traps) {
    const center = getCenter(trap);
    const angle = Math.atan2(center.y - base.grid / 2, center.x - base.grid / 2) + Math.PI;
    const sector = Math.floor(angle / (Math.PI / 4)) % 8;
    sectorCounts[sector]++;

    const definition = buildingDefinitions.get(trap.buildingId);
    const anchors = definition?.targets === "air"
      ? [...criticalTargets, ...airDefenses]
      : definition?.targets === "both"
        ? [...criticalTargets, ...airDefenses]
        : criticalTargets;

    if (anchors.length === 0) continue;

    let nearestAnchor = Infinity;
    let nearestLane = Infinity;
    for (const anchor of anchors) {
      const anchorCenter = getCenter(anchor);
      nearestAnchor = Math.min(nearestAnchor, distance(center, anchorCenter));
      for (const entry of entries) {
        nearestLane = Math.min(
          nearestLane,
          distanceToSegment(center, entry, anchorCenter)
        );
      }
    }

    anchorTotal += clamp(1 - Math.abs(nearestAnchor - 7) / 7);
    laneTotal += clamp(1 - nearestLane / 5);
  }

  const maximumUsefulSectors = Math.min(8, traps.length);
  const occupiedSectors = sectorCounts.filter((count) => count > 0).length;
  const coverage = occupiedSectors / maximumUsefulSectors;
  const probability = sectorCounts.map((count) => count / traps.length).filter((value) => value > 0);
  const entropy = probability.length <= 1
    ? 0
    : -probability.reduce((sum, value) => sum + value * Math.log(value), 0) /
      Math.log(maximumUsefulSectors);
  const sectorSpread = clamp((coverage + entropy) / 2);

  const anchorScore = anchorTotal / traps.length;
  const laneScore = laneTotal / traps.length;
  return clamp(anchorScore * 0.45 + laneScore * 0.35 + sectorSpread * 0.20);
}

function calculateDefenseSpread(defenses: PlacedBuilding[]): number {
  if (defenses.length < 2) return 0;

  const nearestDistance = averageNearestDistance(defenses);
  return spacingScore(nearestDistance, 8, 10);
}

// Main score is an explainable heuristic from 0 to 100, not a win probability.
// It considers ground access, suitable air/ground range coverage, wall runs,
// spacing, Town Hall depth and incomplete building sets.
export function scoreBase(
  base: Base,
  missingBuildings = 0,
  totalBuildings = 0
): number {
  const defenses = base.buildings.filter(
    (building) => building.category === "defense"
  );
  const townHalls = base.buildings.filter(
    (building) => building.buildingId === "town_hall"
  );
  const storages = base.buildings.filter(
    (building) => building.category === "storage"
  );

  const coverageDefenses = [...defenses, ...townHalls];
  const reachable = getGroundReachability(base);

  const storageGroundIsolation = calculateGroundIsolation(
    storages,
    reachable,
    base.grid
  );
  const townHallGroundIsolation = calculateGroundIsolation(
    townHalls,
    reachable,
    base.grid
  );

  const storageGroundCoverage = calculateCoverage(
    storages,
    coverageDefenses,
    base,
    "ground"
  );
  const storageAirCoverage = calculateCoverage(
    storages,
    coverageDefenses,
    base,
    "air"
  );
  const townHallGroundCoverage = calculateCoverage(
    townHalls,
    coverageDefenses,
    base,
    "ground"
  );
  const townHallAirCoverage = calculateCoverage(
    townHalls,
    coverageDefenses,
    base,
    "air"
  );

  const storageSpacing = spacingScore(
    averageNearestDistance(storages),
    9,
    10
  );
  const defenseSpread = calculateDefenseSpread(defenses);
  const townHallDepth = calculateTownHallDepth(base);
  const edgeSafety = calculateEdgeSafety(base, defenses);
  const wallContinuity = calculateWallContinuity(base);
  const trapPositioning = calculateTrapPositioning(base);

  let weightedScore = 0;

  switch (base.type) {
    case "loot": {
      const weights = SCORE_WEIGHTS.loot;
      weightedScore =
        storageGroundIsolation * weights.storageGroundIsolation +
        storageGroundCoverage * weights.storageGroundCoverage +
        storageAirCoverage * weights.storageAirCoverage +
        trapPositioning * weights.trapPositioning +
        wallContinuity * weights.wallContinuity +
        storageSpacing * weights.storageSpacing +
        townHallGroundIsolation * weights.townHallGroundIsolation +
        townHallAirCoverage * weights.townHallAirCoverage +
        edgeSafety * weights.edgeSafety;
      break;
    }
    case "war": {
      const weights = SCORE_WEIGHTS.war;
      weightedScore =
        townHallGroundIsolation * weights.townHallGroundIsolation +
        townHallGroundCoverage * weights.townHallGroundCoverage +
        townHallAirCoverage * weights.townHallAirCoverage +
        trapPositioning * weights.trapPositioning +
        defenseSpread * weights.defenseSpread +
        wallContinuity * weights.wallContinuity +
        townHallDepth * weights.townHallDepth +
        edgeSafety * weights.edgeSafety;
      break;
    }
    case "balanced": {
      const weights = SCORE_WEIGHTS.balanced;
      weightedScore =
        storageGroundIsolation * weights.storageGroundIsolation +
        storageGroundCoverage * weights.storageGroundCoverage +
        storageAirCoverage * weights.storageAirCoverage +
        townHallGroundIsolation * weights.townHallGroundIsolation +
        townHallGroundCoverage * weights.townHallGroundCoverage +
        townHallAirCoverage * weights.townHallAirCoverage +
        trapPositioning * weights.trapPositioning +
        storageSpacing * weights.storageSpacing +
        townHallDepth * weights.townHallDepth +
        wallContinuity * weights.wallContinuity +
        edgeSafety * weights.edgeSafety;
      break;
    }
  }

  const missingPenalty = totalBuildings > 0
    ? (missingBuildings / totalBuildings) * 50
    : 0;

  return Math.max(0, Math.min(100, Math.round(weightedScore * 100 - missingPenalty)));
}

// Counts expected Home Village buildings from the Town Hall dataset.
export function getBuildingCompleteness(base: Base): {
  expected: number;
  placed: number;
  missing: number;
} {
  const expected = dataset.buildings.reduce(
    (total, building) => total + (building.count[base.th] ?? 0),
    0
  );
  const placed = base.buildings.length;

  return {
    expected,
    placed,
    missing: Math.max(0, expected - placed),
  };
}

// Re-score an edited layout using the same strategy weights and completeness penalty.
export function scoreEditedBase(base: Base): number {
  const completeness = getBuildingCompleteness(base);
  return scoreBase(base, completeness.missing, completeness.expected);
}
