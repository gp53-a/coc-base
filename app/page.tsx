"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import rawBuildingData from "@/data/buildings.json";
import { moveBuilding, placeBuilding, removeBuilding, rotateDirectionalBuilding } from "@/lib/grid";
import { getBuildingCompleteness, scoreEditedBase } from "@/lib/scoring";
import BaseCanvas from "@/components/BaseCanvas";
import { generateBases } from "@/lib/generator";
import { normalizeTownHallDefender, TOWN_HALL_DEFENDER_OPTIONS } from "@/lib/townHallDefenders";
import { TOWN_HALL_LEVELS } from "@/types";
import { downloadExportPack, downloadLayoutJson, downloadLayoutPng } from "@/lib/exportPack";
import {
  parseSavedLayoutSets,
  SAVED_LAYOUTS_STORAGE_KEY,
  serializeSavedLayoutSets,
} from "@/lib/savedLayouts";
import type { SavedLayoutSet } from "@/lib/savedLayouts";
import { decodeSharedStrategySet, encodeSharedStrategySet } from "@/lib/share";
import type { Base, BaseType, BuildingCategory, BuildingDef, BuildingRotation, BuildingsDataset, GeneratedBase, TownHallDefender, TownHallLevel } from "@/types";

const buildingDataset = rawBuildingData as unknown as BuildingsDataset;

const strategies: {
  id: BaseType;
  title: string;
  short: string;
  description: string;
  accent: string;
  icon: string;
}[] = [
  { id: "loot", title: "Loot Protection", short: "LOOT", description: "Keep storages protected and make resource raids harder.", accent: "loot", icon: "◈" },
  { id: "war", title: "CWL & War", short: "WAR", description: "Prioritize Town Hall safety and defensive coverage.", accent: "war", icon: "⚔" },
  { id: "balanced", title: "Balanced All-in-One", short: "BALANCED", description: "A practical mix of resource security and defensive depth.", accent: "balanced", icon: "✦" },
];

const categories: { id: BuildingCategory; label: string; color: string }[] = [
  { id: "defense", label: "Defenses", color: "#dc7069" },
  { id: "storage", label: "Storages", color: "#e4b85c" },
  { id: "resource", label: "Resources", color: "#71b584" },
  { id: "army", label: "Army", color: "#8b9aaf" },
  { id: "trap", label: "Traps", color: "#d99a5c" },
  { id: "wall", label: "Walls", color: "#a7a99d" },
  { id: "other", label: "Other", color: "#b18ac0" },
];

function normalizeImportedLayout(value: unknown): GeneratedBase {
  if (!value || typeof value !== "object") {
    throw new Error("The selected file is not a Clash Lab layout JSON.");
  }

  const candidate = value as Partial<GeneratedBase>;
  if (!TOWN_HALL_LEVELS.includes(candidate.th as TownHallLevel)) {
    throw new Error("The JSON contains an unsupported Town Hall level.");
  }
  const townHall = candidate.th as TownHallLevel;
  if (candidate.type !== "loot" && candidate.type !== "war" && candidate.type !== "balanced") {
    throw new Error("The JSON does not contain a recognized base strategy.");
  }
  if (candidate.grid !== 44 || !Array.isArray(candidate.buildings)) {
    throw new Error("The JSON layout has an unsupported grid or missing building list.");
  }

  const buildings = candidate.buildings as GeneratedBase["buildings"];
  const occupied = new Set<number>();
  const counts = new Map<string, number>();
  const validCategories: BuildingCategory[] = ["defense", "trap", "wall", "storage", "resource", "army", "other"];
  const ids = new Set<string>();

  for (const building of buildings) {
    if (
      !building || typeof building.id !== "string" || !building.id ||
      typeof building.buildingId !== "string" || typeof building.name !== "string" ||
      !validCategories.includes(building.category) ||
      ![building.x, building.y, building.w, building.h].every(Number.isInteger) ||
      building.x < 0 || building.y < 0 || building.w <= 0 || building.h <= 0 ||
      building.x + building.w > candidate.grid || building.y + building.h > candidate.grid
    ) {
      throw new Error("The JSON contains an invalid building or grid coordinate.");
    }
    if (ids.has(building.id)) throw new Error("The JSON contains duplicate building identifiers.");
    ids.add(building.id);

    const definition = buildingDataset.buildings.find((item) => item.id === building.buildingId);
    if (!definition) throw new Error(`Unknown building in JSON: ${building.name}.`);
    if (definition.width !== building.w || definition.height !== building.h) {
      throw new Error(`The footprint for ${building.name} does not match the current building data.`);
    }

    if (building.rotation !== undefined) {
      const rotationStep = building.buildingId === "air_sweeper"
        ? 45
        : building.buildingId === "firespitter"
          ? 90
          : null;
      if (
        rotationStep === null ||
        !Number.isInteger(building.rotation) ||
        building.rotation < 0 ||
        building.rotation >= 360 ||
        building.rotation % rotationStep !== 0
      ) {
        throw new Error(`${building.name} has an invalid facing direction in the JSON.`);
      }
    }

    const count = (counts.get(building.buildingId) ?? 0) + 1;
    counts.set(building.buildingId, count);
    if (count > (definition.count[townHall] ?? 0)) {
      throw new Error(`The JSON exceeds the available count for ${building.name}.`);
    }

    for (let y = building.y; y < building.y + building.h; y++) {
      for (let x = building.x; x < building.x + building.w; x++) {
        const index = y * candidate.grid + x;
        if (occupied.has(index)) throw new Error(`The JSON contains overlapping buildings near (${x}, ${y}).`);
        occupied.add(index);
      }
    }
  }

  if (buildings.filter((building) => building.buildingId === "town_hall").length !== 1) {
    throw new Error("A valid layout must contain exactly one Town Hall.");
  }

  const townHallDefender = normalizeTownHallDefender(townHall, candidate.townHallDefender);
  const base: Base = {
    th: townHall,
    type: candidate.type,
    grid: candidate.grid,
    buildings,
    ...(townHallDefender ? { townHallDefender } : {}),
  };
  const completeness = getBuildingCompleteness(base);
  return {
    ...base,
    score: scoreEditedBase(base),
    warnings: completeness.missing > 0
      ? [`${completeness.missing} building(s) are not currently placed in this layout.`]
      : [],
  };
}

