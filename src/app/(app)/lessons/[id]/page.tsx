"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import type { Lesson, Exercise } from "@/lib/data";
import { getLessons } from "@/lib/lessons";
import { completeLesson } from "@/lib/progress";
import { getAccess } from "@/lib/access";
import VideoPlayer from "@/components/VideoPlayer";
import Exercises from "@/components/Exercises";
import Paywall from "@/components/Paywall";
import TrialLimitWall from "@/components/TrialLimitWall";
import { useDailyLimit, isTrialAccess } from "@/lib/trialLimits";
import { getUnitForLesson, type Unit as TrainingUnit } from "@/lib/training";
import { useLang, tr } from "@/lib/i18n";

// Alte Multiple-Choice-Quizze weiter unterstützen: in Aufgaben umwandeln.
function quizToExercises(quiz: Lesson["quiz"]): Exercise[] {
  return quiz.map((q) => ({
    id: q.id,
    type: "mc" as const,
    prompt: q.prompt,
    options: q.options,
    correctOptionId: q.correctOptionId,
    explanation: q.explanation,
  }));
}

export default function LessonPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { lang } = useLang();
  const [lesson, setLesson] = useState<Lesson | undefined>(undefined);
  const [nextLesson, setNextLesson] = useState<Lesson | undefined>(undefined);
  const [loading, setLoading] = useState(true);

  const [watched, setWatched] = useState(false);
  const [finished, setFinished] = useState(false);
  const [score, setScore] = useState<{ correct: number; total: number } | null>(null);
  // Passende Übungs-Einheit im Trainer. undefined = noch nicht nachgesehen.
  // Der Unterschied ist wichtig: solange das offen ist, darf die Seite noch
  // nicht entscheiden, ob sie die alten Aufgaben zeigt.
  const [trainingUnit, setTrainingUnit] = useState<TrainingUnit | null | undefined>(undefined);

  // Zugang + Trial-Tageslimit (5 Videos). "checking" bis der Zugang geklaert ist.
  const [gate, setGate] = useState<"checking" | "ok" | "blocked" | "limit">("checking");
  const [trialExpiresAt, setTrialExpiresAt] = useState<string | null>(null);
  const { claim } = useDailyLimit();

  useEffect(() => {
    if (!params.id) return;
    let cancelled = false;
    (async () => {
      const [access, all] = await Promise.all([getAccess(), getLessons()]);
      if (cancelled) return;
      const i = all.findIndex((l) => l.id === params.id);
      const lsn = i >= 0 ? all[i] : undefined;
      setLesson(lsn);
      setNextLesson(i >= 0 ? all[i + 1] : undefined);
      setLoading(false);

      // Gratis-Lektionen (erste je Level + Intro) sind auch ohne Abo offen.
      // Ist die Lektion gesperrt, liefert getLessons() sie per RLS gar nicht
      // zurück (lsn undefined) -> Paywall statt "nicht gefunden".
      const unlocked = access.tier === "full" || Boolean(lsn?.isFree);
      if (!unlocked) { setGate("blocked"); return; }
      // Trial-Tageslimit (5 Videos) gilt nur für zahlende Trial-Nutzer und
      // zählt Gratis-Lektionen nicht mit (erneutes Ansehen ist ohnehin gratis).
      if (access.tier === "full" && isTrialAccess(access) && !lsn?.isFree && !claim("videos", params.id)) {
        setTrialExpiresAt(access.trialExpiresAt ?? null); setGate("limit"); return;
      }
      setGate("ok");
    })();
    return () => { cancelled = true; };
  }, [params.id, claim]);

  useEffect(() => {
    if (!params.id) return;
    getUnitForLesson(params.id).then(setTrainingUnit).catch(() => setTrainingUnit(null));
  }, [params.id]);

  // Aufgabenliste: neue Aufgaben bevorzugt, sonst altes MC-Quiz.
  const items = useMemo<Exercise[]>(() => {
    if (!lesson) return [];
    return lesson.exercises.length > 0 ? lesson.exercises : quizToExercises(lesson.quiz);
  }, [lesson]);

  if (loading || gate === "checking") return <p className="text-sm text-cream-dim">{tr(lang, "Loading lesson…", "Lädt Lektion…")}</p>;
  if (gate === "blocked") return <Paywall title={tr(lang, "Unlock all video lessons", "Alle Video-Lektionen freischalten")} />;
  if (gate === "limit") return <TrialLimitWall kind="videos" trialExpiresAt={trialExpiresAt} />;

  if (!lesson) {
    return (
      <div className="space-y-4">
        <p>{tr(lang, "Lesson not found.", "Lektion nicht gefunden.")}</p>
        <Link href="/lessons" className="btn-outline px-4 py-2 inline-block">{tr(lang, "Back", "Zurück")}</Link>
      </div>
    );
  }

  // Gibt es zum Thema eine Trainingseinheit, ersetzt sie die alten Aufgaben in
  // der Lektion. Die Einheit ist gepflegt, erklaert bei Fehlern und merkt sich
  // den Fortschritt - das kann das eingebaute Quiz alles nicht.
  const trainerChecked = trainingUnit !== undefined;
  const exercisesOn = trainerChecked && !trainingUnit && lesson.quizEnabled && items.length > 0;

  function markWatched() {
    setWatched(true);
    if (!exercisesOn) {
      void completeLesson(lesson!.id, lesson!.xp);
      setFinished(true);
    }
  }

  function onExercisesDone(correct: number, total: number) {
    setScore({ correct, total });
    void completeLesson(lesson!.id, lesson!.xp);
    setFinished(true);
  }

  function restart() {
    setWatched(false);
    setFinished(false);
    setScore(null);
  }

  const steps = exercisesOn
    ? [tr(lang, "1 · Watch", "1 · Ansehen"), tr(lang, "2 · Practice", "2 · Üben"), tr(lang, "3 · Done", "3 · Fertig")]
    : [tr(lang, "1 · Watch", "1 · Ansehen"), tr(lang, "2 · Done", "2 · Fertig")];
  const phase = finished ? steps.length : watched ? 2 : 1;

  return (
    <div className="space-y-6">
      <Link href="/lessons" className="text-sm text-cream-dim hover:text-cream">← {tr(lang, "Learning path", "Lernpfad")}</Link>
      <div>
        <h1 className="text-2xl font-bold">{lesson.title}</h1>
        <p className="text-cream-dim text-sm mt-1">{lesson.level} · {lesson.durationMin} {tr(lang, "min", "Min")} · +{lesson.xp} XP</p>
      </div>

      <div className="flex items-center gap-2 text-sm">
        {steps.map((label, i) => (
          <span key={label} className={`px-3 py-1 rounded-full ${phase === i + 1 ? "bg-gold/25 text-cream" : "bg-bordeaux-soft text-cream-dim"}`}>
            {label}
          </span>
        ))}
      </div>

      {/* Video */}
      {!finished && <VideoPlayer videoId={lesson.videoId} title={lesson.title} />}

      {/* Freitext unter dem Video (Skool-Stil, formatiert) */}
      {!finished && lesson.body.trim() && (
        <div className="card p-5 richtext text-cream" dangerouslySetInnerHTML={{ __html: lesson.body }} />
      )}

      {/* PDF-Lernmaterial */}
      {!finished && lesson.materials.length > 0 && (
        <div className="card p-4">
          <div className="text-sm font-medium mb-2">📄 {tr(lang, "Learning material", "Lernmaterial")}</div>
          <div className="flex flex-wrap gap-2">
            {lesson.materials.map((m) => (
              <a key={m.url} href={m.url} target="_blank" rel="noreferrer" className="btn-outline px-4 py-2 text-sm">
                {m.title} ↓
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Erst anzeigen, wenn feststeht, ob es eine Trainingseinheit gibt -
          sonst steht kurz die falsche Beschriftung auf dem Knopf. */}
      {!watched && trainerChecked && (
        <button onClick={markWatched} className="btn-gold px-6 py-3 w-full">
          {exercisesOn
            ? tr(lang, "I've watched it — start the exercises ✅", "Hab's gesehen — Übungen starten ✅")
            : tr(lang, "I've watched it — mark as complete ✅", "Hab's gesehen — als erledigt markieren ✅")}
        </button>
      )}

      {/* Aufgabenteil */}
      {watched && !finished && exercisesOn && (
        <Exercises items={items} onDone={onExercisesDone} />
      )}

      {/* Üben passiert im Trainer, nicht mehr in der Lektion. */}
      {trainingUnit && (
        <Link
          href={`/training/${trainingUnit.slug}`}
          className="card p-5 sm:p-6 flex items-center gap-4 sm:gap-5 transition hover:border-gold/50"
          style={{ borderLeft: "5px solid var(--gold)" }}
        >
          <div className="text-4xl shrink-0">🎓</div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-extrabold uppercase tracking-[0.16em] mb-1" style={{ color: "var(--bordeaux)" }}>
              {tr(lang, "Now practise it", "Jetzt üben")}
            </div>
            <div className="font-bold text-lg leading-tight">{trainingUnit.title}</div>
            <p className="text-sm text-cream-dim mt-1">
              {tr(lang, "The rule again in short, then ", "Die Regel nochmal kurz, dann ")}
              {trainingUnit.subtitle ? trainingUnit.subtitle.toLowerCase() : tr(lang, "exercises", "Übungen")}
              {tr(lang, " — with an explanation for every mistake, and your progress is saved.", " — mit Erklärung bei jedem Fehler, und dein Fortschritt wird gespeichert.")}
            </p>
          </div>
          <span className="text-gold-bright shrink-0 text-xl">→</span>
        </Link>
      )}

      {/* Abschluss */}
      {finished && (
        <div className="card p-8 text-center space-y-5">
          <div className="text-5xl">🏆</div>
          <h2 className="text-xl font-bold">{tr(lang, "Lesson complete!", "Lektion abgeschlossen!")}</h2>
          <p className="text-cream-dim">
            {score
              ? tr(lang, `You got ${score.correct} of ${score.total} right and earned +${lesson.xp} XP.`, `${score.correct} von ${score.total} richtig — du hast +${lesson.xp} XP verdient.`)
              : tr(lang, `Nicely done — you earned +${lesson.xp} XP.`, `Gut gemacht — du hast +${lesson.xp} XP verdient.`)}
          </p>
          {nextLesson ? (
            <button onClick={() => router.push(`/lessons/${nextLesson.id}`)} className="btn-gold px-8 py-3.5 text-lg w-full">
              {tr(lang, "Continue to next lesson", "Weiter zur nächsten Lektion")} →
            </button>
          ) : (
            <button onClick={() => router.push("/dashboard")} className="btn-gold px-8 py-3.5 text-lg w-full">
              {tr(lang, "Finish — back to overview", "Fertig — zurück zur Übersicht")}
            </button>
          )}
          <button onClick={restart} className="text-sm text-cream-dim hover:text-cream underline underline-offset-4">
            {tr(lang, "Repeat this lesson", "Lektion wiederholen")}
          </button>
        </div>
      )}
    </div>
  );
}
