const test = require("node:test");
const assert = require("node:assert/strict");

const dataset = require("../data/buildings.json");
const {
  canPlace,
  moveBuilding,
  placeBuilding,
  removeBuilding,
} = require("../.test-dist/lib/grid.js");

const definitions = new Map(dataset.buildings.map((building) => [building.id, building]));
const getDefinition = (id) => {
  const definition = definitions.get(id);
  assert.ok(definition, `Missing fixture building definition: ${id}`);
  return definition;
};

function emptyBase() {
  return {
    th: "TH7",
    type: "loot",
    grid: 44,
    buildings: [],
  };
}

test("drag movement preserves the original layout and moves a building once", () => {
  const placed = placeBuilding(emptyBase(), getDefinition("gold_storage"), 5, 5);
  const originalPosition = placed.buildings[0];
  const moved = moveBuilding(placed, originalPosition.id, 12, 9);

  assert.deepEqual(
    { x: moved.buildings[0].x, y: moved.buildings[0].y },
    { x: 12, y: 9 }
  );
  assert.deepEqual(
    { x: placed.buildings[0].x, y: placed.buildings[0].y },
    { x: 5, y: 5 },
    "Move operations must not mutate the previous base snapshot"
  );
});

test("drag movement rejects overlaps and off-grid destinations", () => {
  let base = placeBuilding(emptyBase(), getDefinition("gold_storage"), 5, 5);
  base = placeBuilding(base, getDefinition("cannon"), 9, 5);
  const storage = base.buildings.find((building) => building.buildingId === "gold_storage");

  assert.ok(storage);
  assert.throws(
    () => moveBuilding(base, storage.id, 7, 5),
    /overlap Cannon/
  );
  assert.throws(
    () => moveBuilding(base, storage.id, 42, 5),
    /stay inside the 44 × 44 grid/
  );
});

test("wall paint can place and erase individual wall tiles", () => {
  const wall = getDefinition("wall");
  const painted = placeBuilding(emptyBase(), wall, 0, 0);

  assert.equal(painted.buildings.length, 1);
  assert.equal(painted.buildings[0].category, "wall");
  assert.equal(painted.buildings[0].x, 0);
  assert.equal(painted.buildings[0].y, 0);

  const erased = removeBuilding(painted, painted.buildings[0].id);
  assert.equal(erased.buildings.length, 0);
  assert.equal(painted.buildings.length, 1, "Erase must preserve the previous snapshot");
});

test("wall paint rejects occupied tiles and tiles outside the grid", () => {
  const storage = getDefinition("gold_storage");
  const wall = getDefinition("wall");
  const base = placeBuilding(emptyBase(), storage, 5, 5);

  assert.equal(canPlace(base, wall, 6, 6), false);
  assert.throws(() => placeBuilding(base, wall, 6, 6), /Cannot place Wall/);
  assert.equal(canPlace(base, wall, 44, 0), false);
  assert.throws(() => placeBuilding(base, wall, 44, 0), /Cannot place Wall/);
});
