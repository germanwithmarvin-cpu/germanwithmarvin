"use client";

import { useState } from "react";
import Link from "next/link";
import { B1_LEVEL_CHECK } from "@/lib/b1LevelCheck";
import { B1_COPY } from "@/lib/b1course";
import { PREPLY_STATS, REVIEWS } from "@/lib/reviews";
import { PREPLY_BADGES } from "@/lib/landing";
import { SITE, whatsappUrl } from "@/lib/config";

// Kurzer, hürdenarmer B1-Einstufungs-Check für die Ad-Landing (/b1-test).
// Eine Frage pro Screen, Fortschrittsbalken, KEINE Uhr, Auto-Weiter beim Tippen.
// Nach der letzten Frage: E-Mail-Gate (Gegenwert fürs Ergebnis) → Ergebnis + CTAs.
// Das "Lead"-Pixel-Event feuert NICHT hier, sondern erst bei der E-Mail-
// Bestätigung (/b1-confirmed) — wie beim vollen Prüfungs-Runner (DSGVO).

type Phase = "intro" | "running" | "grading" | "gate" | "result";

const TOTAL = B1_LEVEL_CHECK.length;
const C = B1_COPY.levelCheck;
const G = B1_COPY.test; // Gate- + Result-CTA-Texte wiederverwenden

// Kuratierte, ECHTE Preply-Bewertungen fürs E-Mail-Gate (Vertrauen genau im
// Moment der E-Mail-Eingabe). Reihenfolge: Prüfungs-/Zertifikatsbeleg zuerst
// (Ivan, B2), dann gemischt. NUR echte Namen aus reviews.ts — nichts erfinden.
const GATE_REVIEW_NAMES = ["Ivan", "Nik", "Beatrice", "Karolina", "Veronika", "Sama", "Tânia"];
const GATE_REVIEWS = GATE_REVIEW_NAMES
  .map((n) => REVIEWS.find((r) => r.name === n))
  .filter((r): r is (typeof REVIEWS)[number] => Boolean(r));

