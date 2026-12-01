
"use client";

import { useEffect, useRef } from "react";
import type { Base, BuildingCategory } from "@/types";

const GRID_SIZE = 44;
const TILE_SIZE = 15;
const CANVAS_SIZE = GRID_SIZE * TILE_SIZE;

const CATEGORY_COLORS: Record<BuildingCategory, string> = {
  defense: "#ef4444",
  trap: "#f97316",
  wall: "#475569",
  storage: "#eab308",
  resource: "#22c55e",
  army: "#3b82f6",
  other: "#64748b",
};

interface BaseCanvasProps {
  base: Base;
}

export default function BaseCanvas({ base }: BaseCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) return;

    const ctx = canvas.getContext("2d");

    if (!ctx) return;

    // Support high-resolution displays.
    const dpr = Math.max(window.devicePixelRatio || 1, 1);

    canvas.width = CANVAS_SIZE * dpr;
    canvas.height = CANVAS_SIZE * dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Draw the grid background.
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Draw horizontal and vertical grid lines.
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 0.7;

    for (let i = 0; i <= GRID_SIZE; i++) {
      const position =
        i === GRID_SIZE
          ? CANVAS_SIZE - 0.5
          : i * TILE_SIZE + 0.5;

      ctx.beginPath();
      ctx.moveTo(position, 0);
      ctx.lineTo(position, CANVAS_SIZE);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, position);
      ctx.lineTo(CANVAS_SIZE, position);
      ctx.stroke();
    }

    // Draw every placed building.
    for (const building of base.buildings) {
      const x = building.x * TILE_SIZE;
      const y = building.y * TILE_SIZE;

      const width = building.w * TILE_SIZE;
      const height = building.h * TILE_SIZE;

      // Skip invalid building positions.
      if (
        building.w <= 0 ||
        building.h <= 0 ||
        building.x < 0 ||
        building.y < 0 ||
        building.x + building.w > GRID_SIZE ||
        building.y + building.h > GRID_SIZE
      ) {
        continue;
      }

      // Draw the building rectangle.
      ctx.fillStyle = CATEGORY_COLORS[building.category];

      ctx.fillRect(x, y, width, height);

      // Draw the building border.
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;

      ctx.strokeRect(x, y, width, height);

      // Draw labels for sufficiently large buildings.
      if (building.w >= 3 && building.h >= 3) {
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 9px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        ctx.fillText(
          building.name,
          x + width / 2,
          y + height / 2,
          width - 4
        );
      }
    }

    // Draw the outer grid border.
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, CANVAS_SIZE - 2, CANVAS_SIZE - 2);

  }, [base]);

  return (
    <canvas
      ref={canvasRef}
      className="block h-auto w-full max-w-[660px] rounded-lg border border-slate-300"
      role="img"
      aria-label={`Clash of Clans ${base.th} ${base.type} base layout`}
    />
  );
}
