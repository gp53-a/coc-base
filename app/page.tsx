
import BaseCanvas from "@/components/BaseCanvas";
import type { Base } from "@/types";

const sampleBase: Base = {
  th: "TH13",
  type: "war",
  grid: 44,

  buildings: [
    {
      id: "1",
      buildingId: "town_hall",
      name: "Town Hall",
      category: "other",
      x: 20,
      y: 20,
      w: 4,
      h: 4,
    },
    {
      id: "2",
      buildingId: "clan_castle",
      name: "Clan Castle",
      category: "other",
      x: 20,
      y: 14,
      w: 3,
      h: 3,
    },
    {
      id: "3",
      buildingId: "eagle_artillery",
      name: "Eagle Artillery",
      category: "defense",
      x: 5,
      y: 20,
      w: 4,
      h: 4,
    },
    {
      id: "4",
      buildingId: "x_bow",
      name: "X-Bow",
      category: "defense",
      x: 35,
      y: 20,
      w: 3,
      h: 3,
    },
    {
      id: "5",
      buildingId: "air_defense",
      name: "Air Defense",
      category: "defense",
      x: 20,
      y: 5,
      w: 3,
      h: 3,
    },
    {
      id: "6",
      buildingId: "inferno_tower",
      name: "Inferno Tower",
      category: "defense",
      x: 5,
      y: 5,
      w: 2,
      h: 2,
    },
    {
      id: "7",
      buildingId: "wizard_tower",
      name: "Wizard Tower",
      category: "defense",
      x: 35,
      y: 5,
      w: 3,
      h: 3,
    },
    {
      id: "8",
      buildingId: "gold_storage",
      name: "Gold Storage",
      category: "storage",
      x: 5,
      y: 35,
      w: 3,
      h: 3,
    },
    {
      id: "9",
      buildingId: "army_camp",
      name: "Army Camp",
      category: "army",
      x: 35,
      y: 35,
      w: 4,
      h: 4,
    },
    {
      id: "10",
      buildingId: "cannon",
      name: "Cannon",
      category: "defense",
      x: 12,
      y: 5,
      w: 3,
      h: 3,
    },
    {
      id: "11",
      buildingId: "archer_tower",
      name: "Archer Tower",
      category: "defense",
      x: 28,
      y: 5,
      w: 3,
      h: 3,
    },
  ],
};

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-white">
      <div className="mx-auto max-w-6xl">

        <header className="mb-8">
          <h1 className="text-3xl font-bold">
            Clash of Clans Base Designer
          </h1>

          <p className="mt-2 text-slate-400">
            Design and generate your own Clash of Clans bases.
          </p>
        </header>

        <section className="rounded-xl bg-white p-5 text-slate-900">

          <div className="mb-5">
            <h2 className="text-xl font-bold">
              Sample War Base
            </h2>

            <p className="text-sm text-slate-500">
              Town Hall 13 · 44 × 44 Grid
            </p>
          </div>

          <div className="flex justify-center">
            <BaseCanvas base={sampleBase} />
          </div>

        </section>

      </div>
    </main>
  );
}
