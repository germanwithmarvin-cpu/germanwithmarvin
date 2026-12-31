"use client";

import { useEffect, useState } from "react";
import { GROUP_COURSE } from "@/lib/config";
import { courseFirstSession, formatInTz } from "@/lib/courseSchedule";
import { useLang, tr } from "@/lib/i18n";

// Zeigt den ersten Kurstermin in der Zeitzone des Besuchers UND in deutscher Zeit.
// Clientseitig, weil die Besucher-Zeitzone nur im Browser bekannt ist.
export default function CourseScheduleDisplay() {
  const { lang } = useLang();
  const [local, setLocal] = useState<string | null>(null);
  const [berlin, setBerlin] = useState<string | null>(null);
  const [tzName, setTzName] = useState<string>("");

  useEffect(() => {
    const { startUtc } = courseFirstSession();
    setLocal(formatInTz(startUtc));
    setBerlin(formatInTz(startUtc, GROUP_COURSE.timezone));
    try { setTzName(Intl.DateTimeFormat().resolvedOptions().timeZone || "your time"); } catch { setTzName("your time"); }
  }, []);

  const dayNames: Record<string, { en: string; de: string }> = { Mon: { en: "Monday", de: "Montag" }, Tue: { en: "Tuesday", de: "Dienstag" }, Wed: { en: "Wednesday", de: "Mittwoch" }, Thu: { en: "Thursday", de: "Donnerstag" }, Fri: { en: "Friday", de: "Freitag" }, Sat: { en: "Saturday", de: "Samstag" }, Sun: { en: "Sunday", de: "Sonntag" } };
  const days = GROUP_COURSE.days.map((d) => (dayNames[d] ? tr(lang, dayNames[d].en, dayNames[d].de) : d)).join(" & ");

  return (
    <div className="rounded-2xl bg-[#FBF2DA] border border-[#E3A12F]/40 p-6 space-y-3">
      <div className="text-lg font-bold text-[#8A3030]">{days} · {GROUP_COURSE.time}–{GROUP_COURSE.endTime}</div>
      <div className="text-sm text-[#3B2922]/80">
        {tr(lang, `${GROUP_COURSE.weeks} weeks · ${GROUP_COURSE.totalSessions} live sessions (${GROUP_COURSE.sessionsPerWeek}× per week)`, `${GROUP_COURSE.weeks} Wochen · ${GROUP_COURSE.totalSessions} Live-Sessions (${GROUP_COURSE.sessionsPerWeek}× pro Woche)`)}
      </div>
      <div className="grid sm:grid-cols-2 gap-3 pt-1">
        <div className="rounded-xl bg-white/70 px-4 py-3">
          <div className="text-xs uppercase tracking-wide text-[#3B2922]/55">{tr(lang, "German time (Europe/Berlin)", "Deutsche Zeit (Europe/Berlin)")}</div>
          <div className="font-semibold text-[#8A3030]">{berlin ?? "…"}</div>
        </div>
        <div className="rounded-xl bg-white/70 px-4 py-3">
          <div className="text-xs uppercase tracking-wide text-[#3B2922]/55">{tr(lang, `Your time (${tzName})`, `Deine Zeit (${tzName})`)}</div>
          <div className="font-semibold text-[#8A3030]">{local ?? "…"}</div>
        </div>
      </div>
      <p className="text-xs text-[#3B2922]/60">{tr(lang, "First session shown. The course then runs weekly at the same time.", "Erste Session angezeigt. Der Kurs läuft dann wöchentlich zur gleichen Zeit.")}</p>
    </div>
  );
}
