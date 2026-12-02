const test = require("node:test");
const assert = require("node:assert/strict");
const {
  encodeSharedStrategySet,
  decodeSharedStrategySet,
} = require("../.test-dist/lib/share.js");

function base(type, th = "TH13") {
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
      {
        id: `cannon-${type}`,
        buildingId: "cannon",
        name: "Cannon",
        category: "defense",
        x: 8,
        y: 9,
        w: 3,
        h: 3,
      },
      {
        id: `sweeper-${type}`,
        buildingId: "air_sweeper",
        name: "Air Sweeper",
        category: "defense",
        x: 12,
        y: 9,
        w: 2,
        h: 2,
        rotation: 135,
      },
    ],
    score: 70,
    warnings: [],
  };
}

test("share payload is URL-safe and round-trips all three strategy layouts", () => {
  const token = encodeSharedStrategySet(
    [base("loot"), base("war"), base("balanced")],
    "war"
  );
  assert.match(token, /^[A-Za-z0-9_-]+$/);
  const decoded = decodeSharedStrategySet(token);
  assert.equal(decoded.f, "clash-lab-share");
  assert.equal(decoded.v, 1);
  assert.equal(decoded.a, "war");
  assert.equal(decoded.l.length, 3);
  assert.deepEqual(decoded.l.map((layout) => layout[1]), ["loot", "war", "balanced"]);
  assert.deepEqual(decoded.l[0][3][1], ["cannon", 8, 9, 3, 3]);
  assert.deepEqual(decoded.l[0][3][2], ["air_sweeper", 12, 9, 2, 2, 135]);
  assert.equal(decoded.l[0][3][0].length, 5, "Legacy non-directional entries keep their five-field format");
  assert.equal(decoded.l[0][3][1].length, 5, "Non-directional buildings do not need a heading");
});

test("share payload rejects incomplete or duplicate strategy sets", () => {
  assert.throws(
    () => encodeSharedStrategySet([base("loot"), base("war")], "loot"),
    /all three strategies/
  );
  assert.throws(
    () => encodeSharedStrategySet([base("loot"), base("loot"), base("balanced")], "loot"),
    /all three strategies/
  );
});

test("share decoder rejects malformed and corrupted tokens", () => {
  assert.throws(() => decodeSharedStrategySet("not a token"), /invalid data/);
  assert.throws(() => decodeSharedStrategySet("bm90LWpzb24"), /invalid or corrupted data/);
});


test("share encoder refuses invalid headings on directional defenses", () => {
  const invalid = base("loot");
  invalid.buildings[2].rotation = 30;
  assert.throws(
    () => encodeSharedStrategySet([invalid, base("war"), base("balanced")], "loot"),
    /invalid facing direction/
  );
});


test("TH19 share links preserve a different Town Hall defender for each strategy", () => {
  const loot = base("loot", "TH19");
  const war = base("war", "TH19");
  const balanced = base("balanced", "TH19");
  loot.townHallDefender = "archer";
  war.townHallDefender = "wizard";
  balanced.townHallDefender = "original";

  const token = encodeSharedStrategySet([loot, war, balanced], "war");
  const decoded = decodeSharedStrategySet(token);

  assert.deepEqual(
    decoded.l.map((layout) => layout[4]),
    ["archer", "wizard", "original"]
  );
});

test("TH19 share links default old layouts without a defender choice to Barbarian Hall", () => {
  const token = encodeSharedStrategySet(
    [base("loot", "TH19"), base("war", "TH19"), base("balanced", "TH19")],
    "loot"
  );
  const decoded = decodeSharedStrategySet(token);
  assert.deepEqual(decoded.l.map((layout) => layout[4]), ["barbarian", "barbarian", "barbarian"]);
});

test("non-TH19 layouts cannot export a Town Hall defender mode", () => {
  const invalid = base("loot", "TH13");
  invalid.townHallDefender = "wizard";
  assert.throws(
    () => encodeSharedStrategySet([invalid, base("war"), base("balanced")], "loot"),
    /only available at TH19/
  );
});
