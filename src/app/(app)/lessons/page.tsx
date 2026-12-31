"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Lesson } from "@/lib/data";
import { getLessons } from "@/lib/lessons";
import { loadProgress } from "@/lib/progress";
import { getAccess, type AccessTier } from "@/lib/access";
import { youTubeId } from "@/components/VideoPlayer";
import { useLang, tr } from "@/lib/i18n";

// Level in fester Reihenfolge – "Intro" (Essentials) ganz oben.
const LEVELS: Lesson["level"][] = ["Intro", "A1", "A2", "B1", "B2", "C1"];
const LEVEL_LABEL: Record<Lesson["level"], { en: string; de: string }> = {
  Intro: { en: "Start here & study tips", de: "Hier starten & Lerntipps" },
  A1: { en: "Beginner", de: "Anfänger" },
  A2: { en: "Elementary", de: "Grundstufe" },
  B1: { en: "Intermediate", de: "Mittelstufe" },
  B2: { en: "Upper intermediate", de: "Obere Mittelstufe" },
  C1: { en: "Advanced", de: "Fortgeschritten" },
};

export default function LessonsPage() {
  const { lang } = useLang();
  const [completed, setCompleted] = useState<string[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [tier, setTier] = useState<AccessTier>("none");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAccess().then((a) => setTier(a.tier));
    Promise.all([loadProgress(), getLessons()]).then(([p, ls]) => {
      setCompleted(p.completedLessons);
      setLessons(ls);
      setLoading(false);
    });
  }, []);

  const ordered = LEVELS.flatMap((lv) => lessons.filter((l) => l.level === lv));
  const doneSet = new Set(completed);
  const doneCount = ordered.filter((l) => doneSet.has(l.id)).length;
  const pct = ordered.length ? Math.round((doneCount / ordered.length) * 100) : 0;
  const nextId = ordered.find((l) => !doneSet.has(l.id))?.id;

  return (
    <div className="space-y-8">
      {/* Kopf + Fortschritt */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{tr(lang, "Video lessons", "Video-Lektionen")} 🎬</h1>
          <p className="text-cream-dim text-sm mt-1">{tr(lang, "Browse lessons by level — watch in any order.", "Lektionen nach Level — in beliebiger Reihenfolge ansehen.")}</p>
        </div>
        {ordered.length > 0 && (
          <div className="flex items-center gap-3 card px-4 py-2.5">
            <div>
              <div className="text-2xl font-bold text-gold-bright leading-none">{pct}%</div>
              <div className="text-[11px] text-cream-dim mt-0.5">{doneCount}/{ordered.length} {tr(lang, "done", "fertig")}</div>
            </div>
            <div className="w-20 h-2 rounded-full bg-bordeaux-deep/60 self-center">
              <div className="h-2 rounded-full bg-gold-bright transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* Gratis-Zugang: erste Lektion je Level (+ Intro) offen, Rest hinter dem Abo. */}
      {!loading && tier !== "full" && (
        <Link href="/pricing" className="card p-4 flex items-center gap-3 transition hover:border-gold/50"
          style={{ borderLeft: "5px solid var(--gold)" }}>
          <span className="text-2xl shrink-0">🔓</span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-cream">{tr(lang, "You're on the free plan", "Du bist im Gratis-Zugang")}</div>
            <p className="text-sm text-cream-dim">{tr(lang, "The first lesson of every level is free. Unlock all lessons, exercises, flashcards & stories.", "Die erste Lektion jedes Levels ist gratis. Schalte alle Lektionen, Übungen, Karten & Geschichten frei.")}</p>
          </div>
          <span className="btn-gold px-4 py-2 text-sm shrink-0 whitespace-nowrap">{tr(lang, "Upgrade", "Freischalten")}</span>
        </Link>
      )}

      {loading && <p className="text-sm text-cream-dim">{tr(lang, "Loading lessons…", "Lädt Lektionen…")}</p>}
      {!loading && tier === "full" && ordered.length === 0 && <p className="text-sm text-cream-dim">{tr(lang, "No lessons yet — check back soon!", "Noch keine Lektionen — schau bald wieder vorbei!")}</p>}

      {LEVELS.map((lv) => {
        const items = lessons.filter((l) => l.level === lv);
        if (items.length === 0) return null;
        return (
          <section key={lv}>
            {/* Level-Überschrift */}
            <div className="flex items-center gap-3 mb-3">
              <span className="grid place-items-center rounded-lg px-2.5 py-1 text-sm font-extrabold" style={{ background: "linear-gradient(160deg, var(--gold-bright), var(--gold))", color: "#3b2116" }}>
                {lv === "Intro" ? "⭐" : lv}
              </span>
              <span className="font-semibold text-cream">{tr(lang, LEVEL_LABEL[lv].en, LEVEL_LABEL[lv].de)}</span>
              <span className="text-xs text-cream-dim">{items.length} {items.length === 1 ? tr(lang, "lesson", "Lektion") : tr(lang, "lessons", "Lektionen")}</span>
              <div className="flex-1 h-px" style={{ background: "linear-gradient(90deg, color-mix(in srgb, var(--gold) 40%, transparent), transparent)" }} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {items.map((l) => (
                <LessonTile key={l.id} lesson={l} done={doneSet.has(l.id)} isNext={l.id === nextId} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function LessonTile({ lesson, done, isNext }: { lesson: Lesson; done: boolean; isNext: boolean }) {
  const { lang } = useLang();
  const hasQuiz = lesson.quizEnabled && (lesson.exercises.length > 0 || lesson.quiz.length > 0);
  const id = youTubeId(lesson.videoId);
  // Quellen-Kette: maxresdefault ZUERST, denn dort liegt das hochgeladene
  // Custom-Thumbnail. hqdefault/mqdefault sind nur das automatische Standbild.
  // Fehlt eine Größe, liefert YouTube 404 (onError) bzw. bei hq ein graues
  // 120px-Platzhalterbild (naturalWidth-Check) – dann auf die nächste ausweichen.
  const srcs = id
    ? [
        `https://img.youtube.com/vi/${id}/maxresdefault.jpg`,
        `https://img.youtube.com/vi/${id}/sddefault.jpg`,
        `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
        `https://img.youtube.com/vi/${id}/mqdefault.jpg`,
      ]
    : [];
  const [srcIdx, setSrcIdx] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const thumb = !failed ? srcs[srcIdx] : undefined;
  const nextSrc = () => (srcIdx < srcs.length - 1 ? setSrcIdx(srcIdx + 1) : setFailed(true));

  return (
    <Link href={`/lessons/${lesson.id}`} className="card overflow-hidden group transition hover:border-gold/50 flex flex-col">
      {/* Vorschaubild */}
      <div className="relative aspect-video bg-bordeaux-deep/50 overflow-hidden">
        {thumb && (
          <img
            src={thumb}
            alt=""
            /* eager: die Bilder sollen sofort da sein, nicht erst beim Scrollen */
            loading="eager"
            decoding="async"
            onLoad={(e) => (e.currentTarget.naturalWidth <= 120 ? nextSrc() : setLoaded(true))}
            onError={nextSrc}
            className={`w-full h-full object-cover transition duration-300 group-hover:scale-105 ${loaded ? "opacity-100" : "opacity-0"}`}
          />
        )}
        {/* sanfter Platzhalter, solange geladen wird – wirkt nicht wie "kaputt" */}
        {!loaded && !failed && (
          <div className="absolute inset-0 animate-pulse" style={{ background: "linear-gradient(100deg, var(--bordeaux-deep), var(--bordeaux-soft), var(--bordeaux-deep))" }} />
        )}
        {failed && <div className="absolute inset-0 grid place-items-center text-4xl">🎬</div>}
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, transparent 55%, rgba(59,41,34,0.55))" }} />
        {/* Play-Overlay */}
        <div className="absolute inset-0 grid place-items-center">
          <span className="w-12 h-12 rounded-full grid place-items-center text-xl transition group-hover:scale-110" style={{ background: "rgba(255,255,255,0.9)", color: "var(--bordeaux)" }}>▶</span>
        </div>
        {/* Dauer */}
        <span className="absolute bottom-2 right-2 text-[11px] font-medium px-1.5 py-0.5 rounded" style={{ background: "rgba(59,41,34,0.8)", color: "#fff" }}>{lesson.durationMin} {tr(lang, "min", "Min")}</span>
        {/* Status */}
        {done && <span className="absolute top-2 left-2 w-6 h-6 grid place-items-center rounded-full text-xs" style={{ background: "var(--green-accent)", color: "#fff" }}>✓</span>}
        {isNext && !done && <span className="absolute top-2 left-2 text-[11px] font-bold px-2 py-0.5 rounded-full btn-gold">▶ {tr(lang, "Up next", "Als Nächstes")}</span>}
      </div>
      {/* Text */}
      <div className="p-3 flex-1 flex flex-col">
        <div className="flex items-center gap-2 flex-wrap text-[11px] text-cream-dim">
          <span>{lesson.topic}</span>
          {hasQuiz && <span className="text-gold-bright">⚡ {tr(lang, "exercises", "Übungen")}</span>}
        </div>
        <div className="font-semibold mt-1 leading-tight group-hover:text-cream">{lesson.title}</div>
        {lesson.description && <div className="text-xs text-cream-dim mt-1 line-clamp-2">{lesson.description}</div>}
      </div>
    </Link>
  );
}
