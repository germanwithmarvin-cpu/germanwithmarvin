"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { countDueToday, DAILY_NEW_LIMIT } from "@/lib/study";
import { useLang, tr } from "@/lib/i18n";

export default function DueToday() {
  const { lang } = useLang();
  const [due, setDue] = useState<number | null>(null);

  useEffect(() => {
    countDueToday().then(setDue);
  }, []);

  if (due === null) return <div className="card p-6 text-cream-dim">{tr(lang, "Loading your review…", "Deine Wiederholung lädt…")}</div>;

  return (
    <div className="card p-6">
      <div className="flex items-baseline gap-2">
        <span className="text-4xl font-bold text-gold-bright">{due}</span>
        <span className="text-cream-dim">{tr(lang, `card${due === 1 ? "" : "s"} due today`, `Karte${due === 1 ? "" : "n"} heute fällig`)}</span>
      </div>

      {due === 0 ? (
        <p className="text-cream-dim mt-3 text-sm">
          {tr(lang, "Nothing due right now — you are all caught up! 🎉 New cards become available each day.", "Gerade nichts fällig – du bist auf dem neuesten Stand! 🎉 Jeden Tag kommen neue Karten dazu.")}
        </p>
      ) : (
        <>
          <p className="text-cream-dim mt-2 text-sm">
            {tr(lang, `Up to ${DAILY_NEW_LIMIT} new cards a day, plus any reviews that are due.`, `Bis zu ${DAILY_NEW_LIMIT} neue Karten pro Tag, plus alle fälligen Wiederholungen.`)}
          </p>
          <Link href="/study/today" className="btn-gold px-4 py-2 mt-4 inline-block text-sm">
            {tr(lang, "Study today's cards", "Heutige Karten lernen")}
          </Link>
        </>
      )}
    </div>
  );
}
