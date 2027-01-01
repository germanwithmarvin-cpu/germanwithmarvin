import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdmin } from "@supabase/supabase-js";
import { DRILL_AI } from "@/lib/config";
import { getDrillForUnit } from "@/lib/drills";

export const runtime = "nodejs";

// Dynamisches Training: füllt den GETEILTEN Drill-Pool (tr_drill_pool) einer
// Einheit mit frischen Lückenaufgaben von Haiku. Dieselben Kosten-Deckel wie die
// KI-Korrektur (günstiges Modell + Deckel pro Aufruf + Tageslimit pro Nutzer +
// globale Monats-Notbremse). Schreiben läuft über die Service-Role.

function admin() {
  return createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}
const j = (body: unknown, status = 200) => NextResponse.json(body, { status });
const dayStartISO = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d.toISOString(); };
const monthStartISO = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString(); };
function shuffle<T>(a: T[]): T[] {
  const t = [...a];
  for (let i = t.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [t[i], t[k]] = [t[k], t[i]]; }
  return t;
}

type GenItem = { prompt?: unknown; answer?: unknown; alt?: unknown; explain?: unknown };

export async function POST(req: Request) {
  // --- Auth ---
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return j({ error: "Not signed in" }, 401);

  // --- Zugang + Limit-Stufe bestimmen (wie exam-grade) ---
  const { data: profile } = await supabase.from("profiles")
    .select("is_teacher, access_scope, access_expires_at").eq("id", user.id).maybeSingle();
  const { data: access } = await supabase.rpc("my_access");
  const isTeacher = Boolean(profile?.is_teacher);
  const hasFull = isTeacher || access === "full" ||
    (profile?.access_scope === "full" && (!profile?.access_expires_at || new Date(profile.access_expires_at as string) > new Date()));
  if (!hasFull) return j({ error: "Dieser Bereich ist Teil des Abos.", generated: 0 }, 403);
  const isTrial = !isTeacher && profile?.access_scope === "full" && Boolean(profile?.access_expires_at)
    && new Date(profile!.access_expires_at as string) > new Date();
  const dailyLimit = isTeacher ? Infinity : isTrial ? DRILL_AI.dailyLimitTrial : DRILL_AI.dailyLimitPaid;

  // --- Eingabe + Drill-Vorlage (billige Validierung ZUERST, vor dem Service-Client) ---
  const body = await req.json().catch(() => ({}));
  const unitSlug = String(body.unitSlug ?? "").slice(0, 80);
  const set = getDrillForUnit(unitSlug);
  if (!set) return j({ error: "no-set", message: "Für diese Einheit gibt es keine Drill-Vorlage.", generated: 0 }, 400);
  if (!DRILL_AI.enabledUnits.includes(unitSlug)) return j({ error: "disabled", message: "KI-Generierung ist für diese Einheit nicht aktiv.", generated: 0 }, 200);

  const db = admin();

  // --- Tageslimit pro Nutzer (eigenes feature, getrennt von der Korrektur) ---
  if (dailyLimit !== Infinity) {
    const { count } = await db.from("ai_usage").select("id", { count: "exact", head: true })
      .eq("user_id", user.id).eq("feature", "drill-gen").gte("created_at", dayStartISO());
    if ((count ?? 0) >= dailyLimit) {
      return j({ error: "limit", message: "Tageslimit für neue Aufgaben erreicht.", generated: 0 }, 429);
    }
  }

  // --- Globale Monats-Notbremse (summiert ALLE KI-Features) ---
  const { data: monthRows } = await db.from("ai_usage").select("output_tokens").gte("created_at", monthStartISO());
  const monthTokens = (monthRows ?? []).reduce((s, r) => s + (Number(r.output_tokens) || 0), 0);
  if (monthTokens >= DRILL_AI.monthlyOutputTokenCap) {
    return j({ error: "capacity", message: "Die KI ist gerade ausgelastet.", generated: 0 }, 503);
  }

  // ══ Objekt-Tausch-Zweig (Wortstellungs-/Satzbau-Einheiten) ═════════════════
  // Die KI liefert NUR zusätzliche Objekte je Vorlage – nie eine ganze Aufgabe,
  // nie die Antwort. Die Antwort ist die Reihenfolge (fest in drills.ts); ein
  // Objekt sitzt an fester Position und verändert sie nicht. Darum ist dieser
  // Zweig strukturell sicher.
  if (set.orderItems && set.orderItems.length > 0) {
    if (!process.env.ANTHROPIC_API_KEY) {
      return j({ error: "ai", message: "KI nicht konfiguriert (ANTHROPIC_API_KEY fehlt).", generated: 0 }, 502);
    }

    // Bestehende Objekte je Vorlage laden (Dubletten + Deckel respektieren).
    const { data: existingRows } = await db.from("tr_drill_objects")
      .select("template_key, obj").eq("unit_slug", unitSlug);
    const existing = new Map<string, Set<string>>();
    for (const r of (existingRows ?? []) as { template_key: string; obj: string }[]) {
      const s = existing.get(r.template_key) ?? new Set<string>();
      s.add(r.obj.toLowerCase());
      existing.set(r.template_key, s);
    }

    // Nur Vorlagen mit Slot, die den Deckel noch nicht erreicht haben.
    const targets = set.orderItems
      .map((it) => ({ it, key: it.order.join("|") }))
      .filter(({ it, key }) => it.objSlot != null && (existing.get(key)?.size ?? 0) < DRILL_AI.objPerTemplateCap)
      .map(({ it, key }) => {
        const original = it.order[it.objSlot!];
        const known = [original, ...(it.objects ?? []), ...Array.from(existing.get(key) ?? [])];
        return { key, objType: it.objType ?? "gleichartiger Baustein", example: original, avoid: Array.from(new Set(known)) };
      });

    if (targets.length === 0) return j({ generated: 0, reason: "cap" });

    const system = [
      `You extend a German word-order drill. The exercise and its correct answer are FIXED; you ONLY supply extra interchangeable "objects" that slot into one fixed position of a sentence.`,
      `For each template you get: a "key", an "objType" (the grammatical kind of the slot, in German), an "example" (the original object that currently fills the slot), and "avoid" (objects already in use – do NOT repeat any of these).`,
      `For EACH template, return exactly ${DRILL_AI.objGenPerTemplate} NEW objects that:`,
      `- are the SAME grammatical type as the example (same case, number and form), so the sentence stays correct when the object is swapped in;`,
      `- are natural, common, everyday German;`,
      `- are short: a single word or a short phrase (max ~3 words), matching the example's shape (if the example has no article, yours have none; if it is a place like "nach Berlin", yours are places in the same form);`,
      `- are NOT in the "avoid" list and are all different from each other.`,
      `Do NOT return articles/answers/explanations or full sentences – only the object text itself.`,
      `Answer ONLY with valid JSON (no markdown, no extra text) in exactly this schema:`,
      `{"results":[{"key":"<the key>","objects":["...","..."]}]}`,
      `Templates:`,
      JSON.stringify(targets.map((t) => ({ key: t.key, objType: t.objType, example: t.example, avoid: t.avoid }))),
    ].join("\n");
    const userMsg = `Produce ${DRILL_AI.objGenPerTemplate} new objects for each of the ${targets.length} templates. JSON only.`;

    let results: { key?: unknown; objects?: unknown }[] = [];
    let inTok = 0, outTok = 0;
    try {
      const anthropic = new Anthropic();
      const resp = await anthropic.messages.create({
        model: DRILL_AI.model,
        max_tokens: DRILL_AI.maxOutputTokens,
        thinking: { type: "disabled" },
        output_config: { effort: "low" },
        system,
        messages: [{ role: "user", content: userMsg }],
      });
      inTok = resp.usage?.input_tokens ?? 0;
      outTok = resp.usage?.output_tokens ?? 0;
      const raw = resp.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("").trim();
      const mm = raw.match(/\{[\s\S]*\}/);
      if (mm) {
        const parsed = JSON.parse(mm[0]) as { results?: { key?: unknown; objects?: unknown }[] };
        if (Array.isArray(parsed.results)) results = parsed.results;
      }
    } catch (e) {
      const status = (e as { status?: number })?.status;
      console.error("[drill-generate/objects] Anthropic-Fehler:", status, (e as { message?: string })?.message);
      return j({ error: "ai", message: "Die KI ist gerade nicht erreichbar.", generated: 0 }, 502);
    }

    await db.from("ai_usage").insert({ user_id: user.id, feature: "drill-gen", input_tokens: inTok, output_tokens: outTok });

    // Validierung: reiner, kurzer Objekttext; keine Dublette (gegen avoid + Batch).
    const OK = /^\p{L}[\p{L} .'’\-]{0,38}$/u;
    const byKey = new Map(targets.map((t) => [t.key, new Set(t.avoid.map((a) => a.toLowerCase()))]));
    const rows: { unit_slug: string; template_key: string; obj: string }[] = [];
    for (const r of results) {
      const key = String(r?.key ?? "");
      const avoid = byKey.get(key);
      if (!avoid || !Array.isArray(r?.objects)) continue; // unbekannter/erfundener key → raus
      for (const o of r.objects as unknown[]) {
        const obj = String(o ?? "").trim();
        const low = obj.toLowerCase();
        if (!obj || obj.length > 40) continue;
        if (!OK.test(obj)) continue;       // keine Ziffern/Sonderzeichen/Lücken
        if (avoid.has(low)) continue;      // schon vorhanden (original/seed/Pool)
        avoid.add(low);                    // auch Batch-intern deduplizieren
        rows.push({ unit_slug: unitSlug, template_key: key, obj });
      }
    }

    if (rows.length === 0) return j({ error: "parse", message: "Konnte keine gültigen Objekte erzeugen.", generated: 0 }, 502);
    await db.from("tr_drill_objects").upsert(rows, { onConflict: "unit_slug,template_key,obj", ignoreDuplicates: true });
    return j({ generated: rows.length });
  }

  // --- Pool-Deckel pro Einheit: nicht unbegrenzt wachsen lassen ---
  const { count: poolCount } = await db.from("tr_drill_pool")
    .select("id", { count: "exact", head: true }).eq("unit_slug", unitSlug);
  if ((poolCount ?? 0) >= DRILL_AI.poolCap) return j({ generated: 0, pool: poolCount ?? 0 });

  // --- Few-shot-Seed aus dem bestehenden DrillSet (bewahrt „genau eine Antwort passt") ---
  const seed = shuffle(
    set.items.flatMap((it) => it.sentences.map((s) => ({ prompt: s, answer: it.answer, explain: it.explain })))
  ).slice(0, 8);

  const system = [
    `You create German fill-in-the-blank (gap) exercises for a self-study app. Topic: "${set.title}".`,
    `Produce ${DRILL_AI.genCount} NEW items in the SAME style and difficulty as the examples below, but with DIFFERENT, natural everyday German sentences (do not reuse the example sentences).`,
    `Hard rules for every item:`,
    `- "prompt" is a German sentence containing EXACTLY ONE blank written as three underscores: ___`,
    `- EXACTLY ONE answer fits the blank unambiguously (the sentence context must force it). This is critical.`,
    `- "answer" is the single word/phrase that goes in the blank (plain, typeable text).`,
    `- "alt" is an array of other spellings that must also count as correct (e.g. with/without a final -e); [] if none. Do NOT add umlaut variants (ä/ö/ü are handled automatically).`,
    `- "explain" is a short explanation in ENGLISH of WHY that answer is correct; you may use **bold** for the key form. Keep it one or two sentences.`,
    `Answer ONLY with valid JSON (no markdown fences, no text before/after) in exactly this schema:`,
    `{"items":[{"prompt":"...","answer":"...","alt":[],"explain":"..."}]}`,
    `Reference examples (match this format and the one-correct-answer property):`,
    JSON.stringify(seed),
  ].join("\n");
  const userMsg = `Generate ${DRILL_AI.genCount} fresh items for the topic "${set.title}". JSON only.`;

  if (!process.env.ANTHROPIC_API_KEY) {
    return j({ error: "ai", message: "KI nicht konfiguriert (ANTHROPIC_API_KEY fehlt).", generated: 0 }, 502);
  }

  let items: GenItem[] = [];
  let inTok = 0, outTok = 0;
  try {
    const anthropic = new Anthropic();
    const resp = await anthropic.messages.create({
      model: DRILL_AI.model,
      max_tokens: DRILL_AI.maxOutputTokens,
      // Thinking aus: Denk-Tokens würden sonst das JSON abschneiden.
      thinking: { type: "disabled" },
      output_config: { effort: "low" },
      system,
      messages: [{ role: "user", content: userMsg }],
    });
    inTok = resp.usage?.input_tokens ?? 0;
    outTok = resp.usage?.output_tokens ?? 0;
    const raw = resp.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("").trim();
    const mm = raw.match(/\{[\s\S]*\}/);
    if (mm) {
      const parsed = JSON.parse(mm[0]) as { items?: GenItem[] };
      if (Array.isArray(parsed.items)) items = parsed.items;
    }
  } catch (e) {
    const status = (e as { status?: number })?.status;
    console.error("[drill-generate] Anthropic-Fehler:", status, (e as { message?: string })?.message);
    return j({ error: "ai", message: "Die KI ist gerade nicht erreichbar.", generated: 0 }, 502);
  }

  // Tokenverbrauch IMMER protokollieren (sie wurden ausgegeben), auch wenn nichts valide war.
  await db.from("ai_usage").insert({ user_id: user.id, feature: "drill-gen", input_tokens: inTok, output_tokens: outTok });

  // --- Validierung: genau eine Lücke, nicht-leere eindeutige Antwort ---
  const seenPrompts = new Set<string>();
  const rows: { unit_slug: string; kind: string; prompt: string; answers: string[]; explain: string }[] = [];
  for (const it of items) {
    const prompt = String(it?.prompt ?? "").trim();
    const answer = String(it?.answer ?? "").trim();
    const explain = String(it?.explain ?? "").trim();
    if (!prompt || !answer) continue;
    if ((prompt.match(/___/g) || []).length !== 1) continue; // exakt eine Lücke
    const key = prompt.toLowerCase();
    if (seenPrompts.has(key)) continue;                      // Dubletten im Batch raus
    seenPrompts.add(key);
    const alt = Array.isArray(it?.alt) ? (it.alt as unknown[]).map((x) => String(x).trim()).filter(Boolean) : [];
    rows.push({ unit_slug: unitSlug, kind: "gap", prompt, answers: [answer, ...alt], explain });
  }

  if (rows.length === 0) return j({ error: "parse", message: "Konnte keine gültigen Aufgaben erzeugen.", generated: 0 }, 502);
  await db.from("tr_drill_pool").insert(rows);
  return j({ generated: rows.length });
}
