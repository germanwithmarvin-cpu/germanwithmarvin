"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { type Lesson } from "@/lib/data";
import { getLessons } from "@/lib/lessons";
import { loadProgress, type Progress } from "@/lib/progress";
import { countDueToday } from "@/lib/study";
import { useLang, tr } from "@/lib/i18n";

// „Mein Weg" – der geführte Selbstlern-Pfad als EIN Ort. Die bisherigen Einzel-
// reiter (Videos, Training, Karten, Stories) sind hier Schritte in einer festen
// Reihenfolge statt gleichwertiger Menüpunkte; „Üben" bündelt die Extras.

type Step = { n: number; href: string; icon: string; title: string; sub: string };

export default function MeinWeg() {
  const { lang } = useLang();
  const [progress, setProgress] = useState<Progress>({ completedLessons: [], xp: 0 });
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [due, setDue] = useState<number | null>(null);

  useEffect(() => {
    loadProgress().then(setProgress);
    getLessons().then(setLessons);
    countDueToday().then(setDue);
  }, []);

  const done = progress.completedLessons.length;
  const total = lessons.length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  const steps: Step[] = [
    { n: 1, href: "/lessons", icon: "🎬", title: tr(lang, "Lessons", "Lektionen"), sub: total ? `${done}/${total} · ${pct}%` : tr(lang, "Videos with exercises, level by level", "Videos mit Übungen, Level für Level") },
    { n: 2, href: "/training", icon: "🎓", title: tr(lang, "Grammar training", "Grammatik-Training"), sub: tr(lang, "Units & intensive drills", "Einheiten & intensive Drills") },
    { n: 3, href: "/decks", icon: "🗂️", title: tr(lang, "Flashcards", "Vokabel-Karten"), sub: due != null ? tr(lang, `${due} due today`, `${due} heute fällig`) : tr(lang, "Words with smart repetition", "Wörter mit smarter Wiederholung") },
    { n: 4, href: "/stories", icon: "📖", title: tr(lang, "Stories", "Geschichten"), sub: tr(lang, "Read at your level", "Lesen auf deinem Level") },
  ];

  const extras = [
    { href: "/game", icon: "🚀", title: "Word Rocket", sub: tr(lang, "Fast review game", "Schnelles Wiederholungs-Spiel") },
    { href: "/check", icon: "🧭", title: tr(lang, "Where you stand", "Wo du stehst"), sub: tr(lang, "Quick level check", "Kurzer Einstufungs-Check") },
    { href: "/review", icon: "🔁", title: tr(lang, "Review", "Wiederholen"), sub: tr(lang, "Keep known cards fresh", "Bekannte Karten frisch halten") },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold">{tr(lang, "My path", "Mein Weg")}</h1>
        <p className="text-cream-dim mt-1">{tr(lang, "Step by step toward your goal — in the right order.", "Schritt für Schritt zu deinem Ziel – in der richtigen Reihenfolge.")}</p>
      </div>

      {/* Der Pfad: nummerierte Schritte */}
      <div className="space-y-3">
        {steps.map((s) => (
          <Link key={s.href} href={s.href} className="card p-4 md:p-5 flex items-center gap-4 hover:border-gold/50 transition group">
            <div className="w-9 h-9 shrink-0 grid place-items-center rounded-full text-sm font-bold" style={{ background: "color-mix(in srgb, var(--gold) 18%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 36%, transparent)", color: "var(--bordeaux)" }}>{s.n}</div>
            <div className="text-2xl shrink-0">{s.icon}</div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold group-hover:text-cream">{s.title}</div>
              <div className="text-sm text-cream-dim">{s.sub}</div>
            </div>
            <span className="text-cream-dim group-hover:text-gold-bright transition text-xl shrink-0">→</span>
          </Link>
        ))}
      </div>

      {/* Üben – die Extras, bewusst ruhiger */}
      <div>
        <h2 className="text-lg font-semibold mb-3">{tr(lang, "Practice", "Üben")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {extras.map((e) => (
            <Link key={e.href} href={e.href} className="card p-4 hover:border-gold/50 transition group">
              <div className="w-10 h-10 grid place-items-center rounded-xl text-xl" style={{ background: "color-mix(in srgb, var(--gold) 14%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 28%, transparent)" }}>{e.icon}</div>
              <div className="font-semibold mt-3 group-hover:text-cream">{e.title}</div>
              <div className="text-xs text-cream-dim">{e.sub}</div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
