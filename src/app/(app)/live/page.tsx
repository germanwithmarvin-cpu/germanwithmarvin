"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useLang, tr } from "@/lib/i18n";

// „Live & Prüfung" – alles rund um echtes Lehrer-Lernen und den Abschluss an
// EINEM Ort: 1:1-Stunden, der B1-Live-Gruppenkurs und der Prüfungstrainer.
// Diese drei lagen bisher als drei gleichwertige Reiter nebeneinander.

type Card = { href: string; icon: string; title: string; sub: string };

export default function LiveUndPruefung() {
  const { lang } = useLang();
  const [isDemo, setIsDemo] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const { data } = await supabase.from("profiles").select("is_demo").eq("id", user.id).maybeSingle();
      setIsDemo(Boolean(data?.is_demo));
    });
  }, []);

  const cards: Card[] = [
    // Demo-Konten dürfen nicht buchen → 1:1-Karte ausblenden.
    ...(isDemo ? [] : [{ href: "/booking", icon: "🗓️", title: tr(lang, "1-on-1 lessons with Marvin or Ha", "1:1-Stunden mit Marvin oder Ha"), sub: tr(lang, "Private lessons, flexible booking", "Privatunterricht, flexibel buchbar") } as Card]),
    { href: "/course", icon: "📅", title: tr(lang, "B1 weekend course", "B1-Wochenendkurs"), sub: tr(lang, "Live group course for exam prep", "Live-Gruppenkurs zur Prüfungsvorbereitung") },
    { href: "/exams", icon: "📝", title: tr(lang, "Exam trainer", "Prüfungstrainer"), sub: tr(lang, "Practise Goethe/telc with instant feedback", "Goethe/telc üben – mit sofortiger Auswertung") },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold">{tr(lang, "Live & exams", "Live & Prüfung")}</h1>
        <p className="text-cream-dim mt-1">{tr(lang, "Learn with a real teacher and work toward passing your exam.", "Mit echtem Lehrer lernen und gezielt auf die Prüfung hinarbeiten.")}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className="card p-5 flex items-start gap-4 hover:border-gold/50 transition group">
            <div className="w-12 h-12 shrink-0 grid place-items-center rounded-2xl text-2xl" style={{ background: "color-mix(in srgb, var(--gold) 16%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 30%, transparent)" }}>{c.icon}</div>
            <div className="min-w-0">
              <div className="font-semibold group-hover:text-cream">{c.title}</div>
              <div className="text-sm text-cream-dim mt-0.5">{c.sub}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
