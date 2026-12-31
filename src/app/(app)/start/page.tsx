"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import VideoPlayer from "@/components/VideoPlayer";
import Lena from "@/components/training/Lena";
import { createClient } from "@/lib/supabase/client";
import { hasBeenWelcomed, saveOnboarding } from "@/lib/onboarding";
import { useLang, tr } from "@/lib/i18n";

const WELCOME_VIDEO = "https://youtu.be/kDVR9XRFQQw";

type Step = "loading" | "welcome" | "why" | "level" | "goal" | "ready";
const DOTS: Step[] = ["welcome", "why", "level", "goal"];

export default function WelcomePage() {
  const router = useRouter();
  const { lang } = useLang();
  const [step, setStep] = useState<Step>("loading");
  const [saving, setSaving] = useState(false);
  const [firstName, setFirstName] = useState("");

  // Gesammelte Angaben
  const [reason, setReason] = useState<string | null>(null);
  const [level, setLevel] = useState<"new" | "some" | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [reminder, setReminder] = useState<string | null>(null);
  const [goalError, setGoalError] = useState(false);

  // Wer das Willkommen schon gesehen hat, landet direkt im Dashboard.
  // Ausnahme: /start?again=1 zeigt es erneut.
  useEffect(() => {
    let cancelled = false;
    createClient().auth.getUser().then(({ data: { user } }) => {
      const full = (user?.user_metadata?.full_name as string) || "";
      const first = full.trim().split(/\s+/)[0];
      if (first && !cancelled) setFirstName(first);
    });
    const again = new URLSearchParams(window.location.search).get("again") === "1";
    if (again) { setStep("welcome"); return; }
    hasBeenWelcomed().then((seen) => {
      if (cancelled) return;
      if (seen) router.replace("/dashboard");
      else setStep("welcome");
    });
    return () => { cancelled = true; };
  }, [router]);

  async function finish() {
    setSaving(true);
    try {
      await saveOnboarding({
        goalReason: reason ?? undefined,
        levelChoice: level ?? undefined,
        goalMinutes: minutes ?? undefined,
        reminderTime: reminder ?? undefined,
      });
    } catch { /* best effort – Zugang hängt nicht daran */ }
    router.replace(level === "some" ? "/check" : "/dashboard");
  }

  if (step === "loading") return <p className="text-sm text-cream-dim">{tr(lang, "Loading…", "Lädt…")}</p>;

  const REASONS = [
    { k: "einbuergerung", icon: "🛂", en: "Citizenship / B1 exam", de: "Einbürgerung / B1-Prüfung" },
    { k: "job", icon: "💼", en: "Work / career", de: "Beruf / Arbeit" },
    { k: "family", icon: "❤️", en: "Partner / family", de: "Partner / Familie" },
    { k: "living", icon: "🏠", en: "Living in Germany", de: "Leben in Deutschland" },
    { k: "interest", icon: "✨", en: "Just interested", de: "Aus Interesse" },
  ];
  const GOALS = [
    { min: 5, en: "Relaxed", de: "Locker" },
    { min: 10, en: "Regular", de: "Normal" },
    { min: 15, en: "Serious", de: "Ehrgeizig" },
    { min: 20, en: "Intense", de: "Intensiv" },
  ];
  const REMINDERS = [
    { v: "08:00", en: "Morning", de: "Morgens" },
    { v: "12:00", en: "Midday", de: "Mittags" },
    { v: "19:00", en: "Evening", de: "Abends" },
    { v: "", en: "No reminder", de: "Keine Erinnerung" },
  ];

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Fortschritt */}
      {step !== "ready" && (
        <div className="flex items-center justify-center gap-2">
          {DOTS.map((s) => (
            <span key={s} className="h-1.5 rounded-full transition-all"
              style={{ width: s === step ? 34 : 18, background: s === step ? "var(--gold-bright)" : "var(--bordeaux-deep)" }} />
          ))}
        </div>
      )}

      {/* 1 · Willkommen + Lena + Video */}
      {step === "welcome" && (
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            <Lena mood="wave" size={120} className="shrink-0" />
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold">{tr(lang, "Welcome! 👋", "Willkommen! 👋")}</h1>
              <p className="text-cream-dim mt-1.5 text-[15px] leading-relaxed">
                {tr(lang,
                  "I'm Lena, your study companion — learning German right alongside you. Two minutes on how this works, then we set you up.",
                  "Ich bin Lena, deine Lernbegleiterin – ich lerne Deutsch direkt mit dir. Zwei Minuten, wie das hier läuft, dann richten wir dich ein.")}
              </p>
            </div>
          </div>
          <VideoPlayer videoId={WELCOME_VIDEO} title="Welcome to German Simplified" />
          <div className="flex justify-center">
            <button onClick={() => setStep("why")} className="btn-gold px-8 py-3.5 text-lg font-bold">
              {tr(lang, "Let's go →", "Los geht's →")}
            </button>
          </div>
        </div>
      )}

      {/* 2 · Warum lernst du Deutsch? */}
      {step === "why" && (
        <div className="space-y-5">
          <div className="text-center">
            <h1 className="text-2xl sm:text-3xl font-bold">{tr(lang, "Why are you learning German?", "Warum lernst du Deutsch?")}</h1>
            <p className="text-cream-dim mt-2">{tr(lang, "This helps us tailor your path.", "Damit wir deinen Weg passend machen.")}</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {REASONS.map((r) => (
              <button key={r.k} onClick={() => { setReason(r.k); setStep("level"); }}
                className={`card p-4 text-left hover:border-gold/50 transition flex items-center gap-3 ${reason === r.k ? "border-gold/60" : ""}`}>
                <span className="text-2xl">{r.icon}</span>
                <span className="font-semibold">{tr(lang, r.en, r.de)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3 · Level */}
      {step === "level" && (
        <div className="space-y-5">
          <div className="text-center">
            <h1 className="text-2xl sm:text-3xl font-bold">{tr(lang, "Where should we start?", "Wo sollen wir starten?")}</h1>
            <p className="text-cream-dim mt-2">{tr(lang, "Pick what fits — you can change course anytime.", "Wähl, was passt – du kannst jederzeit wechseln.")}</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <button onClick={() => { setLevel("new"); setStep("goal"); }}
              className="card p-6 text-left hover:border-gold/50 transition">
              <div className="text-3xl">🌱</div>
              <h3 className="mt-2 text-lg font-bold">{tr(lang, "I'm new to German", "Ich bin neu im Deutschen")}</h3>
              <p className="text-sm text-cream-dim mt-1">{tr(lang, "Start from the very beginning — A1, step by step.", "Von ganz vorne – A1, Schritt für Schritt.")}</p>
              <span className="inline-block mt-3 text-gold-bright font-semibold">{tr(lang, "Start from A1 →", "Mit A1 starten →")}</span>
            </button>
            <button onClick={() => { setLevel("some"); setStep("goal"); }}
              className="card p-6 text-left hover:border-gold/50 transition">
              <div className="text-3xl">🧭</div>
              <h3 className="mt-2 text-lg font-bold">{tr(lang, "I already know some German", "Ich kann schon etwas Deutsch")}</h3>
              <p className="text-sm text-cream-dim mt-1">{tr(lang, "Take a quick level check (~5 min) and we'll point you to the right lessons.", "Kurzer Level-Check (~5 Min), dann zeigen wir dir die passenden Lektionen.")}</p>
              <span className="inline-block mt-3 text-gold-bright font-semibold">{tr(lang, "Check my level →", "Level prüfen →")}</span>
            </button>
          </div>
        </div>
      )}

      {/* 4 · Tagesziel + Erinnerung */}
      {step === "goal" && (
        <div className="space-y-6">
          <div className="text-center">
            <h1 className="text-2xl sm:text-3xl font-bold">{tr(lang, "Set your daily goal", "Setz dir ein Tagesziel")}</h1>
            <p className="text-cream-dim mt-2">{tr(lang, "A small daily habit is what makes it stick.", "Eine kleine tägliche Gewohnheit bringt den Erfolg.")}</p>
          </div>

          <div>
            <div className="text-sm font-semibold mb-2">{tr(lang, "How much per day?", "Wie viel pro Tag?")}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {GOALS.map((g) => (
                <button key={g.min} onClick={() => { setMinutes(g.min); setGoalError(false); }}
                  className={`card p-3 text-center transition ${minutes === g.min ? "border-gold/70 bg-gold/10" : "hover:border-gold/50"}`}>
                  <div className="font-bold text-gold-bright">{g.min} min</div>
                  <div className="text-xs text-cream-dim mt-0.5">{tr(lang, g.en, g.de)}</div>
                </button>
              ))}
            </div>
            {goalError && <p className="text-[13px] text-red-400 mt-2">{tr(lang, "Pick a daily goal to continue.", "Wähl ein Tagesziel, um weiterzugehen.")}</p>}
          </div>

          <div>
            <div className="text-sm font-semibold mb-2">{tr(lang, "Remind me to practise", "Erinnere mich ans Üben")}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {REMINDERS.map((r) => (
                <button key={r.v || "none"} onClick={() => setReminder(r.v)}
                  className={`card p-3 text-center transition ${reminder === r.v ? "border-gold/70 bg-gold/10" : "hover:border-gold/50"}`}>
                  <div className="text-sm font-semibold">{tr(lang, r.en, r.de)}</div>
                  {r.v && <div className="text-xs text-cream-dim mt-0.5">{r.v}</div>}
                </button>
              ))}
            </div>
            <p className="text-xs text-cream-dim mt-2">{tr(lang, "You can change this anytime in your profile.", "Du kannst das jederzeit im Profil ändern.")}</p>
          </div>

          <div className="flex justify-center">
            <button
              onClick={() => { if (minutes == null) { setGoalError(true); return; } setStep("ready"); }}
              className="btn-gold px-8 py-3.5 text-lg font-bold">
              {tr(lang, "Commit to my goal →", "Ziel festlegen →")}
            </button>
          </div>
        </div>
      )}

      {/* 5 · Fertig */}
      {step === "ready" && (
        <div className="space-y-6 text-center">
          <Lena mood="cheer" size={150} className="mx-auto" />
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">{tr(lang, `You're all set${firstName ? ", " + firstName : ""}! 🎉`, `Alles bereit${firstName ? ", " + firstName : ""}! 🎉`)}</h1>
            <p className="text-cream-dim mt-2">
              {minutes
                ? tr(lang, `Your goal: ${minutes} minutes a day. Your day-1 streak starts the moment you begin.`, `Dein Ziel: ${minutes} Minuten am Tag. Deine Tag-1-Serie startet, sobald du loslegst.`)
                : tr(lang, "Your day-1 streak starts the moment you begin.", "Deine Tag-1-Serie startet, sobald du loslegst.")}
            </p>
          </div>
          <div className="flex justify-center">
            <button onClick={finish} disabled={saving} className="btn-gold px-8 py-3.5 text-lg font-bold disabled:opacity-50">
              {level === "some"
                ? tr(lang, "Check my level →", "Level prüfen →")
                : tr(lang, "Start learning →", "Jetzt loslernen →")}
            </button>
          </div>
          {saving && <p className="text-xs text-cream-dim">{tr(lang, "One moment…", "Einen Moment…")}</p>}
        </div>
      )}
    </div>
  );
}
