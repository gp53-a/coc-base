"use client";

import { useEffect, useRef } from "react";
import type { MouseEvent } from "react";
import type { Base, BuildingCategory } from "@/types";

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
}: BaseCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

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

      const x = building.x * TILE_SIZE;
      const y = building.y * TILE_SIZE;
      const width = building.w * TILE_SIZE;
      const height = building.h * TILE_SIZE;

      if (
        building.w <= 0 || building.h <= 0 ||
        building.x < 0 || building.y < 0 ||
        building.x + building.w > GRID_SIZE ||
        building.y + building.h > GRID_SIZE
      ) continue;

      ctx.fillStyle = CATEGORY_COLORS[building.category];
      ctx.globalAlpha = building.category === "wall" ? 0.9 : 0.96;
      ctx.fillRect(x + 0.6, y + 0.6, Math.max(0, width - 1.2), Math.max(0, height - 1.2));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(35, 30, 22, 0.8)";
      ctx.lineWidth = 0.85;
      ctx.strokeRect(x + 0.7, y + 0.7, width - 1.4, height - 1.4);

      const selected = building.id === selectedBuildingId;
      if (selected) {
        ctx.save();
        ctx.shadowColor = "#fff0ad";
        ctx.shadowBlur = 12;
        ctx.strokeStyle = "#fff0ad";
        ctx.lineWidth = 3;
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
    }

    ctx.strokeStyle = "rgba(227, 211, 171, .8)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, CANVAS_SIZE - 2, CANVAS_SIZE - 2);
  }, [base, selectedBuildingId, visibleCategories, showLabels, showGrid]);

  function getTileAtPointer(event: MouseEvent<HTMLCanvasElement>) {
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

  function getBuildingAtPointer(event: MouseEvent<HTMLCanvasElement>) {
    const tile = getTileAtPointer(event);
    return tile ? getBuildingAtTile(tile.x, tile.y) : null;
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
        style={{ width: "100%" }}
        role="img"
        aria-label={`Clash of Clans ${base.th} ${base.type} base layout. Select a building to inspect it.`}
        onClick={(event) => {
          const tile = getTileAtPointer(event);
          if (!tile) return;
          if (placingBuilding) {
            onGridClick(tile.x, tile.y);
            return;
          }
          onSelectBuilding(getBuildingAtTile(tile.x, tile.y)?.id ?? null);
        }}
        onMouseMove={(event) => {
          const building = getBuildingAtPointer(event);
          const canvas = canvasRef.current;
          if (canvas) {
            canvas.style.cursor = placingBuilding ? "crosshair" : building ? "pointer" : "default";
            canvas.title = placingBuilding
              ? "Click an empty tile to place the selected building"
              : building
                ? `${building.name} · ${building.w} × ${building.h} · grid ${building.x}, ${building.y}`
                : "Click a building to inspect it";
          }
        }}
        onMouseLeave={() => {
          const canvas = canvasRef.current;
          if (canvas) {
            canvas.style.cursor = placingBuilding ? "crosshair" : "default";
            canvas.title = placingBuilding ? "Click an empty tile to place the selected building" : "Click a building to inspect it";
          }
        }}
      />
    </div>
  );
}
