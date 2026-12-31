"use client";

import { useLang, type Lang } from "@/lib/i18n";

// Kleiner EN/DE-Umschalter. Standard ist Englisch; fortgeschrittene Schüler
// stellen hier auf die komplett deutsche Oberfläche um.
export default function LangToggle({ className = "" }: { className?: string }) {
  const { lang, setLang } = useLang();
  return (
    <div className={`inline-flex rounded-full p-0.5 text-xs ${className}`} style={{ border: "1px solid color-mix(in srgb, var(--gold) 30%, transparent)" }}>
      {(["en", "de"] as Lang[]).map((l) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={`px-2.5 py-1 rounded-full transition ${lang === l ? "bg-gold/25 text-cream font-semibold" : "text-cream-dim hover:text-cream"}`}
        >
          {l === "en" ? "EN" : "DE"}
        </button>
      ))}
    </div>
  );
}
