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
    storageGroundIsolation: 0.20,
    storageGroundCoverage: 0.15,
    storageAirCoverage: 0.15,
    storageAirSweeperSupport: 0.05,
    storageAttackPath: 0.10,
    trapPositioning: 0.06,
    wallContinuity: 0.07,
    storageSpacing: 0.07,
    townHallGroundIsolation: 0.08,
    townHallAirCoverage: 0.04,
    townHallAirSweeperSupport: 0.01,
    edgeSafety: 0.02,
  },
  war: {
    townHallGroundIsolation: 0.23,
    townHallGroundCoverage: 0.16,
    townHallAirCoverage: 0.15,
    townHallAirSweeperSupport: 0.05,
    townHallAttackPath: 0.10,
    trapPositioning: 0.06,
    defenseSpread: 0.09,
    wallContinuity: 0.04,
    townHallDepth: 0.08,
    edgeSafety: 0.04,
  },
  balanced: {
    storageGroundIsolation: 0.16,
    storageGroundCoverage: 0.11,
    storageAirCoverage: 0.12,
    storageAirSweeperSupport: 0.04,
    storageAttackPath: 0.05,
    townHallGroundIsolation: 0.12,
    townHallGroundCoverage: 0.09,
    townHallAirCoverage: 0.08,
    townHallAirSweeperSupport: 0.03,
    townHallAttackPath: 0.05,
    trapPositioning: 0.06,
    storageSpacing: 0.03,
    townHallDepth: 0.03,
    wallContinuity: 0.01,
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
  direction?: number;
  arcWidth?: number;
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

// Air Sweepers push air troops without dealing damage and are scored separately
// as directional support. Firespitters are damage defenses with a directional arc.
function getDefenseProfile(
  building: PlacedBuilding,
  base: Base
): DefenseProfile | null {
  if (building.buildingId === "air_sweeper") return null;

  if (building.buildingId === "firespitter") {
    return {
      range: 16,
      targets: "both",
      direction: building.rotation ?? 0,
      arcWidth: 150,
    };
  }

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

// Compass bearings: 0° north, increasing clockwise. The returned result is
// a geometric firing-arc check, not a simulation of troop movement or targeting.
export function isWithinFiringArc(
  origin: Point,
  target: Point,
  directionDegrees: number,
  arcWidthDegrees: number
): boolean {
  if (
    !Number.isFinite(directionDegrees) ||
    !Number.isFinite(arcWidthDegrees) ||
    arcWidthDegrees < 0
  ) return false;

  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  if (dx === 0 && dy === 0) return true;
  if (arcWidthDegrees >= 360) return true;

  const bearing = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
  const direction = ((directionDegrees % 360) + 360) % 360;
  const difference = Math.abs(bearing - direction);
  return Math.min(difference, 360 - difference) <= arcWidthDegrees / 2;
}

// Estimates whether an Air Sweeper is close enough to protect an important
// target and faces its nearest board edge, the likely direction of incoming
// air attackers. Its effect is pushback, not damage. The 90-degree envelope
// and nearest-edge approach are geometric approximations, not troop simulation.
export function calculateAirSweeperSupport(
  targets: PlacedBuilding[],
  defenses: PlacedBuilding[],
  gridSize = 44
): number {
  const sweepers = defenses.filter((building) => building.buildingId === "air_sweeper");
  if (targets.length === 0 || sweepers.length === 0) return 0;

  const nearestEdgePoint = (point: Point): Point => {
    const candidates = [
      { x: point.x, y: 0 },
      { x: point.x, y: gridSize - 1 },
      { x: 0, y: point.y },
      { x: gridSize - 1, y: point.y },
    ];
    return candidates.reduce((nearest, candidate) =>
      distance(point, candidate) < distance(point, nearest) ? candidate : nearest
    );
  };

  let coveredTargets = 0;
  for (const target of targets) {
    const targetCenter = getCenter(target);
    const covered = sweepers.some((sweeper) => {
      const center = getCenter(sweeper);
      const range = distance(targetCenter, center);
      const approachSide = nearestEdgePoint(center);
      return range >= 1 && range <= 15 &&
        isWithinFiringArc(center, approachSide, sweeper.rotation ?? 0, 90);
    });
    if (covered) coveredTargets++;
  }
  return coveredTargets / targets.length;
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

      const defenseCenter = getCenter(defense);
      if (distance(targetCenter, defenseCenter) > profile.range) continue;
      if (
        profile.direction !== undefined &&
        profile.arcWidth !== undefined &&
        !isWithinFiringArc(
          defenseCenter,
          targetCenter,
          profile.direction,
          profile.arcWidth
        )
      ) continue;
      coveringDefenses++;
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

// Treat wall cells as a one-step breach cost and open cells as free.
// This estimates the minimum number of wall pieces an attacker must cross
// to approach a target from any board edge. It deliberately ignores troop AI,
// wall-breaker/spell mechanics, building targeting and pathing around structures.
function calculateWallBreachDistances(base: Base): Int16Array {
  const size = base.grid;
  const cellCount = size * size;
  const wallMask = new Uint8Array(cellCount);

  for (const building of base.buildings) {
    if (building.category !== "wall") continue;
    for (let y = building.y; y < building.y + building.h; y++) {
      for (let x = building.x; x < building.x + building.w; x++) {
        if (x >= 0 && y >= 0 && x < size && y < size) {
          wallMask[y * size + x] = 1;
        }
      }
    }
  }

  const distances = new Int16Array(cellCount);
  distances.fill(0x7fff);

  // A dynamically growing deque supports 0-1 BFS without allocating a
  // separate queue for every possible breach count.
  let deque = new Int32Array(Math.max(64, cellCount * 2));
  let head = Math.floor(deque.length / 2);
  let tail = head;

  const ensureCapacity = () => {
    if (head > 0 && tail < deque.length) return;
    const activeCount = tail - head;
    const next = new Int32Array(deque.length * 2);
    const nextHead = Math.floor((next.length - activeCount) / 2);
    next.set(deque.subarray(head, tail), nextHead);
    deque = next;
    head = nextHead;
    tail = nextHead + activeCount;
  };

  const enqueue = (index: number, cost: number) => {
    if (cost >= distances[index]) return;
    distances[index] = cost;
    ensureCapacity();
    if (wallMask[index] === 0) {
      deque[--head] = index;
    } else {
      deque[tail++] = index;
    }
  };

  for (let coordinate = 0; coordinate < size; coordinate++) {
    enqueue(coordinate, wallMask[coordinate]);
    const bottom = (size - 1) * size + coordinate;
    enqueue(bottom, wallMask[bottom]);
    const left = coordinate * size;
    enqueue(left, wallMask[left]);
    const right = coordinate * size + size - 1;
    enqueue(right, wallMask[right]);
  }

  while (head < tail) {
    const index = deque[head++];
    const currentCost = distances[index];
    const x = index % size;
    const y = Math.floor(index / size);

    const relax = (nextIndex: number) => {
      const nextCost = currentCost + wallMask[nextIndex];
      if (nextCost < distances[nextIndex]) {
        enqueue(nextIndex, nextCost);
      }
    };

    if (x > 0) relax(index - 1);
    if (x < size - 1) relax(index + 1);
    if (y > 0) relax(index - size);
    if (y < size - 1) relax(index + size);
  }

  return distances;
}

function calculateTargetAttackPathPressure(
  targets: PlacedBuilding[],
  distances: Int16Array,
  gridSize: number
): number {
  if (targets.length === 0) return 0;

  let totalPressure = 0;
  const maximumUsefulBreaches = 4;

  for (const target of targets) {
    let minimumBreaches = Infinity;

    const consider = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return;
      minimumBreaches = Math.min(minimumBreaches, distances[y * gridSize + x]);
    };

    for (let x = target.x; x < target.x + target.w; x++) {
      consider(x, target.y - 1);
      consider(x, target.y + target.h);
    }
    for (let y = target.y; y < target.y + target.h; y++) {
      consider(target.x - 1, y);
      consider(target.x + target.w, y);
    }

    totalPressure += Number.isFinite(minimumBreaches)
      ? clamp(minimumBreaches / maximumUsefulBreaches)
      : 0;
  }

  return totalPressure / targets.length;
}

// Exported for focused tests and transparent score explanations.
export function calculateAttackPathPressure(
  base: Base,
  targets: PlacedBuilding[]
): number {
  return calculateTargetAttackPathPressure(
    targets,
    calculateWallBreachDistances(base),
    base.grid
  );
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

  const storageAirSweeperSupport = calculateAirSweeperSupport(storages, coverageDefenses, base.grid);
  const townHallAirSweeperSupport = calculateAirSweeperSupport(townHalls, coverageDefenses, base.grid);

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
  const breachDistances = calculateWallBreachDistances(base);
  const storageAttackPath = calculateTargetAttackPathPressure(
    storages,
    breachDistances,
    base.grid
  );
  const townHallAttackPath = calculateTargetAttackPathPressure(
    townHalls,
    breachDistances,
    base.grid
  );

  let weightedScore = 0;

  switch (base.type) {
    case "loot": {
      const weights = SCORE_WEIGHTS.loot;
      weightedScore =
        storageGroundIsolation * weights.storageGroundIsolation +
        storageGroundCoverage * weights.storageGroundCoverage +
        storageAirCoverage * weights.storageAirCoverage +
        storageAirSweeperSupport * weights.storageAirSweeperSupport +
        storageAttackPath * weights.storageAttackPath +
        trapPositioning * weights.trapPositioning +
        wallContinuity * weights.wallContinuity +
        storageSpacing * weights.storageSpacing +
        townHallGroundIsolation * weights.townHallGroundIsolation +
        townHallAirCoverage * weights.townHallAirCoverage +
        townHallAirSweeperSupport * weights.townHallAirSweeperSupport +
        edgeSafety * weights.edgeSafety;
      break;
    }
    case "war": {
      const weights = SCORE_WEIGHTS.war;
      weightedScore =
        townHallGroundIsolation * weights.townHallGroundIsolation +
        townHallGroundCoverage * weights.townHallGroundCoverage +
        townHallAirCoverage * weights.townHallAirCoverage +
        townHallAirSweeperSupport * weights.townHallAirSweeperSupport +
        townHallAttackPath * weights.townHallAttackPath +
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
        storageAirSweeperSupport * weights.storageAirSweeperSupport +
        storageAttackPath * weights.storageAttackPath +
        townHallGroundIsolation * weights.townHallGroundIsolation +
        townHallGroundCoverage * weights.townHallGroundCoverage +
        townHallAirCoverage * weights.townHallAirCoverage +
        townHallAirSweeperSupport * weights.townHallAirSweeperSupport +
        townHallAttackPath * weights.townHallAttackPath +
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
