import type { BaseType, GeneratedBase, TownHallDefender } from "../types";
import { normalizeTownHallDefender } from "./townHallDefenders";

const STRATEGY_ORDER: BaseType[] = ["loot", "war", "balanced"];

type CompactBuilding = [string, number, number, number, number] | [string, number, number, number, number, number];
type CompactLayout = [string, BaseType, number, CompactBuilding[]] |
  [string, BaseType, number, CompactBuilding[], TownHallDefender];

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(token: string): Uint8Array {
  if (!token || !/^[A-Za-z0-9_-]+$/.test(token)) {
    throw new Error("The shared layout link contains invalid data.");
  }
  const standard = token.replace(/-/g, "+").replace(/_/g, "/");
  const padded = standard + "=".repeat((4 - (standard.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new Error("The shared layout link could not be decoded.");
  }
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/**
 * Encodes all three Home Village strategies into a URL-safe snapshot.
 * The payload contains only the building IDs and grid coordinates; the
 * receiving app reconstructs names and categories from its current catalog.
 */
export function encodeSharedStrategySet(
  bases: GeneratedBase[],
  activeType: BaseType
): string {
  if (
    bases.length !== 3 ||
    new Set(bases.map((base) => base.type)).size !== 3 ||
    !STRATEGY_ORDER.every((strategy) => bases.some((base) => base.type === strategy))
  ) {
    throw new Error("Generate all three strategies before creating a share link.");
  }
  const townHall = bases[0].th;
  if (bases.some((base) => base.th !== townHall || base.grid !== 44)) {
    throw new Error("A shared strategy set must use one Town Hall level and the 44 × 44 grid.");
  }

  const layouts: CompactLayout[] = bases.map((base) => {
    const buildings = base.buildings.map((building): CompactBuilding => {
      const basic: CompactBuilding = [
        building.buildingId,
        building.x,
        building.y,
        building.w,
        building.h,
      ];
      if (building.rotation === undefined) return basic;
      const step = building.buildingId === "air_sweeper" ? 45 :
        building.buildingId === "firespitter" ? 90 : null;
      if (
        step === null ||
        !Number.isInteger(building.rotation) ||
        building.rotation < 0 ||
        building.rotation >= 360 ||
        building.rotation % step !== 0
      ) {
        throw new Error(`${building.name} has an invalid facing direction and cannot be shared.`);
      }
      return [basic[0], basic[1], basic[2], basic[3], basic[4], building.rotation] as [string, number, number, number, number, number];
    });
    const layout: CompactLayout = [base.th, base.type, base.grid, buildings];
    const townHallDefender = normalizeTownHallDefender(base.th, base.townHallDefender);
    return townHallDefender === undefined
      ? layout
      : [base.th, base.type, base.grid, buildings, townHallDefender];
  });

  const payload = JSON.stringify({
    f: "clash-lab-share",
    v: 1,
    a: activeType,
    l: layouts,
  });
  return bytesToBase64Url(new TextEncoder().encode(payload));
}

export function decodeSharedStrategySet(token: string): unknown {
  const bytes = base64UrlToBytes(token);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("The shared layout link contains invalid or corrupted data.");
  }
}
