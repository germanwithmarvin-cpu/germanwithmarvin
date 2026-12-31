"use client";

import { createClient } from "@/lib/supabase/client";
import { getDrillForUnit, generateDrill } from "@/lib/drills";
import { DRILL_AI } from "@/lib/config";
import type { Exercise } from "@/lib/training";

// Dynamisches Training (Client-Seite): zieht eine Drill-Runde aus dem GETEILTEN
// KI-Pool (tr_drill_pool). Ist der Pool dünn, wird eine gedeckelte Nachfüllung
// über /api/drill-generate angestoßen. Ist er leer, wird einmal synchron auf die
// erste Generierung gewartet. Fällt alles aus, kommt der bisherige statische
// Generator zum Zug – der Drill bricht nie.

type PoolRow = { id: string; prompt: string; answers: unknown; explain: string | null };

const EMPTY = { options: [] as string[], tokens: [] as string[], correct: -1, order: [] as string[], verb: -1, hint: "" };

function toExercise(r: PoolRow, idx: number): Exercise {
  return {
    id: `drill-ai-${r.id}-${idx}`,            // eindeutig pro Runde, kein echter DB-Treffer
    kind: "gap",
    prompt: r.prompt,
    answers: Array.isArray(r.answers) ? (r.answers as unknown[]).map((x) => String(x)) : [],
    explain: r.explain ?? "",
    ...EMPTY,
  };
}

function shuffle<T>(a: T[]): T[] {
  const t = [...a];
  for (let i = t.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [t[i], t[k]] = [t[k], t[i]]; }
  return t;
}

// Baut eine Runde aus dem Pool. Ist der Pool kleiner als count, wird neu
// gemischt wiederholt (eindeutige ids pro Position).
function drawRound(rows: PoolRow[], count: number): Exercise[] {
  if (rows.length === 0) return [];
  const out: Exercise[] = [];
  let bag = shuffle(rows);
  let i = 0;
  while (out.length < count) {
    if (i >= bag.length) { bag = shuffle(rows); i = 0; }
    out.push(toExercise(bag[i], out.length));
    i++;
  }
  return out;
}

async function readPool(unitSlug: string): Promise<PoolRow[]> {
  const supabase = createClient();
  const { data } = await supabase
    .from("tr_drill_pool")
    .select("id, prompt, answers, explain")
    .eq("unit_slug", unitSlug)
    .limit(DRILL_AI.poolCap);
  return (data ?? []) as PoolRow[];
}

function triggerTopUp(unitSlug: string): Promise<unknown> {
  return fetch("/api/drill-generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ unitSlug }),
  }).catch(() => null);
}

export async function getAiDrillRound(unitSlug: string, count: number): Promise<Exercise[]> {
  const set = getDrillForUnit(unitSlug);
  const staticFallback = () => (set ? generateDrill(set, count) : []);
  // KI nur für ausdrücklich freigegebene Einheiten; sonst geprüfte statische
  // Aufgaben (kein Pool-Read, keine Generierung).
  if (!DRILL_AI.enabledUnits.includes(unitSlug)) return staticFallback();
  try {
    let rows = await readPool(unitSlug);

    if (rows.length === 0) {
      // Kaltstart: einmal auf die erste Generierung warten, damit die Runde Inhalt hat.
      await triggerTopUp(unitSlug);
      rows = await readPool(unitSlug);
    } else if (rows.length < DRILL_AI.poolMin) {
      // Dünner Pool: im Hintergrund nachfüllen, diese Runde läuft sofort weiter.
      void triggerTopUp(unitSlug);
    }

    if (rows.length === 0) return staticFallback();
    return drawRound(rows, count);
  } catch {
    return staticFallback();
  }
}
