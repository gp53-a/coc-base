
"use client";

import { useState } from "react";
import type { TownHallLevel, BaseType } from "@/types";

const townHallLevels: TownHallLevel[] = [
  "TH7", "TH8", "TH9", "TH10", "TH11",
  "TH12", "TH13", "TH14", "TH15", "TH16",
  "TH17", "TH18", "TH19",
];

const baseTypes: {
  value: BaseType;
  label: string;
  description: string;
}[] = [
  {
    value: "war",
    label: "War Base",
    description: "Protect your Town Hall and defend against attacks.",
  },
  {
    value: "ground",
    label: "Ground Base",
    description: "Focus on protecting against ground attacks.",
  },
  {
    value: "air",
    label: "Air Base",
    description: "Focus on protecting against air attacks.",
  },
  {
    value: "builder",
    label: "Builder Base",
    description: "Design a Builder Base layout.",
  },
];

export default function Home() {
  const [townHall, setTownHall] =
    useState<TownHallLevel>("TH13");

  const [baseType, setBaseType] =
    useState<BaseType>("war");

  const [notice, setNotice] = useState("");

  function handleGenerate() {
    setNotice(
      `Selected ${townHall} ${baseType} base. The generation engine will be connected in Step 5.`
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-white">

      <div className="mx-auto max-w-6xl">

        {/* Header */}
        <header className="mb-10">
          <p className="mb-2 text-sm font-semibold uppercase tracking-widest text-blue-400">
            Clash of Clans
          </p>

          <h1 className="text-4xl font-bold tracking-tight">
            Base Designer
          </h1>

          <p className="mt-3 text-slate-400">
            Design and generate strategic base layouts.
          </p>
        </header>

        {/* Configuration panel */}
        <section className="rounded-2xl border border-slate-700 bg-slate-900 p-6">

          <h2 className="mb-6 text-xl font-bold">
            Configure Your Base
          </h2>

          <div className="grid gap-6 md:grid-cols-2">

            {/* Town Hall selection */}
            <div>
              <label
                htmlFor="townHall"
                className="mb-2 block text-sm font-medium text-slate-300"
              >
                Town Hall Level
              </label>

              <select
                id="townHall"
                value={townHall}
                onChange={(event) =>
                  setTownHall(event.target.value as TownHallLevel)
                }
                className="w-full rounded-lg border border-slate-600 bg-slate-800 px-4 py-3 text-white outline-none focus:border-blue-500"
              >
                {townHallLevels.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </div>

            {/* Base type selection */}
            <div>
              <label
                htmlFor="baseType"
                className="mb-2 block text-sm font-medium text-slate-300"
              >
                Base Type
              </label>

              <select
                id="baseType"
                value={baseType}
                onChange={(event) =>
                  setBaseType(event.target.value as BaseType)
                }
                className="w-full rounded-lg border border-slate-600 bg-slate-800 px-4 py-3 text-white outline-none focus:border-blue-500"
              >
                {baseTypes.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>

          </div>

          {/* Selected base description */}
          <div className="mt-6 rounded-lg bg-slate-800 p-4">
            <p className="text-sm font-semibold text-blue-400">
              Your Selection
            </p>

            <p className="mt-1 text-lg font-bold">
              {townHall} ·{" "}
              {baseTypes.find((type) => type.value === baseType)?.label}
            </p>

            <p className="mt-1 text-sm text-slate-400">
              {baseTypes.find((type) => type.value === baseType)?.description}
            </p>
          </div>

          {/* Generate button */}
          <button
            onClick={handleGenerate}
            className="mt-6 w-full rounded-lg bg-blue-600 px-6 py-3 font-semibold text-white transition hover:bg-blue-500 md:w-auto"
          >
            Generate Base
          </button>

          {notice && (
            <p className="mt-4 rounded-lg bg-blue-950 p-3 text-sm text-blue-200">
              {notice}
            </p>
          )}

        </section>

        {/* Results section */}
        <section className="mt-10">

          <div className="mb-5">
            <h2 className="text-2xl font-bold">
              Generated Bases
            </h2>

            <p className="mt-2 text-sm text-slate-400">
              Your three highest-scoring layouts will appear here.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">

            {[1, 2, 3].map((number) => (
              <div
                key={number}
                className="flex min-h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-600 bg-slate-900 p-6 text-center"
              >
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-800 text-xl font-bold text-blue-400">
                  {number}
                </div>

                <h3 className="font-semibold">
                  Base Preview {number}
                </h3>

                <p className="mt-2 text-sm text-slate-500">
                  Waiting for the generation algorithm.
                </p>
              </div>
            ))}

          </div>

        </section>

        {/* Footer */}
        <footer className="mt-12 border-t border-slate-800 pt-6 text-center text-sm text-slate-500">
          Clash of Clans Base Designer · Built with Next.js and TypeScript
        </footer>

      </div>

    </main>
  );
}
