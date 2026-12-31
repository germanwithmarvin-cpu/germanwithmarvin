"use client";

import type { Card } from "@/lib/types";
import PlayButton from "@/components/PlayButton";
import { useLang, tr } from "@/lib/i18n";

// Vokabelliste (Zusammenfassung / Gesamtliste). Deutsches Wort + kleiner
// Play-Button, englische Übersetzung, Beispielsatz mit eigenem Play-Button.
// Ausspielen NUR per Button (kein Autoplay).
export default function WordList({ cards }: { cards: Card[] }) {
  const { lang } = useLang();
  if (cards.length === 0) {
    return <p className="text-sm text-cream-dim">{tr(lang, "No words here yet.", "Noch keine Wörter hier.")}</p>;
  }
  return (
    <ul className="divide-y divide-gold/10">
      {cards.map((c) => (
        <li key={c.id} className="py-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-cream">{c.front}</span>
            <PlayButton url={c.audioUrl} label={tr(lang, "Play word", "Wort abspielen")} size="sm" />
            {c.back && <span className="text-sm text-cream-dim">— {c.back}</span>}
          </div>
          {c.example && (
            <div className="flex items-start gap-2 mt-1">
              <p className="text-sm text-cream-dim flex-1 min-w-0">{c.example}</p>
              <PlayButton url={c.exampleAudioUrl} label={tr(lang, "Play sentence", "Satz abspielen")} size="sm" />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
