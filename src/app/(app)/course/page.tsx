"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  GROUP_COURSE,
  LESSON,
  eurLabel,
  groupCoursePrice,
  groupCoursePerSession,
} from "@/lib/config";
import { courseFirstSession, formatInTz } from "@/lib/courseSchedule";
import CourseBuyButton from "@/components/CourseBuyButton";

const DAY_NAMES: Record<string, string> = {
  Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday",
  Fri: "Friday", Sat: "Saturday", Sun: "Sunday",
};

// Kursbereich im eingeloggten App-Bereich.
//  • Eingeschriebene Schüler (aktive course_enrollments-Zeile) sehen ihren Kurs:
//    Termine, Session-Infos und den Join-Button (noch inaktiv, s. GROUP_COURSE.joinActive).
//  • Nicht eingeschriebene sehen hier eine In-App-Verkaufsseite (Upsell).
// Die eigene Einschreibung ist über RLS lesbar (supabase/course-area.sql).
export default function CoursePage() {
  const [loading, setLoading] = useState(true);
  const [enrolled, setEnrolled] = useState(false);
  const [berlin, setBerlin] = useState<string | null>(null);
  const [local, setLocal] = useState<string | null>(null);
  const [tz, setTz] = useState("your time");

  useEffect(() => {
    // Termine (die Besucher-Zeitzone ist nur im Browser bekannt).
    try {
      const { startUtc } = courseFirstSession();
      setBerlin(formatInTz(startUtc, GROUP_COURSE.timezone));
      setLocal(formatInTz(startUtc));
      setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "your time");
    } catch { /* egal */ }

    // Eigene Einschreibung prüfen (RLS lässt nur die eigene Zeile durch).
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) { setLoading(false); return; }
      const { data } = await supabase
        .from("course_enrollments")
        .select("status")
        .eq("status", "active")
        .limit(1)
        .maybeSingle();
      setEnrolled(Boolean(data));
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const days = GROUP_COURSE.days.map((d) => DAY_NAMES[d] ?? d).join(" & ");
  const perSession = eurLabel(groupCoursePerSession());
  const joinReady = GROUP_COURSE.joinActive && Boolean(GROUP_COURSE.meetLink);

  // Gemeinsamer Termin-Block (natives dunkles App-Theme).
  const schedule = (
    <div className="card p-6 space-y-3">
      <div className="text-lg font-bold">
        {days} · {GROUP_COURSE.time}–{GROUP_COURSE.endTime}{" "}
        <span className="text-cream-dim font-normal text-sm">(Berlin time)</span>
      </div>
      <div className="text-sm text-cream-dim">
        {GROUP_COURSE.weeks} weeks · {GROUP_COURSE.totalSessions} live sessions · {GROUP_COURSE.durationMin} min each
      </div>
      <div className="grid sm:grid-cols-2 gap-3 pt-1">
        <div className="rounded-xl bg-gold/10 px-4 py-3">
          <div className="text-xs uppercase tracking-wide text-cream-dim">German time (Europe/Berlin)</div>
          <div className="font-semibold text-gold-bright">{berlin ?? "…"}</div>
        </div>
        <div className="rounded-xl bg-gold/10 px-4 py-3">
          <div className="text-xs uppercase tracking-wide text-cream-dim">Your time ({tz})</div>
          <div className="font-semibold text-gold-bright">{local ?? "…"}</div>
        </div>
      </div>
      <p className="text-xs text-cream-dim">First session shown. The course then runs every {days} at the same time.</p>
    </div>
  );

  if (loading) return <div className="text-cream-dim">Loading…</div>;

  // ---------- Eingeschrieben: Mitgliederbereich ----------
  if (enrolled) {
    return (
      <div className="space-y-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold bg-gold/20 text-gold-bright">
            ✓ You&apos;re enrolled
          </span>
          <h1 className="text-2xl md:text-3xl font-bold mt-3">Your {GROUP_COURSE.name}</h1>
          <p className="text-cream-dim mt-1">
            Live B1 exam prep with Marvin — {days}, {GROUP_COURSE.durationMin} minutes per session.
          </p>
        </div>

        {schedule}

        {/* Join (noch inaktiv, bis GROUP_COURSE.joinActive + meetLink gesetzt sind) */}
        <div className="card p-6 space-y-2">
          <div className="font-semibold">Join the live class</div>
          {joinReady ? (
            <a
              href={GROUP_COURSE.meetLink}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-gold w-full px-6 py-3.5 text-center block"
            >
              Join the live class →
            </a>
          ) : (
            <>
              <button
                disabled
                className="w-full px-6 py-3.5 rounded-xl font-bold text-center bg-gold/15 text-cream-dim cursor-not-allowed"
              >
                Join the live class
              </button>
              <p className="text-xs text-cream-dim">
                The join button turns on here shortly before your first session{berlin ? ` (${berlin})` : ""}.
                You&apos;ll also get the link by email — so you&apos;re covered either way.
              </p>
            </>
          )}
        </div>

        {/* Enthaltener Self-Study-Zugang */}
        <div className="card p-6">
          <div className="font-semibold mb-1">Your course includes full app access</div>
          <p className="text-sm text-cream-dim mb-3">
            While your course runs, the complete self-study program is yours. Warm up and keep practising between live sessions:
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/training" className="btn-outline px-4 py-2 text-sm">🎓 Training</Link>
            <Link href="/exams" className="btn-outline px-4 py-2 text-sm">📝 Exam prep</Link>
            <Link href="/decks" className="btn-outline px-4 py-2 text-sm">🗂️ Flashcards</Link>
          </div>
        </div>

        <p className="text-xs text-cream-dim">
          You paid {eurLabel(groupCoursePrice())} for {GROUP_COURSE.totalSessions} live sessions — about{" "}
          {perSession} per {GROUP_COURSE.durationMin}-min session.
        </p>
      </div>
    );
  }

  // ---------- Nicht eingeschrieben: In-App-Verkaufsseite (Upsell) ----------
  return (
    <div className="space-y-6">
      <div>
        <span className="text-xs tracking-[0.2em] uppercase font-semibold text-gold-bright">Live group course</span>
        <h1 className="text-2xl md:text-3xl font-bold mt-2">{GROUP_COURSE.name}</h1>
        <p className="text-cream-dim mt-2">
          Pass your B1 exam with a clear {GROUP_COURSE.weeks}-week plan — live with Marvin, every {days}.
          Built for the exam you need for Einbürgerung or a residence permit.
        </p>
      </div>

      {schedule}

      {/* Preis + Ersparnis pro Stunde */}
      <div className="card p-6 space-y-2">
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-bold">{eurLabel(groupCoursePrice())}</span>
          <span className="text-cream-dim text-sm">one-time · {GROUP_COURSE.totalSessions} live sessions</span>
        </div>
        <p className="text-sm text-cream">
          That&apos;s about <span className="font-bold text-gold-bright">{perSession} per {GROUP_COURSE.durationMin}-min session</span>.
          One-to-one lessons cost ${LESSON.pricePerHour}/hour — in the group you get live exam prep for a fraction of the price per hour.
        </p>
        <p className="text-xs text-cream-dim">
          Includes full app access for the course duration. {GROUP_COURSE.minSeats}-student minimum — if a round doesn&apos;t fill, you get your money back.
        </p>
      </div>

      <CourseBuyButton label="Join the course →" className="btn-gold w-full px-6 py-3.5 text-center" />

      <Link href="/b1-course" className="block text-center text-sm text-cream-dim hover:text-cream underline underline-offset-4">
        See the full course details →
      </Link>
    </div>
  );
}
