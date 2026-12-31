"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { checkoutUrl, priceLabel, TAX_NOTE, SITE } from "@/lib/config";
import { appendRef } from "@/lib/referral";
import { createClient } from "@/lib/supabase/client";
import { DAILY_LIMITS, type LimitKind } from "@/lib/trialLimits";
import { useLang, tr } from "@/lib/i18n";

// Warme Upgrade-Wand, wenn ein Trial-Nutzer sein Tageskontingent erreicht.
// Bewusst NICHT bestrafend: erst loben ("stark gelernt!"), dann das Angebot,
// und immer der sanfte Ausweg "morgen wieder" -- so bleibt der Kunde bei Laune.
const COPY: Record<LimitKind, { emoji: string; done: { en: string; de: string } }> = {
  cards: { emoji: "🔥", done: { en: `${DAILY_LIMITS.cards} flashcards today`, de: `${DAILY_LIMITS.cards} Karten heute` } },
  units: { emoji: "💪", done: { en: `${DAILY_LIMITS.units} training units today`, de: `${DAILY_LIMITS.units} Trainingseinheiten heute` } },
  videos: { emoji: "🎬", done: { en: `${DAILY_LIMITS.videos} video lessons today`, de: `${DAILY_LIMITS.videos} Videolektionen heute` } },
};

export default function TrialLimitWall({ kind, trialExpiresAt }: { kind: LimitKind; trialExpiresAt?: string | null }) {
  const { lang } = useLang();
  const [email, setEmail] = useState<string | undefined>();
  useEffect(() => {
    createClient().auth.getUser().then(({ data: { user } }) => setEmail(user?.email ?? undefined));
  }, []);

  const daysLeft = trialExpiresAt
    ? Math.max(0, Math.ceil((new Date(trialExpiresAt).getTime() - Date.now()) / 86_400_000))
    : null;
  const href = appendRef(checkoutUrl(email));
  const c = COPY[kind];

  return (
    <div className="card p-8 max-w-lg mx-auto text-center mt-10">
      <div className="text-5xl">{c.emoji}</div>
      <h2 className="text-2xl font-bold mt-3">{tr(lang, "Nice work — that’s", "Stark gemacht — das sind")} {tr(lang, c.done.en, c.done.de)}!</h2>
      <p className="text-cream-dim mt-2">
        {tr(lang, "You’ve reached today’s free practice limit. ", "Du hast dein kostenloses Tagespensum erreicht. ")}<span className="text-cream">{tr(lang, "Members keep going with no daily limit", "Mitglieder lernen ohne Tageslimit weiter")}</span>{tr(lang, " — or come back tomorrow for another free round.", " – oder komm morgen für eine neue Gratis-Runde wieder.")}
      </p>
      <ul className="text-sm text-cream-dim space-y-1.5 mt-5 text-left max-w-xs mx-auto">
        <li>✓ {tr(lang, "Unlimited flashcards, exercises & lessons", "Unbegrenzt Karten, Übungen & Lektionen")}</li>
        <li>✓ {tr(lang, "All levels A1–B2, every single day", "Alle Level A1–B2, jeden Tag")}</li>
        <li>✓ {tr(lang, "Keep your streak & momentum going", "Halte deine Serie und deinen Schwung")}</li>
      </ul>

      <a href={href} className="btn-gold px-6 py-3 mt-6 inline-block">
        {tr(lang, "Get unlimited", "Unbegrenzt holen")} — {priceLabel()}/{tr(lang, "month", "Monat")}
      </a>
      <p className="text-xs text-cream-dim mt-2">{TAX_NOTE} · {tr(lang, "cancel anytime", "jederzeit kündbar")}.</p>

      {daysLeft !== null && (
        <p className="text-xs text-cream-dim mt-4">
          {tr(lang, "Your free trial still runs for", "Deine Gratis-Testphase läuft noch")} {daysLeft} {tr(lang, daysLeft === 1 ? "more day" : "more days", daysLeft === 1 ? "weiteren Tag" : "weitere Tage")}.
        </p>
      )}

      <div className="mt-5 pt-4 border-t border-gold/15">
        <Link href="/dashboard" className="text-sm text-cream-dim hover:text-cream underline underline-offset-4">
          {tr(lang, "Come back tomorrow", "Komm morgen wieder")} →
        </Link>
      </div>

      <p className="text-xs text-cream-dim mt-5">
        {tr(lang, "Questions? Email ", "Fragen? Schreib an ")}
        <a href={`mailto:${SITE.contactEmail}`} className="text-gold-bright underline underline-offset-4">{SITE.contactEmail}</a>.
      </p>
    </div>
  );
}
