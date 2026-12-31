"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getTeacherSettings, getBlocks, getTakenMs, getGoogleBusy, getHeldMs, generateSlots, bookLesson, setRecurring, type Slot } from "@/lib/schedule";
import { useLang, tr } from "@/lib/i18n";

const studentTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: studentTz });
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", timeZone: studentTz });
const fullDayLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: studentTz });

// Datums-Schlüssel (YYYY-MM-DD) sind zeitzonen-neutral; wir rechnen darauf in UTC,
// damit Wochen-/Wochentagsberechnungen nicht driften.
const weekdayLabel = (key: string) => new Date(key + "T12:00:00Z").toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });
const dayNumLabel = (key: string) => new Date(key + "T12:00:00Z").toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const mondayKey = (key: string) => {
  const d = new Date(key + "T00:00:00Z");
  const dow = d.getUTCDay(); // 0=So..6=Sa
  d.setUTCDate(d.getUTCDate() + (dow === 0 ? -6 : 1 - dow));
  return d.toISOString().slice(0, 10);
};
const addDaysKey = (key: string, n: number) => {
  const d = new Date(key + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const rangeLabel = (mon: string) => {
  const a = new Date(mon + "T12:00:00Z"), b = new Date(addDaysKey(mon, 6) + "T12:00:00Z");
  const f = (d: Date) => d.toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
  return `${f(a)} – ${f(b)}`;
};

export default function BookingCalendar({ canBook, onBooked, teacherId = 1 }: { canBook: boolean; onBooked: () => void; teacherId?: number }) {
  const { lang } = useLang();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotMin, setSlotMin] = useState(50);
  const [teacherTz, setTeacherTz] = useState("Europe/Berlin");
  const [loading, setLoading] = useState(true);
  const [weekIdx, setWeekIdx] = useState(0);
  const [confirm, setConfirm] = useState<Slot | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const settings = await getTeacherSettings(teacherId);
    setSlotMin(settings.slotMinutes);
    setTeacherTz(settings.timezone);
    const now = new Date();
    const to = new Date(now.getTime() + (settings.horizonDays + 1) * 86400e3);
    const [blocks, taken, gbusy, held] = await Promise.all([
      getBlocks(teacherId),
      getTakenMs(now.toISOString(), to.toISOString(), teacherId),
      getGoogleBusy(now.toISOString(), to.toISOString(), teacherId),
      getHeldMs(now.toISOString(), to.toISOString(), teacherId),
    ]);
    // Belegte + für feste Zeiten gehaltene Slots ausblenden.
    setSlots(generateSlots(settings, new Set([...taken, ...held]), [...blocks, ...gbusy], now));
    setLoading(false);
  }, [teacherId]);
  useEffect(() => { load(); }, [load]);

  const byDay = useMemo(() => {
    const m = new Map<string, Slot[]>();
    for (const s of slots) {
      const k = dayKey(s.startISO);
      (m.get(k) ?? m.set(k, []).get(k)!).push(s);
    }
    return m;
  }, [slots]);

  // Wochen (Montag-Schlüssel), die überhaupt freie Zeiten haben.
  const weeks = useMemo(() => {
    const set = new Set<string>();
    for (const k of byDay.keys()) set.add(mondayKey(k));
    return [...set].sort();
  }, [byDay]);
  useEffect(() => { if (weekIdx > weeks.length - 1) setWeekIdx(0); }, [weeks, weekIdx]);

  async function book(iso: string) {
    setBusy(true); setErr(null);
    const { error } = await bookLesson(iso, teacherId);
    setBusy(false);
    if (error) { setErr(error); return; }
    setConfirm(null);
    await load();
    onBooked();
  }

  // Feste wöchentliche Zeit setzen. Wochentag + Uhrzeit werden in der LEHRER-
  // Zeitzone bestimmt (so speichert die DB die Reservierung).
  async function makeWeekly(iso: string) {
    setBusy(true); setErr(null);
    const dtf = new Intl.DateTimeFormat("en-US", { timeZone: teacherTz, hour12: false, weekday: "short", hour: "2-digit", minute: "2-digit" });
    const m: Record<string, string> = {};
    for (const p of dtf.formatToParts(new Date(iso))) m[p.type] = p.value;
    const wd: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const { error } = await setRecurring(wd[m.weekday] ?? 0, (Number(m.hour) % 24) * 60 + Number(m.minute));
    setBusy(false);
    if (error) { setErr(error); return; }
    setConfirm(null);
    await load();
    onBooked();
  }

  const endLabel = (iso: string) => timeLabel(new Date(new Date(iso).getTime() + slotMin * 60e3).toISOString());

  if (loading) return <div className="card p-5 text-cream-dim text-sm">{tr(lang, "Loading available times…", "Lädt freie Zeiten…")}</div>;
  if (slots.length === 0) return <div className="card p-5 text-cream-dim text-sm">{tr(lang, "No free times right now — please check back soon.", "Gerade keine freien Zeiten – schau bald wieder vorbei.")}</div>;

  const mon = weeks[Math.min(weekIdx, weeks.length - 1)];
  const days = mon ? Array.from({ length: 7 }, (_, i) => addDaysKey(mon, i)) : [];

  return (
    <div className="card p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-semibold text-lg">{tr(lang, "Book a lesson", "Stunde buchen")}</div>
        <span className="text-xs text-cream-dim">{tr(lang, `Times shown in ${studentTz}`, `Zeiten in ${studentTz}`)}</span>
      </div>

      {/* Wochen-Navigation */}
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={() => setWeekIdx((i) => Math.max(0, i - 1))}
          disabled={weekIdx <= 0}
          className="btn-outline px-3 py-1.5 text-sm disabled:opacity-30"
          aria-label={tr(lang, "Previous week", "Vorherige Woche")}
        >‹</button>
        <div className="text-sm font-medium">{mon ? rangeLabel(mon) : ""}</div>
        <button
          onClick={() => setWeekIdx((i) => Math.min(weeks.length - 1, i + 1))}
          disabled={weekIdx >= weeks.length - 1}
          className="btn-outline px-3 py-1.5 text-sm disabled:opacity-30"
          aria-label={tr(lang, "Next week", "Nächste Woche")}
        >›</button>
      </div>

      {err && !confirm && <p className="text-sm text-red-700 bg-red-accent/15 rounded-lg p-2">{err}</p>}

      {/* Große Bildschirme: Wochen-Raster mit 7 Tagesspalten */}
      <div className="hidden lg:block overflow-x-auto -mx-1 px-1">
        <div className="grid grid-cols-7 gap-2 min-w-[640px]">
          {days.map((k) => {
            const daySlots = byDay.get(k) ?? [];
            const isToday = k === dayKey(new Date().toISOString());
            return (
              <div key={k} className="min-w-0">
                <div className={`text-center pb-2 mb-1 border-b ${isToday ? "border-gold/50" : "border-gold/15"}`}>
                  <div className={`text-xs font-semibold ${isToday ? "text-gold-bright" : "text-cream"}`}>{weekdayLabel(k)}</div>
                  <div className="text-[11px] text-cream-dim">{dayNumLabel(k)}</div>
                </div>
                <div className="space-y-1.5">
                  {daySlots.length === 0
                    ? <div className="text-center text-cream-dim/50 text-xs py-2">—</div>
                    : daySlots.map((s) => (
                        <button
                          key={s.startISO}
                          onClick={() => { setErr(null); setConfirm(s); }}
                          className="w-full btn-outline py-1.5 text-xs sm:text-sm"
                        >
                          {timeLabel(s.startISO)}
                        </button>
                      ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Handy/Tablet: vertikale Tages-Liste (kein Querscrollen) */}
      <div className="lg:hidden space-y-4">
        {days.map((k) => {
          const daySlots = byDay.get(k) ?? [];
          if (daySlots.length === 0) return null;
          const isToday = k === dayKey(new Date().toISOString());
          return (
            <div key={k}>
              <div className={`text-sm font-semibold mb-2 ${isToday ? "text-gold-bright" : "text-cream"}`}>
                {weekdayLabel(k)}, {dayNumLabel(k)}{isToday ? tr(lang, " · today", " · heute") : ""}
              </div>
              <div className="flex flex-wrap gap-2">
                {daySlots.map((s) => (
                  <button
                    key={s.startISO}
                    onClick={() => { setErr(null); setConfirm(s); }}
                    className="btn-outline px-4 py-2.5 text-sm"
                  >
                    {timeLabel(s.startISO)}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        {days.every((k) => (byDay.get(k) ?? []).length === 0) && (
          <p className="text-center text-cream-dim text-sm py-3">{tr(lang, "No free times this week — try › for the next one.", "Diese Woche keine freien Zeiten – tippe › für die nächste.")}</p>
        )}
      </div>

      {!canBook && <p className="text-xs text-cream-dim">{tr(lang, "You need lesson hours to book — subscribe or top up above.", "Zum Buchen brauchst du Stunden – schließe oben ein Abo ab oder lade auf.")}</p>}

      {/* Bestätigungs-Zusammenfassung vor dem Buchen */}
      {confirm && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4" style={{ background: "rgba(59,41,34,0.5)" }} onClick={() => !busy && setConfirm(null)}>
          <div className="card study-card p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="text-lg font-bold">{tr(lang, "Confirm your lesson", "Stunde bestätigen")}</div>
            <div className="rounded-xl p-4 text-center" style={{ background: "color-mix(in srgb, var(--gold) 12%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 25%, transparent)" }}>
              <div className="font-semibold">{fullDayLabel(confirm.startISO)}</div>
              <div className="text-2xl font-bold text-gold-bright mt-1">{timeLabel(confirm.startISO)} – {endLabel(confirm.startISO)}</div>
              <div className="text-xs text-cream-dim mt-1">{studentTz} · {slotMin} {tr(lang, "minutes", "Minuten")}</div>
            </div>
            <ul className="text-sm text-cream-dim space-y-1">
              {lang === "de"
                ? <li>• Nutzt <b className="text-cream">1</b> deiner Stunden</li>
                : <li>• Uses <b className="text-cream">1</b> of your lesson hours</li>}
              <li>{tr(lang, "• Free cancellation up to 24 h before", "• Kostenlose Stornierung bis 24 Std. vorher")}</li>
            </ul>
            {err && <p className="text-sm text-red-700 bg-red-accent/15 rounded-lg p-2">{err}</p>}
            <div className="space-y-2">
              {teacherId === 1 && (
                <>
                  <button onClick={() => makeWeekly(confirm.startISO)} disabled={busy} className="btn-gold w-full py-2.5 font-bold disabled:opacity-50">
                    {busy ? "…" : tr(lang, "🔁 Make this my weekly time", "🔁 Zu meiner wöchentlichen Zeit machen")}
                  </button>
                  <p className="text-[11px] text-cream-dim text-center">{tr(lang, "Recommended — books this time every week while your plan lasts.", "Empfohlen – bucht diese Zeit jede Woche, solange dein Plan läuft.")}</p>
                </>
              )}
              <div className="flex gap-2 pt-1">
                <button onClick={() => setConfirm(null)} disabled={busy} className="btn-outline flex-1 py-2.5 disabled:opacity-50">{tr(lang, "Back", "Zurück")}</button>
                <button onClick={() => canBook ? book(confirm.startISO) : setErr(tr(lang, "You have no lesson hours left.", "Du hast keine Stunden mehr übrig."))} disabled={busy} className={`flex-1 py-2.5 disabled:opacity-50 ${teacherId === 1 ? "btn-outline" : "btn-gold font-bold"}`}>
                  {busy ? tr(lang, "Booking…", "Bucht…") : teacherId === 1 ? tr(lang, "Book just once", "Nur einmal buchen") : tr(lang, "Book lesson", "Stunde buchen")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
