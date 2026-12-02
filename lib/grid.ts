import type {
  Base,
  BuildingDef,
  PlacedBuilding,
} from "../types";

// Check whether a building can be placed
// at the requested grid coordinates.
export function canPlace(
  base: Base,
  building: BuildingDef,
  x: number,
  y: number
): boolean {

  const w = building.width;
  const h = building.height;

  // Reject unknown or invalid dimensions.
  if (
    w === null ||
    h === null ||
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w <= 0 ||
    h <= 0
  ) {
    return false;
  }

  // Coordinates must be valid integers.
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    y < 0
  ) {
    return false;
  }

  // Building must remain inside the grid.
  if (
    x + w > base.grid ||
    y + h > base.grid
  ) {
    return false;
  }

  // Check collision with existing buildings.
  for (const placed of base.buildings) {

    const overlaps =
      x < placed.x + placed.w &&
      x + w > placed.x &&
      y < placed.y + placed.h &&
      y + h > placed.y;

    if (overlaps) {
      return false;
    }
  }

  return true;
}

// Place a building on the base.
export function placeBuilding(
  base: Base,
  building: BuildingDef,
  x: number,
  y: number
): Base {

  // Check building availability at this TH.
  const availableCount = building.count[base.th];

  const existingCount = base.buildings.filter(
    (placed) => placed.buildingId === building.id
  ).length;

  if (
    existingCount >= availableCount
  ) {
    throw new Error(
      `Maximum available count reached for ${building.name}`
    );
  }

  // Validate the requested position.
  if (!canPlace(base, building, x, y)) {
    throw new Error(
      `Cannot place ${building.name} at (${x}, ${y})`
    );
  }

  const newBuilding: PlacedBuilding = {
    id: crypto.randomUUID(),
    buildingId: building.id,
    name: building.name,
    category: building.category,
    x,
    y,
    w: building.width!,
    h: building.height!,
    ...(building.id === "air_sweeper" || building.id === "firespitter" ? { rotation: 0 as const } : {}),
  };

  // Return a new base without mutating the original.
  return {
    ...base,
    buildings: [
      ...base.buildings,
      newBuilding,
    ],
  };
}

// Remove a placed building using its unique ID.
export function removeBuilding(
  base: Base,
  placedBuildingId: string
): Base {

  return {
    ...base,
    buildings: base.buildings.filter(
      (building) => building.id !== placedBuildingId
    ),
  };
}


// Move an existing building without allowing collisions or off-grid placement.
export function moveBuilding(
  base: Base,
  placedBuildingId: string,
  x: number,
  y: number
): Base {
  const target = base.buildings.find((building) => building.id === placedBuildingId);

  if (!target) {
    throw new Error("The selected building is no longer in this layout.");
  }

  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    throw new Error("Grid coordinates must be whole numbers.");
  }

  if (x < 0 || y < 0 || x + target.w > base.grid || y + target.h > base.grid) {
    throw new Error(`${target.name} must stay inside the ${base.grid} × ${base.grid} grid.`);
  }

  const collision = base.buildings.find((building) => {
    if (building.id === placedBuildingId) return false;
    return (
      x < building.x + building.w &&
      x + target.w > building.x &&
      y < building.y + building.h &&
      y + target.h > building.y
    );
  });

  if (collision) {
    throw new Error(`${target.name} would overlap ${collision.name}.`);
  }

  return {
    ...base,
    buildings: base.buildings.map((building) =>
      building.id === placedBuildingId ? { ...building, x, y } : building
    ),
  };
}


// Rotate an Air Sweeper or Firespitter by one supported in-game increment.
// Air Sweepers use 45-degree steps; Firespitters use 90-degree steps.
export function rotateDirectionalBuilding(
  base: Base,
  placedBuildingId: string,
  direction: -1 | 1
): Base {
  const target = base.buildings.find((building) => building.id === placedBuildingId);
  if (!target) {
    throw new Error("The selected building is no longer in this layout.");
  }

  const step = target.buildingId === "air_sweeper"
    ? 45
    : target.buildingId === "firespitter"
      ? 90
      : null;

  if (step === null) {
    throw new Error(`${target.name} does not have a rotatable facing direction.`);
  }

  const current = target.rotation ?? 0;
  if (!Number.isInteger(current) || current < 0 || current >= 360 || current % step !== 0) {
    throw new Error(`${target.name} has an invalid saved facing direction.`);
  }
  const rotation = (((current + direction * step) % 360 + 360) % 360) as
    | 0 | 45 | 90 | 135 | 180 | 225 | 270 | 315;

  return {
    ...base,
    buildings: base.buildings.map((building) =>
      building.id === placedBuildingId ? { ...building, rotation } : building
    ),
  };
}
