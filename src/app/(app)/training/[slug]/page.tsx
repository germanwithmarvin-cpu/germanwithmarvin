"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { getUnitBySlug, getExercises, checkAnswer, saveAttempt, saveUnitResult, type Exercise, type Unit } from "@/lib/training";
import { getAccess } from "@/lib/access";
import { addXp } from "@/lib/progress";
import Paywall from "@/components/Paywall";
import TrialLimitWall from "@/components/TrialLimitWall";
import { useDailyLimit, isTrialAccess } from "@/lib/trialLimits";
import ExerciseView from "@/components/training/ExerciseView";
import Lena from "@/components/training/Lena";
import Theory from "@/components/training/Theory";
import { getDrillForUnit } from "@/lib/drills";
import { useLang, tr } from "@/lib/i18n";

// Lenas Sprüche – mitlernend, auf Augenhöhe, nie belehrend.
const PRAISE_EN = ["Nailed it!", "Exactly.", "Nice — keep going!", "That was clean."];
const PRAISE_DE = ["Sitzt!", "Genau.", "Stark — weiter so!", "Sauber."];
const CONSOLE_LINES_EN = ["So close — look:", "Almost! Here is why:", "No worries, this is the bit:"];
const CONSOLE_LINES_DE = ["Fast — schau:", "Knapp! Hier ist, warum:", "Kein Stress, das ist der Punkt:"];

type Phase = "loading" | "blocked" | "limit" | "missing" | "theory" | "practice" | "done";

