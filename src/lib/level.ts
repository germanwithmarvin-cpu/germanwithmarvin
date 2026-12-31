"use client";

import { createClient } from "@/lib/supabase/client";

// Das aktuelle CEFR-Level des Nutzers – die EINE kanonische Quelle für den
// "Plan für dein Level" auf dem Heute-Screen. Gespeichert in
// user_metadata.cefr_level (wie ui_lang / welcomed / tour_seen): keine
// DB-Migration, geräteübergreifend, über supabase.auth.updateUser schreibbar.
export type Cefr = "A1" | "A2" | "B1" | "B2" | "C1";
export const CEFR_ORDER: Cefr[] = ["A1", "A2", "B1", "B2", "C1"];

function isCefr(v: unknown): v is Cefr {
  return typeof v === "string" && (CEFR_ORDER as string[]).includes(v);
}

// Liest das gespeicherte Level. Fallback: Onboarding-Wahl 'new' -> Anfänger (A1).
// null, wenn noch nichts bekannt ist (dann plant der Heute-Screen neutral).
export async function getMyLevel(): Promise<Cefr | null> {
  const { data: { user } } = await createClient().auth.getUser();
  if (!user) return null;
  const m = (user.user_metadata ?? {}) as Record<string, unknown>;
  if (isCefr(m.cefr_level)) return m.cefr_level;
  if (m.levelChoice === "new") return "A1";
  return null;
}

// Setzt/aktualisiert das Level. Nur mit echtem Wert aufrufen (z. B. nach dem
// Einstufungstest). Überschreibt einen evtl. feineren Wert bewusst mit dem
// jüngsten Testergebnis.
export async function setMyLevel(level: Cefr): Promise<void> {
  if (!isCefr(level)) return;
  await createClient().auth.updateUser({ data: { cefr_level: level } });
}

// Schlüssel für die Zwischenablage des öffentlichen Level-Tests (ausgeloggt).
// LevelTest legt das Ergebnis hier ab; /register liest es beim Signup und
// gibt es als user_metadata.cefr_level mit – so geht das Funnel-Level nicht
// mehr verloren.
export const PENDING_LEVEL_KEY = "gsw_pending_level";
