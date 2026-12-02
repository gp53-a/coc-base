const test = require("node:test");
const assert = require("node:assert/strict");

const {
  SAVED_LAYOUTS_STORAGE_KEY,
  parseSavedLayoutSets,
  serializeSavedLayoutSets,
} = require("../.test-dist/lib/savedLayouts.js");

function layout(type, th = "TH13") {
  return {
    type,
    th,
    grid: 44,
    buildings: [
      {
        id: `town-hall-${type}`,
        buildingId: "town_hall",
        name: "Town Hall",
        category: "other",
        x: 20,
        y: 20,
        w: 4,
        h: 4,
      },
    ],
    score: 50,
    warnings: [],
  };
}

function savedSet(overrides = {}) {
  return {
    id: "save-1",
    name: "My TH13 bases",
    townHall: "TH13",
    createdAt: "2026-12-02T10:00:00.000Z",
    updatedAt: "2026-12-02T10:05:00.000Z",
    favorite: false,
    layouts: [layout("loot"), layout("war"), layout("balanced")],
    ...overrides,
  };
}

const normalizeLayout = (value) => {
  assert.ok(value && typeof value === "object");
  return value;
};

test("saved layouts use a versioned browser-storage key and round-trip", () => {
  assert.equal(
    SAVED_LAYOUTS_STORAGE_KEY,
    "clash-lab.home-village.saved-layout-sets.v1"
  );

  const source = [savedSet()];
  const serialized = serializeSavedLayoutSets(source);
  const restored = parseSavedLayoutSets(serialized, normalizeLayout);

  assert.equal(restored.length, 1);
  assert.equal(restored[0].name, source[0].name);
  assert.equal(restored[0].townHall, "TH13");
  assert.deepEqual(
    restored[0].layouts.map((base) => base.type),
    ["loot", "war", "balanced"]
  );
});

test("saved layouts sort favourites first, then most recently updated", () => {
  const olderFavorite = savedSet({
    id: "favorite-old",
    name: "Favourite",
    favorite: true,
    updatedAt: "2026-12-01T10:00:00.000Z",
  });
  const newerRegular = savedSet({
    id: "regular-new",
    name: "Recent",
    updatedAt: "2026-12-02T11:00:00.000Z",
  });
  const newestFavorite = savedSet({
    id: "favorite-new",
    name: "Favourite newest",
    favorite: true,
    updatedAt: "2026-12-02T12:00:00.000Z",
  });

  const restored = parseSavedLayoutSets(
    serializeSavedLayoutSets([newerRegular, olderFavorite, newestFavorite]),
    normalizeLayout
  );

  assert.deepEqual(
    restored.map((item) => item.id),
    ["favorite-new", "favorite-old", "regular-new"]
  );
});

test("saved layout collection rejects unsupported versions and malformed JSON", () => {
  assert.throws(
    () => parseSavedLayoutSets("{", normalizeLayout),
    /not valid JSON/
  );
  assert.throws(
    () => parseSavedLayoutSets(JSON.stringify({ version: 2, saved: [] }), normalizeLayout),
    /unsupported format/
  );
});

test("saved entries require all three unique strategy layouts at one Town Hall", () => {
  const duplicateStrategy = savedSet({
    layouts: [layout("loot"), layout("loot"), layout("balanced")],
  });
  assert.throws(
    () => parseSavedLayoutSets(serializeSavedLayoutSets([duplicateStrategy]), normalizeLayout),
    /one of each strategy/
  );

  const mixedTownHalls = savedSet({
    layouts: [layout("loot", "TH13"), layout("war", "TH12"), layout("balanced", "TH13")],
  });
  assert.throws(
    () => parseSavedLayoutSets(serializeSavedLayoutSets([mixedTownHalls]), normalizeLayout),
    /mixed Town Hall/
  );
});

test("saved entries reject duplicate save identifiers", () => {
  const records = [
    savedSet({ id: "duplicate" }),
    savedSet({ id: "duplicate", name: "Second saved copy" }),
  ];
  assert.throws(
    () => parseSavedLayoutSets(serializeSavedLayoutSets(records), normalizeLayout),
    /duplicate identifiers/
  );
});


test("saved TH19 strategy sets preserve separate Town Hall defender choices", () => {
  const layouts = [layout("loot", "TH19"), layout("war", "TH19"), layout("balanced", "TH19")];
  layouts[0].townHallDefender = "archer";
  layouts[1].townHallDefender = "wizard";
  layouts[2].townHallDefender = "original";
  const source = [savedSet({ townHall: "TH19", layouts })];
  const restored = parseSavedLayoutSets(serializeSavedLayoutSets(source), normalizeLayout);
  assert.deepEqual(
    restored[0].layouts.map((base) => base.townHallDefender),
    ["archer", "wizard", "original"]
  );
});
