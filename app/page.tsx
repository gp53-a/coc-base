"use client";

import { useMemo, useState } from "react";
import BaseCanvas from "@/components/BaseCanvas";
import { generateBases } from "@/lib/generator";
import { TOWN_HALL_LEVELS } from "@/types";
import type { BaseType, GeneratedBase, TownHallLevel } from "@/types";

const strategies: { id: BaseType; title: string; short: string; description: string; accent: string; icon: string }[] = [
  { id: "loot", title: "Loot Protection", short: "LOOT", description: "Keep storages protected and make resource raids harder.", accent: "emerald", icon: "◈" },
  { id: "war", title: "CWL & War", short: "WAR", description: "Prioritize Town Hall safety and defensive coverage.", accent: "rose", icon: "⚔" },
  { id: "balanced", title: "Balanced All-in-One", short: "BALANCED", description: "A practical mix of resource security and defensive depth.", accent: "sky", icon: "✦" },
];

const legend = [
  ["Defense", "#ef6262"], ["Storage", "#e7b84e"], ["Resource", "#55b985"],
  ["Army", "#6ca8e8"], ["Trap", "#e88c4e"], ["Wall", "#8794a8"], ["Other", "#a78bfa"],
];

export default function Home() {
  const [townHall, setTownHall] = useState<TownHallLevel>("TH13");
  const [results, setResults] = useState<GeneratedBase[]>([]);
  const [activeType, setActiveType] = useState<BaseType>("loot");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const activeBase = useMemo(() => results.find((base) => base.type === activeType), [results, activeType]);
  const activeStrategy = strategies.find((strategy) => strategy.id === activeType)!;

  async function handleGenerate() {
    setLoading(true);
    setError("");
    try {
      const generated = await generateBases(townHall);
      setResults(generated);
      setActiveType("loot");
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Something went wrong while generating your layouts.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="app-shell min-h-screen text-white">
      <div className="mx-auto max-w-[1440px] px-4 pb-12 pt-5 sm:px-7 lg:px-10">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex items-center gap-3">
            <div className="brand-mark">C</div>
            <div>
              <p className="text-sm font-bold tracking-wide text-white">CLASH LAB</p>
              <p className="text-[11px] uppercase tracking-[.22em] text-slate-500">Home Village Base Designer</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-3 py-1.5 text-xs font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            HOME VILLAGE · TH7–TH19
          </div>
        </header>

        <section className="flex flex-col justify-between gap-6 py-8 md:flex-row md:items-end">
          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[.25em] text-sky-400">Base engineering studio</p>
            <h1 className="max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">Build a base that fits<br className="hidden sm:block" /> your battle plan.</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400">Generate three distinct layouts, compare their scores, and inspect each design on a full-size village grid.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-2 block text-[11px] font-bold uppercase tracking-[.18em] text-slate-500">Town Hall level</span>
              <select value={townHall} disabled={loading} onChange={(event) => setTownHall(event.target.value as TownHallLevel)} className="control-select">
                {TOWN_HALL_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
              </select>
            </label>
            <button onClick={handleGenerate} disabled={loading} className="generate-button">
              <span>{loading ? "◌" : "✦"}</span>
              {loading ? "Generating layouts…" : results.length ? "Regenerate bases" : "Generate 3 bases"}
            </button>
          </div>
        </section>

        {loading && (
          <div className="mb-5 rounded-xl border border-sky-400/20 bg-sky-400/5 px-4 py-3 text-sm text-sky-200">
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
              {results.length > 0 && <span className="rounded-full border border-white/10 px-3 py-1 text-[11px] text-slate-400">3 layouts ready</span>}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {strategies.map((strategy, index) => {
                const result = results.find((base) => base.type === strategy.id);
                const selected = activeType === strategy.id;
                return (
                  <button key={strategy.id} onClick={() => setActiveType(strategy.id)} className={`strategy-tab ${selected ? "strategy-tab-active" : ""}`} aria-pressed={selected}>
                    <div className="flex items-center justify-between">
                      <span className={`strategy-icon strategy-${strategy.accent}`}>{strategy.icon}</span>
                      <span className="text-[10px] font-semibold tracking-widest text-slate-500">0{index + 1}</span>
                    </div>
                    <span className="mt-3 block text-sm font-semibold text-white">{strategy.title}</span>
                    <span className="mt-1 block text-xs text-slate-500">{result ? `Score · ${result.score}/100` : strategy.short + " STRATEGY"}</span>
                  </button>
                );
              })}
            </div>

            <div className="canvas-panel mt-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
                <div>
                  <p className="text-sm font-semibold text-white">{activeBase ? activeStrategy.title : "Village preview"}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{activeBase ? `${activeBase.th} · ${activeBase.buildings.length} placed buildings` : `Select ${townHall} and generate your first layouts`}</p>
                </div>
                <span className="rounded-md border border-white/10 bg-white/[.03] px-2.5 py-1 text-[10px] font-bold tracking-widest text-slate-400">44 × 44 GRID</span>
              </div>
              <div className="canvas-stage">
                {activeBase ? <BaseCanvas base={activeBase} /> : (
                  <div className="empty-preview">
                    <div className="empty-grid">⌗</div>
                    <p className="mt-4 text-sm font-semibold text-slate-300">Your village starts here</p>
                    <p className="mt-1 max-w-xs text-center text-xs leading-5 text-slate-500">Generate three strategies to preview your base layouts on the grid.</p>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-white/10 px-4 py-3 sm:px-5">
                {legend.map(([name, color]) => <span key={name} className="inline-flex items-center gap-1.5 text-[10px] text-slate-400"><i className="h-2 w-2 rounded-sm" style={{ backgroundColor: color }} />{name}</span>)}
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
                      <p className="text-sm font-medium text-slate-300">Strategy score</p>
                      <p className="mt-1 text-xs text-slate-500">Heuristic layout rating</p>
                    </div>
                    <div className="text-right"><span className="text-4xl font-bold tracking-tight text-white">{activeBase.score}</span><span className="text-sm text-slate-500"> /100</span></div>
                  </div>
                  <div className="score-track mt-3"><div className="score-fill" style={{ width: `${Math.max(0, Math.min(100, activeBase.score))}%` }} /></div>
                  <p className="mt-4 text-sm leading-6 text-slate-400">{activeStrategy.description}</p>
                  <div className="stat-grid mt-5">
                    <div className="stat-tile"><span>Town Hall</span><strong>{activeBase.th}</strong></div>
                    <div className="stat-tile"><span>Buildings placed</span><strong>{activeBase.buildings.length}</strong></div>
                  </div>
                </>
              ) : (
                <div className="mt-5 rounded-lg border border-dashed border-white/10 p-5 text-center">
                  <p className="text-sm font-medium text-slate-300">No layout selected yet</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">Your strategy score and placement summary will appear here.</p>
                </div>
              )}
            </div>

            <div className="side-panel">
              <p className="section-kicker">Generation notes</p>
              {activeBase?.warnings.length ? (
                <ul className="mt-3 space-y-2">{activeBase.warnings.map((warning, index) => <li key={index} className="rounded-lg border border-amber-400/15 bg-amber-400/[.06] p-3 text-xs leading-5 text-amber-200">⚠ {warning}</li>)}</ul>
              ) : activeBase ? (
                <p className="mt-3 text-xs leading-5 text-slate-400">No placement warnings were reported for this generated layout.</p>
              ) : (
                <p className="mt-3 text-xs leading-5 text-slate-500">Generation warnings and skipped building information will be shown here when available.</p>
              )}
              <div className="mt-4 border-t border-white/10 pt-4">
                <p className="text-xs font-semibold text-slate-300">How scoring works</p>
                <p className="mt-2 text-xs leading-5 text-slate-500">Scores compare layout heuristics such as storage coverage, Town Hall depth, defensive spacing, and edge safety. They are not predictions of battle outcomes.</p>
              </div>
            </div>

            <div className="side-panel">
              <p className="section-kicker">Your three strategies</p>
              <div className="mt-3 space-y-3">
                {strategies.map((strategy) => {
                  const result = results.find((base) => base.type === strategy.id);
                  return <button key={strategy.id} onClick={() => setActiveType(strategy.id)} className="flex w-full items-center justify-between gap-3 rounded-lg py-1 text-left hover:bg-white/[.03]">
                    <span className="flex items-center gap-2.5"><span className={`strategy-icon strategy-${strategy.accent} !h-8 !w-8`}>{strategy.icon}</span><span><span className="block text-xs font-semibold text-slate-200">{strategy.title}</span><span className="mt-0.5 block text-[10px] text-slate-500">{result ? "Generated" : "Waiting to generate"}</span></span></span>
                    <span className="text-sm font-semibold tabular-nums text-slate-300">{result ? result.score : "—"}<span className="ml-1 text-[10px] font-normal text-slate-500">{result ? "/100" : ""}</span></span>
                  </button>;
                })}
              </div>
            </div>
          </aside>
        </section>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-5 text-[11px] text-slate-600">
          <span>CLASH LAB · HOME VILLAGE BASE DESIGNER</span>
          <span>TH7–TH19 · Strategy-based layout generation</span>
        </footer>
      </div>
    </main>
  );
}
