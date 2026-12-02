const test = require("node:test");
const assert = require("node:assert/strict");

const rawDataset = require("../data/buildings.json");
const { generateBases } = require("../.test-dist/lib/generator.js");
const { validateBase, validateGeneratedBases } = require("../.test-dist/lib/validation.js");
const {
  getBuildingCompleteness,
  calculateAttackPathPressure,
  isWithinFiringArc,
  calculateAirSweeperSupport,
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



for (const townHall of TOWN_HALL_LEVELS) {
      assert.ok(
        Number.isInteger(building.count[townHall]) && building.count[townHall] >= 0,
        `${building.name} has an invalid count for ${townHall}`
      );
    }
  }
});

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

test("base validation rejects Town Hall defender modes outside TH19", () => {
  const townHall = {
    id: "town-hall",
    buildingId: "town_hall",
    name: "Town Hall",
    category: "other",
    x: 20,
    y: 20,
    w: 4,
    h: 4,
  };
  const base = { th: "TH13", type: "loot", grid: 44, buildings: [townHall] };
  assert.deepEqual(validateBase(base), []);
  assert.ok(validateBase({ ...base, townHallDefender: "wizard" })
    .some((issue) => /only available at TH19/.test(issue)));
  assert.deepEqual(validateBase({ ...base, th: "TH19" }), []);
  assert.ok(validateBase({ ...base, th: "TH19", townHallDefender: "dragon" })
    .some((issue) => /unsupported Town Hall defender/.test(issue)));
});

test("base validation accepts supported headings and rejects invalid directional increments", () => {
  const townHall = {
    id: "town-hall",
    buildingId: "town_hall",
    name: "Town Hall",
    category: "other",
    x: 20,
    y: 20,
    w: 4,
    h: 4,
  };
  const sweeper = {
    id: "sweeper",
    buildingId: "air_sweeper",
    name: "Air Sweeper",
    category: "defense",
    x: 4,
    y: 4,
    w: 2,
    h: 2,
    rotation: 45,
  };
  const base = { th: "TH17", type: "war", grid: 44, buildings: [townHall, sweeper] };
  assert.deepEqual(validateBase(base), []);
  assert.ok(validateBase({
    ...base,
    buildings: [{ ...townHall }, { ...sweeper, rotation: 30 }],
  }).some((issue) => /invalid facing direction/.test(issue)));
  assert.ok(validateBase({
    ...base,
    buildings: [{ ...townHall }, { ...sweeper, buildingId: "cannon", rotation: 45 }],
  }).some((issue) => /invalid facing direction/.test(issue)));
});

test("Firespitter firing arcs use compass bearings and wrap across north", () => {
  const north = { x: 0, y: -10 };
  assert.equal(isWithinFiringArc({ x: 0, y: 0 }, north, 0, 150), true);
  assert.equal(isWithinFiringArc({ x: 0, y: 0 }, { x: 10, y: 0 }, 90, 150), true);
  assert.equal(isWithinFiringArc({ x: 0, y: 0 }, { x: 0, y: 10 }, 0, 150), false);
  assert.equal(isWithinFiringArc({ x: 0, y: 0 }, { x: 10, y: 0 }, 90, 60), true);
  assert.equal(isWithinFiringArc({ x: 0, y: 0 }, { x: -10, y: 0 }, 90, 60), false);
  assert.equal(isWithinFiringArc({ x: 0, y: 0 }, { x: 0, y: -10 }, 350, 40), true);
});

test("Air Sweeper support depends on facing direction and never counts as damage", () => {
  const target = {
    id: "storage-1",
    buildingId: "gold_storage",
    name: "Gold Storage",
    category: "storage",
    x: 10,
    y: 20,
    w: 1,
    h: 1,
  };
  const northFacingSweeper = {
    id: "sweeper-1",
    buildingId: "air_sweeper",
    name: "Air Sweeper",
    category: "defense",
    x: 10,
    y: 10,
    w: 2,
    h: 2,
    rotation: 0,
  };
  assert.equal(calculateAirSweeperSupport([target], [northFacingSweeper]), 1);
  assert.equal(
    calculateAirSweeperSupport([target], [{ ...northFacingSweeper, rotation: 180 }]),
    0
  );
  assert.equal(calculateAirSweeperSupport([], [northFacingSweeper]), 0);
});


test("TH17-TH19 merged-defense counts follow the fully merged catalog convention", () => {
  const byId = (id) => rawDataset.buildings.find((building) => building.id === id);
  const count = (id, townHall) => byId(id).count[townHall];

  // TH17 merge conversions.
  assert.equal(count("cannon", "TH17"), 0);
  assert.equal(count("ricochet_cannon", "TH17"), 3);
  assert.equal(count("archer_tower", "TH17"), 2);
  assert.equal(count("multi_archer_tower", "TH17"), 3);
  assert.equal(count("multi_gear_tower", "TH17"), 1);
  assert.equal(count("eagle_artillery", "TH17"), 0);

  // TH18 Wizard Tower conversions and new defensive structures.
  assert.equal(count("wizard_tower", "TH18"), 2);
  assert.equal(count("super_wizard_tower", "TH18"), 2);
  assert.equal(count("revenge_tower", "TH18"), 1);

  // TH19 Firecracker merges consume both remaining Archer Towers and Scattershots.
  assert.equal(count("archer_tower", "TH19"), 0);
  assert.equal(count("scattershot", "TH19"), 0);
  assert.equal(count("firecracker_tower", "TH19"), 2);
});

