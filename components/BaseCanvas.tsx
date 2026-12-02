"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Base, BuildingCategory, PlacedBuilding } from "@/types";

const GRID_SIZE = 44;
const TILE_SIZE = 15;
const CANVAS_SIZE = GRID_SIZE * TILE_SIZE;

const CATEGORY_COLORS: Record<BuildingCategory, string> = {
  defense: "#dc7069",
  trap: "#d99a5c",
  wall: "#a7a99d",
  storage: "#e4b85c",
  resource: "#71b584",
  army: "#8b9aaf",
  other: "#b18ac0",
};

type WallPaintMode = "paint" | "erase" | null;

interface DragPreview {
  id: string;
  x: number;
  y: number;
}

type CanvasGesture =
  | {
      kind: "drag";
      pointerId: number;
      building: PlacedBuilding;
      startTileX: number;
      startTileY: number;
    }
  | {
      kind: "wall";
      pointerId: number;
    };

interface BaseCanvasProps {
  base: Base;
  selectedBuildingId: string | null;
  onSelectBuilding: (buildingId: string | null) => void;
  visibleCategories: BuildingCategory[];
  showLabels: boolean;
  showGrid: boolean;
  zoom: number;
  placingBuilding: boolean;
  onGridClick: (x: number, y: number) => void;
  onMoveBuilding: (buildingId: string, x: number, y: number) => void;
  wallPaintMode: WallPaintMode;
  onWallStrokeStart: () => void;
  onWallPaintAt: (x: number, y: number) => void;
  onWallStrokeEnd: () => void;
}