// Vertrauens-Karte: echtes Foto + echte Preply-Zahlen/Badges. `compact` lässt
// Badges + Blurb weg (kompakte Variante fürs E-Mail-Gate).
function TeacherTrust({ compact = false }: { compact?: boolean }) {
  return (
    <div className="rounded-2xl bg-white/70 border border-[#E3A12F]/30 p-4 text-left">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/teachers/marvin.jpg" alt="Marvin Graf" className="w-14 h-14 rounded-full object-cover border-2 border-[#E3A12F]/50 shrink-0" />
        <div className="min-w-0">
          <div className="font-bold text-[#8A3030] leading-tight">Marvin Graf</div>
          <div className="text-xs text-[#3B2922]/70">{C.introTrustRole}</div>
          <div className="text-xs text-[#3B2922]/80 mt-0.5">
            <span className="text-[#E3A12F]">★★★★★</span> <b className="text-[#3B2922]">{PREPLY_STATS.rating}</b> · {PREPLY_STATS.reviews} reviews · {PREPLY_STATS.lessons.toLocaleString("en-US")}+ lessons <span className="text-[#3B2922]/55">(on Preply)</span>
          </div>
        </div>
      </div>
      {!compact && (
        <>
          <div className="flex flex-wrap gap-1.5 mt-3">
            {PREPLY_BADGES.map((b) => (
              <span key={b} className="text-[11px] bg-[#FFF1D2] text-[#3B2922]/80 rounded-full px-2.5 py-1 border border-[#E3A12F]/25">{b}</span>
            ))}
          </div>
          <p className="text-sm text-[#3B2922]/85 mt-3">{C.introTrustBlurb}</p>
        </>
      )}
    </div>
  );
}

// Bewertungs-Wand: Aggregat + verifizierbarer Preply-Link als Vertrauensanker,
// darunter die kuratierten Einzelbewertungen (eine Spalte, mobil-first).
function ReviewsWall() {
  if (GATE_REVIEWS.length === 0) return null;
  return (
    <section className="space-y-3">
      <div className="text-center space-y-1">
        <span className="inline-block text-xs tracking-[0.25em] text-[#E3A12F] uppercase font-semibold">What students say</span>
        <div className="text-[#E3A12F] text-base leading-none">★★★★★</div>
        <p className="text-xs text-[#3B2922]/75">
          <b className="text-[#3B2922]">{PREPLY_STATS.rating}</b> · {PREPLY_STATS.reviews} reviews · {PREPLY_STATS.lessons.toLocaleString("en-US")}+ lessons ·{" "}
          <a href={SITE.preplyUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-[#8A3030]">verified on Preply</a>
        </p>
      </div>
      <div className="grid gap-2.5">
        {GATE_REVIEWS.map((r) => (
          <figure key={`${r.name}-${r.date}`} className="rounded-xl bg-[#FFF1D2]/70 border border-[#E3A12F]/25 p-4 text-left">
            <div className="text-[#E3A12F] text-xs">★★★★★</div>
            <blockquote className="text-sm text-[#3B2922]/85 italic mt-1">&ldquo;{r.text}&rdquo;</blockquote>
            <figcaption className="text-xs text-[#3B2922]/60 mt-1">— {r.name}, {r.date} · on Preply</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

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
      <TeacherTrust />
    </div>,
  );

  // ---- Grading (kurze Pause vor dem Gate) ----
  if (phase === "grading") return shell(
    <div className="text-center py-16 space-y-3">
      <div className="text-4xl animate-pulse">📝</div>
      <p className="text-[#8A3030]/80 font-semibold">{C.gradingLabel}</p>
    </div>,
  );

  // ---- E-Mail-Gate (Gegenwert + Vertrauen) ----
  if (phase === "gate") return shell(
    <div className="space-y-5">
      <div className="text-center space-y-2">
        <span className="inline-block text-xs tracking-[0.3em] text-[#E3A12F] uppercase font-semibold">{C.gateEyebrow}</span>
        <h1 className="text-2xl font-bold text-[#8A3030]">{C.gateH1}</h1>
      </div>
      <div className="rounded-2xl bg-white/70 border border-[#E3A12F]/30 p-5 space-y-4">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-[#3B2922]">{C.gateLead}</p>
          <ul className="space-y-1.5">
            {[C.gateBenefit1, C.gateBenefit2, C.gateBenefit3].map((b) => (
              <li key={b} className="flex items-start gap-2 text-sm text-[#3B2922]/85">
                <span className="text-[#8A3030] font-bold mt-0.5">✓</span><span>{b}</span>
              </li>
            ))}
          </ul>
        </div>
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
        <p className="text-center text-[11px] text-[#3B2922]/70 font-medium">🔒 {C.gateReassure}</p>
        <p className="text-center text-[11px] text-[#3B2922]/55">{G.gatePrivacyPrefix} <Link href="/datenschutz" className="underline">{G.gatePrivacyLink}</Link>.</p>
      </div>
      <TeacherTrust compact />
      <ReviewsWall />
    </div>,
  );

  // ---- Ergebnis ----
  if (phase === "result") {
    const band = pct >= 70 ? C.resultHigh : pct >= 40 ? C.resultMid : C.resultLow;
    const waUrl = whatsappUrl(
      `Hi Marvin! I just did the B1 level check (result: ${correctCount}/${TOTAL}, ${pct}%). I'd like to know more about the B1 course.`,
    );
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

        {/* Menschlicher Sofort-Draht (heißer Moment): direkt mit Marvin chatten.
            Nur sichtbar, wenn in config.ts eine WhatsApp-Nummer gesetzt ist. */}
        {waUrl && (
          <a
            href={waUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-2.5 w-full px-6 py-4 rounded-2xl bg-white border-2 border-[#25D366]/60 text-[#3B2922] font-bold hover:border-[#25D366] hover:bg-[#25D366]/5 transition"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
              <path fill="#25D366" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884a9.82 9.82 0 016.988 2.896 9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
            </svg>
            <span>{G.resultWhatsappCta}</span>
          </a>
        )}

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
