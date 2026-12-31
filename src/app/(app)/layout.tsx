"use client";

import { usePathname } from "next/navigation";
import AppNav from "@/components/AppNav";
import BottomTabBar from "@/components/BottomTabBar";
import LegalFooter from "@/components/LegalFooter";
import SupportWidget from "@/components/SupportWidget";
import TrialBanner from "@/components/TrialBanner";
import AppBanner from "@/components/AppBanner";
import ConversationWidget from "@/components/ConversationWidget";
import NewsWidget from "@/components/NewsWidget";
import IpTracker from "@/components/IpTracker";
import { LangProvider } from "@/lib/i18n";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Die Lernpfade (Flashcards & Lessons-Liste) nutzen die volle Breite
  // (Panorama bis zum Rand); alle anderen Seiten bleiben in der zentrierten,
  // lesefreundlichen Spalte – inkl. der einzelnen Lektion /lessons/[id].
  const fullBleed = pathname === "/decks" || pathname === "/stories";
  // Die Buchhaltung zeigt Tabellen mit zwölf Monatsspalten – sie braucht mehr
  // Breite als die Lesespalte, bleibt aber zentriert und mit Innenabstand.
  const wide = pathname === "/buchhaltung";
  return (
    <LangProvider>
      <div className="flex-1 flex flex-col">
        <TrialBanner />
        <AppBanner />
        <ConversationWidget />
        <div className="flex-1 flex flex-col md:flex-row">
          <AppNav />
          <div className="flex-1 flex flex-col min-w-0 pb-28 md:pb-20">
            <main
              className={
                fullBleed
                  ? "flex-1 w-full"
                  : `flex-1 p-6 mx-auto w-full ${wide ? "max-w-6xl" : "max-w-4xl"}`
              }
            >
              {children}
            </main>
            <LegalFooter />
          </div>
        </div>
        <SupportWidget />
        <NewsWidget />
        <BottomTabBar />
        <IpTracker />
      </div>
    </LangProvider>
  );
}