export default function BaseCanvas({
  base,
  selectedBuildingId,
  onSelectBuilding,
  visibleCategories,
  showLabels,
  showGrid,
  zoom,
  placingBuilding,
  onGridClick,
  onMoveBuilding,
  wallPaintMode,
  onWallStrokeStart,
  onWallPaintAt,
  onWallStrokeEnd,
}: BaseCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gestureRef = useRef<CanvasGesture | null>(null);
  const lastPaintedTileRef = useRef<string | null>(null);
  const dragPreviewRef = useRef<DragPreview | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = CANVAS_SIZE * dpr;
    canvas.height = CANVAS_SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#292a22";
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    if (showGrid) {
      ctx.strokeStyle = "rgba(220, 210, 185, 0.16)";
      ctx.lineWidth = 0.65;
      for (let i = 0; i <= GRID_SIZE; i++) {
        const position = i === GRID_SIZE ? CANVAS_SIZE - 0.5 : i * TILE_SIZE + 0.5;
        ctx.beginPath();
        ctx.moveTo(position, 0);
        ctx.lineTo(position, CANVAS_SIZE);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, position);
        ctx.lineTo(CANVAS_SIZE, position);
        ctx.stroke();
      }
    }

    for (const building of base.buildings) {
      if (!visibleCategories.includes(building.category)) continue;

      const preview = dragPreview?.id === building.id ? dragPreview : null;
      const displayX = preview?.x ?? building.x;
      const displayY = preview?.y ?? building.y;
      const x = displayX * TILE_SIZE;
      const y = displayY * TILE_SIZE;
      const width = building.w * TILE_SIZE;
      const height = building.h * TILE_SIZE;

      if (
        displayX < 0 || displayY < 0 ||
        displayX + building.w > GRID_SIZE ||
        displayY + building.h > GRID_SIZE
      ) continue;

      const previewOverlaps = preview
        ? base.buildings.some((other) => {
            if (other.id === building.id) return false;
            return (
              displayX < other.x + other.w &&
              displayX + building.w > other.x &&
              displayY < other.y + other.h &&
              displayY + building.h > other.y
            );
          })
        : false;

      ctx.fillStyle = CATEGORY_COLORS[building.category];
      ctx.globalAlpha = preview ? 0.68 : building.category === "wall" ? 0.9 : 0.96;
      ctx.fillRect(x + 0.6, y + 0.6, Math.max(0, width - 1.2), Math.max(0, height - 1.2));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = previewOverlaps ? "#ff7770" : "rgba(35, 30, 22, 0.8)";
      ctx.lineWidth = previewOverlaps ? 2.2 : 0.85;
      if (previewOverlaps) ctx.setLineDash([4, 3]);
      ctx.strokeRect(x + 0.7, y + 0.7, width - 1.4, height - 1.4);
      if (previewOverlaps) ctx.setLineDash([]);

      const selected = building.id === selectedBuildingId;
      if (selected || preview) {
        ctx.save();
        ctx.shadowColor = previewOverlaps ? "#ff7770" : "#fff0ad";
        ctx.shadowBlur = preview ? 7 : 12;
        ctx.strokeStyle = previewOverlaps ? "#ff7770" : "#fff0ad";
        ctx.lineWidth = preview ? 2 : 3;
        ctx.strokeRect(x + 1.5, y + 1.5, width - 3, height - 3);
        ctx.restore();
      }

      if ((showLabels && building.w >= 3 && building.h >= 3) || selected) {
        ctx.fillStyle = "#171811";
        ctx.font = "bold 8px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const label = building.name.length > 13 ? building.name.slice(0, 12) + "…" : building.name;
        ctx.fillText(label, x + width / 2, y + height / 2, width - 4);
      }

      if (building.buildingId === "air_sweeper" || building.buildingId === "firespitter") {
        const direction = (building.rotation ?? 0) * Math.PI / 180;
        const arrowLength = Math.max(5, Math.min(width, height) * 0.38);
        ctx.save();
        ctx.translate(x + width / 2, y + height / 2);
        ctx.rotate(direction);
        ctx.strokeStyle = "#fff5d9";
        ctx.fillStyle = "#fff5d9";
        ctx.lineWidth = 1.8;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(0, arrowLength * 0.48);
        ctx.lineTo(0, -arrowLength * 0.42);
        ctx.moveTo(-arrowLength * 0.22, -arrowLength * 0.12);
        ctx.lineTo(0, -arrowLength * 0.42);
        ctx.lineTo(arrowLength * 0.22, -arrowLength * 0.12);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.strokeStyle = "rgba(227, 211, 171, .8)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, CANVAS_SIZE - 2, CANVAS_SIZE - 2);
  }, [base, selectedBuildingId, visibleCategories, showLabels, showGrid, dragPreview]);

  function getTileAtPointer(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const tileX = Math.floor(((event.clientX - rect.left) / rect.width) * GRID_SIZE);
    const tileY = Math.floor(((event.clientY - rect.top) / rect.height) * GRID_SIZE);
    if (tileX < 0 || tileY < 0 || tileX >= GRID_SIZE || tileY >= GRID_SIZE) return null;
    return { x: tileX, y: tileY };
  }

  function getBuildingAtTile(x: number, y: number) {
    return [...base.buildings].reverse().find((building) =>
      visibleCategories.includes(building.category) &&
      x >= building.x && x < building.x + building.w &&
      y >= building.y && y < building.y + building.h
    ) ?? null;
  }

  function updateCanvasHover(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas || gestureRef.current) return;
    const tile = getTileAtPointer(event);
    const building = tile ? getBuildingAtTile(tile.x, tile.y) : null;

    canvas.style.cursor = placingBuilding || wallPaintMode
      ? "crosshair"
      : building
        ? "grab"
        : "default";
    canvas.title = placingBuilding
      ? "Click an empty tile to place the selected building"
      : wallPaintMode === "paint"
        ? "Drag across empty tiles to paint walls"
        : wallPaintMode === "erase"
          ? "Drag across wall tiles to erase them"
          : building
            ? `Drag to move ${building.name} · ${building.w} × ${building.h} · grid ${building.x}, ${building.y}`
            : "Click a building to inspect it, or drag a building to move it";
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0) return;
    const tile = getTileAtPointer(event);
    if (!tile) return;

    if (placingBuilding) {
      onGridClick(tile.x, tile.y);
      return;
    }

    if (wallPaintMode) {
      gestureRef.current = { kind: "wall", pointerId: event.pointerId };
      lastPaintedTileRef.current = null;
      event.currentTarget.setPointerCapture(event.pointerId);
      onWallStrokeStart();
      handleWallTile(tile.x, tile.y);
      return;
    }

    const building = getBuildingAtTile(tile.x, tile.y);
    onSelectBuilding(building?.id ?? null);
    if (!building) return;

    gestureRef.current = {
      kind: "drag",
      pointerId: event.pointerId,
      building,
      startTileX: tile.x,
      startTileY: tile.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.style.cursor = "grabbing";
  }

  function handleWallTile(x: number, y: number) {
    const key = `${x},${y}`;
    if (lastPaintedTileRef.current === key) return;
    lastPaintedTileRef.current = key;
    onWallPaintAt(x, y);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const gesture = gestureRef.current;
    if (gesture && gesture.pointerId === event.pointerId) {
      const tile = getTileAtPointer(event);
      if (!tile) return;

      if (gesture.kind === "wall") {
        handleWallTile(tile.x, tile.y);
        return;
      }

      const x = Math.max(
        0,
        Math.min(
          GRID_SIZE - gesture.building.w,
          gesture.building.x + tile.x - gesture.startTileX
        )
      );
      const y = Math.max(
        0,
        Math.min(
          GRID_SIZE - gesture.building.h,
          gesture.building.y + tile.y - gesture.startTileY
        )
      );
      const preview = { id: gesture.building.id, x, y };
      dragPreviewRef.current = preview;
      setDragPreview(preview);
      return;
    }

    updateCanvasHover(event);
  }

  function finishPointerGesture(event: ReactPointerEvent<HTMLCanvasElement>) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;

    gestureRef.current = null;
    if (gesture.kind === "wall") {
      lastPaintedTileRef.current = null;
      onWallStrokeEnd();
      updateCanvasHover(event);
      return;
    }

    const preview = dragPreviewRef.current;
    dragPreviewRef.current = null;
    setDragPreview(null);
    if (
      preview &&
      (preview.x !== gesture.building.x || preview.y !== gesture.building.y)
    ) {
      onMoveBuilding(gesture.building.id, preview.x, preview.y);
    }
    updateCanvasHover(event);
  }

  function handleDownloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const anchor = document.createElement("a");
    anchor.href = canvas.toDataURL("image/png");
    anchor.download = `clash-lab-${base.th.toLowerCase()}-${base.type}.png`;
    anchor.click();
  }

  return (
    <div className="base-canvas-frame" style={{ width: `${zoom}%` }}>
      <button type="button" className="canvas-download" onClick={handleDownloadPng} title="Download the visible base as a PNG">
        ↓ PNG
      </button>
      <canvas
        ref={canvasRef}
        className="base-canvas"
        style={{ width: "100%", touchAction: "none" }}
        role="application"
        aria-label={`Clash of Clans ${base.th} ${base.type} base layout. Drag buildings to move them, or use wall paint mode.`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointerGesture}
        onPointerCancel={finishPointerGesture}
        onPointerLeave={(event) => {
          if (!gestureRef.current) updateCanvasHover(event);
        }}
      />
    </div>
  );
}
