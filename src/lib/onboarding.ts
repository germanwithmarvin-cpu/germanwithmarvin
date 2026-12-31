"use client";

import { createClient } from "@/lib/supabase/client";

// Merker "Willkommen schon gesehen" liegt in den Konto-Daten des Nutzers.
// Vorteil gegenüber localStorage: gilt auf jedem Gerät. Vorteil gegenüber einer
// eigenen Spalte: kommt ohne Datenbank-Änderung aus.

export async function hasBeenWelcomed(): Promise<boolean> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return true; // nicht eingeloggt -> nichts anzeigen
  return user.user_metadata?.welcomed === true;
}

export async function markWelcomed(): Promise<void> {
  const supabase = createClient();
  await supabase.auth.updateUser({ data: { welcomed: true } });
}

// Die im zusammengelegten Onboarding gesammelten Angaben. Alles liegt in den
// Konto-Metadaten (kein DB-Umbau). `reminderTime` wird hier nur gespeichert –
// der tatsächliche Erinnerungs-Versand zur Wunschzeit kommt in einer späteren
// Phase (Cron/E-Mail). `tour_seen` setzen wir mit, damit die alte Tour (falls
// irgendwo noch eingebunden) nicht zusätzlich erscheint.
export type OnboardingPrefs = {
  goalReason?: string;             // warum lernst du Deutsch (einbuergerung | job | family | living | interest)
  levelChoice?: "new" | "some";    // Anfänger oder schon Vorkenntnisse
  goalMinutes?: number;            // Tagesziel in Minuten
  reminderTime?: string;           // gewünschte Erinnerungszeit "HH:MM" oder "" (keine)
};

export async function saveOnboarding(prefs: OnboardingPrefs): Promise<void> {
  const supabase = createClient();
  await supabase.auth.updateUser({ data: { welcomed: true, tour_seen: true, ...prefs } });
}
