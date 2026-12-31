"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import Link from "next/link";
import { type Lesson } from "@/lib/data";
import { getLessons } from "@/lib/lessons";
import { loadProgress, type Progress } from "@/lib/progress";
import { countDueToday, getLearnedSummary } from "@/lib/study";
import { getStats } from "@/lib/stats";
import { getMyAvatar } from "@/lib/profile";
import { getAccess, type Access } from "@/lib/access";
import { getMyLevel, type Cefr } from "@/lib/level";
import { createClient } from "@/lib/supabase/client";
import { checkoutUrl, priceLabel, TAX_NOTE } from "@/lib/config";
import Lena from "@/components/training/Lena";
import { hasBeenWelcomed } from "@/lib/onboarding";
import { useRouter } from "next/navigation";
import { trackPurchase } from "@/lib/track";
import { useLang, tr } from "@/lib/i18n";

// Rang anhand gelernter Karten (wie im Profil) – spielerische Stufe im Hero.
const RANKS: [number, string, string][] = [
  [0, "Newcomer", "🌱"], [50, "Explorer", "🧭"], [200, "Adventurer", "🎒"],
  [500, "Pathfinder", "🗺️"], [1000, "Wordsmith", "🔥"], [1500, "Master", "👑"],
];
function rankFor(cards: number): { name: string; icon: string } {
  let i = 0;
  for (let k = 0; k < RANKS.length; k++) if (cards >= RANKS[k][0]) i = k;
  return { name: RANKS[i][1], icon: RANKS[i][2] };
}

// Rotierende Lern-Tipps – bei jedem Laden erscheint ein zufälliger.
const TIPS_EN = [
  "Study a little every day — 15 focused minutes beat a two-hour cram session.",
  "Say new words out loud. Hearing yourself helps them stick.",
  "Learn whole phrases, not just single words — you’ll sound natural faster.",
  "Review right before bed; your brain consolidates language while you sleep.",
  "Mistakes are progress. Every error you fix is a word you’ll never forget.",
  "Label things around your home in German — fridge, door, mirror, table.",
  "Change your phone’s language to German for a free daily workout.",
  "Don’t translate word-for-word — try to think directly in German.",
  "Listen to German podcasts or music, even in the background.",
  "Focus on the most common words first — they cover most conversations.",
  "Speak from day one. Perfect grammar can wait; communication can’t.",
  "Keep a small notebook for new words you meet in the wild.",
  "Re-watch a lesson without subtitles once you’ve understood it.",
  "Set a tiny daily goal — one lesson or ten flashcards — and keep the streak.",
  "Learn nouns together with their article (der/die/das). Always.",
  "Shadowing: repeat a sentence right after you hear it, copying the rhythm.",
  "Use new words in your own sentences — active use beats passive reading.",
  "Celebrate small wins. Motivation is the real secret to fluency.",
];
const TIPS_DE = [
  "Lerne jeden Tag ein bisschen — 15 konzentrierte Minuten schlagen zwei Stunden am Stück.",
  "Sprich neue Wörter laut aus. Dich selbst zu hören hilft beim Merken.",
  "Lerne ganze Wendungen statt einzelner Wörter — so klingst du schneller natürlich.",
  "Wiederhole kurz vor dem Schlafen; dein Gehirn festigt Sprache über Nacht.",
  "Fehler sind Fortschritt. Jeder korrigierte Fehler ist ein Wort fürs Leben.",
  "Beschrifte Dinge zu Hause auf Deutsch — Kühlschrank, Tür, Spiegel, Tisch.",
  "Stell dein Handy auf Deutsch — ein kostenloses tägliches Training.",
  "Übersetze nicht Wort für Wort — versuch, direkt auf Deutsch zu denken.",
  "Hör deutsche Podcasts oder Musik, auch nur nebenbei.",
  "Konzentriere dich zuerst auf die häufigsten Wörter — sie decken fast alles ab.",
  "Sprich ab Tag eins. Perfekte Grammatik kann warten, Kommunikation nicht.",
  "Führ ein kleines Heft für neue Wörter, die dir im Alltag begegnen.",
  "Schau eine Lektion ohne Untertitel nochmal, wenn du sie verstanden hast.",
  "Setz dir ein winziges Tagesziel — eine Lektion oder zehn Karten — und halte die Serie.",
  "Lerne Nomen immer mit Artikel (der/die/das). Immer.",
  "Shadowing: sprich einen Satz direkt nach, im gleichen Rhythmus.",
  "Benutze neue Wörter in eigenen Sätzen — aktiv schlägt passiv.",
  "Feiere kleine Erfolge. Motivation ist das eigentliche Geheimnis.",
];