export default function TrainingUnitPage() {
  const { lang } = useLang();
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [phase, setPhase] = useState<Phase>("loading");
  const [unit, setUnit] = useState<Unit | null>(null);
  const [all, setAll] = useState<Exercise[]>([]);

  // Warteschlange statt festem Index: falsch beantwortete Aufgaben kommen am
  // Ende der Runde erneut dran, bis sie sitzen.
  const [queue, setQueue] = useState<Exercise[]>([]);
  const [pos, setPos] = useState(0);
  const [retry, setRetry] = useState<Exercise[]>([]);
  const [round, setRound] = useState(1);

  const [given, setGiven] = useState("");
  const [locked, setLocked] = useState(false);
  const [ok, setOk] = useState(false);
  const [showRule, setShowRule] = useState(false);

  // Bewertet wird nur der erste Durchgang – sonst hätte jede Einheit 100 %.
  const [firstPassRight, setFirstPassRight] = useState(0);
  const [missed, setMissed] = useState<Exercise[]>([]);
  // Ein Nachlauf mit nur den Fehlern zählt nicht noch einmal für Note und XP.
  const [scoreRun, setScoreRun] = useState(true);

  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [saved, setSaved] = useState(false);

  // Trial-Tageslimit (5 Einheiten). Nur fuer zeitlich begrenzten Zugang aktiv.
  const [trialExpiresAt, setTrialExpiresAt] = useState<string | null>(null);
  // Vollzugang? Steuert, ob der Drill-Einstieg (Abo-only) gezeigt wird.
  const [isFull, setIsFull] = useState(false);
  const { claim } = useDailyLimit();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Erst Zugang UND Einheit holen: Gratis erste Einheit je Level ist auch
      // ohne Abo offen. Gesperrte Einheiten liefert getUnitBySlug per RLS gar
      // nicht zurück (u null) -> Paywall statt "nicht verfügbar".
      const access = await getAccess();
      const u = await getUnitBySlug(slug);
      if (cancelled) return;
      if (!cancelled) setIsFull(access.tier === "full");

      const unlocked = access.tier === "full" || Boolean(u?.isFree);
      if (!unlocked) { setPhase("blocked"); return; }
      if (!u) { setPhase("missing"); return; }

      // Trial-Tageslimit: nur für zahlende Trial-Nutzer; Gratis-Einheiten zählen
      // nicht mit (Wiederholung derselben Einheit ist ohnehin gratis).
      if (access.tier === "full" && isTrialAccess(access) && !u.isFree && !claim("units", slug)) {
        if (!cancelled) { setTrialExpiresAt(access.trialExpiresAt ?? null); setPhase("limit"); }
        return;
      }

      // Einheiten sind frei wählbar – kein sequentielles Freischalten mehr.
      const ex = await getExercises(u.id);
      if (cancelled) return;
      setUnit(u); setAll(ex); setQueue(ex); setPhase("theory");
    })();
    return () => { cancelled = true; };
  }, [slug, claim]);

  const ex = queue[pos];
  const isFirstRound = round === 1;

  const check = useCallback(() => {
    if (!ex || locked || !given.trim()) return;
    const right = checkAnswer(ex, given);
    setOk(right); setLocked(true);
    void saveAttempt(ex.id, right, given);

    if (isFirstRound) {
      if (right) setFirstPassRight((n) => n + 1);
      else setMissed((m) => (m.some((x) => x.id === ex.id) ? m : [...m, ex]));
    }
    if (right) {
      setCombo((c) => { const n = c + 1; setBestCombo((b) => Math.max(b, n)); return n; });
    } else {
      setCombo(0);
      setRetry((r) => (r.some((x) => x.id === ex.id) ? r : [...r, ex]));
    }
  }, [ex, locked, given, isFirstRound]);

  const next = useCallback(() => {
    setGiven(""); setLocked(false); setOk(false); setShowRule(false);
    if (pos + 1 < queue.length) { setPos(pos + 1); return; }
    if (retry.length > 0) {              // Fehler-Schleife
      setQueue(retry); setRetry([]); setPos(0); setRound((r) => r + 1); return;
    }
    setPhase("done");
  }, [pos, queue.length, retry]);

  // Tastatur: Ziffern wählen aus, Enter prüft bzw. geht weiter.
  useEffect(() => {
    if (phase !== "practice") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") { e.preventDefault(); if (locked) next(); else check(); return; }
      if (!locked && ex?.kind === "choice") {
        const i = ["1", "2", "3", "4"].indexOf(e.key);
        if (i >= 0 && ex.options[i]) { e.preventDefault(); setGiven(String(i)); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, locked, ex, check, next]);

  useEffect(() => {
    if (phase !== "done" || saved || !unit || all.length === 0) return;
    setSaved(true);
    if (!scoreRun) return; // Nachlauf: Note und XP gab es schon
    void saveUnitResult(unit.id, Math.round((firstPassRight / all.length) * 100));
    if (firstPassRight > 0) void addXp(firstPassRight);
  }, [phase, saved, unit, all.length, firstPassRight, scoreRun]);

  const start = (only?: Exercise[]) => {
    const subset = !!(only && only.length);
    setQueue(subset ? only! : all); setPos(0); setRetry([]); setRound(subset ? 2 : 1);
    setGiven(""); setLocked(false); setOk(false); setShowRule(false);
    setScoreRun(!subset);
    if (!subset) { setFirstPassRight(0); setMissed([]); }
    setCombo(0); setBestCombo(0); setSaved(false); setPhase("practice");
  };

  const total = all.length;
  const pct = useMemo(() => (total ? Math.round((firstPassRight / total) * 100) : 0), [firstPassRight, total]);

  if (phase === "loading") return <p className="text-sm text-cream-dim">{tr(lang, "Loading…", "Lädt…")}</p>;
  if (phase === "blocked") return <Paywall title={tr(lang, "Unlock the training course", "Den Trainingskurs freischalten")} />;
  if (phase === "limit") return <TrialLimitWall kind="units" trialExpiresAt={trialExpiresAt} />;
  if (phase === "missing") return (
    <div className="card p-6 text-center space-y-3">
      <p className="font-semibold">{tr(lang, "This unit is not available yet.", "Diese Einheit ist noch nicht verfügbar.")}</p>
      <Link href="/training" className="btn-outline inline-block px-5 py-2.5">{tr(lang, "Back to training", "Zurück zum Training")}</Link>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link href="/training" className="text-sm text-cream-dim hover:text-cream">← Training</Link>
        <div className="flex items-center gap-3">
          {phase === "practice" && combo >= 2 && (
            <span key={combo} className="combo-pulse text-sm font-bold px-3 py-1 rounded-full"
              style={{ background: "var(--bordeaux)", color: "#fff" }}>🔥 {combo} {tr(lang, "in a row", "in Folge")}</span>
          )}
          {phase === "practice" && (
            <span className="text-sm text-cream-dim">
              {isFirstRound ? `${pos + 1} / ${queue.length}` : `${tr(lang, "Fixing", "Ausbessern")} · ${pos + 1} / ${queue.length}`}
            </span>
          )}
        </div>
      </div>

      {/* Theorie */}
      {phase === "theory" && unit && (
        <div className="space-y-6">
          {/* Lena steht neben der Überschrift, nicht mehr neben dem Text –
              so hat die Erklärung die volle Breite. */}
          <div className="flex items-start gap-4">
            <div className="shrink-0 hidden md:block -mt-3"><Lena mood="explain" size={140} /></div>
            <div className="min-w-0 pt-1">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="rounded-lg px-2.5 py-1 text-sm font-extrabold" style={{ background: "linear-gradient(160deg, var(--gold-bright), var(--gold))", color: "#3b2116" }}>{unit.level}</span>
                <h1 className="text-2xl font-bold">{unit.title}</h1>
              </div>
              <p className="text-cream-dim text-sm mt-1">{unit.subtitle}</p>
            </div>
          </div>
          <div className="card p-6 sm:p-8"><Theory text={unit.theory} /></div>
          <div className="flex items-center gap-3 flex-wrap">
            <button onClick={() => start()} className="btn-gold px-6 py-3 font-bold">{tr(lang, "Start practice →", "Übung starten →")}</button>
            <span className="text-xs text-cream-dim">{all.length} {tr(lang, "exercises", "Übungen")}</span>
          </div>
          {/* Intensiv-Modus für jede Einheit (Abo-only). Bei Themen mit Wortliste
              sind es endlos frische Aufgaben, sonst die Aufgaben gemischt. */}
          {isFull && (
            <Link href={`/training/${unit.slug}/drill`}
              className="card p-4 flex items-center gap-4 transition hover:border-gold/50 mt-1"
              style={{ borderLeft: "5px solid var(--bordeaux)" }}>
              <div className="text-2xl shrink-0">🔥</div>
              <div className="min-w-0 flex-1">
                <div className="font-bold text-sm">{tr(lang, "Intensive drill", "Intensiv-Drill")}</div>
                <p className="text-xs text-cream-dim mt-0.5">
                  {getDrillForUnit(unit.slug)
                    ? tr(lang, "Endless fresh questions from the same pattern — go until it comes without thinking.", "Endlos frische Fragen nach demselben Muster — mach weiter, bis es ohne Nachdenken kommt.")
                    : tr(lang, "A long run through this topic, reshuffled, with every mistake coming back until it sits.", "Ein langer Durchlauf durch dieses Thema, neu gemischt, mit jedem Fehler, der wiederkommt, bis er sitzt.")}
                </p>
              </div>
              <span className="text-gold-bright shrink-0">→</span>
            </Link>
          )}
        </div>
      )}

      {/* Aufgaben */}
      {phase === "practice" && ex && (
        <div className="space-y-5">
          {!isFirstRound && (
            <div className="rounded-xl px-4 py-2.5 text-sm" style={{ background: "color-mix(in srgb, var(--gold) 16%, transparent)" }}>
              🔁 <b>{tr(lang, "Round", "Runde")} {round}</b> — {tr(lang, "the ones that tripped you up. They keep coming back until they sit.", "die, bei denen du gestolpert bist. Sie kommen wieder, bis sie sitzen.")}
            </div>
          )}

          <div className="h-2 rounded-full" style={{ background: "var(--bordeaux-deep)" }}>
            <div className="h-2 rounded-full transition-all"
              style={{ width: `${((pos + (locked ? 1 : 0)) / queue.length) * 100}%`, background: "var(--gold-bright)" }} />
          </div>

          <div className={`card p-6 relative ${locked ? (ok ? "fb-correct" : "fb-wrong") : ""}`}>
            <ExerciseView ex={ex} value={given} onChange={setGiven} locked={locked} correct={ok} />
            {locked && ok && (
              <div className="pointer-events-none absolute inset-0 overflow-visible">
                {Array.from({ length: 10 }, (_, i) => {
                  const ang = (i / 10) * Math.PI * 2, dist = 70 + (i % 3) * 26;
                  return (
                    <span key={i} className="spark absolute text-lg"
                      style={{ left: "50%", top: "42%", ["--sx" as string]: `${Math.cos(ang) * dist}px`, ["--sy" as string]: `${Math.sin(ang) * dist - 18}px`, animationDelay: `${(i % 4) * 0.04}s` }}>
                      {["✨", "⭐", "🎉"][i % 3]}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Regel nachschlagen, ohne die Einheit zu verlassen */}
          {unit && (
            <div>
              <button onClick={() => setShowRule((s) => !s)} className="text-sm text-cream-dim hover:text-cream underline underline-offset-4">
                {showRule ? tr(lang, "Hide the rule", "Regel ausblenden") : tr(lang, "Show me the rule again", "Zeig mir die Regel nochmal")}
              </button>
              {showRule && <div className="card p-5 mt-2"><Theory text={unit.theory} compact /></div>}
            </div>
          )}

          {locked && (
            <div className="rounded-2xl p-5 sm:p-6" style={{
              background: ok ? "color-mix(in srgb, var(--green-accent) 14%, transparent)" : "color-mix(in srgb, var(--red-accent) 12%, transparent)",
              borderLeft: `6px solid ${ok ? "var(--green-accent)" : "var(--red-accent)"}`,
            }}>
              <div className="flex gap-3 sm:gap-4 items-start">
                {/* Auch auf dem Handy sichtbar, dort nur kleiner */}
                {(!ok || combo === 3 || combo === 5 || (combo >= 8 && combo % 4 === 0)) && (
                  <div className="shrink-0 w-20 sm:w-[150px] -mt-4 sm:-mt-6">
                    <Lena mood={ok ? (combo >= 5 ? "cheer" : "encourage") : "oops"} className="w-full" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-extrabold text-lg mb-2" style={{ color: ok ? "var(--green-accent)" : "var(--red-accent)" }}>
                    {ok
                      ? `✓ ${(lang === "de" ? PRAISE_DE : PRAISE_EN)[pos % PRAISE_EN.length]}`
                      : `✗ ${(lang === "de" ? CONSOLE_LINES_DE : CONSOLE_LINES_EN)[pos % CONSOLE_LINES_EN.length]}`}
                  </div>
                  {ex.explain && <Theory text={ex.explain} />}
                </div>
              </div>
            </div>
          )}
          {!locked && ex.hint && <p className="text-xs text-cream-dim">💡 {ex.hint}</p>}

          <div className="flex justify-between items-center gap-3">
            <span className="text-xs text-cream-dim hidden sm:block">
              {locked
                ? tr(lang, "Press Enter to continue", "Enter drücken zum Weitermachen")
                : ex.kind === "choice"
                  ? tr(lang, "Keys 1–4 to choose · Enter to check", "Tasten 1–4 zum Wählen · Enter zum Prüfen")
                  : tr(lang, "Press Enter to check", "Enter drücken zum Prüfen")}
            </span>
            {!locked
              ? <button onClick={check} disabled={!given.trim()} className="btn-gold px-6 py-3 font-bold disabled:opacity-40">{tr(lang, "Check", "Prüfen")}</button>
              : <button onClick={next} className="btn-gold px-6 py-3 font-bold">
                  {pos + 1 < queue.length || retry.length > 0 ? tr(lang, "Continue →", "Weiter →") : tr(lang, "See result →", "Ergebnis ansehen →")}
                </button>}
          </div>
        </div>
      )}

      {/* Ergebnis eines vollen Durchgangs */}
      {phase === "done" && unit && scoreRun && (
        <div className="card p-8 text-center space-y-5">
          <div className="flex justify-center">
            <Lena mood={pct >= 80 ? "cheer" : "encourage"} size={215} />
          </div>
          <div>
            <div className="text-5xl font-extrabold" style={{ color: "var(--bordeaux)" }}>{pct}%</div>
            <p className="text-cream-dim text-sm mt-1">{firstPassRight} {tr(lang, "of", "von")} {total} {tr(lang, "right on the first try", "beim ersten Versuch richtig")}</p>
          </div>
          <p className="text-sm max-w-md mx-auto">
            {pct >= 80
              ? tr(lang, "Unit mastered — and you worked through every mistake before finishing.", "Einheit gemeistert — und du hast vor dem Ende jeden Fehler durchgearbeitet.")
              : tr(lang, "You fixed every mistake. Run it once more to push past 80%.", "Du hast jeden Fehler ausgebessert. Mach es noch einmal, um über 80 % zu kommen.")}
          </p>

          {missed.length > 0 && (
            <div className="text-left max-w-lg mx-auto rounded-xl p-4" style={{ background: "var(--bordeaux-deep)" }}>
              <div className="text-sm font-bold mb-2">{tr(lang, "These needed a second look:", "Die brauchten einen zweiten Blick:")}</div>
              <ul className="space-y-1.5">
                {missed.map((m) => <li key={m.id} className="text-sm text-cream-dim">• {m.prompt}</li>)}
              </ul>
            </div>
          )}

          <div className="flex items-center justify-center gap-2 flex-wrap">
            {firstPassRight > 0 && (
              <div className="text-sm px-4 py-2 rounded-full" style={{ background: "var(--bordeaux-deep)" }}>
                <b className="text-gold-bright">+{firstPassRight} XP</b>
              </div>
            )}
            {bestCombo >= 2 && (
              <div className="text-sm px-4 py-2 rounded-full" style={{ background: "var(--bordeaux-deep)" }}>
                🔥 {tr(lang, "best run:", "beste Serie:")} <b className="text-gold-bright">{bestCombo}</b>
              </div>
            )}
          </div>

          <div className="flex items-center justify-center gap-3 pt-1 flex-wrap">
            {missed.length > 0 && (
              <button onClick={() => start(missed)} className="btn-gold px-6 py-3 font-bold">
                {tr(lang, `Practise the ${missed.length} you missed`, `Übe die ${missed.length}, die danebengingen`)}
              </button>
            )}
            <button onClick={() => start()} className="btn-outline px-6 py-3">{tr(lang, "Practice all again", "Alle nochmal üben")}</button>
            <Link href="/training" className="btn-outline px-6 py-3">{tr(lang, "Back to course", "Zurück zum Kurs")}</Link>
          </div>
          {unit.lessonId && (
            <Link href={`/lessons/${unit.lessonId}`} className="block text-sm text-cream-dim hover:text-cream pt-1">
              🎬 {tr(lang, "Watch the video lesson on this topic", "Die Video-Lektion zu diesem Thema ansehen")}
            </Link>
          )}
        </div>
      )}

      {/* Ergebnis eines Nachlaufs mit nur den Fehlern */}
      {phase === "done" && unit && !scoreRun && (
        <div className="card p-8 text-center space-y-5">
          <div className="flex justify-center"><Lena mood="cheer" size={200} /></div>
          <div>
            <div className="text-3xl font-extrabold" style={{ color: "var(--bordeaux)" }}>{tr(lang, "Mistakes cleared 🎯", "Fehler ausgeräumt 🎯")}</div>
            <p className="text-cream-dim text-sm mt-2">
              {tr(lang, "You got ", "Du hattest ")}{missed.length === 1 ? tr(lang, "it", "es") : tr(lang, `all ${missed.length}`, `alle ${missed.length}`)}{tr(lang, ` right this time. Your unit score stays at ${pct}%.`, ` diesmal richtig. Dein Einheits-Ergebnis bleibt bei ${pct}%.`)}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 flex-wrap">
            <button onClick={() => start()} className="btn-gold px-6 py-3 font-bold">{tr(lang, "Run the whole unit again", "Die ganze Einheit nochmal durchlaufen")}</button>
            <Link href="/training" className="btn-outline px-6 py-3">{tr(lang, "Back to course", "Zurück zum Kurs")}</Link>
          </div>
        </div>
      )}
    </div>
  );
}