test("TH19 catalogue additions match the Clash of Titans release notes", () => {
  const byId = (id) => rawDataset.buildings.find((building) => building.id === id);
  assert.equal(byId("air_defense").count.TH19, 5);
  assert.equal(byId("spring_trap").count.TH19, 10);
  assert.equal(byId("wall").count.TH19, 350);
  assert.equal(byId("spiky_tower").count.TH19, 2);
  assert.equal(byId("firecracker_tower").count.TH19, 2);
  assert.equal(byId("guardian_shrine").count.TH19, 1);
  assert.equal(byId("guardian_shrine").width, 3);
  assert.equal(byId("guardian_shrine").height, 3);
  assert.equal(byId("squad_barracks").count.TH19, 1);
});

test("Squad Barracks is one 3x3 Home Village building from TH8 through TH19", () => {
  const barracks = rawDataset.buildings.find((building) => building.id === "squad_barracks");
  assert.ok(barracks);
  assert.equal(barracks.width, 3);
  assert.equal(barracks.height, 3);
  assert.equal(barracks.count.TH7, 0);
  for (const townHall of TOWN_HALL_LEVELS.slice(1)) {
    assert.equal(barracks.count[townHall], 1, `Expected one Squad Barracks at ${townHall}`);
  }
  assert.ok(
    barracks.sources.some((source) => source.includes("supercell.com")),
    "Squad Barracks must cite the official Clash of Titans release notes"
  );
});

test("Crafting Station documentation distinguishes target modes by selected defense", () => {
  const station = rawDataset.buildings.find((building) => building.id === "crafting_station");
  assert.ok(station);
  assert.equal(station.count.TH11, 1);
  assert.equal(station.count.TH19, 1);
  assert.equal(station.targets, "both", "targets represents the union of available phase modes");
  assert.ok(station.specialNotes.some((note) => /Cake-A-Pult targets ground only/.test(note)));
  assert.ok(station.specialNotes.some((note) => /union of possible target modes/.test(note)));
});

test("Firecracker Tower notes use the official impact and spark description", () => {
  const tower = rawDataset.buildings.find((building) => building.id === "firecracker_tower");
  assert.ok(tower.specialNotes.some((note) => /splash on impact and spray sparks behind the target/.test(note)));
  assert.ok(!tower.specialNotes.some((note) => /90-degree cone up to 5 tiles/.test(note)),
    "Do not treat unverified spark geometry as a documented game stat");
});

test("TH19 Guardian Shrine has its documented footprint", () => {
  const shrine = rawDataset.buildings.find((building) => building.id === "guardian_shrine");
  assert.ok(shrine, "Guardian Shrine must exist in the Home Village catalog");
  assert.equal(shrine.count.TH19, 1);
  assert.equal(shrine.width, 3);
  assert.equal(shrine.height, 3);
  assert.equal(shrine.category, "army");
});

test("generator rejects invalid candidate counts and deterministic seeds", async () => {
  await assert.rejects(generateBases("TH13", 0), /whole number between 1 and 200/);
  await assert.rejects(generateBases("TH13", 201), /whole number between 1 and 200/);
  await assert.rejects(generateBases("TH13", 1, Number.NaN), /safe whole number/);
  await assert.rejects(generateBases("TH13", 1, 1.5), /safe whole number/);
  await assert.rejects(generateBases("TH13", 1, Number.POSITIVE_INFINITY), /safe whole number/);
});

test("seeded generation is reproducible and isolated across concurrent runs", async () => {
  const [first, repeat, differentSeed] = await Promise.all([
    generateBases("TH10", 3, 123456),
    generateBases("TH10", 3, 123456),
    generateBases("TH10", 3, 654321),
  ]);

  assert.deepEqual(first, repeat, "The same seed must produce identical layouts and scores");

  const signature = (base) => base.buildings
    .map((building) => [
      building.buildingId, building.x, building.y, building.rotation ?? "",
    ].join(":"))
    .sort()
    .join("|");
  assert.ok(
    first.some((base, index) => signature(base) !== signature(differentSeed[index])),
    "A different seed should explore a different set of placements"
  );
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

      if (townHall === "TH19") {
        assert.equal(base.townHallDefender, "barbarian", "TH19 generation should use the default Barbarian Hall");
      } else {
        assert.equal(base.townHallDefender, undefined, "Only TH19 layouts should store a Town Hall defender mode");
      }

      const placedSweepers = base.buildings.filter((building) => building.buildingId === "air_sweeper");
      for (const sweeper of placedSweepers) {
        assert.ok(
          Number.isInteger(sweeper.rotation) && sweeper.rotation >= 0 && sweeper.rotation < 360 && sweeper.rotation % 45 === 0,
          `${townHall} ${base.type} Air Sweeper must have a valid 45-degree facing direction`
        );
      }
      const placedFirespitters = base.buildings.filter((building) => building.buildingId === "firespitter");
      for (const firespitter of placedFirespitters) {
        assert.ok(
          Number.isInteger(firespitter.rotation) && firespitter.rotation >= 0 && firespitter.rotation < 360 && firespitter.rotation % 90 === 0,
          `${townHall} ${base.type} Firespitter must have a valid 90-degree facing direction`
        );
      }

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
