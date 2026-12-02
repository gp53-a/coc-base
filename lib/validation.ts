import rawBuildingData from "../data/buildings.json";

import { normalizeTownHallDefender } from "./townHallDefenders";

import type {
  Base,
  BaseType,
  BuildingsDataset,
  GeneratedBase,
  TownHallLevel,
} from "../types";

const dataset = rawBuildingData as unknown as BuildingsDataset;
const buildingDefinitions = new Map(
  dataset.buildings.map((building) => [building.id, building])
);

const STRATEGIES: BaseType[] = ["loot", "war", "balanced"];

// Validate structural invariants independently of the generator's placement code.
// This is run on the final three winners, not every search candidate.
export function validateBase(base: Base): string[] {
  const issues: string[] = [];

  if (!Number.isInteger(base.grid) || base.grid <= 0) {
    issues.push("Grid size must be a positive whole number.");
    return issues;
  }

  try {
    normalizeTownHallDefender(base.th, base.townHallDefender);
  } catch (error) {
    issues.push(error instanceof Error ? error.message : "Town Hall defender mode is invalid.");
  }

  const townHallCount = base.buildings.filter(
    (building) => building.buildingId === "town_hall"
  ).length;

  if (townHallCount !== 1) {
    issues.push(`Expected exactly one Town Hall, found ${townHallCount}.`);
  }

  const seenIds = new Set<string>();
  const counts = new Map<string, number>();
  const validBuildings: Base["buildings"] = [];

  for (const building of base.buildings) {
    if (seenIds.has(building.id)) {
      issues.push(`Duplicate placed-building ID: ${building.id}.`);
    }
    seenIds.add(building.id);

    const definition = buildingDefinitions.get(building.buildingId);
    if (!definition) {
      issues.push(`Unknown building definition: ${building.buildingId}.`);
      continue;
    }

    counts.set(
      building.buildingId,
      (counts.get(building.buildingId) ?? 0) + 1
    );

    if (
      !Number.isInteger(building.x) ||
      !Number.isInteger(building.y) ||
      !Number.isInteger(building.w) ||
      !Number.isInteger(building.h) ||
      building.w <= 0 ||
      building.h <= 0
    ) {
      issues.push(`${building.name} has invalid coordinates or footprint.`);
      continue;
    }

    if (
      building.x < 0 ||
      building.y < 0 ||
      building.x + building.w > base.grid ||
      building.y + building.h > base.grid
    ) {
      issues.push(`${building.name} extends outside the grid.`);
    }

    if (
      building.w !== definition.width ||
      building.h !== definition.height
    ) {
      issues.push(`${building.name} does not match its dataset footprint.`);
    }

    if (building.rotation !== undefined) {
      const rotationStep = building.buildingId === "air_sweeper"
        ? 45
        : building.buildingId === "firespitter"
          ? 90
          : null;
      if (
        rotationStep === null ||
        !Number.isInteger(building.rotation) ||
        building.rotation < 0 ||
        building.rotation >= 360 ||
        building.rotation % rotationStep !== 0
      ) {
        issues.push(`${building.name} has an invalid facing direction.`);
      }
    }

    validBuildings.push(building);
  }

  for (const [buildingId, count] of counts) {
    const definition = buildingDefinitions.get(buildingId);
    if (!definition) continue;

    const maximum = definition.count[base.th] ?? 0;
    if (count > maximum) {
      issues.push(
        `${definition.name} count ${count} exceeds the ${base.th} maximum of ${maximum}.`
      );
    }
  }

  for (let i = 0; i < validBuildings.length; i++) {
    const a = validBuildings[i];

    for (let j = i + 1; j < validBuildings.length; j++) {
      const b = validBuildings[j];

      const overlaps =
        a.x < b.x + b.w &&
        a.x + a.w > b.x &&
        a.y < b.y + b.h &&
        a.y + a.h > b.y;

      if (overlaps) {
        issues.push(`${a.name} overlaps ${b.name}.`);
      }
    }
  }

  return [...new Set(issues)];
}

// The app contract is exactly one result for each Home Village strategy.
export function validateGeneratedBases(
  bases: GeneratedBase[],
  townHall: TownHallLevel
): string[] {
  const issues: string[] = [];

  if (bases.length !== STRATEGIES.length) {
    issues.push(`Expected 3 strategies, received ${bases.length}.`);
  }

  for (const strategy of STRATEGIES) {
    const matching = bases.filter((base) => base.type === strategy);
    if (matching.length !== 1) {
      issues.push(`Expected one ${strategy} result, received ${matching.length}.`);
    }
  }

  for (const base of bases) {
    if (base.th !== townHall) {
      issues.push(`${base.type} result has ${base.th}, expected ${townHall}.`);
    }

    issues.push(
      ...validateBase(base).map((issue) => `${base.type}: ${issue}`)
    );
  }

  return [...new Set(issues)];
}
