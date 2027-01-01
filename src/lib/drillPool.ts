"use client";

import { createClient } from "@/lib/supabase/client";
import { getDrillForUnit, generateDrill, generateOrderDrill, type DrillSet } from "@/lib/drills";
import { DRILL_AI } from "@/lib/config";
import type { Exercise } from "@/lib/training";

// Dynamisches Training (Client-Seite). Zwei Wege, je nach Einheit:
//
//  • Wortstellungs-/Satzbau-Einheiten (order): die KI TAUSCHT bei Wiederholung
//    nur ein Objekt aus (tr_drill_objects). Die Aufgabe selbst und die Antwort
//    (= die richtige Reihenfolge) kommen fest aus drills.ts – die KI erfindet
//    nichts und liefert nie die Antwort. Start-Objekte decken den Kaltstart,
//    daher NIE blockierend.
//  • Gap-Einheiten (ruht derzeit): Runde aus dem geteilten Aufgaben-Pool
//    (tr_drill_pool), bei dünnem Pool gedeckelte Nachfüllung.
//
// Fällt irgendetwas aus, kommt der geprüfte statische Generator zum Zug – der
// Drill bricht nie.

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

// ── Objekt-Tausch-Pfad (order-Einheiten) ───────────────────────────────────
// Liest die zusätzlichen KI-Objekte je Vorlage und gibt sie dem geprüften
// generateOrderDrill als `extra` mit. Dort entscheidet die feste Logik: erstes
// Vorkommen = Original, Wiederholung = getauschtes Objekt (Start-Objekte + KI).
async function readObjects(unitSlug: string): Promise<Map<string, string[]>> {
  const supabase = createClient();
  const { data } = await supabase
    .from("tr_drill_objects")
    .select("template_key, obj")
    .eq("unit_slug", unitSlug)
    .limit(2000);
  const m = new Map<string, string[]>();
  for (const r of (data ?? []) as { template_key: string; obj: string }[]) {
    const a = m.get(r.template_key) ?? [];
    a.push(r.obj);
    m.set(r.template_key, a);
  }
  return m;
}

async function orderRoundWithAi(set: DrillSet, unitSlug: string, count: number): Promise<Exercise[]> {
  const slotted = (set.orderItems ?? []).filter((it) => it.objSlot != null);
  let objs: Map<string, string[]>;
  try { objs = await readObjects(unitSlug); } catch { objs = new Map(); }

  // Hat eine Slot-Vorlage noch zu wenige KI-Objekte, im Hintergrund nachfüllen.
  // NIE blockierend: die Start-Objekte aus drills.ts sorgen sofort für Varianz.
  const needsTopUp = slotted.some(
    (it) => (objs.get(it.order.join("|"))?.length ?? 0) < DRILL_AI.objPerTemplateMin,
  );
  if (needsTopUp) void triggerTopUp(unitSlug);

  const extra = new Map<number, string[]>();
  (set.orderItems ?? []).forEach((it, i) => {
    if (it.objSlot == null) return;
    const e = objs.get(it.order.join("|"));
    if (e && e.length) extra.set(i, e);
  });
  return generateOrderDrill(set, count, extra);
}

export async function getAiDrillRound(unitSlug: string, count: number): Promise<Exercise[]> {
  const set = getDrillForUnit(unitSlug);
  const staticFallback = () => (set ? generateDrill(set, count) : []);
  // KI nur für ausdrücklich freigegebene Einheiten; sonst geprüfte statische
  // Aufgaben (kein Pool-Read, keine Generierung).
  if (!set || !DRILL_AI.enabledUnits.includes(unitSlug)) return staticFallback();
  try {
    // Wortstellungs-/Satzbau-Einheiten: nur Objekt-Tausch.
    if (set.orderItems?.length) return await orderRoundWithAi(set, unitSlug, count);

    // Gap-Einheiten (ruht derzeit): Runde aus dem Aufgaben-Pool.
    let rows = await readPool(unitSlug);
    if (rows.length === 0) {
      await triggerTopUp(unitSlug);
      rows = await readPool(unitSlug);
    } else if (rows.length < DRILL_AI.poolMin) {
      void triggerTopUp(unitSlug);
    }
    if (rows.length === 0) return staticFallback();
    return drawRound(rows, count);
  } catch {
    return staticFallback();
  }
}
