"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Leichtgewichtiges i18n für den eingeloggten Bereich. Standard = Englisch; wer
// weiter ist, kann auf Deutsch umschalten. Keine Schlüssel-Wörterbücher: Texte
// stehen direkt am Ort über tr(lang, "English", "Deutsch") – gut lesbar, leicht
// nachzuziehen. Die Wahl liegt in localStorage (sofort) und in den Konto-Metadaten
// (ui_lang, geräteübergreifend, ohne DB-Änderung).

export type Lang = "en" | "de";

type Ctx = { lang: Lang; setLang: (l: Lang) => void };
const LangContext = createContext<Ctx>({ lang: "en", setLang: () => {} });
const KEY = "ui_lang";

export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  // Erst nach dem Mount lesen (kein Hydration-Mismatch): localStorage sofort,
  // dann das Konto als geräteübergreifende Quelle der Wahrheit.
  useEffect(() => {
    try {
      const ls = localStorage.getItem(KEY);
      if (ls === "de" || ls === "en") setLangState(ls);
    } catch { /* egal */ }
    createClient().auth.getUser().then(({ data: { user } }) => {
      const meta = user?.user_metadata?.ui_lang;
      if (meta === "de" || meta === "en") {
        setLangState(meta);
        try { localStorage.setItem(KEY, meta); } catch { /* egal */ }
      }
    });
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try { localStorage.setItem(KEY, l); } catch { /* egal */ }
    createClient().auth.updateUser({ data: { ui_lang: l } }).catch(() => { /* best effort */ });
  }, []);

  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}

// Inline-Übersetzung am Ort. tr(lang, englisch, deutsch).
export function tr(lang: Lang, en: string, de: string) {
  return lang === "de" ? de : en;
}
