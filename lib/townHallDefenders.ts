import type { TownHallDefender, TownHallLevel } from "../types";

export const TOWN_HALL_DEFENDER_OPTIONS: Array<{
  value: TownHallDefender;
  label: string;
  requirement: string;
}> = [
  { value: "original", label: "Original Town Hall", requirement: "No defending troops" },
  { value: "barbarian", label: "Barbarian Hall", requirement: "Available by default" },
  { value: "archer", label: "Archer Hall", requirement: "Requires level 15 Archers" },
  { value: "wizard", label: "Wizard Hall", requirement: "Requires level 15 Wizards" },
];

const VALID_DEFENDERS = new Set<TownHallDefender>(
  TOWN_HALL_DEFENDER_OPTIONS.map((option) => option.value)
);

/**
 * Normalize the defender choice for a Home Village layout.
 * TH19 defaults to Barbarian Hall, matching the in-game starting option.
 * Older saved/share layouts without this field remain valid.
 */
export function normalizeTownHallDefender(
  townHall: TownHallLevel,
  value: unknown
): TownHallDefender | undefined {
  if (townHall !== "TH19") {
    if (value !== undefined) {
      throw new Error("Town Hall defender modes are only available at TH19.");
    }
    return undefined;
  }

  const selected = value === undefined ? "barbarian" : value;
  if (typeof selected !== "string" || !VALID_DEFENDERS.has(selected as TownHallDefender)) {
    throw new Error("The layout contains an unsupported Town Hall defender mode.");
  }
  return selected as TownHallDefender;
}
