import type { BaseType, GeneratedBase, PlacedBuilding } from "@/types";

const TILE_SIZE = 16;

const CATEGORY_COLORS: Record<PlacedBuilding["category"], string> = {
  defense: "#dc7069",
  trap: "#d99a5c",
  wall: "#a7a99d",
  storage: "#e4b85c",
  resource: "#71b584",
  army: "#8b9aaf",
  other: "#b18ac0",
};

const STRATEGY_NAMES: Record<BaseType, string> = {
  loot: "Loot Protection",
  war: "CWL & War",
  balanced: "Balanced All-in-One",
};

interface ZipEntry {
  name: string;
  data: Uint8Array;
}

function slugForStrategy(type: BaseType): string {
  return type === "loot" ? "loot-protection" : type === "war" ? "cwl-war" : "balanced-all-in-one";
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function encodeCsv(rows: Array<Array<string | number>>): string {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

async function renderBasePng(base: GeneratedBase): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = base.grid * TILE_SIZE;
  canvas.height = base.grid * TILE_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser could not create a canvas for the PNG preview.");

  const size = canvas.width;
  context.fillStyle = "#292a22";
  context.fillRect(0, 0, size, size);

  context.strokeStyle = "rgba(220, 210, 185, 0.16)";
  context.lineWidth = 0.65;
  for (let i = 0; i <= base.grid; i++) {
    const position = i === base.grid ? size - 0.5 : i * TILE_SIZE + 0.5;
    context.beginPath();
    context.moveTo(position, 0);
    context.lineTo(position, size);
    context.stroke();
    context.beginPath();
    context.moveTo(0, position);
    context.lineTo(size, position);
    context.stroke();
  }

  for (const building of base.buildings) {
    if (
      building.w <= 0 || building.h <= 0 ||
      building.x < 0 || building.y < 0 ||
      building.x + building.w > base.grid ||
      building.y + building.h > base.grid
    ) continue;

    const x = building.x * TILE_SIZE;
    const y = building.y * TILE_SIZE;
    const width = building.w * TILE_SIZE;
    const height = building.h * TILE_SIZE;

    context.fillStyle = CATEGORY_COLORS[building.category];
    context.globalAlpha = building.category === "wall" ? 0.9 : 0.96;
    context.fillRect(x + 0.6, y + 0.6, Math.max(0, width - 1.2), Math.max(0, height - 1.2));
    context.globalAlpha = 1;
    context.strokeStyle = "rgba(35, 30, 22, 0.8)";
    context.lineWidth = 0.85;
    context.strokeRect(x + 0.7, y + 0.7, width - 1.4, height - 1.4);

    if (building.w >= 3 && building.h >= 3) {
      context.fillStyle = "#171811";
      context.font = "bold 8px Arial";
      context.textAlign = "center";
      context.textBaseline = "middle";
      const label = building.name.length > 13 ? building.name.slice(0, 12) + "…" : building.name;
      context.fillText(label, x + width / 2, y + height / 2, width - 4);
    }

    if (building.buildingId === "air_sweeper" || building.buildingId === "firespitter") {
      const direction = (building.rotation ?? 0) * Math.PI / 180;
      const arrowLength = Math.max(5, Math.min(width, height) * 0.38);
      context.save();
      context.translate(x + width / 2, y + height / 2);
      context.rotate(direction);
      context.strokeStyle = "#fff5d9";
      context.lineWidth = 1.8;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.beginPath();
      context.moveTo(0, arrowLength * 0.48);
      context.lineTo(0, -arrowLength * 0.42);
      context.moveTo(-arrowLength * 0.22, -arrowLength * 0.12);
      context.lineTo(0, -arrowLength * 0.42);
      context.lineTo(arrowLength * 0.22, -arrowLength * 0.12);
      context.stroke();
      context.restore();
    }
  }

  context.strokeStyle = "rgba(227, 211, 171, .8)";
  context.lineWidth = 1.5;
  context.strokeRect(1, 1, size - 2, size - 2);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Could not render a PNG preview.")), "image/png");
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function wallPlacementRows(base: GeneratedBase): Array<Array<string | number>> {
  const walls = base.buildings
    .filter((building) => building.category === "wall")
    .slice()
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const used = new Set<string>();
  const runs: Array<{ x: number; y: number; orientation: "horizontal" | "vertical"; length: number }> = [];

  // First take horizontal runs. This keeps long top and bottom wall sections together.
  const rows = [...new Set(walls.map((wall) => wall.y))].sort((a, b) => a - b);
  for (const y of rows) {
    const rowWalls = walls.filter((wall) => wall.y === y);
    const xs = rowWalls.map((wall) => wall.x).sort((a, b) => a - b);
    let start: number | null = null;
    let previous: number | null = null;
    const flush = () => {
      if (start === null || previous === null) return;
      const length = previous - start + 1;
      if (length >= 2) {
        runs.push({ x: start, y, orientation: "horizontal", length });
        for (let x = start; x <= previous; x++) used.add(`${x},${y}`);
      }
      start = null;
      previous = null;
    };
    for (const x of xs) {
      if (start === null) {
        start = x;
        previous = x;
      } else if (x === (previous as number) + 1) {
        previous = x;
      } else {
        flush();
        start = x;
        previous = x;
      }
    }
    flush();
  }

  // Then group remaining vertical sections without double-counting corners.
  const remaining = walls.filter((wall) => !used.has(`${wall.x},${wall.y}`));
  const columns = [...new Set(remaining.map((wall) => wall.x))].sort((a, b) => a - b);
  for (const x of columns) {
    const ys = remaining.filter((wall) => wall.x === x).map((wall) => wall.y).sort((a, b) => a - b);
    let start: number | null = null;
    let previous: number | null = null;
    const flush = () => {
      if (start === null || previous === null) return;
      const length = previous - start + 1;
      if (length >= 2) {
        runs.push({ x, y: start, orientation: "vertical", length });
        for (let y = start; y <= previous; y++) used.add(`${x},${y}`);
      }
      start = null;
      previous = null;
    };
    for (const y of ys) {
      if (start === null) {
        start = y;
        previous = y;
      } else if (y === (previous as number) + 1) {
        previous = y;
      } else {
        flush();
        start = y;
        previous = y;
      }
    }
    flush();
  }

  const rowsOut: Array<Array<string | number>> = [];
  for (const run of runs) {
    rowsOut.push([
      STRATEGY_NAMES[base.type], base.th, `Wall run (${run.orientation})`, "wall_run",
      run.x, run.y, run.length, 1, 1, "wall", "",
      run.orientation === "horizontal"
        ? `Place ${run.length} wall pieces from left to right, starting at (${run.x}, ${run.y}).`
        : `Place ${run.length} wall pieces from top to bottom, starting at (${run.x}, ${run.y}).`,
    ]);
  }

  for (const wall of walls) {
    if (used.has(`${wall.x},${wall.y}`)) continue;
    rowsOut.push([
      STRATEGY_NAMES[base.type], base.th, "Wall piece", "wall_piece",
      wall.x, wall.y, 1, 1, 1, "wall", "", "Place one wall piece at this coordinate.",
    ]);
  }
  return rowsOut;
}

function createCoordinateCsv(bases: GeneratedBase[]): string {
  const rows: Array<Array<string | number>> = [[
    "Strategy", "Town Hall", "Item", "Item type", "Start X", "Start Y",
    "Length (tiles)", "Width (tiles)", "Height (tiles)", "Category", "Facing (degrees)", "Placement notes",
  ]];

  for (const base of bases) {
    const regularBuildings = base.buildings
      .filter((building) => building.category !== "wall")
      .slice()
      .sort((a, b) => a.y - b.y || a.x - b.x || a.name.localeCompare(b.name));

    for (const building of regularBuildings) {
      rows.push([
        STRATEGY_NAMES[base.type], base.th, building.name, "building",
        building.x, building.y, 1, building.w, building.h, building.category,
        building.rotation ?? "",
        `Place the top-left corner at (${building.x}, ${building.y}); footprint ${building.w}×${building.h} tiles.${building.rotation === undefined ? "" : ` Facing: ${building.rotation}° clockwise from north.`}`,
      ]);
    }
    rows.push(...wallPlacementRows(base));
  }
  return encodeCsv(rows);
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(entries: ZipEntry[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;
  const date = new Date();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((Math.max(1980, date.getFullYear()) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const checksum = crc32(entry.data);
    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true); // UTF-8 filenames
    localView.setUint16(8, 0, true); // Stored without compression
    localView.setUint16(10, dosTime, true);
    localView.setUint16(12, dosDate, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, entry.data.length, true);
    localView.setUint32(22, entry.data.length, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true);
    local.set(name, 30);
    localParts.push(local, entry.data);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, dosTime, true);
    centralView.setUint16(14, dosDate, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, entry.data.length, true);
    centralView.setUint32(24, entry.data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, localOffset, true);
    central.set(name, 46);
    centralParts.push(central);
    localOffset += local.length + entry.data.length;
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  endView.setUint16(20, 0, true);

  const toOwnedArrayBuffer = (bytes: Uint8Array): ArrayBuffer => {
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    return buffer;
  };

  // BlobPart expects ArrayBuffer-backed views. Copy ZIP segments into owned
  // ArrayBuffers so TypeScript does not infer ArrayBufferLike/SharedArrayBuffer.
  const parts = [...localParts, ...centralParts, end].map(toOwnedArrayBuffer);
  return new Blob(parts, { type: "application/zip" });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadExportPack(bases: GeneratedBase[]): Promise<void> {
  if (bases.length !== 3) {
    throw new Error("Generate all three strategies before downloading the Export Pack.");
  }

  const expected = new Set<BaseType>(["loot", "war", "balanced"]);
  if (bases.some((base) => !expected.has(base.type)) || new Set(bases.map((base) => base.type)).size !== 3) {
    throw new Error("The Export Pack needs one layout for each of the three strategies.");
  }

  const townHall = bases[0].th;
  if (bases.some((base) => base.th !== townHall)) {
    throw new Error("All three layouts must use the same Town Hall level.");
  }

  const encoder = new TextEncoder();
  const exportedAt = new Date().toISOString();
  const bundle = {
    format: "clash-lab-export",
    version: 1,
    exportedAt,
    townHall,
    layouts: bases,
  };

  const entries: ZipEntry[] = [
    { name: "clash-lab-export.json", data: encoder.encode(JSON.stringify(bundle, null, 2)) },
    { name: "building-coordinate-sheet.csv", data: encoder.encode(createCoordinateCsv(bases)) },
  ];

  const summary = bases.map((base) => {
    const warningText = base.warnings.length ? base.warnings.join("; ") : "None";
    const defenderText = base.th === "TH19"
      ? `Town Hall defender: ${base.townHallDefender ?? "barbarian"}`
      : "";
    return [
      STRATEGY_NAMES[base.type],
      `Score: ${base.score}/100`,
      `Placed buildings: ${base.buildings.length}`,
      ...(defenderText ? [defenderText] : []),
      `Warnings: ${warningText}`,
    ].join("\n");
  }).join("\n\n");

  const readme = [
    "CLASH LAB · HOME VILLAGE EXPORT PACK",
    `Town Hall: ${townHall}`,
    `Exported: ${exportedAt}`,
    "",
    "FILES",
    "- clash-lab-export.json: all three layouts in one JSON backup. Use Import JSON in Clash Lab to reopen it.",
    "- building-coordinate-sheet.csv: building positions, grouped wall runs and directional defense headings for all three strategies.",
    "- Direction headings are compass degrees: 0° north, increasing clockwise.",
    "- At TH19, each layout stores its own Town Hall defender choice (Original, Barbarian Hall, Archer Hall or Wizard Hall). Archer/Wizard require level 15 in-game.",
    "- Each strategy folder contains a PNG preview and its individual JSON layout.",
    "",
    "HOW TO READ THE COORDINATES",
    "- The grid is 44 × 44 tiles. The top-left tile is (0, 0).",
    "- X increases to the right. Y increases downward.",
    "- For a building, place its top-left corner at Start X / Start Y. Width and height are measured in tiles.",
    "- Wall runs describe consecutive wall pieces. Start at the listed coordinate and continue in the listed direction for Length tiles.",
    "",
    "IMPORTANT",
    "- These files are reference and backup files. They do not directly import a base into Clash of Clans.",
    "- Use the PNG as a visual guide and the CSV to place buildings by coordinate.",
    "- Check each layout's JSON warnings. Some building footprints may be unverified in the source data.",
    "",
    summary,
  ].join("\n");

  entries.push({ name: "README.txt", data: encoder.encode(readme) });

  for (const base of bases) {
    const folder = `${townHall.toLowerCase()}/${slugForStrategy(base.type)}`;
    const png = await renderBasePng(base);
    entries.push({ name: `${folder}/preview.png`, data: png });
    entries.push({ name: `${folder}/layout.json`, data: encoder.encode(JSON.stringify(base, null, 2)) });
  }

  const zip = zipStored(entries);
  triggerDownload(zip, `clash-lab-${townHall.toLowerCase()}-export-pack.zip`);
}

export async function downloadLayoutPng(base: GeneratedBase): Promise<void> {
  const png = await renderBasePng(base);
  const ownedBuffer = new ArrayBuffer(png.byteLength);
  new Uint8Array(ownedBuffer).set(png);
  const blob = new Blob([ownedBuffer], { type: "image/png" });
  triggerDownload(blob, `clash-lab-${base.th.toLowerCase()}-${slugForStrategy(base.type)}.png`);
}

export function downloadLayoutJson(base: GeneratedBase): void {
  const blob = new Blob([JSON.stringify(base, null, 2)], { type: "application/json" });
  triggerDownload(blob, `clash-lab-${base.th.toLowerCase()}-${slugForStrategy(base.type)}.json`);
}
