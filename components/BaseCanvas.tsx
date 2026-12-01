"use client";

import { useEffect, useRef } from "react";
import type { Base, BuildingCategory } from "@/types";

const GRID_SIZE = 44;
const TILE_SIZE = 15;
const CANVAS_SIZE = GRID_SIZE * TILE_SIZE;

const CATEGORY_COLORS: Record<BuildingCategory, string> = {
  defense: "#d85d68",
  trap: "#d98245",
  wall: "#66758b",
  storage: "#d6a943",
  resource: "#4b9c78",
  army: "#5489c4",
  other: "#8b78bd",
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

    const dpr = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = CANVAS_SIZE * dpr;
    canvas.height = CANVAS_SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#172333";
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.19)";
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

    for (const building of base.buildings) {
      const x = building.x * TILE_SIZE;
      const y = building.y * TILE_SIZE;
      const width = building.w * TILE_SIZE;
      const height = building.h * TILE_SIZE;
      if (building.w <= 0 || building.h <= 0 || building.x < 0 || building.y < 0 ||
        building.x + building.w > GRID_SIZE || building.y + building.h > GRID_SIZE) continue;

      ctx.fillStyle = CATEGORY_COLORS[building.category];
      ctx.globalAlpha = building.category === "wall" ? 0.88 : 0.94;
      ctx.fillRect(x + 0.6, y + 0.6, Math.max(0, width - 1.2), Math.max(0, height - 1.2));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(235, 244, 255, 0.58)";
      ctx.lineWidth = 0.85;
      ctx.strokeRect(x + 0.7, y + 0.7, width - 1.4, height - 1.4);

      if (building.w >= 3 && building.h >= 3) {
        ctx.fillStyle = "rgba(255,255,255,.92)";
        ctx.font = "bold 8px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const label = building.name.length > 13 ? building.name.slice(0, 12) + "…" : building.name;
        ctx.fillText(label, x + width / 2, y + height / 2, width - 4);
      }
    }

    ctx.strokeStyle = "rgba(186, 211, 232, .65)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, CANVAS_SIZE - 2, CANVAS_SIZE - 2);
  }, [base]);

  return (
    <canvas
      ref={canvasRef}
      className="block h-auto w-full max-w-[680px] rounded-lg"
      role="img"
      aria-label={`Clash of Clans ${base.th} ${base.type} base layout`}
    />
  );
}
