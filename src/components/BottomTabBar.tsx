"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import LangToggle from "./LangToggle";
import { useLang, tr } from "@/lib/i18n";

// Mobile-Navigation als untere Tab-Leiste (nur < md). Vier Haupt-Reiter – gleich
// wie die Desktop-Seitenleiste. Die früheren Einzelseiten leben in den Hubs
// „Mein Weg" (/lernen) und „Live & Prüfung" (/live); das große „More"-Sheet
// entfällt. „Mehr" hält nur noch Abmelden, Sprachumschalter und (für Lehrer)
// die Lehrer-Tools.

const PRIMARY = [
  { href: "/dashboard", en: "Today", de: "Heute", icon: "🏠", match: ["/dashboard"] },
  { href: "/lernen", en: "My path", de: "Mein Weg", icon: "🧭", match: ["/lernen", "/lessons", "/training", "/decks", "/stories", "/game", "/check", "/review", "/study", "/words"] },
  { href: "/live", en: "Live", de: "Live", icon: "🎓", match: ["/live", "/booking", "/course", "/exams", "/exam"] },
  { href: "/profile", en: "Profile", de: "Profil", icon: "👤", match: ["/profile"] },
];

const TEACHER_MORE = [
  { href: "/admin", en: "Teacher area", de: "Lehrerbereich", icon: "🛠️" },
  { href: "/buchhaltung", en: "Buchhaltung", de: "Buchhaltung", icon: "📒" },
];

export default function BottomTabBar() {
  const path = usePathname();
  const router = useRouter();
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  const [isTeacher, setIsTeacher] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const { data } = await supabase.from("profiles").select("is_teacher").eq("id", user.id).maybeSingle();
      setIsTeacher(Boolean(data?.is_teacher));
    });
  }, []);

  const active = (match: string[]) => match.some((m) => path === m || path.startsWith(m + "/"));
  const moreItems = isTeacher ? TEACHER_MORE : [];
  const moreActive = moreItems.some((m) => active([m.href]));

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <>
      {/* „Mehr"-Sheet: Sprache, Abmelden (+ Lehrer-Tools) */}
      {open && (
        <div className="md:hidden fixed inset-0 z-[60]" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <div
            className="absolute bottom-0 left-0 right-0 bg-bordeaux-deep border-t border-gold/20 rounded-t-2xl p-4"
            style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-gold/30 rounded-full mx-auto mb-4" />
            {moreItems.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {moreItems.map((m) => (
                  <Link
                    key={m.href}
                    href={m.href}
                    onClick={() => setOpen(false)}
                    className={`flex flex-col items-center gap-1 rounded-xl py-3 px-1 text-xs transition ${
                      active([m.href]) ? "bg-gold/20 text-cream" : "text-cream-dim hover:bg-gold/10"
                    }`}
                  >
                    <span className="text-2xl">{m.icon}</span>
                    <span className="text-center leading-tight">{tr(lang, m.en, m.de)}</span>
                  </Link>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between mt-3">
              <button onClick={signOut} className="text-sm text-cream-dim hover:text-cream py-2">
                {tr(lang, "← Sign out", "← Abmelden")}
              </button>
              <LangToggle />
            </div>
          </div>
        </div>
      )}

      {/* Tab-Leiste */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-bordeaux-deep/95 backdrop-blur border-t border-gold/15"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-stretch">
          {PRIMARY.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className={`flex-1 flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition ${
                active(t.match) ? "text-gold-bright" : "text-cream-dim"
              }`}
            >
              <span className="text-xl leading-none">{t.icon}</span>
              <span>{tr(lang, t.en, t.de)}</span>
            </Link>
          ))}
          <button
            onClick={() => setOpen((v) => !v)}
            className={`flex-1 flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition ${
              moreActive || open ? "text-gold-bright" : "text-cream-dim"
            }`}
          >
            <span className="text-xl leading-none">☰</span>
            <span>{tr(lang, "More", "Mehr")}</span>
          </button>
        </div>
      </nav>
    </>
  );
}
