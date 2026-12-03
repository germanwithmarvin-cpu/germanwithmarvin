"use client";

import { useState } from "react";
import Link from "next/link";
import { B1_LEVEL_CHECK } from "@/lib/b1LevelCheck";
import { B1_COPY } from "@/lib/b1course";

// Kurzer, hürdenarmer B1-Einstufungs-Check für die Ad-Landing (/b1-test).
// Eine Frage pro Screen, Fortschrittsbalken, KEINE Uhr, Auto-Weiter beim Tippen.
// Nach der letzten Frage: E-Mail-Gate (Gegenwert fürs Ergebnis) → Ergebnis + CTAs.
// Das "Lead"-Pixel-Event feuert NICHT hier, sondern erst bei der E-Mail-
// Bestätigung (/b1-confirmed) — wie beim vollen Prüfungs-Runner (DSGVO).

type Phase = "intro" | "running" | "grading" | "gate" | "result";

const TOTAL = B1_LEVEL_CHECK.length;
const C = B1_COPY.levelCheck;
const G = B1_COPY.test; // Gate- + Result-CTA-Texte wiederverwenden

export default function B1LevelCheck() {
  const [phase, setPhase] = useState<Phase>("intro");
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<number[]>(() => Array(TOTAL).fill(-1));
  const [picked, setPicked] = useState<number | null>(null);

  const [gateEmail, setGateEmail] = useState("");
  const [gateConsent, setGateConsent] = useState(false);
  const [gateBusy, setGateBusy] = useState(false);
  const [gateErr, setGateErr] = useState<string | null>(null);

  const correctCount = answers.reduce(
    (s, a, i) => s + (a === B1_LEVEL_CHECK[i].correct ? 1 : 0),
    0,
  );
  const pct = Math.round((correctCount / TOTAL) * 100);

  function begin() {
    setPhase("running");
    setIdx(0);
    setAnswers(Array(TOTAL).fill(-1));
    setPicked(null);
    setGateEmail("");
    setGateConsent(false);
    setGateErr(null);
    window.scrollTo({ top: 0 });
  }

  function choose(i: number) {
    if (picked !== null) return; // während des Übergangs sperren (kein Doppeltipp)
    setPicked(i);
    setAnswers((prev) => {
      const next = [...prev];
      next[idx] = i;
      return next;
    });
    const isLast = idx + 1 >= TOTAL;
    window.setTimeout(() => {
      setPicked(null);
      if (isLast) {
        setPhase("grading");
        window.setTimeout(() => setPhase("gate"), 650);
      } else {
        setIdx((v) => v + 1);
        window.scrollTo({ top: 0 });
      }
    }, 430);
  }

  async function submitGate() {
    setGateErr(null);
    const email = gateEmail.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setGateErr("Please enter a valid email."); return; }
    if (!gateConsent) { setGateErr("Please tick the box to continue."); return; }
    setGateBusy(true);
    try {
      await fetch("/api/b1/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          consent: true,
          source: "b1-levelcheck",
          test_result: `B1 ${pct}%`,
          consent_text: G.gateConsent,
        }),
      });
    } catch { /* best effort — das Ergebnis wird so oder so gezeigt */ }
    setGateBusy(false);
    setPhase("result");
    window.scrollTo({ top: 0 });
  }

  const shell = (inner: React.ReactNode) => (
    <div className="max-w-xl mx-auto px-6 py-10">{inner}</div>
  );

  // ---- Intro (ein Ziel, ein Button) ----
  if (phase === "intro") return shell(
    <div className="space-y-6 text-center">
      <span className="inline-block text-xs tracking-[0.3em] text-[#E3A12F] uppercase font-semibold">{C.introEyebrow}</span>
      <h1 className="text-3xl sm:text-4xl font-bold text-[#8A3030] leading-tight">{C.introH1}</h1>
      <p className="text-[#3B2922]/80">{C.introSub}</p>
      <button onClick={begin} className="w-full py-4 rounded-xl bg-[#8A3030] text-white font-bold text-lg hover:brightness-110">
        {C.introStart} →
      </button>
      <p className="text-xs text-[#3B2922]/60">{C.introNote}</p>
    </div>,
  );

  // ---- Grading (kurze Pause vor dem Gate) ----
  if (phase === "grading") return shell(
    <div className="text-center py-16 space-y-3">
      <div className="text-4xl animate-pulse">📝</div>
      <p className="text-[#8A3030]/80 font-semibold">{C.gradingLabel}</p>
    </div>,
  );

  // ---- E-Mail-Gate ----
  if (phase === "gate") return shell(
    <div className="space-y-5">
      <div className="text-center space-y-2">
        <span className="inline-block text-xs tracking-[0.3em] text-[#E3A12F] uppercase font-semibold">{G.gateEyebrow}</span>
        <h1 className="text-2xl font-bold text-[#8A3030]">{G.gateH1}</h1>
        <p className="text-[#3B2922]/80 text-sm">{G.gateSub}</p>
      </div>
      <div className="rounded-2xl bg-white/70 border border-[#E3A12F]/30 p-5 space-y-3">
        <input type="email" value={gateEmail} onChange={(e) => setGateEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" inputMode="email"
          className="w-full rounded-xl px-4 py-3 outline-none bg-white border-2 border-[#E3A12F]/40 focus:border-[#E3A12F] text-[#3B2922]" />
        <label className="flex items-start gap-2 text-xs text-[#3B2922]/75">
          <input type="checkbox" checked={gateConsent} onChange={(e) => setGateConsent(e.target.checked)} className="mt-0.5" />
          <span>{G.gateConsent}</span>
        </label>
        {gateErr && <p className="text-sm text-[#8A3030]">{gateErr}</p>}
        <button onClick={submitGate} disabled={gateBusy} className="w-full py-3 rounded-xl bg-[#8A3030] text-white font-bold hover:brightness-110 disabled:opacity-50">
          {gateBusy ? G.gateSending : G.gateButton}
        </button>
        <p className="text-center text-[11px] text-[#3B2922]/55">{G.gatePrivacyPrefix} <Link href="/datenschutz" className="underline">{G.gatePrivacyLink}</Link>.</p>
      </div>
    </div>,
  );

  // ---- Ergebnis ----
  if (phase === "result") {
    const band = pct >= 70 ? C.resultHigh : pct >= 40 ? C.resultMid : C.resultLow;
    return shell(
      <div className="space-y-6">
        <div className="rounded-2xl bg-white/70 border border-[#E3A12F]/30 p-7 text-center space-y-2">
          <div className="text-4xl">{pct >= 70 ? "🎉" : "💪"}</div>
          <div className="text-xs uppercase tracking-wide text-[#3B2922]/60">{C.resultEyebrow}</div>
          <div className="text-3xl font-bold text-[#8A3030]">{C.resultScorePrefix} {correctCount} / {TOTAL} · {pct}%</div>
          <p className="text-sm text-[#3B2922]/85 pt-1">{band}</p>
        </div>

        {/* Primärer nächster Schritt: der Kurs */}
        <div className="rounded-2xl bg-[#8A3030] text-white p-7 text-center space-y-3">
          <div className="text-xs uppercase tracking-[0.2em] text-[#E3A12F] font-semibold">Your next step</div>
          <div className="text-xl font-bold">Get B1 exam-ready with Marvin</div>
          <Link href="/b1-course" className="block w-full px-6 py-4 rounded-xl bg-[#E3A12F] text-[#3b2116] font-bold text-lg hover:brightness-105">{G.resultCourseCta} →</Link>
          <Link href="/b1-course#trial" className="inline-block text-white/90 underline underline-offset-2 font-semibold text-sm">{G.resultTrialLessonCta}</Link>
        </div>

        {/* Sekundär: die volle Mock-Prüfung (tiefer im Funnel, für die Motivierten) */}
        <div className="text-center">
          <Link href="/free-exam" className="text-sm text-[#8A3030] underline underline-offset-2 font-semibold">{C.fullMockCta} →</Link>
        </div>
      </div>,
    );
  }

  // ---- Running: eine Frage pro Screen ----
  const q = B1_LEVEL_CHECK[idx];
  const progress = Math.round((idx / TOTAL) * 100);
  return (
    <div className="max-w-xl mx-auto px-6 py-8">
      {/* Fortschritt */}
      <div className="space-y-2 mb-7">
        <div className="flex items-center justify-between text-xs font-semibold text-[#3B2922]/60">
          <span>Question {idx + 1} of {TOTAL}</span>
          <span>{progress}%</span>
        </div>
        <div className="h-2 rounded-full bg-[#E3A12F]/20 overflow-hidden">
          <div className="h-full bg-[#E3A12F] transition-all duration-300" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {/* Frage */}
      <div className="rounded-2xl bg-white/70 border border-[#E3A12F]/30 p-5 sm:p-6 mb-5">
        <p className="text-lg sm:text-xl font-semibold text-[#3B2922] leading-relaxed text-center">{q.prompt}</p>
      </div>

      {/* Optionen */}
      <div className="grid gap-2.5">
        {q.options.map((opt, i) => {
          const isPicked = picked === i;
          return (
            <button
              key={i}
              onClick={() => choose(i)}
              disabled={picked !== null}
              className="text-left rounded-xl px-4 py-3.5 font-medium transition flex items-center gap-3 border disabled:cursor-default"
              style={{
                background: isPicked ? "#E3A12F" : "#fff",
                color: isPicked ? "#3b2116" : "#3B2922",
                borderColor: isPicked ? "#E3A12F" : "rgba(227,161,47,0.3)",
              }}
            >
              <span className="grid place-items-center w-7 h-7 rounded-md text-xs font-bold shrink-0" style={{ background: isPicked ? "rgba(59,33,22,0.14)" : "#FFF1D2" }}>
                {String.fromCharCode(97 + i)}
              </span>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
