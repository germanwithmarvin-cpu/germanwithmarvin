"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Logo from "./Logo";
import { createClient } from "@/lib/supabase/client";

const links = [
  { href: "/dashboard", label: "Overview", icon: "🏠" },
  { href: "/lessons", label: "Lessons", icon: "🎬" },
  { href: "/training", label: "Training", icon: "🎓" },
  { href: "/exams", label: "Exam prep", icon: "📝" },
  { href: "/course", label: "Weekend Course", icon: "📅" },
  { href: "/booking", label: "1-on-1 lessons", icon: "🗓️" },
  { href: "/decks", label: "Flashcards", icon: "🗂️" },
  { href: "/words", label: "Vocabulary", icon: "🔊" },
  { href: "/game", label: "Word Rocket", icon: "🚀" },
  { href: "/stories", label: "Stories", icon: "📖" },
  { href: "/check", label: "Where you stand", icon: "🧭" },
  { href: "/profile", label: "Profile", icon: "👤" },
];

// Nur für Lehrer sichtbar:
const teacherLinks = [
  { href: "/admin", label: "Teacher area", icon: "🛠️" },
  { href: "/buchhaltung", label: "Buchhaltung", icon: "📒" },
];

export default function AppNav() {
  const path = usePathname();
  const router = useRouter();
  const [isTeacher, setIsTeacher] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState("");

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single();
      setIsTeacher(Boolean(data?.is_teacher));
      setIsDemo(Boolean(data?.is_demo));
      setAvatarUrl((data?.avatar_url as string) ?? "");
    });
  }, []);

  // Demo-Konto (kein-Login-Link): Buchung ausblenden.
  const base = isDemo ? links.filter((l) => l.href !== "/booking") : links;
  const visibleLinks = isTeacher ? [...base, ...teacherLinks] : base;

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
          const active = path === l.href || path.startsWith(l.href + "/");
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
              <span>{l.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="hidden md:block mt-8 pt-4 border-t border-gold/15">
        <button onClick={signOut} className="text-sm text-cream-dim hover:text-cream">
          ← Sign out
        </button>
      </div>
    </aside>
  );
}