type NextStep = { eyebrow: string; title: string; sub: string; href: string; cta: string; icon: string };

export default function Heute() {
  const { lang } = useLang();
  const [progress, setProgress] = useState<Progress>({ completedLessons: [], xp: 0 });
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [access, setAccess] = useState<Access | null>(null);
  const [cefr, setCefr] = useState<Cefr | null>(null);
  const [due, setDue] = useState<number | null>(null);
  const [firstName, setFirstName] = useState("");
  const [tipIdx, setTipIdx] = useState<number | null>(null);
  const router = useRouter();
  const [email, setEmail] = useState<string | undefined>();
  const [streak, setStreak] = useState(0);
  const [learned, setLearned] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState("");

  // Beim allerersten Besuch zuerst das Willkommen zeigen.
  useEffect(() => {
    hasBeenWelcomed().then((seen) => { if (!seen) router.replace("/start"); });
  }, [router]);

  // Nach erfolgreichem Kauf (Stripe-Rückleitung ?checkout=success): Kauf-Conversion
  // genau EINMAL feuern und den Parameter aus der URL entfernen (kein Doppelzählen
  // bei Reload). Der Zugang selbst kommt serverseitig über den Webhook.
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      if (q.get("checkout") !== "success") return;
      const value = Number(q.get("value")) || 0;
      trackPurchase({ value, currency: "USD" });
      window.history.replaceState({}, "", "/dashboard");
    } catch { /* egal */ }
  }, []);

  useEffect(() => {
    loadProgress().then(setProgress);
    getLessons().then(setLessons);
    getAccess().then(setAccess);
    getMyLevel().then(setCefr);
    countDueToday().then(setDue);
    getStats().then((s) => setStreak(s.streak));
    getLearnedSummary().then((s) => setLearned(s.total));
    getMyAvatar().then(setAvatarUrl);

    createClient().auth.getUser().then(({ data: { user } }) => {
      const full = (user?.user_metadata?.full_name as string) || "";
      const first = full.trim().split(/\s+/)[0];
      if (first) setFirstName(first);
      setEmail(user?.email ?? undefined);
    });

    setTipIdx(Math.floor(Math.random() * TIPS_EN.length));
  }, []);

  const done = progress.completedLessons.length;
  const total = lessons.length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  // Nächstes Video möglichst im eigenen Level, sonst das erste offene. Für
  // Gratis-Nutzer liefert getLessons() ohnehin nur die gratis erste je Level.
  const notDone = (ls: Lesson[]) => ls.find((l) => !progress.completedLessons.includes(l.id));
  const nextLesson = cefr ? (notDone(lessons.filter((l) => l.level === cefr)) ?? notDone(lessons)) : notDone(lessons);
  const rank = rankFor(learned);
  const tip = tipIdx == null ? null : (lang === "de" ? TIPS_DE : TIPS_EN)[tipIdx];

  // DER rote Faden: genau EIN nächster Schritt. Priorität = fällige Karten (die
  // tägliche Gewohnheit) → nächstes Video → sonst Grammatik-Training.
  const next: NextStep = (() => {
    const eyebrow = cefr
      ? tr(lang, `Your ${cefr} plan`, `Dein ${cefr}-Plan`)
      : tr(lang, "Your next step", "Dein nächster Schritt");
    const cta = tr(lang, "Keep learning", "Weiterlernen");
    if (due && due > 0) {
      return { eyebrow, title: tr(lang, "Today’s flashcards", "Heutige Karten lernen"), sub: tr(lang, `${due} card${due === 1 ? "" : "s"} due today`, `${due} Karte${due === 1 ? "" : "n"} sind heute dran`), href: "/study/today", cta, icon: "🗂️" };
    }
    if (nextLesson) {
      return { eyebrow, title: nextLesson.title, sub: tr(lang, `Video · ${nextLesson.level} · ${nextLesson.durationMin} min`, `Video · ${nextLesson.level} · ${nextLesson.durationMin} Min`), href: `/lessons/${nextLesson.id}`, cta, icon: "🎬" };
    }
    // Wert-Moment-Wand: Gratis-Nutzer hat die Gratis-Lektionen durch -> Upgrade
    // wird DER nächste Schritt (statt einer Sperre auf einer zufälligen Seite).
    if (access && access.tier === "none") {
      return { eyebrow: tr(lang, "You're ready for more", "Bereit für mehr"), title: tr(lang, "Unlock your full plan", "Schalte deinen ganzen Plan frei"), sub: tr(lang, "You've finished the free lessons — open every lesson, all training & flashcards", "Du hast die Gratis-Lektionen geschafft — alle Lektionen, das ganze Training & die Karten frei"), href: "/pricing", cta: tr(lang, "See plans", "Pläne ansehen"), icon: "🔓" };
    }
    if (due === 0 && total > 0 && done >= total) {
      return { eyebrow: tr(lang, "Great going", "Stark dabei"), title: tr(lang, "Grammar training", "Grammatik-Training"), sub: tr(lang, "Reinforce what you know — keep moving on your path", "Festige, was du kannst – weiter auf deinem Weg"), href: "/training", cta: tr(lang, "Keep practising", "Weiter üben"), icon: "🎓" };
    }
    return { eyebrow, title: tr(lang, "Continue on your path", "Auf deinem Weg weitermachen"), sub: tr(lang, "Videos, cards and training — step by step", "Videos, Karten und Training – Schritt für Schritt"), href: "/lernen", cta, icon: "🧭" };
  })();

  return (
    <div className="space-y-7">
      {/* ---------- Heute-Hero: Begrüßung + EIN nächster Schritt ---------- */}
      <div className="card study-card p-6 md:p-7 relative overflow-hidden">
        <div className="absolute -right-16 -top-20 w-64 h-64 rounded-full pointer-events-none" style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--gold) 26%, transparent), transparent 70%)" }} aria-hidden="true" />

        {/* Kopf: Avatar + Name + Mini-Statistik */}
        <div className="relative flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="w-16 h-16 shrink-0 rounded-full p-[3px]" style={{ background: "linear-gradient(150deg, var(--gold-bright), var(--bordeaux))" }}>
            <div className="w-full h-full rounded-full overflow-hidden bg-surface grid place-items-center">
              {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <span className="text-2xl">{rank.icon}</span>}
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl md:text-2xl font-bold">Hi {firstName || "there"}! <span className="align-middle">👋</span></h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold" style={{ background: "color-mix(in srgb, var(--gold) 22%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 45%, transparent)", color: "var(--bordeaux)" }}>
                <span>{rank.icon}</span> {rank.name}
              </span>
              {cefr && (
                <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold" style={{ background: "color-mix(in srgb, var(--bordeaux) 14%, var(--surface))", border: "1px solid color-mix(in srgb, var(--bordeaux) 40%, transparent)", color: "var(--bordeaux)" }}>
                  🎯 {tr(lang, "Level", "Niveau")} {cefr}
                </span>
              )}
            </div>
          </div>
          <div className="flex gap-2 sm:gap-3 shrink-0">
            <MiniStat icon="🔥" value={streak} label={tr(lang, "day streak", "Tage-Serie")} />
            <MiniStat icon="🎴" value={learned} label={tr(lang, "cards", "Karten")} />
            <MiniStat icon="⭐" value={progress.xp} label="XP" />
          </div>
        </div>

        {/* DER eine nächste Schritt – die dominante Aktion der ganzen Seite */}
        <div className="relative mt-6 rounded-2xl p-5 md:p-6" style={{ background: "color-mix(in srgb, var(--gold) 15%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 32%, transparent)" }}>
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 shrink-0 grid place-items-center rounded-2xl text-2xl" style={{ background: "color-mix(in srgb, var(--gold) 20%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 36%, transparent)" }}>{next.icon}</div>
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-wide text-gold-bright font-semibold">{next.eyebrow}</div>
              <div className="text-lg md:text-xl font-bold mt-0.5 leading-snug">{next.title}</div>
              <div className="text-sm text-cream-dim mt-0.5">{next.sub}</div>
            </div>
          </div>
          <Link href={next.href} className="btn-gold w-full sm:w-auto px-7 py-3.5 mt-4 text-center text-lg font-bold inline-block">{next.cta} →</Link>
        </div>

        {/* Fortschrittsbalken (dezent, kein zweiter CTA) */}
        {total > 0 && (
          <div className="relative mt-5">
            <div className="flex justify-between text-xs text-cream-dim mb-1.5">
              <span>{tr(lang, "Your progress", "Dein Fortschritt")}</span><span className="text-gold-bright font-medium">{done}/{total} {tr(lang, "lessons", "Lektionen")} · {pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-bordeaux-deep/60 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-gold to-gold-bright transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* Lena mit dem Tipp des Tages */}
      {tip && (
        <div className="flex items-end gap-3 sm:gap-4">
          <Lena mood="wave" size={160} className="shrink-0 -mb-1" />
          <div className="relative flex-1 rounded-2xl px-4 py-3.5 mb-3"
            style={{ background: "color-mix(in srgb, var(--gold) 14%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 28%, transparent)" }}>
            <span className="absolute -left-2 bottom-5 w-4 h-4 rotate-45"
              style={{ background: "color-mix(in srgb, var(--gold) 14%, var(--surface))", borderLeft: "1px solid color-mix(in srgb, var(--gold) 28%, transparent)", borderBottom: "1px solid color-mix(in srgb, var(--gold) 28%, transparent)" }} />
            <div className="text-[13px] font-semibold text-gold-bright mb-0.5">Lena</div>
            <p className="text-[15px] leading-relaxed text-cream">{tip}</p>
          </div>
        </div>
      )}

      {/* Paywall-Banner */}
      {access && access.tier === "none" && (
        <div className="card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-gold/30">
          <div>
            <div className="font-semibold">🔓 {tr(lang, "Unlock full access", "Vollen Zugang freischalten")}</div>
            <div className="text-sm text-cream-dim mt-0.5">
              {tr(lang, "Get", "Hol dir")} <span className="text-cream">German Simplified — All-Access</span>: {tr(lang, "all videos, exercises, flashcards & stories for", "alle Videos, Übungen, Karten & Geschichten für")} {priceLabel()}/{tr(lang, "month", "Monat")} ({TAX_NOTE}). {tr(lang, "Cancel anytime.", "Jederzeit kündbar.")}
            </div>
          </div>
          <div className="flex flex-col items-stretch sm:items-end gap-1.5 shrink-0">
            <a href={checkoutUrl(email)} className="btn-gold px-5 py-2.5 text-sm text-center whitespace-nowrap">{tr(lang, "Get full access", "Vollzugang holen")} — {priceLabel()}/mo</a>
            <Link href="/redeem" className="text-xs text-cream-dim hover:text-cream underline underline-offset-4 text-center">{tr(lang, "I have a code", "Ich habe einen Code")}</Link>
          </div>
        </div>
      )}

      {/* ---------- Ruhige Sekundär-Aktionen (kein konkurrierender Haupt-CTA) ---------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link href="/review" className="card p-4 flex items-center gap-3 hover:border-gold/50 transition group">
          <div className="w-10 h-10 grid place-items-center rounded-xl text-xl shrink-0" style={{ background: "color-mix(in srgb, var(--gold) 14%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 28%, transparent)" }}>🔁</div>
          <div className="min-w-0">
            <div className="font-semibold group-hover:text-cream">{tr(lang, "Review weak words", "Schwache Wörter wiederholen")}</div>
            <div className="text-xs text-cream-dim">{tr(lang, "Keep what you know fresh", "Frisch halten, was du schon kannst")}</div>
          </div>
        </Link>
        <Link href="/lernen" className="card p-4 flex items-center gap-3 hover:border-gold/50 transition group">
          <div className="w-10 h-10 grid place-items-center rounded-xl text-xl shrink-0" style={{ background: "color-mix(in srgb, var(--gold) 14%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 28%, transparent)" }}>🧭</div>
          <div className="min-w-0">
            <div className="font-semibold group-hover:text-cream">{tr(lang, "See your whole path", "Deinen ganzen Weg ansehen")}</div>
            <div className="text-xs text-cream-dim">{tr(lang, "Videos, training, cards & stories", "Videos, Training, Karten & Geschichten")}</div>
          </div>
        </Link>
      </div>
    </div>
  );
}

function MiniStat({ icon, value, label }: { icon: string; value: number; label: string }) {
  return (
    <div className="rounded-xl px-3 py-2 text-center min-w-[64px]" style={{ background: "color-mix(in srgb, var(--gold) 10%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 22%, transparent)" }}>
      <div className="text-lg font-bold text-gold-bright leading-none">{icon} {value}</div>
      <div className="text-[11px] text-cream-dim mt-1">{label}</div>
    </div>
  );
}
