
import rawBuildingData from "../data/buildings.json";

import type {
  Base,
  BuildingDef,
  BuildingsDataset,
  PlacedBuilding,
} from "../types";

// Configuration for the scoring system.
// All weights add up to 1 for each strategy.

const SCORE_WEIGHTS = {
  loot: {
    storageProtection: 0.60,
    storageSpacing: 0.18,
    townHallProtection: 0.12,
    edgeSafety: 0.10,
  },

  war: {
    townHallDepth: 0.28,
    townHallProtection: 0.45,
    defenseSpread: 0.17,
    edgeSafety: 0.10,
  },

  balanced: {
    storageProtection: 0.30,
    townHallDepth: 0.20,
    townHallProtection: 0.30,
    storageSpacing: 0.10,
    edgeSafety: 0.10,
  },
};

const dataset = rawBuildingData as unknown as BuildingsDataset;

const buildingDefinitions = new Map<string, BuildingDef>(
  dataset.buildings.map((building) => [
    building.id,
    building,
  ])
);

interface Point {
  x: number;
  y: number;
}

// Get the center of a building.
function getCenter(building: PlacedBuilding): Point {
  return {
    x: building.x + building.w / 2,
    y: building.y + building.h / 2,
  };
}

// Calculate Euclidean distance.
function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Keep a value between 0 and 1.
function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

// Calculate average defensive coverage of important buildings.
function calculateCoverage(
  targets: PlacedBuilding[],
  defenses: PlacedBuilding[]
): number {

  if (targets.length === 0) return 0;

  let totalScore = 0;

  for (const target of targets) {
    const targetCenter = getCenter(target);

    let coveringDefenses = 0;

    for (const defense of defenses) {
      const definition = buildingDefinitions.get(
        defense.buildingId
      );

      if (
        !definition ||
        definition.range === null
      ) {
        continue;
      }

      const defenseCenter = getCenter(defense);

      if (
        distance(targetCenter, defenseCenter) <=
        definition.range
      ) {
        coveringDefenses++;
      }
    }

    totalScore += clamp(coveringDefenses / 4);
  }

  return totalScore / targets.length;
}

// Calculate average distance to the nearest other building.
function averageNearestDistance(
  buildings: PlacedBuilding[]
): number {

  if (buildings.length < 2) return 0;

  let totalDistance = 0;

  for (let i = 0; i < buildings.length; i++) {
    const current = getCenter(buildings[i]);

    let nearest = Infinity;

    for (let j = 0; j < buildings.length; j++) {
      if (i === j) continue;

      const other = getCenter(buildings[j]);

      nearest = Math.min(
        nearest,
        distance(current, other)
      );
    }

    totalDistance += nearest;
  }

  return totalDistance / buildings.length;
}

// Reward a suitable distance between buildings.
function spacingScore(
  actualDistance: number,
  idealDistance: number,
  tolerance: number
): number {

  return clamp(
    1 - Math.abs(actualDistance - idealDistance) / tolerance
  );
}

// Calculate how deeply the Town Hall is positioned.
function calculateTownHallDepth(base: Base): number {

  const townHall = base.buildings.find(
    (building) => building.buildingId === "town_hall"
  );

  if (!townHall) return 0;

  const left = townHall.x;
  const top = townHall.y;

  const right = base.grid - (townHall.x + townHall.w);
  const bottom = base.grid - (townHall.y + townHall.h);

  const nearestEdge = Math.min(
    left,
    top,
    right,
    bottom
  );

  return clamp(
    nearestEdge / (base.grid / 2 - 2)
  );
}

// Penalize defensive buildings placed directly on the edge.
function calculateEdgeSafety(
  base: Base,
  defenses: PlacedBuilding[]
): number {

  if (defenses.length === 0) return 0;

  const edgeBuildings = defenses.filter((building) => {

    return (
      building.x <= 1 ||
      building.y <= 1 ||
      building.x + building.w >= base.grid - 1 ||
      building.y + building.h >= base.grid - 1
    );

  }).length;

  return clamp(
    1 - edgeBuildings / defenses.length
  );
}

// Main scoring function.
// Returns a score between 0 and 100.
export function scoreBase(
  base: Base,
  missingBuildings = 0,
  totalBuildings = 0
): number {

  const defenses = base.buildings.filter(
    (building) => building.category === "defense"
  );

  const storages = base.buildings.filter(
    (building) => building.category === "storage"
  );

  const townHallProtection = calculateCoverage(
    base.buildings.filter(
      (building) => building.buildingId === "town_hall"
    ),
    defenses
  );

  const storageProtection = calculateCoverage(
    storages,
    defenses
  );

  const storageDistance = averageNearestDistance(storages);

  const storageSpacing = spacingScore(
    storageDistance,
    9,
    10
  );

  const defenseDistance = averageNearestDistance(defenses);

  const defenseSpread = spacingScore(
    defenseDistance,
    8,
    10
  );

  const townHallDepth = calculateTownHallDepth(base);

  const edgeSafety = calculateEdgeSafety(
    base,
    defenses
  );

  let score = 0;

  switch (base.type) {

    case "loot": {
      const weights = SCORE_WEIGHTS.loot;

      score =
        storageProtection * weights.storageProtection +
        storageSpacing * weights.storageSpacing +
        townHallProtection * weights.townHallProtection +
        edgeSafety * weights.edgeSafety;

      break;
    }

    case "war": {
      const weights = SCORE_WEIGHTS.war;

      score =
        townHallDepth * weights.townHallDepth +
        townHallProtection * weights.townHallProtection +
        defenseSpread * weights.defenseSpread +
        edgeSafety * weights.edgeSafety;

      break;
    }

    case "balanced": {
      const weights = SCORE_WEIGHTS.balanced;

      score =
        storageProtection * weights.storageProtection +
        townHallDepth * weights.townHallDepth +
        townHallProtection * weights.townHallProtection +
        storageSpacing * weights.storageSpacing +
        edgeSafety * weights.edgeSafety;

      break;
    }
  }

  // Penalize missing buildings in an incomplete layout.
  const missingPenalty = totalBuildings > 0
    ? (missingBuildings / totalBuildings) * 50
    : 0;

  return Math.round(
    clamp(score) * 100 - missingPenalty
  );
}


// Counts expected Home Village buildings from the Town Hall dataset.
// This is reused after manual edits so the displayed score reflects missing buildings.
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

// Re-score an edited layout while retaining the same strategy weights and missing-building penalty.
export function scoreEditedBase(base: Base): number {
  const completeness = getBuildingCompleteness(base);
  return scoreBase(base, completeness.missing, completeness.expected);
}