export default function Home() {
  const [townHall, setTownHall] = useState<TownHallLevel>("TH13");
  const [results, setResults] = useState<GeneratedBase[]>([]);
  const [originalResults, setOriginalResults] = useState<GeneratedBase[]>([]);
  const [undoStack, setUndoStack] = useState<GeneratedBase[][]>([]);
  const [activeType, setActiveType] = useState<BaseType>("loot");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [visibleCategories, setVisibleCategories] = useState<BuildingCategory[]>(categories.map((item) => item.id));
  const [showLabels, setShowLabels] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [searchTerm, setSearchTerm] = useState("");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [buildingToPlaceId, setBuildingToPlaceId] = useState<string | null>(null);
  const [wallPaintMode, setWallPaintMode] = useState<"paint" | "erase" | null>(null);
  const wallStrokeBaseRef = useRef<GeneratedBase | null>(null);
  const wallStrokeVisitedRef = useRef<Set<string>>(new Set());
  const wallStrokeHistoryRef = useRef(false);
  const [editX, setEditX] = useState("");
  const [editY, setEditY] = useState("");
  const [editError, setEditError] = useState("");
  const [exportingPack, setExportingPack] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [importFileError, setImportFileError] = useState("");
  const [savedLayouts, setSavedLayouts] = useState<SavedLayoutSet[]>([]);
  const [savedSetName, setSavedSetName] = useState("");
  const [savedSetMessage, setSavedSetMessage] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [shareError, setShareError] = useState("");
  const [savedSetError, setSavedSetError] = useState("");
  const [savedStorageReady, setSavedStorageReady] = useState(false);
  const [savedStorageAvailable, setSavedStorageAvailable] = useState(true);
  const importFileRef = useRef<HTMLInputElement>(null);

  const activeBase = useMemo(() => results.find((base) => base.type === activeType), [results, activeType]);
  const activeStrategy = strategies.find((strategy) => strategy.id === activeType)!;
  const activeBuilding = activeBase?.buildings.find((building) => building.id === selectedBuildingId) ?? null;
  const buildingToPlace = buildingDataset.buildings.find((building) => building.id === buildingToPlaceId) ?? null;

  useEffect(() => {
    setEditX(activeBuilding ? String(activeBuilding.x) : "");
    setEditY(activeBuilding ? String(activeBuilding.y) : "");
    setEditError("");
  }, [activeBuilding?.id, activeBuilding?.x, activeBuilding?.y]);

  const hasCompleteStrategySet = useMemo(() => {
    if (results.length !== 3) return false;
    const townHalls = new Set(results.map((base) => base.th));
    return townHalls.size === 1 &&
      strategies.every((strategy) => results.filter((base) => base.type === strategy.id).length === 1);
  }, [results]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(SAVED_LAYOUTS_STORAGE_KEY);
      if (stored) {
        setSavedLayouts(parseSavedLayoutSets(stored, normalizeImportedLayout));
      }
    } catch (err) {
      setSavedStorageAvailable(false);
      setSavedSetError(
        err instanceof Error
          ? `Could not read saved layouts: ${err.message}`
          : "Could not read saved layouts from this browser."
      );
    } finally {
      setSavedStorageReady(true);
    }
  }, []);

  useEffect(() => {
    if (!savedStorageReady || !savedStorageAvailable) return;
    try {
      window.localStorage.setItem(
        SAVED_LAYOUTS_STORAGE_KEY,
        serializeSavedLayoutSets(savedLayouts)
      );
    } catch (err) {
      setSavedStorageAvailable(false);
      setSavedSetError(
        err instanceof Error
          ? `Could not store saved layouts: ${err.message}`
          : "Could not store saved layouts in this browser."
      );
    }
  }, [savedLayouts, savedStorageReady, savedStorageAvailable]);

  useEffect(() => {
    const token = window.location.hash.match(/^#share=([A-Za-z0-9_-]+)$/)?.[1];
    if (!token) return;

    try {
      const decoded = decodeSharedStrategySet(token);
      if (!decoded || typeof decoded !== "object") {
        throw new Error("This is not a Clash Lab strategy-set link.");
      }
      const payload = decoded as { f?: unknown; v?: unknown; a?: unknown; l?: unknown };
      if (payload.f !== "clash-lab-share" || payload.v !== 1 || !Array.isArray(payload.l) || payload.l.length !== 3) {
        throw new Error("This shared link has an unsupported format. Create a new link from Clash Lab.");
      }

      const imported = payload.l.map((entry, layoutIndex) => {
        if (!Array.isArray(entry) || (entry.length !== 4 && entry.length !== 5)) {
          throw new Error("The shared link contains an invalid strategy layout.");
        }
        const [thValue, typeValue, gridValue, rawBuildings, townHallDefender] = entry;
        if (
          typeof thValue !== "string" ||
          !TOWN_HALL_LEVELS.includes(thValue as TownHallLevel) ||
          (typeValue !== "loot" && typeValue !== "war" && typeValue !== "balanced") ||
          gridValue !== 44 ||
          !Array.isArray(rawBuildings)
        ) {
          throw new Error("The shared link contains unsupported Town Hall, strategy or grid data.");
        }

        const buildings = rawBuildings.map((rawBuilding, buildingIndex) => {
          if (!Array.isArray(rawBuilding) || (rawBuilding.length !== 5 && rawBuilding.length !== 6)) {
            throw new Error("The shared link contains an invalid building entry.");
          }
          const [buildingId, x, y, w, h, rotation] = rawBuilding;
          if (
            typeof buildingId !== "string" ||
            ![x, y, w, h].every((value) => typeof value === "number" && Number.isInteger(value))
          ) {
            throw new Error("The shared link contains invalid building coordinates.");
          }
          const definition = buildingDataset.buildings.find((item) => item.id === buildingId);
          if (!definition) throw new Error(`This app does not recognize the shared building: ${buildingId}.`);
          return {
            id: `shared-${layoutIndex}-${buildingIndex}`,
            buildingId,
            name: definition.name,
            category: definition.category,
            x: x as number,
            y: y as number,
            w: w as number,
            h: h as number,
            ...(rotation === undefined ? {} : { rotation: rotation as BuildingRotation }),
          };
        });

        return normalizeImportedLayout({
          th: thValue as TownHallLevel,
          type: typeValue as BaseType,
          grid: gridValue,
          buildings,
          ...(townHallDefender === undefined ? {} : { townHallDefender: townHallDefender as TownHallDefender }),
        });
      });

      if (new Set(imported.map((base) => base.type)).size !== 3) {
        throw new Error("The shared link must contain one layout for each strategy.");
      }
      if (new Set(imported.map((base) => base.th)).size !== 1) {
        throw new Error("The shared layouts use different Town Hall levels.");
      }

      const strategyOrder: BaseType[] = ["loot", "war", "balanced"];
      imported.sort((a, b) => strategyOrder.indexOf(a.type) - strategyOrder.indexOf(b.type));
      const requestedActive = payload.a === "loot" || payload.a === "war" || payload.a === "balanced"
        ? payload.a
        : "loot";
      setResults(imported);
      setOriginalResults(imported);
      setUndoStack([]);
      setTownHall(imported[0].th);
      setActiveType(imported.some((base) => base.type === requestedActive) ? requestedActive : "loot");
      setSelectedBuildingId(null);
      setBuildingToPlaceId(null);
      setWallPaintMode(null);
      setImportMessage("Shared strategy set opened. You can now edit, save or download these layouts.");
      setImportFileError("");
    } catch (err) {
      setShareError(err instanceof Error ? err.message : "Could not open this shared strategy set.");
    }
  }, []);

  const activeCompleteness = useMemo(() => activeBase ? getBuildingCompleteness(activeBase) : null, [activeBase]);

  const buildingCounts = useMemo(() => {
    const counts = Object.fromEntries(categories.map((item) => [item.id, 0])) as Record<BuildingCategory, number>;
    for (const building of activeBase?.buildings ?? []) counts[building.category] += 1;
    return counts;
  }, [activeBase]);

  const availableBuildingDefs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const placed of activeBase?.buildings ?? []) {
      counts.set(placed.buildingId, (counts.get(placed.buildingId) ?? 0) + 1);
    }
    const query = catalogSearch.trim().toLowerCase();
    const level = activeBase?.th ?? townHall;
    return buildingDataset.buildings.filter((definition) => {
      const maximum = definition.count[level] ?? 0;
      const remaining = maximum - (counts.get(definition.id) ?? 0);
      const hasKnownFootprint = definition.width !== null && definition.height !== null;
      const matchesSearch = !query || definition.name.toLowerCase().includes(query) || definition.category.toLowerCase().includes(query);
      return maximum > 0 && remaining > 0 && hasKnownFootprint && matchesSearch;
    });
  }, [activeBase, catalogSearch, townHall]);

  const filteredBuildings = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return (activeBase?.buildings ?? []).filter((building) =>
      !query || building.name.toLowerCase().includes(query) || building.category.toLowerCase().includes(query)
    );
  }, [activeBase, searchTerm]);

  async function handleGenerate() {
    setLoading(true);
    setError("");
    setSelectedBuildingId(null);
    setSearchTerm("");
    setWallPaintMode(null);
    wallStrokeBaseRef.current = null;
    try {
      const generated = await generateBases(townHall);
      setResults(generated);
      setOriginalResults(generated);
      setUndoStack([]);
      setBuildingToPlaceId(null);
      setActiveType("loot");
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Something went wrong while generating your layouts.");
    } finally {
      setLoading(false);
    }
  }

  function handleExportJson() {
    if (!activeBase) return;
    downloadLayoutJson(activeBase);
  }

  async function handleExportPng() {
    if (!activeBase) return;
    try {
      await downloadLayoutPng(activeBase);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not render the PNG download.");
    }
  }

  async function handleShareStrategySet() {
    if (!hasCompleteStrategySet) return;
    setShareError("");
    setShareMessage("");
    try {
      const token = encodeSharedStrategySet(results, activeType);
      const shareUrl = new URL(window.location.href);
      shareUrl.hash = `share=${token}`;
      const url = shareUrl.toString();

      if (typeof navigator.share === "function") {
        await navigator.share({
          title: `Clash Lab · ${results[0].th} strategy set`,
          text: "Open these three editable Home Village layouts in Clash Lab.",
          url,
        });
        setShareMessage("Share sheet opened. The link contains all three layouts.");
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setShareMessage("Share link copied. It opens all three layouts in Clash Lab.");
      } else {
        throw new Error("This browser does not provide a share or clipboard feature. Open the site over HTTPS and try again.");
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setShareError(err instanceof Error ? err.message : "Could not create the share link.");
    }
  }

  async function handleExportPack() {
    if (results.length !== 3) return;
    setExportingPack(true);
    setError("");
    try {
      await downloadExportPack(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the Export Pack.");
    } finally {
      setExportingPack(false);
    }
  }

  async function handleImportJson(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setImportFileError("");
    setImportMessage("");
    setError("");
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const payload = parsed && typeof parsed === "object" ? parsed as { layouts?: unknown } : null;
      const rawLayouts = payload && Array.isArray(payload.layouts) ? payload.layouts : [parsed];
      if (rawLayouts.length < 1 || rawLayouts.length > 3) {
        throw new Error("Import one layout JSON or a Clash Lab Export Pack JSON containing three layouts.");
      }

      const imported = rawLayouts.map(normalizeImportedLayout);
      if (new Set(imported.map((base) => base.type)).size !== imported.length) {
        throw new Error("The JSON contains duplicate strategy layouts.");
      }
      if (new Set(imported.map((base) => base.th)).size !== 1) {
        throw new Error("All layouts in one import must use the same Town Hall level.");
      }

      const strategyOrder: BaseType[] = ["loot", "war", "balanced"];
      imported.sort((a, b) => strategyOrder.indexOf(a.type) - strategyOrder.indexOf(b.type));
      setResults(imported);
      setOriginalResults(imported);
      setUndoStack([]);
      setTownHall(imported[0].th);
      setActiveType(imported[0].type);
      setSelectedBuildingId(null);
      setBuildingToPlaceId(null);
      setWallPaintMode(null);
      wallStrokeBaseRef.current = null;
      setSearchTerm("");
      setImportMessage(`Imported ${imported.length} layout${imported.length === 1 ? "" : "s"} successfully.`);
    } catch (err) {
      setImportFileError(err instanceof Error ? err.message : "Could not read that layout JSON.");
    } finally {
      input.value = "";
    }
  }

  function handleSaveStrategySet() {
    if (!hasCompleteStrategySet) {
      setSavedSetError("Generate all three strategies before saving a strategy set.");
      setSavedSetMessage("");
      return;
    }

    const now = new Date().toISOString();
    const name = (savedSetName.trim() || `${results[0].th} strategy set`).slice(0, 60);
    const saved: SavedLayoutSet = {
      id: crypto.randomUUID(),
      name,
      townHall: results[0].th,
      createdAt: now,
      updatedAt: now,
      favorite: false,
      layouts: results.map((base) => ({
        ...base,
        buildings: base.buildings.map((building) => ({ ...building })),
      })),
    };

    setSavedLayouts((current) => [saved, ...current].slice(0, 30));
    setSavedSetName("");
    setSavedSetError("");
    setSavedSetMessage(`Saved "${name}" in this browser.`);
  }

  function handleLoadStrategySet(saved: SavedLayoutSet) {
    try {
      const restored = saved.layouts.map(normalizeImportedLayout);
      if (restored.length !== 3 || new Set(restored.map((base) => base.type)).size !== 3) {
        throw new Error("This saved set no longer contains one layout per strategy.");
      }
      if (restored.some((base) => base.th !== saved.townHall)) {
        throw new Error("This saved set contains a different Town Hall level.");
      }

      const strategyOrder: BaseType[] = ["loot", "war", "balanced"];
      restored.sort((a, b) => strategyOrder.indexOf(a.type) - strategyOrder.indexOf(b.type));
      setResults(restored);
      setOriginalResults(restored);
      setUndoStack([]);
      setTownHall(saved.townHall);
      setActiveType("loot");
      setSelectedBuildingId(null);
      setBuildingToPlaceId(null);
      setWallPaintMode(null);
      wallStrokeBaseRef.current = null;
      setSearchTerm("");
      setEditError("");
      setSavedSetError("");
      setSavedSetMessage(`Loaded "${saved.name}".`);
    } catch (err) {
      setSavedSetError(err instanceof Error ? err.message : "Could not load this saved strategy set.");
      setSavedSetMessage("");
    }
  }

  function handleToggleSavedFavourite(id: string) {
    setSavedLayouts((current) =>
      current.map((saved) =>
        saved.id === id
          ? { ...saved, favorite: !saved.favorite, updatedAt: new Date().toISOString() }
          : saved
      )
    );
    setSavedSetMessage("Favourite status updated.");
    setSavedSetError("");
  }

  function handleDeleteSavedSet(id: string) {
    const removed = savedLayouts.find((saved) => saved.id === id);
    setSavedLayouts((current) => current.filter((saved) => saved.id !== id));
    setSavedSetMessage(removed ? `Deleted "${removed.name}".` : "Saved set deleted.");
    setSavedSetError("");
  }

  function applyBaseEdit(nextBase: Base, recordUndo = true): GeneratedBase {
    const completeness = getBuildingCompleteness(nextBase);
    const updated: GeneratedBase = {
      ...nextBase,
      score: scoreEditedBase(nextBase),
      warnings: completeness.missing > 0
        ? [`${completeness.missing} building(s) are not currently placed in this layout.`]
        : [],
    };

    if (recordUndo) {
      setUndoStack((current) => [...current.slice(-24), results]);
    }
    setResults((current) => current.map((base) => base.type === activeType ? updated : base));
    setEditError("");
    return updated;
  }

  function handleMoveSelected() {
    if (!activeBase || !activeBuilding) return;
    if (editX.trim() === "" || editY.trim() === "") {
      setEditError("Enter both X and Y grid coordinates.");
      return;
    }
    try {
      const updated = moveBuilding(activeBase, activeBuilding.id, Number(editX), Number(editY));
      applyBaseEdit(updated);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Could not move this building.");
    }
  }

  function handleRotateSelected(direction: -1 | 1) {
    if (!activeBase || !activeBuilding) return;
    try {
      const updated = rotateDirectionalBuilding(activeBase, activeBuilding.id, direction);
      applyBaseEdit(updated);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Could not rotate this defense.");
    }
  }

  function handleTownHallDefenderChange(value: TownHallDefender) {
    if (!activeBase || activeBase.th !== "TH19") return;
    try {
      const townHallDefender = normalizeTownHallDefender("TH19", value);
      if (!townHallDefender) return;
      applyBaseEdit({ ...activeBase, townHallDefender });
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Could not update the Town Hall defender.");
    }
  }

  function handleCanvasMoveBuilding(buildingId: string, x: number, y: number) {
    if (!activeBase) return;
    try {
      const updated = moveBuilding(activeBase, buildingId, x, y);
      applyBaseEdit(updated);
      setSelectedBuildingId(buildingId);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Could not move this building.");
    }
  }

  function handleWallStrokeStart() {
    if (!activeBase || !wallPaintMode) return;
    wallStrokeBaseRef.current = activeBase;
    wallStrokeVisitedRef.current.clear();
    wallStrokeHistoryRef.current = false;
    setEditError("");
  }

  function handleWallPaintAt(x: number, y: number) {
    const currentBase = wallStrokeBaseRef.current ?? activeBase;
    if (!currentBase || !wallPaintMode) return;

    const tileKey = `${x},${y}`;
    if (wallStrokeVisitedRef.current.has(tileKey)) return;
    wallStrokeVisitedRef.current.add(tileKey);

    const existingWall = currentBase.buildings.find(
      (building) =>
        building.category === "wall" &&
        building.x === x &&
        building.y === y
    );

    let nextBase: Base;
    try {
      if (wallPaintMode === "paint") {
        if (existingWall) return;
        const wallDefinition = buildingDataset.buildings.find(
          (building) => building.id === "wall"
        );
        if (!wallDefinition) {
          setEditError("The Wall building is missing from the building catalog.");
          return;
        }
        nextBase = placeBuilding(currentBase, wallDefinition, x, y);
      } else {
        if (!existingWall) return;
        nextBase = removeBuilding(currentBase, existingWall.id);
      }
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Could not edit this wall tile.");
      return;
    }

    if (!wallStrokeHistoryRef.current) {
      setUndoStack((current) => [...current.slice(-24), results]);
      wallStrokeHistoryRef.current = true;
    }

    const committed = applyBaseEdit(nextBase, false);
    wallStrokeBaseRef.current = committed;
  }

  function handleWallStrokeEnd() {
    wallStrokeBaseRef.current = null;
    wallStrokeVisitedRef.current.clear();
    wallStrokeHistoryRef.current = false;
  }

  function handleRemoveSelected() {
    if (!activeBase || !activeBuilding) return;
    if (activeBuilding.buildingId === "town_hall") {
      setEditError("The Town Hall must remain in the layout.");
      return;
    }
    const updated = removeBuilding(activeBase, activeBuilding.id);
    applyBaseEdit(updated);
    setSelectedBuildingId(null);
  }

  function handlePlaceAt(x: number, y: number) {
    if (!activeBase || !buildingToPlace) return;
    try {
      const updated = placeBuilding(activeBase, buildingToPlace, x, y);
      const committed = applyBaseEdit(updated);
      setSelectedBuildingId(committed.buildings[committed.buildings.length - 1]?.id ?? null);
      setBuildingToPlaceId(null);
      setWallPaintMode(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Could not place this building.");
    }
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    setResults(undoStack[undoStack.length - 1]);
    setUndoStack((current) => current.slice(0, -1));
    setSelectedBuildingId(null);
    setBuildingToPlaceId(null);
    setWallPaintMode(null);
    setEditError("");
  }

  function handleResetActive() {
    const original = originalResults.find((base) => base.type === activeType);
    if (!original) return;
    setUndoStack((current) => [...current.slice(-24), results]);
    setResults((current) => current.map((base) => base.type === activeType ? original : base));
    setSelectedBuildingId(null);
    setBuildingToPlaceId(null);
    setWallPaintMode(null);
    setEditError("");
  }

  function toggleCategory(category: BuildingCategory) {
    setVisibleCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category]
    );
  }

  function selectStrategy(strategy: BaseType) {
    setActiveType(strategy);
    setSelectedBuildingId(null);
    setBuildingToPlaceId(null);
    setWallPaintMode(null);
    wallStrokeBaseRef.current = null;
    setSearchTerm("");
    setEditError("");
  }

  return (
    <main className="app-shell min-h-screen text-white">
      <div className="mx-auto max-w-[1500px] px-4 pb-12 pt-5 sm:px-7 lg:px-10">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex items-center gap-3">
            <div className="brand-mark">C</div>
            <div>
              <p className="text-sm font-bold tracking-wide text-white">CLASH LAB</p>
              <p className="text-[11px] uppercase tracking-[.22em] text-stone-500">Home Village Base Designer</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-3 py-1.5 text-xs font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            HOME VILLAGE · TH7–TH19
          </div>
        </header>

        <section className="flex flex-col justify-between gap-6 py-8 md:flex-row md:items-end">
          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[.25em] text-amber-400">Base engineering studio</p>
            <h1 className="max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">Build a base that fits<br className="hidden sm:block" /> your battle plan.</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-stone-400">Generate three distinct layouts, inspect individual buildings, and export the design you want to keep.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-2 block text-[11px] font-bold uppercase tracking-[.18em] text-stone-500">Town Hall level</span>
              <select value={townHall} disabled={loading} onChange={(event) => setTownHall(event.target.value as TownHallLevel)} className="control-select">
                {TOWN_HALL_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
              </select>
            </label>
            <button onClick={handleGenerate} disabled={loading} className="generate-button">
              <span>{loading ? "◌" : "✦"}</span>
              {loading ? "Generating layouts…" : results.length ? "Regenerate 3 bases" : "Generate 3 bases"}
            </button>
          </div>
        </section>

        {loading && (
          <div className="mb-5 rounded-xl border border-amber-400/20 bg-amber-400/5 px-4 py-3 text-sm text-amber-100">
            <span className="mr-2 inline-block animate-pulse">●</span>
            Creating and scoring 200 candidates for each strategy. This can take a moment.
          </div>
        )}
        {error && <div role="alert" className="mb-5 rounded-xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">{error}</div>}

        <section className="workspace-grid">
          <div className="min-w-0">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className="section-kicker">Strategy selection</p>
                <h2 className="mt-1 text-lg font-semibold text-white">Choose your layout</h2>
              </div>
              {results.length > 0 && <span className="rounded-full border border-white/10 px-3 py-1 text-[11px] text-stone-400">3 layouts ready</span>}
            </div>

            <div className="strategy-grid grid gap-2 sm:grid-cols-3">
              {strategies.map((strategy, index) => {
                const result = results.find((base) => base.type === strategy.id);
                const selected = activeType === strategy.id;
                return (
                  <button key={strategy.id} onClick={() => selectStrategy(strategy.id)} className={`strategy-tab strategy-${strategy.accent}-tab ${selected ? "strategy-tab-active" : ""}`} aria-pressed={selected}>
                    <div className="flex items-center justify-between">
                      <span className={`strategy-icon strategy-${strategy.accent}`}>{strategy.icon}</span>
                      <span className="text-[10px] font-semibold tracking-widest text-stone-500">0{index + 1}</span>
                    </div>
                    <span className="mt-3 block text-xs font-semibold text-white sm:text-sm">{strategy.title}</span>
                    <span className="mt-1 block text-[9px] text-stone-500 sm:text-xs">{result ? `Score · ${result.score}/100` : strategy.short + " STRATEGY"}</span>
                  </button>
                );
              })}
            </div>

            <div className="side-panel mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="section-kicker">Save, download & share</p>
                  <p className="mt-1 text-xs text-stone-500">One place for the actions you need after generating a base.</p>
                </div>
                <span className="text-[10px] text-stone-500">{savedLayouts.length}/30 saved locally</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                <input
                  value={savedSetName}
                  onChange={(event) => setSavedSetName(event.target.value)}
                  maxLength={60}
                  placeholder={`${activeBase?.th ?? townHall} strategy set name`}
                  aria-label="Name this saved strategy set"
                  disabled={!hasCompleteStrategySet || !savedStorageAvailable || !savedStorageReady}
                  className="building-search h-10 min-w-0"
                />
                <button
                  className="tool-button tool-export h-10"
                  onClick={handleSaveStrategySet}
                  disabled={!hasCompleteStrategySet || !savedStorageAvailable || !savedStorageReady || savedLayouts.length >= 30}
                >Save all 3</button>
                <button className="tool-button h-10" onClick={handleExportPng} disabled={!activeBase}>Download PNG</button>
                <button className="tool-button h-10" onClick={handleExportJson} disabled={!activeBase}>Download JSON</button>
                <button className="tool-button tool-export h-10" onClick={handleExportPack} disabled={!hasCompleteStrategySet || exportingPack}>
                  {exportingPack ? "Preparing ZIP…" : "Download ZIP (3)"}
                </button>
                <button className="tool-button h-10" onClick={handleShareStrategySet} disabled={!hasCompleteStrategySet}>Share 3 layouts</button>
                <button className="tool-button h-10" onClick={() => importFileRef.current?.click()} disabled={loading}>Import JSON</button>
              </div>
              <p className="mt-3 text-[10px] leading-5 text-stone-500">
                PNG downloads the active layout as an image. JSON downloads the active layout for backup or re-import. ZIP includes all three layouts, PNG previews and a coordinate sheet. Save keeps all three in this browser.
              </p>
              <p className="mt-1 text-[10px] leading-5 text-amber-200/80">
                Share creates a Clash Lab link for these layouts. It is not a Clash of Clans in-game layout link and will not place the base directly in the game.
              </p>
              {savedSetError && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/10 p-2.5 text-[11px] leading-5 text-rose-200">{savedSetError}</p>}
              {shareError && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/10 p-2.5 text-[11px] leading-5 text-rose-200">{shareError}</p>}
              {savedSetMessage && <p role="status" className="mt-3 text-[11px] text-emerald-300">{savedSetMessage}</p>}
              {shareMessage && <p role="status" className="mt-3 text-[11px] text-emerald-300">{shareMessage}</p>}
            </div>

            <div className="canvas-panel mt-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
                <div>
                  <p className="text-sm font-semibold text-white">{activeBase ? activeStrategy.title : "Village preview"}</p>
                  <p className="mt-0.5 text-xs text-stone-500">{activeBase ? `${activeBase.th} · ${activeBase.buildings.length} placed buildings` : `Select ${townHall} and generate your first layouts`}</p>
                </div>
                <div className="canvas-toolbar flex flex-wrap items-center gap-2" role="toolbar" aria-label="Base canvas controls">
                  <button className="tool-button" onClick={() => setZoom((value) => Math.max(70, value - 10))} disabled={!activeBase || zoom <= 70} aria-label="Zoom out" title="Zoom out">−</button>
                  <span className="min-w-12 text-center text-[11px] tabular-nums text-stone-400">{zoom}%</span>
                  <button className="tool-button" onClick={() => setZoom((value) => Math.min(140, value + 10))} disabled={!activeBase || zoom >= 140} aria-label="Zoom in" title="Zoom in">+</button>
                  <button className="tool-button" onClick={handleUndo} disabled={!activeBase || undoStack.length === 0}>Undo</button>
                  <button
                    className={`tool-button tool-toggle ${wallPaintMode === "paint" ? "is-on" : ""}`}
                    onClick={() => { setWallPaintMode((mode) => mode === "paint" ? null : "paint"); setBuildingToPlaceId(null); setSelectedBuildingId(null); }}
                    disabled={!activeBase}
                    aria-pressed={wallPaintMode === "paint"}
                  >Paint walls</button>
                  <button
                    className={`tool-button tool-toggle ${wallPaintMode === "erase" ? "is-on" : ""}`}
                    onClick={() => { setWallPaintMode((mode) => mode === "erase" ? null : "erase"); setBuildingToPlaceId(null); setSelectedBuildingId(null); }}
                    disabled={!activeBase}
                    aria-pressed={wallPaintMode === "erase"}
                  >Erase walls</button>
                  <button className="tool-button" onClick={handleResetActive} disabled={!activeBase}>Reset</button>
                  <button className={`tool-button tool-toggle ${showGrid ? "is-on" : ""}`} onClick={() => setShowGrid((value) => !value)} disabled={!activeBase}>Grid</button>
                  <button className={`tool-button tool-toggle ${showLabels ? "is-on" : ""}`} onClick={() => setShowLabels((value) => !value)} disabled={!activeBase}>Names</button>
                  <input ref={importFileRef} type="file" accept=".json,application/json" className="hidden" onChange={handleImportJson} />
                </div>
              </div>

              {(importMessage || importFileError) && (
                <div className={`mx-4 mt-3 rounded-lg border px-3 py-2 text-xs ${importFileError ? "border-rose-400/20 bg-rose-400/10 text-rose-200" : "border-emerald-400/20 bg-emerald-400/5 text-emerald-200"}`}>
                  {importFileError || importMessage}
                </div>
              )}
              <div className="canvas-stage">
                {buildingToPlace ? (
                  <div className="placement-banner">Placing <strong>{buildingToPlace.name}</strong> · Click an empty grid tile. <button onClick={() => setBuildingToPlaceId(null)}>Cancel</button></div>
                ) : wallPaintMode ? (
                  <div className="placement-banner">
                    {wallPaintMode === "paint" ? "Painting walls · Drag across empty tiles." : "Erasing walls · Drag across wall tiles."}
                    <button onClick={() => setWallPaintMode(null)}>Done</button>
                  </div>
                ) : null}
                {activeBase ? (
                  <div className="canvas-scroll">
                    <BaseCanvas
                      base={activeBase}
                      selectedBuildingId={selectedBuildingId}
                      onSelectBuilding={setSelectedBuildingId}
                      visibleCategories={visibleCategories}
                      showLabels={showLabels}
                      showGrid={showGrid}
                      zoom={zoom}
                      placingBuilding={Boolean(buildingToPlace)}
                      onGridClick={handlePlaceAt}
                      onMoveBuilding={handleCanvasMoveBuilding}
                      wallPaintMode={wallPaintMode}
                      onWallStrokeStart={handleWallStrokeStart}
                      onWallPaintAt={handleWallPaintAt}
                      onWallStrokeEnd={handleWallStrokeEnd}
                    />
                  </div>
                ) : (
                  <div className="empty-preview">
                    <div className="empty-grid">⌗</div>
                    <p className="mt-4 text-sm font-semibold text-stone-300">Your village starts here</p>
                    <p className="mt-1 max-w-xs text-center text-xs leading-5 text-stone-500">Generate three strategies to preview your base layouts on the grid.</p>
                  </div>
                )}
              </div>

              <div className="category-toolbar flex flex-wrap gap-2 border-t border-white/10 px-4 py-3 sm:px-5" role="group" aria-label="Building category visibility filters">
                {categories.map((category) => {
                  const enabled = visibleCategories.includes(category.id);
                  return (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => toggleCategory(category.id)}
                      disabled={!activeBase}
                      aria-pressed={enabled}
                      className={`legend-filter ${enabled ? "legend-filter-on" : ""}`}
                    >
                      <i style={{ backgroundColor: category.color }} />
                      {category.label}
                      <span>{buildingCounts[category.id]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <aside className="min-w-0 space-y-4">
            <div className="side-panel">
              <p className="section-kicker">Layout intelligence</p>
              {activeBase ? (
                <>
                  <div className="mt-4 flex items-end justify-between">
                    <div>
                      <p className="text-sm font-medium text-stone-300">Strategy score</p>
                      <p className="mt-1 text-xs text-stone-500">Heuristic layout rating</p>
                    </div>
                    <div className="text-right"><span className="text-4xl font-bold tracking-tight text-white">{activeBase.score}</span><span className="text-sm text-stone-500"> /100</span></div>
                  </div>
                  <div className={`score-track score-track-${activeStrategy.accent} mt-3`}><div className="score-fill" style={{ width: `${Math.max(0, Math.min(100, activeBase.score))}%` }} /></div>
                  <p className="mt-4 text-sm leading-6 text-stone-400">{activeStrategy.description}</p>
                  <div className="stat-grid mt-5">
                    <div className="stat-tile"><span>Town Hall</span><strong>{activeBase.th}</strong></div>
                    <div className="stat-tile"><span>Placed / expected</span><strong>{activeCompleteness?.placed ?? activeBase.buildings.length}/{activeCompleteness?.expected ?? "—"}</strong></div>
                    <div className="stat-tile"><span>Missing</span><strong>{activeCompleteness?.missing ?? "—"}</strong></div>
                    <div className="stat-tile"><span>Grid size</span><strong>{activeBase.grid} × {activeBase.grid}</strong></div>
                  </div>
                  {activeBase.th === "TH19" && (
                    <div className="mt-4 rounded-lg border border-white/10 bg-black/10 p-3">
                      <label className="block">
                        <span className="text-xs font-semibold text-stone-200">Town Hall defender · this layout</span>
                        <select
                          className="control-select mt-2 w-full"
                          value={activeBase.townHallDefender ?? "barbarian"}
                          onChange={(event) => handleTownHallDefenderChange(event.target.value as TownHallDefender)}
                        >
                          {TOWN_HALL_DEFENDER_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      </label>
                      <p className="mt-2 text-[10px] leading-4 text-stone-500">
                        {TOWN_HALL_DEFENDER_OPTIONS.find((option) => option.value === (activeBase.townHallDefender ?? "barbarian"))?.requirement}
                        {". "}Archer and Wizard options require level 15 in-game. This choice is saved per strategy layout.
                      </p>
                      <p className="mt-1 text-[10px] leading-4 text-stone-600">This setting is stored with the layout and is not included in the geometry score.</p>
                    </div>
                  )}
                </>
              ) : (
                <div className="mt-5 rounded-lg border border-dashed border-white/10 p-5 text-center">
                  <p className="text-sm font-medium text-stone-300">No layout selected yet</p>
                  <p className="mt-1 text-xs leading-5 text-stone-500">Your strategy score and placement summary will appear here.</p>
                </div>
              )}
            </div>

            <div className="side-panel">
              <div className="flex items-center justify-between gap-2">
                <p className="section-kicker">Saved strategy sets</p>
                <span className="text-[10px] text-stone-500">{savedLayouts.length}/30</span>
              </div>
              <p className="mt-2 text-[10px] leading-4 text-stone-500">
                Your saved sets stay in this browser. Clearing site data will remove them.
              </p>
              {!savedStorageAvailable && (
                <button
                  className="mt-3 text-[10px] font-semibold text-amber-300 underline"
                  onClick={() => { setSavedStorageAvailable(true); setSavedStorageReady(true); setSavedSetError(""); }}
                >Try browser storage again</button>
              )}
              <div className="building-list mt-3 !max-h-[230px]">
                {!savedStorageReady ? (
                  <p className="p-3 text-xs text-stone-500">Checking this browser for saved layouts…</p>
                ) : savedLayouts.length === 0 ? (
                  <p className="p-3 text-xs leading-5 text-stone-500">No saved strategy sets yet. Generate three layouts and save them here.</p>
                ) : savedLayouts.map((saved) => (
                  <div key={saved.id} className="border-b border-white/[.06] p-3 last:border-b-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-stone-200">{saved.name}</p>
                        <p className="mt-1 text-[10px] text-stone-500">{saved.townHall} · updated {new Date(saved.updatedAt).toLocaleDateString()}</p>
                      </div>
                      <span className="text-[10px] text-stone-500">{saved.layouts.length}/3</span>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <button className="text-[10px] font-bold text-amber-300 hover:text-amber-200" onClick={() => handleLoadStrategySet(saved)}>Load</button>
                      <button
                        className="text-[10px] font-semibold text-stone-400 hover:text-amber-200"
                        onClick={() => handleToggleSavedFavourite(saved.id)}
                        aria-label={saved.favorite ? `Remove ${saved.name} from favourites` : `Add ${saved.name} to favourites`}
                        aria-pressed={saved.favorite}
                      >{saved.favorite ? "★ Favourite" : "☆ Favourite"}</button>
                      <button className="text-[10px] font-semibold text-rose-300 hover:text-rose-200" onClick={() => handleDeleteSavedSet(saved.id)}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="side-panel">
              <div className="flex items-center justify-between gap-2">
                <p className="section-kicker">Building inspector</p>
                {activeBuilding && <button className="text-[10px] font-semibold text-amber-300 hover:text-amber-200" onClick={() => setSelectedBuildingId(null)}>Clear</button>}
              </div>
              {activeBuilding ? (
                <div className="mt-3">
                  <div className="flex items-start gap-3">
                    <span className={`inspector-swatch category-${activeBuilding.category}`} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">{activeBuilding.name}</p>
                      <p className="mt-1 text-[11px] capitalize text-stone-500">{activeBuilding.category.replace("-", " ")}</p>
                    </div>
                  </div>
                  <div className="inspector-grid mt-4">
                    <div><span>Grid position</span><strong>{activeBuilding.x}, {activeBuilding.y}</strong></div>
                    <div><span>Footprint</span><strong>{activeBuilding.w} × {activeBuilding.h}</strong></div>
                    {(activeBuilding.buildingId === "air_sweeper" || activeBuilding.buildingId === "firespitter") && (
                      <div><span>Facing direction</span><strong>{(["North", "North-East", "East", "South-East", "South", "South-West", "West", "North-West"][Math.round((activeBuilding.rotation ?? 0) / 45) % 8])} · {activeBuilding.rotation ?? 0}°</strong></div>
                    )}
                  </div>
                  {(activeBuilding.buildingId === "air_sweeper" || activeBuilding.buildingId === "firespitter") && (
                    <div className="mt-3 flex gap-2">
                      <button className="edit-action edit-action-primary" onClick={() => handleRotateSelected(-1)}>↶ Rotate left</button>
                      <button className="edit-action edit-action-primary" onClick={() => handleRotateSelected(1)}>↷ Rotate right</button>
                    </div>
                  )}
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <label className="edit-field"><span>X coordinate</span><input type="number" min="0" max={(activeBase?.grid ?? 44) - (activeBuilding?.w ?? 1)} value={editX} onChange={(event) => setEditX(event.target.value)} /></label>
                    <label className="edit-field"><span>Y coordinate</span><input type="number" min="0" max={(activeBase?.grid ?? 44) - (activeBuilding?.h ?? 1)} value={editY} onChange={(event) => setEditY(event.target.value)} /></label>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button className="edit-action edit-action-primary" onClick={handleMoveSelected}>Move building</button>
                    <button className="edit-action edit-action-danger" onClick={handleRemoveSelected}>Remove</button>
                  </div>
                  <p className="mt-3 text-[11px] leading-5 text-stone-500">Drag this building on the grid to move it, or use the coordinate fields for exact placement. Buildings cannot overlap or extend beyond the grid.</p>
                </div>
              ) : (
                <p className="mt-3 text-xs leading-5 text-stone-500">Select any building on the grid or in the building list to inspect its position and footprint.</p>
              )}
              {editError && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/10 p-2.5 text-[11px] leading-5 text-rose-200">{editError}</p>}
            </div>

            <div className="side-panel">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="section-kicker">Add building</p>
                <span className="text-[10px] text-stone-500">{availableBuildingDefs.length} available</span>
              </div>
              <input
                value={catalogSearch}
                onChange={(event) => setCatalogSearch(event.target.value)}
                placeholder="Search available buildings…"
                aria-label="Search available buildings"
                disabled={!activeBase}
                className="building-search mt-3"
              />
              <div className="building-list mt-3">
                {!activeBase ? (
                  <p className="p-3 text-xs text-stone-500">Generate a base to see available buildings.</p>
                ) : availableBuildingDefs.length ? availableBuildingDefs.slice(0, 50).map((definition) => {
                  const alreadyPlaced = activeBase.buildings.filter((building) => building.buildingId === definition.id).length;
                  const availableCount = (definition.count[activeBase.th] ?? 0) - alreadyPlaced;
                  return (
                    <button
                      key={definition.id}
                      onClick={() => { setBuildingToPlaceId(definition.id); setWallPaintMode(null); setSelectedBuildingId(null); setVisibleCategories((current) => current.includes(definition.category) ? current : [...current, definition.category]); setEditError(""); }}
                      className={`building-row ${buildingToPlaceId === definition.id ? "building-row-selected" : ""}`}
                    >
                      <i style={{ backgroundColor: categories.find((item) => item.id === definition.category)?.color ?? "#aaa" }} />
                      <span className="min-w-0 flex-1 truncate">{definition.name}</span>
                      <span className="text-[10px] tabular-nums text-stone-500">×{availableCount}</span>
                    </button>
                  );
                }) : <p className="p-3 text-xs text-stone-500">No more matching buildings are available to place.</p>}
              </div>
              <p className="mt-2 text-[10px] leading-4 text-stone-500">Choose a building, then click an empty tile on the grid. Drag placed buildings to reposition them. Use Paint walls or Erase walls for continuous wall edits.</p>
            </div>

            <div className="side-panel">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="section-kicker">Building index</p>
                <span className="text-[10px] text-stone-500">{filteredBuildings.length} shown</span>
              </div>
              <input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search buildings…"
                aria-label="Search buildings"
                disabled={!activeBase}
                className="building-search mt-3"
              />
              <div className="building-list mt-3">
                {!activeBase ? (
                  <p className="p-3 text-xs text-stone-500">Generate a base to browse its buildings.</p>
                ) : filteredBuildings.length ? filteredBuildings.slice(0, 80).map((building) => (
                  <button
                    key={building.id}
                    onClick={() => { setSelectedBuildingId(building.id); setBuildingToPlaceId(null); setWallPaintMode(null); setVisibleCategories((current) => current.includes(building.category) ? current : [...current, building.category]); }}
                    className={`building-row ${selectedBuildingId === building.id ? "building-row-selected" : ""}`}
                  >
                    <i style={{ backgroundColor: categories.find((item) => item.id === building.category)?.color ?? "#aaa" }} />
                    <span className="min-w-0 flex-1 truncate">{building.name}</span>
                    <span className="text-[10px] tabular-nums text-stone-500">{building.x},{building.y}</span>
                  </button>
                )) : <p className="p-3 text-xs text-stone-500">No matching buildings found.</p>}
                {filteredBuildings.length > 80 && <p className="px-3 py-2 text-[10px] text-stone-500">Showing first 80 results. Refine your search to find a specific building.</p>}
              </div>
            </div>

            <div className="side-panel">
              <p className="section-kicker">Generation notes</p>
              {activeBase?.warnings.length ? (
                <ul className="mt-3 space-y-2">{activeBase.warnings.map((warning, index) => <li key={index} className="rounded-lg border border-amber-400/15 bg-amber-400/[.06] p-3 text-xs leading-5 text-amber-200">⚠ {warning}</li>)}</ul>
              ) : activeBase ? (
                <p className="mt-3 text-xs leading-5 text-stone-400">No placement warnings were reported for this generated layout.</p>
              ) : (
                <p className="mt-3 text-xs leading-5 text-stone-500">Generation warnings and skipped building information will be shown here when available.</p>
              )}
              <div className="mt-4 border-t border-white/10 pt-4">
                <p className="text-xs font-semibold text-stone-300">How scoring works</p>
                <p className="mt-2 text-xs leading-5 text-stone-500">Scores combine ground isolation, damage coverage, directional Firespitter arcs, Air Sweeper pushback support, minimum wall-breach routes, trap approach lanes, compartments, spacing and Town Hall depth. Headings and attack arcs are geometric estimates, not battle simulation. Troop AI, target switching, Wall Breakers, Jump Spells and seasonal mechanics are not fully modelled.</p>
              </div>
            </div>

            <div className="side-panel">
              <p className="section-kicker">Your three strategies</p>
              <div className="mt-3 space-y-3">
                {strategies.map((strategy) => {
                  const result = results.find((base) => base.type === strategy.id);
                  return (
                    <button key={strategy.id} onClick={() => selectStrategy(strategy.id)} className="flex w-full items-center justify-between gap-3 rounded-lg py-1 text-left hover:bg-white/[.03]">
                      <span className="flex items-center gap-2.5"><span className={`strategy-icon strategy-${strategy.accent} !h-8 !w-8`}>{strategy.icon}</span><span><span className="block text-xs font-semibold text-stone-200">{strategy.title}</span><span className="mt-0.5 block text-[10px] text-stone-500">{result ? "Generated" : "Waiting to generate"}</span></span></span>
                      <span className="text-sm font-semibold tabular-nums text-stone-300">{result ? result.score : "—"}<span className="ml-1 text-[10px] font-normal text-stone-500">{result ? "/100" : ""}</span></span>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </section>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-5 text-[11px] text-stone-600">
          <span>CLASH LAB · HOME VILLAGE BASE DESIGNER</span>
          <span>TH7–TH19 · 3 strategy layouts per generation</span>
        </footer>
      </div>
    </main>
  );
}
