"use client";

import { useEffect, useState } from "react";
import { useLang, tr, type Lang } from "@/lib/i18n";

// Einklappbares News-Widget unten links. Klappt beim ersten Besuch auf, danach
// bleibt es als kleine „📣 News"-Pille sichtbar. Neue Meldungen einfach oben in
// NEWS ergänzen und SEEN_KEY hochzählen (dann klappt es bei allen erneut auf).
//
// So pflegt Marvin die Infos: NEWS-Array bearbeiten (neueste zuerst). Jede Meldung
// trägt beide Sprachen (en/de); am Ort über tr(lang, …) bzw. body(lang) gewählt.

type NewsItem = {
  date: { en: string; de: string };
  title: { en: string; de: string };
  body: (lang: Lang) => React.ReactNode;
};

const NEWS: NewsItem[] = [
  {
    date: { en: "July 2026", de: "Juli 2026" },
    title: {
      en: "Welcome — the platform keeps growing 🌱",
      de: "Willkommen — die Plattform wächst weiter 🌱",
    },
    body: (lang) => (
      <>
        {tr(
          lang,
          "German Simplified is still being polished — I’m continuously adding new exercises and vocabulary. Got a request or a topic you’d like to see next? I’d genuinely love to hear it: ",
          "German Simplified wird noch weiter verfeinert — ich ergänze laufend neue Übungen und Vokabeln. Du hast einen Wunsch oder ein Thema, das du als Nächstes sehen möchtest? Ich höre wirklich gern davon: ",
        )}
        <a href="mailto:germanwithmarvin@gmail.com" className="text-gold-bright underline underline-offset-2">
          germanwithmarvin@gmail.com
        </a>
        . — Marvin
      </>
    ),
  },
];

const SEEN_KEY = "gs_news_seen_v1"; // bei neuer Meldung hochzählen → klappt wieder auf

export default function NewsWidget() {
  const { lang } = useLang();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(SEEN_KEY)) {
        setOpen(true);
        localStorage.setItem(SEEN_KEY, "1");
      }
    } catch { /* localStorage evtl. blockiert */ }
  }, []);

  if (NEWS.length === 0) return null;

  return (
    <div className="fixed bottom-24 left-5 md:bottom-5 z-40 flex flex-col items-start gap-3">
      {open && (
        <div
          className="card w-[min(88vw,340px)] p-4"
          style={{ boxShadow: "0 18px 50px rgba(0,0,0,.45)" }}
          role="dialog"
          aria-label={tr(lang, "News", "News")}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="font-bold text-cream flex items-center gap-1.5">📣 {tr(lang, "What’s new", "Was ist neu")}</div>
            <button
              onClick={() => setOpen(false)}
              aria-label={tr(lang, "Close", "Schließen")}
              className="shrink-0 text-cream-dim hover:text-cream text-lg leading-none -mt-1"
            >
              ✕
            </button>
          </div>

          <div className="mt-3 space-y-4 max-h-[60vh] overflow-auto">
            {NEWS.map((n, i) => (
              <div key={i} className={i > 0 ? "pt-3 border-t border-gold/15" : ""}>
                <div className="text-[11px] uppercase tracking-wide text-cream-dim">{tr(lang, n.date.en, n.date.de)}</div>
                <div className="font-semibold text-cream mt-0.5">{tr(lang, n.title.en, n.title.de)}</div>
                <p className="text-sm text-cream-dim mt-1 leading-relaxed">{n.body(lang)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? tr(lang, "Close news", "News schließen") : tr(lang, "Open news", "News öffnen")}
        className="rounded-full px-4 py-2 text-sm font-bold shadow-xl transition hover:scale-105 flex items-center gap-1.5"
        style={{
          background: "var(--surface)",
          color: "var(--bordeaux)",
          border: "1.5px solid color-mix(in srgb, var(--gold) 45%, transparent)",
          boxShadow: "0 10px 30px rgba(0,0,0,.35)",
        }}
      >
        {open ? `✕ ${tr(lang, "Close", "Schließen")}` : "📣 News"}
      </button>
    </div>
  );
}
