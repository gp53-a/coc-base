const test = require("node:test");
const assert = require("node:assert/strict");
const {
  TOWN_HALL_DEFENDER_OPTIONS,
  normalizeTownHallDefender,
} = require("../.test-dist/lib/townHallDefenders.js");

test("TH19 defaults to Barbarian Hall and accepts every documented defender option", () => {
  assert.equal(normalizeTownHallDefender("TH19", undefined), "barbarian");
  assert.deepEqual(
    ["original", "barbarian", "archer", "wizard"].map((value) =>
      normalizeTownHallDefender("TH19", value)
    ),
    ["original", "barbarian", "archer", "wizard"]
  );
  assert.equal(TOWN_HALL_DEFENDER_OPTIONS.length, 4);
});

test("Archer Hall and Wizard Hall disclose their level 15 unlock requirements", () => {
  assert.match(
    TOWN_HALL_DEFENDER_OPTIONS.find((option) => option.value === "archer").requirement,
    /level 15 Archers/
  );
  assert.match(
    TOWN_HALL_DEFENDER_OPTIONS.find((option) => option.value === "wizard").requirement,
    /level 15 Wizards/
  );
});

test("Town Hall defender modes are rejected for Town Halls below TH19", () => {
  for (const townHall of ["TH7", "TH13", "TH17", "TH18"]) {
    assert.equal(normalizeTownHallDefender(townHall, undefined), undefined);
    assert.throws(
      () => normalizeTownHallDefender(townHall, "barbarian"),
      /only available at TH19/
    );
  }
});

test("unsupported or malformed TH19 defender modes are rejected", () => {
  for (const value of ["dragon", "", null, 1, {}]) {
    assert.throws(
      () => normalizeTownHallDefender("TH19", value),
      /unsupported Town Hall defender mode/
    );
  }
});
