"use client";

import { useEffect, useState } from "react";
import { LESSON, lessonPriceLabel, TAX_NOTE } from "@/lib/config";
import { getMySubscription, getMyCredits, startLessonCheckout, manageLessonSubscription, getTeachers, claimFreeTrial, freeTrialAvailable, type LessonSubscription, type CreditInfo, type TeacherProfile } from "@/lib/booking";
import { getMyBookings, getTeacherBookings, getMyTeacherId, getStudentNames, getGoogleEvents, getMyRecurring, cancelRecurring, type Booking, type ExternalEvent, type Recurring } from "@/lib/schedule";
import AvailabilityEditor from "@/components/booking/AvailabilityEditor";
import CalendarSync from "@/components/booking/CalendarSync";
import BookingCalendar from "@/components/booking/BookingCalendar";
import LessonsList from "@/components/booking/LessonsList";
import LessonCalendar from "@/components/booking/LessonCalendar";
import WeekSchedule from "@/components/booking/WeekSchedule";
import TeacherProfiles from "@/components/booking/TeacherProfiles";
import VideoPlayer from "@/components/VideoPlayer";
import Link from "next/link";
import { getAccess } from "@/lib/access";
import { useLang, tr, type Lang } from "@/lib/i18n";

export default function BookingPage() {
  const { lang } = useLang();
  const [isDemo, setIsDemo] = useState(false);
  const [checkoutState, setCheckoutState] = useState<string | null>(null);
  const [sub, setSub] = useState<LessonSubscription | null>(null);
  const [credits, setCredits] = useState<CreditInfo>({ balance: 0, nextExpiry: null });
  const [loading, setLoading] = useState(true);
  const [hours, setHours] = useState(LESSON.minHours);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [isTeacher, setIsTeacher] = useState(false);
  const [myTeacherId, setMyTeacherId] = useState<number | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [extEvents, setExtEvents] = useState<ExternalEvent[]>([]);
  const [myRecurring, setMyRecurring] = useState<Recurring | null>(null);
  const [teachers, setTeachers] = useState<TeacherProfile[]>([]);
  const [selectedId, setSelectedId] = useState(1); // gewählter Lehrer (Default: Marvin)
  const [trialAvail, setTrialAvail] = useState(false); // Gratis-Probestunde bei Ha noch offen?

  async function refresh() {
    // „Buchungs-Lehrer" = eigener Eintrag in teachers (Marvin ODER Thanh Ha),
    // getrennt vom Admin. teacherId steuert, wessen Verfügbarkeit/Termine gezeigt werden.
    const myTid = await getMyTeacherId();
    setMyTeacherId(myTid);
    const teacher = myTid != null;
    setIsTeacher(teacher);
    // Schüler: Abo/Guthaben für den aktuell GEWÄHLTEN Lehrer (selectedId).
    const [s, c, b, rec] = await Promise.all([getMySubscription(selectedId), getMyCredits(selectedId), teacher ? getTeacherBookings(myTid!) : getMyBookings(), teacher ? Promise.resolve(null) : getMyRecurring()]);
    setSub(s);
    setCredits(c);
    setBookings(b);
    setMyRecurring(rec);
    // Gratis-Probestunde nur für Schüler bei Ha (teacher 2) und nur wenn noch offen.
    setTrialAvail(!teacher && selectedId === 2 && c.balance === 0 ? await freeTrialAvailable(selectedId) : false);
    if (teacher) {
      if (b.length) setNames(await getStudentNames(b.map((x) => x.studentId)));
      const from = new Date(Date.now() - 7 * 86400e3).toISOString();
      const to = new Date(Date.now() + 42 * 86400e3).toISOString();
      getGoogleEvents(from, to).then(setExtEvents);
    }
    if (s && s.quantity >= LESSON.minHours) setHours(s.quantity);
    setLoading(false);
  }
  const [googleState, setGoogleState] = useState<string | null>(null);
  useEffect(() => {
    getTeachers().then(setTeachers);
    getAccess().then((a) => setIsDemo(Boolean(a.isDemo)));
    const q = new URLSearchParams(window.location.search);
    setCheckoutState(q.get("checkout"));
    setGoogleState(q.get("google"));
    // Lehrer vorwählen, wenn z. B. von /ha mit ?teacher=2 gekommen.
    const tParam = Number(q.get("teacher"));
    if (Number.isFinite(tParam) && tParam >= 1) setSelectedId(Math.round(tParam));
  }, []);
  // Bei Wechsel des gewählten Lehrers Guthaben/Abo/Kalender neu laden (läuft auch initial).
  useEffect(() => { refresh(); }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nach erfolgreichem Checkout schreibt der Stripe-Webhook das Guthaben erst
  // ein paar Sekunden später gut – kurz nachpollen, damit es ohne Reload auftaucht.
  useEffect(() => {
    if (checkoutState !== "success") return;
    let n = 0;
    const iv = setInterval(() => {
      n += 1;
      refresh();
      if (n >= 5) clearInterval(iv);
    }, 2500);
    return () => clearInterval(iv);
  }, [checkoutState]);

  const active = sub && ["active", "past_due"].includes(sub.status);
  const selected = teachers.find((t) => t.id === selectedId) ?? null;
  const nextRecurring = bookings
    .filter((x) => x.recurringId && x.status === "booked" && new Date(x.startsAt).getTime() > Date.now())
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];

  async function subscribe() {
    setBusy(true); setErr(null);
    const { url, error } = await startLessonCheckout(hours, selectedId);
    if (error) { setErr(error); setBusy(false); return; }
    if (url) window.location.href = url;
  }

  async function changeHours(newHours: number) {
    setBusy(true); setErr(null);
    const { error } = await manageLessonSubscription("set_quantity", newHours, selectedId);
    if (error) setErr(error);
    await refresh();
    setBusy(false);
  }

  async function toggleCancel() {
    setBusy(true); setErr(null);
    const { error } = await manageLessonSubscription(sub?.cancelAtPeriodEnd ? "resume" : "cancel", undefined, selectedId);
    if (error) setErr(error);
    await refresh();
    setBusy(false);
  }

  async function cancelWeekly() {
    if (!confirm(tr(lang, "Cancel your weekly time? Lessons already booked stay — cancel those individually if you want.", "Deine wöchentliche Zeit kündigen? Bereits gebuchte Stunden bleiben bestehen – diese kannst du bei Bedarf einzeln stornieren."))) return;
    setBusy(true); setErr(null);
    const { error } = await cancelRecurring();
    if (error) setErr(error);
    await refresh();
    setBusy(false);
  }

  const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "");
  const perHour = hours >= LESSON.discountThreshold ? LESSON.discountedPerHour : LESSON.pricePerHour;
  // Preis-Anzeige je gewähltem Lehrer: Marvin (1) mit config-Staffelpreis, weitere
  // Lehrer mit flachem Stundensatz aus der teachers-Tabelle (z. B. Thanh Ha $30).
  async function claimTrial() {
    setBusy(true); setErr(null);
    const { granted, error } = await claimFreeTrial(2);
    setBusy(false);
    if (error) { setErr(error); return; }
    if (!granted) { setTrialAvail(false); setErr(tr(lang, "Your free trial with Ha has already been used.", "Deine Gratis-Probestunde bei Ha wurde bereits genutzt.")); return; }
    await refresh();
  }

  const isMarvin = selectedId === 1;
  const teacherRate = selected?.hourlyRate ?? LESSON.pricePerHour;
  const money = (n: number) => `$${n % 1 === 0 ? n : n.toFixed(2)}`;
  const planLabel = (h: number) => (isMarvin ? lessonPriceLabel(h) : money(h * teacherRate));
  const perHourNow = isMarvin ? perHour : teacherRate;

  // Demo-Konto (kein-Login-Link): Buchung ist bewusst gesperrt.
  if (isDemo) {
    return (
      <div className="max-w-lg mx-auto card p-8 text-center mt-10 space-y-4">
        <div className="text-4xl">🗓️</div>
        <h1 className="text-2xl font-bold">{tr(lang, "1-on-1 lessons need your own account", "Für 1-zu-1-Stunden brauchst du dein eigenes Konto")}</h1>
        <p className="text-cream-dim">
          {tr(lang,
            "You're exploring with the free demo access. Booking private lessons (and paying for them) needs a personal account — it only takes a minute.",
            "Du schaust dich gerade mit dem kostenlosen Demo-Zugang um. Um Einzelstunden zu buchen (und zu bezahlen), brauchst du ein persönliches Konto – das dauert nur eine Minute.")}
        </p>
        <Link href="/register" className="btn-gold inline-block px-6 py-3">{tr(lang, "Create your free account →", "Kostenloses Konto erstellen →")}</Link>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{tr(lang, "1-on-1 lessons 🗓️", "1-zu-1-Stunden 🗓️")}</h1>
        <p className="text-cream-dim mt-1">{tr(lang, `Choose a monthly plan of ${LESSON.durationMin}-minute lessons and book your times.`, `Wähle einen Monatsplan mit ${LESSON.durationMin}-Minuten-Stunden und buche deine Zeiten.`)}</p>
      </div>

      <TeacherProfiles teachers={teachers} selectedId={selectedId} onSelect={setSelectedId} />

      {checkoutState === "success" && (
        <p className="text-sm text-green-700 bg-green-accent/15 rounded-lg p-3">{tr(lang, "✓ Payment received — your lesson hours are being added. This can take a few seconds.", "✓ Zahlung erhalten – deine Stunden werden gutgeschrieben. Das kann ein paar Sekunden dauern.")}</p>
      )}
      {checkoutState === "cancel" && (
        <p className="text-sm text-cream-dim bg-bordeaux-deep/40 rounded-lg p-3">{tr(lang, "Checkout cancelled — no charge was made.", "Bezahlung abgebrochen – es wurde nichts berechnet.")}</p>
      )}
      {googleState === "connected" && (
        <p className="text-sm text-green-700 bg-green-accent/15 rounded-lg p-3">{tr(lang, "✓ Google Calendar connected.", "✓ Google Kalender verbunden.")}</p>
      )}
      {googleState === "error" && (
        <p className="text-sm text-red-700 bg-red-accent/15 rounded-lg p-3">{tr(lang, "Google Calendar connection failed — please try again.", "Verbindung mit Google Kalender fehlgeschlagen – bitte versuch es erneut.")}</p>
      )}
      {err && <p className="text-sm text-red-700 bg-red-accent/15 rounded-lg p-3">{err}</p>}

      {loading ? (
        <p className="text-cream-dim">{tr(lang, "Loading…", "Lädt…")}</p>
      ) : isTeacher ? (
        // -------- Lehrer: Verfügbarkeit + alle Termine --------
        <>
          <AvailabilityEditor teacherId={myTeacherId ?? 1} />
          <CalendarSync onChange={refresh} />
          <div className="space-y-3">
            <div className="font-semibold text-lg">{tr(lang, "Your schedule", "Dein Stundenplan")}</div>
            <WeekSchedule bookings={bookings} names={names} external={extEvents} />
            <LessonsList bookings={bookings} onChange={refresh} teacher names={names} />
          </div>
        </>
      ) : (
        // -------- Schüler: gewählter Lehrer → Vorstellung + Buchung --------
        <>
          {selected && (selected.introVideoId || selected.bio || selected.highlights.length > 0) && (
            <div className="space-y-4">
              {selected.introVideoId && (
                <VideoPlayer
                  videoId={selected.introVideoId}
                  title={tr(lang, `Intro video — ${selected.name}`, `Vorstellungsvideo — ${selected.name}`)}
                />
              )}
              {(selected.bio || selected.highlights.length > 0) && (
                <div className="card p-6 space-y-3">
                  <div className="font-semibold text-cream">
                    {tr(lang, `Meet ${selected.name.split(" ")[0]}`, `${selected.name.split(" ")[0]} kennenlernen`)}
                    {selected.languages && <span className="font-normal text-cream-dim"> · 🗣 {selected.languages}</span>}
                  </div>
                  {selected.bio && <p className="text-[15px] text-cream-dim leading-relaxed">{selected.bio}</p>}
                  {selected.highlights.length > 0 && (
                    <ul className="space-y-2 text-[15px]">
                      {selected.highlights.map((h, i) => (
                        <li key={i} className="flex gap-2.5 text-cream-dim"><span className="text-gold-bright shrink-0">✓</span><span>{h}</span></li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {selected && !selected.active ? (
            <div className="card p-8 text-center space-y-2">
              <div className="text-4xl">🗓️</div>
              <div className="text-lg font-semibold text-cream">{tr(lang, `Booking with ${selected?.name?.split(" ")[0] ?? "this teacher"} opens soon`, `Buchungen bei ${selected?.name?.split(" ")[0] ?? "diesem Lehrer"} sind bald möglich`)}</div>
              <p className="text-cream-dim max-w-sm mx-auto">{tr(lang, "You’ll be able to book here shortly. In the meantime, pick Marvin above to book a lesson now.", "Hier kannst du bald buchen. Wähle in der Zwischenzeit oben Marvin, um jetzt eine Stunde zu buchen.")}</p>
            </div>
          ) : (
          <>
          {selectedId === 1 && myRecurring && (
            <div className="card p-5 flex flex-wrap items-center justify-between gap-3" style={{ borderLeft: "5px solid var(--gold)" }}>
              <div className="min-w-0">
                <div className="font-semibold flex items-center gap-2">{tr(lang, "🔁 Your weekly lesson", "🔁 Deine wöchentliche Stunde")}</div>
                <p className="text-sm text-cream-dim mt-0.5">
                  {nextRecurring
                    ? (lang === "de"
                        ? <>Jeden <b className="text-cream">{new Date(nextRecurring.startsAt).toLocaleDateString(undefined, { weekday: "long" })}</b> um <b className="text-cream">{new Date(nextRecurring.startsAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</b> – wird in jedem Zeitraum automatisch gebucht.</>
                        : <>Every <b className="text-cream">{new Date(nextRecurring.startsAt).toLocaleDateString(undefined, { weekday: "long" })}</b> at <b className="text-cream">{new Date(nextRecurring.startsAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</b> — booked automatically each period.</>)
                    : tr(lang, "Your weekly time is set — lessons are booked when your plan renews.", "Deine wöchentliche Zeit steht – die Stunden werden gebucht, sobald sich dein Plan verlängert.")}
                </p>
              </div>
              <button onClick={cancelWeekly} disabled={busy} className="btn-outline px-4 py-2 text-sm shrink-0 disabled:opacity-50">{tr(lang, "Cancel weekly time", "Wöchentliche Zeit kündigen")}</button>
            </div>
          )}
          {(active || credits.balance > 0) && (
            <>
              <div className="card study-card p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-sm text-cream-dim">{tr(lang, "Lesson hours available now", "Jetzt verfügbare Stunden")}</div>
                    <div className="text-5xl font-bold text-gold-bright leading-none mt-1">{credits.balance}</div>
                    {credits.nextExpiry && credits.balance > 0 && (
                      <div className="text-xs text-cream-dim mt-2">{tr(lang, `Use them by ${fmtDate(credits.nextExpiry)} (hours expire after 5 weeks).`, `Nutze sie bis ${fmtDate(credits.nextExpiry)} (Stunden verfallen nach 5 Wochen).`)}</div>
                    )}
                  </div>
                  {active && sub && (
                    <div className="text-right text-sm">
                      <div className="text-cream-dim">{tr(lang, "Your plan", "Dein Plan")}</div>
                      <div className="font-semibold">{tr(lang, `${sub.quantity} h / month · ${planLabel(sub.quantity)}`, `${sub.quantity} Std. / Monat · ${planLabel(sub.quantity)}`)}</div>
                      <div className="text-xs text-cream-dim mt-1">
                        {sub.cancelAtPeriodEnd ? <span className="text-red-700">{tr(lang, `Ends on ${fmtDate(sub.currentPeriodEnd)}`, `Endet am ${fmtDate(sub.currentPeriodEnd)}`)}</span> : <>{tr(lang, `Renews on ${fmtDate(sub.currentPeriodEnd)}`, `Verlängert sich am ${fmtDate(sub.currentPeriodEnd)}`)}</>}
                      </div>
                    </div>
                  )}
                </div>
                {!active && credits.balance > 0 && (
                  <div className="text-xs text-cream-dim mt-3">{tr(lang, "No active plan — you’re using leftover hours. Subscribe below to top up.", "Kein aktiver Plan – du nutzt Rest-Stunden. Schließe unten ein Abo ab, um aufzuladen.")}</div>
                )}
              </div>

              <BookingCalendar canBook={credits.balance > 0} onBooked={refresh} teacherId={selectedId} />

              <div className="space-y-3">
                <div className="font-semibold">{tr(lang, "Your upcoming lessons", "Deine nächsten Stunden")}</div>
                <LessonCalendar bookings={bookings} />
                <LessonsList bookings={bookings} onChange={refresh} />
              </div>

              {active && sub && (
                <>
                  <div className="card p-5 space-y-3">
                    <div className="font-semibold">{tr(lang, "Change your monthly hours", "Deine Monatsstunden ändern")}</div>
                    <p className="text-xs text-cream-dim">{tr(lang, "Increases apply right away (charged pro-rata, hours added now). Decreases take effect next month — you keep your current hours.", "Erhöhungen gelten sofort (anteilig berechnet, Stunden jetzt gutgeschrieben). Verringerungen gelten ab nächstem Monat – deine aktuellen Stunden behältst du.")}</p>
                    <HourStepper value={hours} onChange={setHours} lang={lang} />
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-sm text-cream-dim">{planLabel(hours)}{tr(lang, "/mo", "/Mon.")}</div>
                      <button onClick={() => changeHours(hours)} disabled={busy || hours === sub.quantity} className="btn-gold px-5 py-2.5 text-sm disabled:opacity-40">
                        {hours > sub.quantity ? tr(lang, "Add hours now", "Stunden jetzt hinzufügen") : hours < sub.quantity ? tr(lang, "Lower from next month", "Ab nächstem Monat senken") : tr(lang, "No change", "Keine Änderung")}
                      </button>
                    </div>
                  </div>
                  <button onClick={toggleCancel} disabled={busy} className="text-sm text-cream-dim hover:text-cream underline underline-offset-4">
                    {sub.cancelAtPeriodEnd ? tr(lang, "↩ Resume my plan", "↩ Meinen Plan fortsetzen") : tr(lang, "Cancel my plan (keeps access until period end)", "Meinen Plan kündigen (Zugang bis Periodenende)")}
                  </button>
                </>
              )}
            </>
          )}

          {!active && selectedId === 2 && credits.balance === 0 && trialAvail && (
            <div className="card study-card p-6 space-y-3" style={{ border: "1px solid color-mix(in srgb, var(--green-accent) 40%, transparent)" }}>
              <div className="font-semibold text-lg">{tr(lang, "🎁 Your first lesson with Ha is free", "🎁 Deine erste Stunde bei Ha ist kostenlos")}</div>
              <p className="text-sm text-cream-dim">{tr(lang, "A 30-minute trial — meet Ha and see how it feels. No payment, no card.", "Eine 30-minütige Probestunde – lern Ha kennen und schau, wie es sich anfühlt. Keine Zahlung, keine Karte.")}</p>
              <button onClick={claimTrial} disabled={busy} className="btn-gold w-full py-3 disabled:opacity-50">
                {busy ? "…" : tr(lang, "Claim my free 30-min trial", "Meine kostenlose 30-Min-Probestunde sichern")}
              </button>
              <p className="text-xs text-cream-dim text-center">{tr(lang, "After claiming, pick a time below to book your free lesson.", "Nach dem Sichern wähle unten eine Zeit, um deine Gratis-Stunde zu buchen.")}</p>
            </div>
          )}

          {!active && (
            <div className="card study-card p-6 space-y-4">
              <div className="font-semibold text-lg">{credits.balance > 0 ? tr(lang, "Get more lesson hours", "Weitere Stunden holen") : tr(lang, "Choose your monthly lesson plan", "Wähle deinen monatlichen Stundenplan")}</div>
              <HourStepper value={hours} onChange={setHours} lang={lang} />
              <div className="rounded-xl p-4" style={{ background: "color-mix(in srgb, var(--gold) 10%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 22%, transparent)" }}>
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-bold text-gold-bright">{planLabel(hours)}</span>
                  <span className="text-cream-dim">{tr(lang, "/ month", "/ Monat")}</span>
                </div>
                <div className="text-sm text-cream-dim mt-1">
                  {tr(lang, `${hours} lessons × ${LESSON.durationMin} min · ${money(perHourNow)} per lesson`, `${hours} Stunden × ${LESSON.durationMin} Min · ${money(perHourNow)} pro Stunde`)}
                </div>
              </div>
              <button onClick={subscribe} disabled={busy} className="btn-gold w-full py-3 disabled:opacity-50">
                {busy ? tr(lang, "Redirecting to checkout…", "Weiter zur Zahlung…") : tr(lang, `Subscribe — ${planLabel(hours)}/mo`, `Abonnieren – ${planLabel(hours)}/Mon.`)}
              </button>
              <p className="text-xs text-cream-dim text-center">{tr(lang, `Secure payment via Stripe · ${TAX_NOTE} · cancel anytime · monthly, renews automatically.`, `Sichere Zahlung über Stripe · ${TAX_NOTE} · jederzeit kündbar · monatlich, verlängert sich automatisch.`)}</p>
            </div>
          )}
          </>
          )}
        </>
      )}
    </div>
  );
}

function HourStepper({ value, onChange, lang }: { value: number; onChange: (n: number) => void; lang: Lang }) {
  const dec = () => onChange(Math.max(LESSON.minHours, value - 1));
  const inc = () => onChange(Math.min(LESSON.maxHours, value + 1));
  return (
    <div className="flex items-center gap-4">
      <button onClick={dec} disabled={value <= LESSON.minHours} className="btn-outline w-11 h-11 grid place-items-center text-xl disabled:opacity-40" aria-label={tr(lang, "Fewer hours", "Weniger Stunden")}>−</button>
      <div className="text-center min-w-[7rem]">
        <div className="text-3xl font-bold">{value}</div>
        <div className="text-xs text-cream-dim">{tr(lang, "hours / month", "Stunden / Monat")}</div>
      </div>
      <button onClick={inc} disabled={value >= LESSON.maxHours} className="btn-outline w-11 h-11 grid place-items-center text-xl disabled:opacity-40" aria-label={tr(lang, "More hours", "Mehr Stunden")}>+</button>
    </div>
  );
}
