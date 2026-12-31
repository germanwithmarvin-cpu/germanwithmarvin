"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Logo from "./Logo";
import LangToggle from "./LangToggle";
import { createClient } from "@/lib/supabase/client";
import { useLang, tr } from "@/lib/i18n";

// Nur noch VIER Haupt-Reiter (roter Faden). Die früheren Einzelseiten leben jetzt
// in den Hubs „Mein Weg" (/lernen) und „Live & Prüfung" (/live). `match` steuert
// den Aktiv-Status, damit auch die Unterseiten den passenden Reiter markieren.
const links = [
  { href: "/dashboard", en: "Today", de: "Heute", icon: "🏠", match: ["/dashboard"] },
  { href: "/lernen", en: "My path", de: "Mein Weg", icon: "🧭", match: ["/lernen", "/lessons", "/training", "/decks", "/stories", "/game", "/check", "/review", "/study", "/words"] },
  { href: "/live", en: "Live & exams", de: "Live & Prüfung", icon: "🎓", match: ["/live", "/booking", "/course", "/exams", "/exam"] },
  { href: "/profile", en: "Profile", de: "Profil", icon: "👤", match: ["/profile"] },
];

// Nur für Lehrer sichtbar:
const teacherLinks = [
  { href: "/admin", en: "Teacher area", de: "Lehrerbereich", icon: "🛠️", match: ["/admin"] },
  { href: "/buchhaltung", en: "Buchhaltung", de: "Buchhaltung", icon: "📒", match: ["/buchhaltung"] },
];

function isActive(path: string, match: string[]) {
  return match.some((m) => path === m || path.startsWith(m + "/"));
}

export default function AppNav() {
  const path = usePathname();
  const router = useRouter();
  const { lang } = useLang();
  const [isTeacher, setIsTeacher] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState("");

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single();
      setIsTeacher(Boolean(data?.is_teacher));
      setAvatarUrl((data?.avatar_url as string) ?? "");
    });
  }, []);

  const visibleLinks = isTeacher ? [...links, ...teacherLinks] : links;

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <aside className="hidden md:block w-72 shrink-0 min-h-screen border-r border-gold/15 p-5">
      <div className="mb-8">
        <Logo href="/dashboard" size={96} />
      </div>
      <nav className="flex md:flex-col gap-1.5 overflow-x-auto">
        {visibleLinks.map((l) => {
          const active = isActive(path, l.match);
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`flex items-center gap-3 px-4 py-3 rounded-xl text-base whitespace-nowrap transition ${
                active
                  ? "bg-gold/20 text-cream font-medium"
                  : "text-cream-dim hover:bg-gold/10"
              }`}
            >
              {l.href === "/profile" && avatarUrl ? (
                <img src={avatarUrl} alt="" className="w-6 h-6 rounded-full object-cover" />
              ) : (
                <span className="text-xl">{l.icon}</span>
              )}
              <span>{tr(lang, l.en, l.de)}</span>
            </Link>
          );
        })}
      </nav>
      <div className="hidden md:flex items-center justify-between mt-8 pt-4 border-t border-gold/15">
        <button onClick={signOut} className="text-sm text-cream-dim hover:text-cream">
          {tr(lang, "← Sign out", "← Abmelden")}
        </button>
        <LangToggle />
      </div>
    </aside>
  );
}
