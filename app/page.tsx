
"use client";

import { useState } from "react";

import BaseCanvas from "@/components/BaseCanvas";

import { generateBases } from "@/lib/generator";

import type {
  GeneratedBase,
  TownHallLevel,
  BaseType,
} from "@/types";

const townHallLevels: TownHallLevel[] = [
  "TH7", "TH8", "TH9", "TH10", "TH11",
  "TH12", "TH13", "TH14", "TH15", "TH16",
  "TH17", "TH18", "TH19",
];

const strategyInfo: Record<
  BaseType,
  {
    title: string;
    description: string;
    color: string;
  }
> = {
  loot: {
    title: "Loot Protection",
    description:
      "Prioritizes storage protection and resource security.",
    color: "text-emerald-400",
  },

  war: {
    title: "CWL & War",
    description:
      "Prioritizes Town Hall depth and defensive coverage.",
    color: "text-red-400",
  },

  balanced: {
    title: "Balanced All-in-One",
    description:
      "Balances resource protection and Town Hall defense.",
    color: "text-blue-400",
  },
};

export default function Home() {

  const [townHall, setTownHall] =
    useState<TownHallLevel>("TH13");

  const [results, setResults] =
    useState<GeneratedBase[]>([]);

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  async function handleGenerate() {

    setLoading(true);

    setError("");

    setResults([]);

    try {

      const generated = await generateBases(townHall);

      setResults(generated);

    } catch (err) {

      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong during generation."
      );

    } finally {

      setLoading(false);

    }
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-white">

      <div className="mx-auto max-w-7xl">

        {/* Header */}
        <header className="mb-10">

          <p className="mb-2 text-sm font-semibold uppercase tracking-widest text-blue-400">
            Clash of Clans
          </p>

          <h1 className="text-4xl font-bold tracking-tight">
            Home Village Base Designer
          </h1>

          <p className="mt-3 text-slate-400">
            Generate three different strategic base layouts.
          </p>

        </header>

        {/* Configuration */}
        <section className="rounded-2xl border border-slate-700 bg-slate-900 p-6">

          <h2 className="mb-6 text-xl font-bold">
            Configure Your Base
          </h2>

          <div className="max-w-sm">

            <label
              htmlFor="townHall"
              className="mb-2 block text-sm font-medium text-slate-300"
            >
              Town Hall Level
            </label>

            <select
              id="townHall"
              value={townHall}
              disabled={loading}
              onChange={(event) => {
                setTownHall(
                  event.target.value as TownHallLevel
                );
                setResults([]);
              }}
              className="w-full rounded-lg border border-slate-600 bg-slate-800 px-4 py-3 text-white outline-none focus:border-blue-500"
            >

              {townHallLevels.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}

            </select>

          </div>

          <button
            onClick={handleGenerate}
            disabled={loading}
            className="mt-6 rounded-lg bg-blue-600 px-8 py-3 font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? "Generating 600 layouts..."
              : "Generate 3 Bases"}
          </button>

          {loading && (
            <p className="mt-4 text-sm text-blue-300">
              Creating and scoring 200 candidates for each strategy.
              Please keep this page open.
            </p>
          )}

          {error && (
            <p className="mt-4 rounded-lg bg-red-950 p-3 text-sm text-red-300">
              {error}
            </p>
          )}

        </section>

        {/* Generated results */}
        <section className="mt-10">

          <div className="mb-6">

            <h2 className="text-2xl font-bold">
              Your Generated Bases
            </h2>

            <p className="mt-2 text-sm text-slate-400">
              One independently scored result from each strategy.
            </p>

          </div>

          {results.length === 0 && !loading && (
            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900 p-10 text-center">

              <h3 className="text-lg font-semibold">
                No bases generated yet
              </h3>

              <p className="mt-2 text-sm text-slate-400">
                Select a Town Hall level and click Generate 3 Bases.
              </p>

            </div>
          )}

          <div className="grid gap-6 xl:grid-cols-3">

            {results.map((base) => {

              const info = strategyInfo[base.type];

              return (
                <article
                  key={base.type}
                  className="min-w-0 rounded-xl border border-slate-700 bg-slate-900 p-4"
                >

                  <div className="mb-4 flex items-start justify-between gap-2">

                    <div>

                      <h3 className={`text-lg font-bold ${info.color}`}>
                        {info.title}
                      </h3>

                      <p className="mt-1 text-xs text-slate-400">
                        {info.description}
                      </p>

                    </div>

                    <div className="shrink-0 rounded-lg bg-slate-800 px-3 py-2 text-center">

                      <p className="text-xl font-bold text-white">
                        {base.score}
                      </p>

                      <p className="text-xs text-slate-400">
                        /100
                      </p>

                    </div>

                  </div>

                  <BaseCanvas base={base} />

                  <div className="mt-4 space-y-2 text-xs text-slate-400">

                    <p>
                      Town Hall: {base.th}
                    </p>

                    <p>
                      Buildings placed: {base.buildings.length}
                    </p>

                    {base.warnings.map((warning, index) => (
                      <p
                        key={index}
                        className="rounded-md bg-amber-950 p-2 text-amber-300"
                      >
                        {warning}
                      </p>
                    ))}

                  </div>

                </article>
              );
            })}

          </div>

        </section>

        <footer className="mt-12 border-t border-slate-800 pt-6 text-center text-sm text-slate-500">
          Clash of Clans Home Village Base Designer
        </footer>

      </div>

    </main>
  );
}
