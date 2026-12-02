import type { GeneratedBase, TownHallLevel, BaseType } from "../types";

export const SAVED_LAYOUTS_STORAGE_KEY = "clash-lab.home-village.saved-layout-sets.v1";
const EXPECTED_STRATEGIES: BaseType[] = ["loot", "war", "balanced"];

export interface SavedLayoutSet {
  id: string;
  name: string;
  townHall: TownHallLevel;
  createdAt: string;
  updatedAt: string;
  favorite: boolean;
  layouts: GeneratedBase[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseSavedLayoutSets(
  raw: string,
  normalizeLayout: (value: unknown) => GeneratedBase
): SavedLayoutSet[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Saved layouts data is not valid JSON.");
  }

  if (
    !isRecord(parsed) ||
    parsed.version !== 1 ||
    !Array.isArray(parsed.saved)
  ) {
    throw new Error("Saved layouts data uses an unsupported format.");
  }

  const records = parsed.saved.map((entry, index): SavedLayoutSet => {
    if (
      !isRecord(entry) ||
      typeof entry.id !== "string" || entry.id.trim() === "" ||
      typeof entry.name !== "string" || entry.name.trim() === "" ||
      typeof entry.townHall !== "string" ||
      typeof entry.createdAt !== "string" || !Number.isFinite(Date.parse(entry.createdAt)) ||
      typeof entry.updatedAt !== "string" || !Number.isFinite(Date.parse(entry.updatedAt)) ||
      typeof entry.favorite !== "boolean" ||
      !Array.isArray(entry.layouts) ||
      entry.layouts.length !== 3
    ) {
      throw new Error(`Saved layout entry ${index + 1} has invalid metadata.`);
    }

    const layouts = entry.layouts.map(normalizeLayout);
    const strategies = layouts.map((layout) => layout.type);
    if (
      new Set(strategies).size !== 3 ||
      !EXPECTED_STRATEGIES.every((strategy) => strategies.includes(strategy))
    ) {
      throw new Error(`Saved layout "${entry.name}" must contain one of each strategy.`);
    }

    if (
      layouts.some((layout) =>
        layout.th !== entry.townHall || layout.th !== layouts[0].th
      )
    ) {
      throw new Error(`Saved layout "${entry.name}" contains mixed Town Hall levels.`);
    }

    return {
      id: entry.id,
      name: entry.name.trim().slice(0, 60),
      townHall: layouts[0].th,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      favorite: entry.favorite,
      layouts,
    };
  });

  const ids = records.map((record) => record.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error("Saved layouts contain duplicate identifiers.");
  }

  return records.sort(
    (a, b) => Number(b.favorite) - Number(a.favorite) ||
      Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  );
}

export function serializeSavedLayoutSets(
  saved: SavedLayoutSet[]
): string {
  return JSON.stringify({
    version: 1,
    saved,
  });
}
