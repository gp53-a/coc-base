const test = require("node:test");
const assert = require("node:assert/strict");

const rawDataset = require("../data/buildings.json");
const { generateBases } = require("../.test-dist/lib/generator.js");
const { validateGeneratedBases } = require("../.test-dist/lib/validation.js");
const {
  getBuildingCompleteness,
  calculateAttackPathPressure,
} = require("../.test-dist/lib/scoring.js");

const TOWN_HALL_LEVELS = [
  "TH7", "TH8", "TH9", "TH10", "TH11", "TH12", "TH13",
  "TH14", "TH15", "TH16", "TH17", "TH18", "TH19",
];
const EXPECTED_STRATEGIES = ["balanced", "loot", "war"];

test("Home Village building catalog has unique, structurally valid records", () => {
  assert.equal(rawDataset.metadata.village, "Home Village");
  assert.deepEqual(rawDataset.metadata.town_hall_range, TOWN_HALL_LEVELS);

  const ids = rawDataset.buildings.map((building) => building.id);
  assert.equal(new Set(ids).size, ids.length, "Building IDs must be unique");

  for (const building of rawDataset.buildings) {
    assert.ok(building.name, `Missing display name for ${building.id}`);
    assert.ok(building.sources.length > 0, `${building.name} needs at least one source`);
    assert.ok(
      (building.width === null && building.height === null) ||
      (Number.isInteger(building.width) && building.width > 0 &&
       Number.isInteger(building.height) && building.height > 0),
      `${building.name} must have two valid footprint dimensions or two null dimensions`
    );

    test("attack-path pressure counts the minimum wall breaches from the outer edge", () => {
  const walls = [];
  const addRing = (minimum, maximum, prefix) => {
    for (let x = minimum; x <= maximum; x++) {
      walls.push(
        { id: `${prefix}-top-${x}`, buildingId: "wall", name: "Wall", category: "wall", x, y: minimum, w: 1, h: 1 },
        { id: `${prefix}-bottom-${x}`, buildingId: "wall", name: "Wall", category: "wall", x, y: maximum, w: 1, h: 1 }
      );
    }
    for (let y = minimum + 1; y < maximum; y++) {
      walls.push(
        { id: `${prefix}-left-${y}`, buildingId: "wall", name: "Wall", category: "wall", x: minimum, y, w: 1, h: 1 },
        { id: `${prefix}-right-${y}`, buildingId: "wall", name: "Wall", category: "wall", x: maximum, y, w: 1, h: 1 }
      );
    }
  };
  addRing(1, 7, "outer");
  addRing(2, 6, "inner");

  const storage = {
    id: "storage-0",
    buildingId: "gold_storage",
    name: "Gold Storage",
    category: "storage",
    x: 4,
    y: 4,
    w: 1,
    h: 1,
  };
  const base = {
    th: "TH7",
    type: "loot",
    grid: 9,
    buildings: [...walls, storage],
  };

  const protectedPressure = calculateAttackPathPressure(base, [storage]);
  const openPressure = calculateAttackPathPressure(
    { ...base, buildings: [storage] },
    [storage]
  );

  assert.equal(protectedPressure, 0.5, "Two closed wall rings require two breaches");
  assert.equal(openPressure, 0, "An open layout has no wall breaches to make");
});

for (const townHall of TOWN_HALL_LEVELS) {
      assert.ok(
        Number.isInteger(building.count[townHall]) && building.count[townHall] >= 0,
        `${building.name} has an invalid count for ${townHall}`
      );
    }
  }
});

test("TH19 Guardian Shrine has its documented footprint", () => {
  const shrine = rawDataset.buildings.find((building) => building.id === "guardian_shrine");
  assert.ok(shrine, "Guardian Shrine must exist in the Home Village catalog");
  assert.equal(shrine.count.TH19, 1);
  assert.equal(shrine.width, 3);
  assert.equal(shrine.height, 3);
  assert.equal(shrine.category, "army");
});

test("generator rejects candidate counts outside the safe test/production range", async () => {
  await assert.rejects(generateBases("TH13", 0), /whole number between 1 and 200/);
  await assert.rejects(generateBases("TH13", 201), /whole number between 1 and 200/);
});

for (const townHall of TOWN_HALL_LEVELS) {
  test(`${townHall} produces three complete, valid and distinct strategies`, async () => {
    // Five candidates per strategy keeps CI quick while exercising the real
    // placement, scoring, and validation implementation for every Town Hall.
    const bases = await generateBases(townHall, 5);

    assert.equal(bases.length, 3);
    assert.deepEqual(
      bases.map((base) => base.type).sort(),
      EXPECTED_STRATEGIES
    );
    assert.ok(bases.every((base) => base.th === townHall));

    const validationIssues = validateGeneratedBases(bases, townHall);
    assert.deepEqual(validationIssues, []);

    const signatures = new Set();
    for (const base of bases) {
      const completeness = getBuildingCompleteness(base);
      assert.equal(
        completeness.missing,
        0,
        `${townHall} ${base.type} is missing ${completeness.missing} buildings`
      );
      assert.deepEqual(
        base.warnings,
        [],
        `${townHall} ${base.type} should not have generation warnings`
      );
      assert.ok(
        Number.isFinite(base.score) && base.score >= 0 && base.score <= 100,
        `${townHall} ${base.type} score must be between 0 and 100`
      );

      const placedTraps = base.buildings.filter((building) => building.category === "trap");
      assert.ok(placedTraps.length > 0, `${townHall} ${base.type} should place its traps`);
      const trapSectors = new Set(placedTraps.map((trap) => {
        const centerX = trap.x + trap.w / 2;
        const centerY = trap.y + trap.h / 2;
        const angle = Math.atan2(centerY - 22, centerX - 22) + Math.PI;
        return Math.floor(angle / (Math.PI / 4)) % 8;
      }));
      assert.ok(
        trapSectors.size >= 4,
        `${townHall} ${base.type} should distribute traps across at least four approach sectors`
      );

      const wallCoordinates = new Set(
        base.buildings
          .filter((building) => building.category === "wall")
          .map((wall) => `${wall.x},${wall.y}`)
      );
      const radii = base.type === "loot"
        ? [8, 13]
        : base.type === "war"
          ? [6, 11]
          : [7, 12];
      const innerTop = Math.floor(22 - radii[0]);
      const outerTop = Math.floor(22 - radii[1]);

      if (townHall !== "TH7") {
        for (let y = outerTop + 1; y < innerTop; y++) {
          assert.ok(
            wallCoordinates.has(`22,${y}`),
            `${townHall} ${base.type} should have a continuous north compartment divider at y=${y}`
          );
        }
      }

      if (Number(townHall.slice(2)) >= 9 && base.type !== "loot") {
        assert.ok(
          wallCoordinates.has(`20,${outerTop + 1}`),
          `${townHall} ${base.type} should include its second divider group`
        );
      }

      if (Number(townHall.slice(2)) >= 10 && base.type === "war") {
        assert.ok(
          wallCoordinates.has(`24,${outerTop + 1}`),
          `${townHall} War should include its third divider group`
        );
      }

      const signature = base.buildings
        .map((building) => `${building.buildingId}:${building.x}:${building.y}`)
        .sort()
        .join("|");
      signatures.add(signature);
    }

    assert.equal(signatures.size, 3, "Each strategy must have a distinct building layout");
  });
}
