"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getMyProfile, saveMyName, saveMyAvatar, changeMyPassword, type MyProfile } from "@/lib/profile";
import { uploadFile } from "@/lib/upload";
import { loadProgress } from "@/lib/progress";
import { getLessons } from "@/lib/lessons";
import { getStats, type Stats } from "@/lib/stats";
import { getLearnedSummary } from "@/lib/study";
import { getDecks } from "@/lib/decks";
import { getDeckProgress } from "@/lib/study";
import { getAccess, type AccessTier } from "@/lib/access";
import { LEVELS } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import { SITE } from "@/lib/config";
import { useLang, tr, type Lang } from "@/lib/i18n";

// Rang anhand gelernter Karten – kleine spielerische Stufe im Profilkopf.
const RANKS: [number, string, string][] = [
  [0, "Newcomer", "🌱"],
  [50, "Explorer", "🧭"],
  [200, "Adventurer", "🎒"],
  [500, "Pathfinder", "🗺️"],
  [1000, "Wordsmith", "🔥"],
  [1500, "Master", "👑"],
];
function rankFor(cards: number): { name: string; icon: string; next?: number } {
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) if (cards >= RANKS[i][0]) idx = i;
  return { name: RANKS[idx][1], icon: RANKS[idx][2], next: RANKS[idx + 1]?.[0] };
}

export default function ProfilePage() {
  const router = useRouter();
  const { lang } = useLang();
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [name, setName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [savedName, setSavedName] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Fortschritt & Statistik
  const [lessonsDone, setLessonsDone] = useState(0);
  const [lessonsTotal, setLessonsTotal] = useState(0);
  const [xp, setXp] = useState(0);
  const [learned, setLearned] = useState<{ total: number; byLevel: Record<string, number> }>({ total: 0, byLevel: {} });
  const [stats, setStats] = useState<Stats | null>(null);
  const [tier, setTier] = useState<AccessTier>("none");
  const [levelTotals, setLevelTotals] = useState<Record<string, { total: number; known: number }>>({});

  // Passwort ändern
  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  // Kündigung (§312k BGB)
  const [cancelStage, setCancelStage] = useState<"idle" | "confirm" | "done">("idle");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelMsg, setCancelMsg] = useState<string | null>(null);

  useEffect(() => {
    getMyProfile().then((p) => { setProfile(p); setName(p?.fullName ?? ""); });
    getAccess().then((a) => setTier(a.tier));
    Promise.all([loadProgress(), getLessons(), getStats(), getLearnedSummary(), getDecks(), getDeckProgress()])
      .then(([prog, ls, st, sum, decks, dprog]) => {
        setLessonsDone(prog.completedLessons.length);
        setXp(prog.xp);
        setLessonsTotal(ls.length);
        setStats(st);
        setLearned(sum);
        // Karten je Level aggregieren (für Level-Master-Abzeichen)
        const agg: Record<string, { total: number; known: number }> = {};
        for (const d of decks) {
          const p = dprog[d.id];
          if (!p) continue;
          const cur = agg[d.level] ?? { total: 0, known: 0 };
          agg[d.level] = { total: cur.total + p.total, known: cur.known + p.known };
        }
        setLevelTotals(agg);
      });
  }, []);

  async function onName(e: React.FormEvent) {
    e.preventDefault();
    setSavingName(true); setSavedName(false); setErr(null);
    const { error } = await saveMyName(name.trim());
    setSavingName(false);
    if (error) { setErr(error); return; }
    setSavedName(true);
    setProfile((p) => (p ? { ...p, fullName: name.trim() } : p));
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !profile) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) { setErr(tr(lang, "Please choose a PNG or JPG image.", "Bitte wähle ein PNG- oder JPG-Bild.")); return; }
    setUploading(true); setErr(null);
    const { url, error } = await uploadFile(file, profile.id, "avatars");
    if (fileRef.current) fileRef.current.value = "";
    if (error || !url) { setUploading(false); setErr(error ?? tr(lang, "Upload failed", "Upload fehlgeschlagen")); return; }
    const { error: saveErr } = await saveMyAvatar(url);
    setUploading(false);
    if (saveErr) { setErr(saveErr); return; }
    setProfile((p) => (p ? { ...p, avatarUrl: url } : p));
  }

  async function removePhoto() {
    setErr(null);
    const { error } = await saveMyAvatar("");
    if (error) { setErr(error); return; }
    setProfile((p) => (p ? { ...p, avatarUrl: "" } : p));
  }

  async function onPassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (pw1.length < 8) { setPwMsg(tr(lang, "Password must be at least 8 characters.", "Das Passwort muss mindestens 8 Zeichen lang sein.")); return; }
    if (pw1 !== pw2) { setPwMsg(tr(lang, "The two passwords don't match.", "Die beiden Passwörter stimmen nicht überein.")); return; }
    setPwBusy(true);
    const { error } = await changeMyPassword(pw1);
    setPwBusy(false);
    if (error) { setPwMsg(error); return; }
    setPw1(""); setPw2("");
    setPwMsg(tr(lang, "✓ Password changed.", "✓ Passwort geändert."));
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
  }

  async function cancelSubscription() {
    setCancelBusy(true); setCancelMsg(null);
    try {
      const res = await fetch("/api/cancel-subscription", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setCancelMsg(data.error || tr(lang, `Something went wrong. Please email ${SITE.contactEmail}.`, `Etwas ist schiefgelaufen. Bitte schreib uns an ${SITE.contactEmail}.`)); setCancelBusy(false); return; }
      setCancelMsg(
        data.cancelled === 0
          ? tr(lang, "You have no active auto-renewing subscription to cancel. One-time plans and access codes simply expire on their own.", "Du hast kein aktives, sich automatisch verlängerndes Abo zum Kündigen. Einmal-Pläne und Zugangscodes laufen einfach von selbst aus.")
          : tr(lang, "✓ Done. Your subscription will not renew — you keep full access until the end of the current paid period. We've emailed you a confirmation.", "✓ Erledigt. Dein Abo verlängert sich nicht mehr – du behältst den vollen Zugang bis zum Ende des aktuell bezahlten Zeitraums. Wir haben dir eine Bestätigung per E-Mail geschickt."),
      );
      setCancelStage("done");
    } catch {
      setCancelMsg(tr(lang, `Network error. Please try again or email ${SITE.contactEmail}.`, `Netzwerkfehler. Bitte versuch es erneut oder schreib uns an ${SITE.contactEmail}.`));
    }
    setCancelBusy(false);
  }

  const pct = lessonsTotal ? Math.round((lessonsDone / lessonsTotal) * 100) : 0;
  const rank = rankFor(learned.total);
  const memberSince = profile?.memberSince
    ? new Date(profile.memberSince).toLocaleDateString(undefined, { year: "numeric", month: "long" })
    : "";

  // Abzeichen aus den geladenen Daten ableiten.
  const badges = useMemo(() => {
    const accuracy = stats?.accuracy ?? 0;
    const streak = stats?.streak ?? 0;
    const mature = stats?.mature ?? 0;
    const list: { icon: string; title: string; desc: string; earned: boolean; hint?: string }[] = [
      { icon: "🌱", title: tr(lang, "First steps", "Erste Schritte"), desc: tr(lang, "Finish your first lesson", "Schließe deine erste Lektion ab"), earned: lessonsDone >= 1, hint: `${lessonsDone}/1` },
      { icon: "📘", title: tr(lang, "Getting serious", "Es wird ernst"), desc: tr(lang, "Finish 10 lessons", "Schließe 10 Lektionen ab"), earned: lessonsDone >= 10, hint: `${Math.min(lessonsDone, 10)}/10` },
      { icon: "🎓", title: tr(lang, "Graduate", "Absolvent"), desc: tr(lang, "Finish every lesson", "Schließe alle Lektionen ab"), earned: lessonsTotal > 0 && lessonsDone >= lessonsTotal, hint: `${lessonsDone}/${lessonsTotal || "?"}` },
      { icon: "🌟", title: tr(lang, "Word starter", "Wort-Starter"), desc: tr(lang, "Learn 50 cards", "Lerne 50 Karten"), earned: learned.total >= 50, hint: `${Math.min(learned.total, 50)}/50` },
      { icon: "🧠", title: tr(lang, "Card collector", "Karten-Sammler"), desc: tr(lang, "Learn 250 cards", "Lerne 250 Karten"), earned: learned.total >= 250, hint: `${Math.min(learned.total, 250)}/250` },
      { icon: "💎", title: tr(lang, "Vocabulary master", "Vokabel-Meister"), desc: tr(lang, "Learn 1000 cards", "Lerne 1000 Karten"), earned: learned.total >= 1000, hint: `${Math.min(learned.total, 1000)}/1000` },
      { icon: "🔥", title: tr(lang, "On a roll", "Im Lauf"), desc: tr(lang, "Reach a 7-day streak", "Erreiche eine 7-Tage-Serie"), earned: streak >= 7, hint: `${Math.min(streak, 7)}/7 ${tr(lang, "days", "Tage")}` },
      { icon: "⚡", title: tr(lang, "Unstoppable", "Unaufhaltsam"), desc: tr(lang, "Reach a 30-day streak", "Erreiche eine 30-Tage-Serie"), earned: streak >= 30, hint: `${Math.min(streak, 30)}/30 ${tr(lang, "days", "Tage")}` },
      { icon: "🎯", title: tr(lang, "Sharp shooter", "Scharfschütze"), desc: tr(lang, "90%+ accuracy", "90 %+ Trefferquote"), earned: accuracy >= 90 && (stats?.totalReviews ?? 0) >= 50, hint: `${accuracy}%` },
      { icon: "🏛️", title: tr(lang, "Well anchored", "Fest verankert"), desc: tr(lang, "100 cards well memorised", "100 Karten gut eingeprägt"), earned: mature >= 100, hint: `${Math.min(mature, 100)}/100` },
    ];
    // Level-Master-Abzeichen (alle Karten eines Levels gelernt).
    for (const lv of LEVELS) {
      const t = levelTotals[lv];
      if (!t || t.total === 0) continue;
      list.push({ icon: "👑", title: tr(lang, `${lv} master`, `${lv} Meister`), desc: tr(lang, `Learn every ${lv} card`, `Lerne jede ${lv}-Karte`), earned: t.known >= t.total, hint: `${t.known}/${t.total}` });
    }
    return list;
  }, [lessonsDone, lessonsTotal, learned.total, stats, levelTotals, lang]);

  const earnedCount = badges.filter((b) => b.earned).length;

  if (!profile) return <p className="text-sm text-cream-dim">{tr(lang, "Loading your profile…", "Lädt dein Profil…")}</p>;

  return (
    <div className="max-w-4xl space-y-8">
      <h1 className="text-2xl font-bold">{tr(lang, "Your profile", "Dein Profil")}</h1>

      {err && <p className="text-sm text-red-700 bg-red-accent/15 rounded-lg p-3">{err}</p>}

      {/* ---------- Kopf: Bild + Name + Rang + Mitgliedschaft ---------- */}
      <div className="card p-6 md:p-7 flex flex-col sm:flex-row items-center gap-6 relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none opacity-60" style={{ background: "radial-gradient(120% 90% at 100% 0%, color-mix(in srgb, var(--gold) 16%, transparent), transparent 60%)" }} />
        <div className="shrink-0 text-center relative">
          <div className="w-32 h-32 rounded-full p-[3px]" style={{ background: "linear-gradient(150deg, var(--gold-bright), var(--bordeaux))" }}>
            <div className="w-full h-full rounded-full overflow-hidden bg-surface grid place-items-center">
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <span className="text-5xl">{rank.icon}</span>
              )}
            </div>
          </div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg" onChange={onFile} className="hidden" />
          <div className="mt-3 flex flex-col gap-1">
            <button onClick={() => fileRef.current?.click()} disabled={uploading} className="btn-outline px-3 py-1.5 text-sm disabled:opacity-50">
              {uploading ? tr(lang, "Uploading…", "Lädt hoch…") : profile.avatarUrl ? tr(lang, "Change photo", "Foto ändern") : tr(lang, "Upload photo", "Foto hochladen")}
            </button>
            {profile.avatarUrl && (
              <button onClick={removePhoto} className="text-xs text-red-700 hover:text-red-700">{tr(lang, "Remove photo", "Foto entfernen")}</button>
            )}
          </div>
        </div>

        <div className="flex-1 w-full relative">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold" style={{ background: "color-mix(in srgb, var(--gold) 22%, var(--surface))", border: "1px solid color-mix(in srgb, var(--gold) 45%, transparent)", color: "var(--bordeaux)" }}>
              <span>{rank.icon}</span> {rank.name}
            </span>
            {tier === "full" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium" style={{ background: "color-mix(in srgb, var(--green-accent) 16%, transparent)", color: "var(--green-accent)" }}>✓ {tr(lang, "Full access", "Vollzugang")}</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium" style={{ background: "color-mix(in srgb, var(--red-accent) 15%, transparent)", color: "var(--red-accent)" }}>{tr(lang, "No active access", "Kein aktiver Zugang")}</span>
            )}
            {memberSince && <span className="text-xs text-cream-dim">{tr(lang, `Member since ${memberSince}`, `Mitglied seit ${memberSince}`)}</span>}
          </div>

          <form onSubmit={onName} className="space-y-3">
            <div>
              <label className="block text-sm mb-1 text-cream-dim">{tr(lang, "Name", "Name")}</label>
              <input value={name} onChange={(e) => { setName(e.target.value); setSavedName(false); }} className="w-full rounded-lg bg-bordeaux-deep/60 border border-gold/25 px-3 py-2 outline-none focus:border-gold" placeholder={tr(lang, "Your name", "Dein Name")} />
            </div>
            <div>
              <label className="block text-sm mb-1 text-cream-dim">{tr(lang, "Email", "E-Mail")}</label>
              <div className="text-sm text-cream-dim px-3 py-2 rounded-lg bg-bordeaux-deep/40 border border-gold/15">{profile.email}</div>
            </div>
            <button type="submit" disabled={savingName} className="btn-gold px-5 py-2 text-sm disabled:opacity-50">
              {savingName ? tr(lang, "Saving…", "Speichert…") : savedName ? tr(lang, "Saved ✓", "Gespeichert ✓") : tr(lang, "Save name", "Name speichern")}
            </button>
          </form>
        </div>
      </div>

      {/* ---------- Statistik-Kacheln ---------- */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat value={`${lessonsDone}/${lessonsTotal}`} label={tr(lang, "Lessons done", "Lektionen geschafft")} />
        <Stat value={learned.total} label={tr(lang, "Cards learned", "Karten gelernt")} />
        <Stat value={xp} label={tr(lang, "XP earned", "XP gesammelt")} />
        <Stat value={stats?.streak ?? 0} label={tr(lang, "Day streak 🔥", "Tage-Serie 🔥")} />
        <Stat value={`${stats?.accuracy ?? 0}%`} label={tr(lang, "Accuracy", "Trefferquote")} />
        <Stat value={stats?.mature ?? 0} label={tr(lang, "Well memorised", "Gut eingeprägt")} />
        <Stat value={stats?.learning ?? 0} label={tr(lang, "Still learning", "Noch am Lernen")} />
        <Stat value={stats?.totalReviews ?? 0} label={tr(lang, "Total reviews", "Wiederholungen gesamt")} />
      </div>

      {/* ---------- Abzeichen ---------- */}
      <section>
        <div className="flex items-end justify-between mb-3">
          <h2 className="text-lg font-semibold">{tr(lang, "Achievements", "Erfolge")}</h2>
          <span className="text-sm text-cream-dim">{earnedCount}/{badges.length} {tr(lang, "unlocked", "freigeschaltet")}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {badges.map((b) => (
            <div key={b.title} className={`card p-4 flex items-center gap-3 ${b.earned ? "" : "opacity-70"}`} title={b.desc}>
              <div className="w-12 h-12 shrink-0 grid place-items-center rounded-full text-2xl"
                style={b.earned
                  ? { background: "radial-gradient(circle at 50% 30%, var(--gold-bright), var(--gold) 75%)", boxShadow: "0 6px 16px -8px color-mix(in srgb, var(--gold) 70%, transparent)" }
                  : { background: "color-mix(in srgb, var(--cream) 10%, transparent)", filter: "grayscale(0.9)", opacity: 0.7 }}>
                {b.earned ? b.icon : "🔒"}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold leading-tight">{b.title}</div>
                <div className="text-xs text-cream-dim leading-tight">{b.earned ? b.desc : b.hint ?? b.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Detaillierte Statistik ---------- */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">{tr(lang, "Your progress in detail", "Dein Fortschritt im Detail")}</h2>

        {/* 30-Tage-Aktivität */}
        <div className="card p-5">
          <div className="flex justify-between text-sm mb-3">
            <span className="text-cream-dim">{tr(lang, "Activity — last 30 days", "Aktivität – letzte 30 Tage")}</span>
            <span className="text-gold-bright">{stats?.reviewsByDay.reduce((s, d) => s + d.count, 0) ?? 0} {tr(lang, "reviews", "Wiederholungen")}</span>
          </div>
          <ActivityChart data={stats?.reviewsByDay ?? []} lang={lang} />
        </div>

        {/* Lektions-Fortschritt */}
        <div className="card p-5">
          <div className="flex justify-between text-sm mb-2">
            <span className="text-cream-dim">{tr(lang, "Lesson progress", "Lektions-Fortschritt")}</span>
            <span className="text-gold-bright">{pct}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-bordeaux-deep/70 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-gold to-gold-bright transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {/* Karten je Level */}
        {Object.keys(levelTotals).length > 0 && (
          <div className="card p-5">
            <div className="text-sm font-medium mb-3">{tr(lang, "Cards learned by level", "Gelernte Karten nach Level")}</div>
            <div className="space-y-2.5">
              {LEVELS.filter((l) => (levelTotals[l]?.total ?? 0) > 0).map((l) => {
                const t = levelTotals[l];
                const p = t.total ? Math.round((t.known / t.total) * 100) : 0;
                return (
                  <div key={l}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-gold-bright font-semibold">{l}</span>
                      <span className="text-cream-dim">{t.known}/{t.total} {tr(lang, "cards", "Karten")}</span>
                    </div>
                    <div className="h-2 rounded-full bg-bordeaux-deep/70 overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-gold to-gold-bright" style={{ width: `${p}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* ---------- Konto & Mitgliedschaft ---------- */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">{tr(lang, "Account & membership", "Konto & Mitgliedschaft")}</h2>

        <div className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">{tr(lang, "Access", "Zugang")}</div>
              <div className="text-sm text-cream-dim">
                {tier === "full" ? tr(lang, "You have full access to all lessons, flashcards and stories.", "Du hast vollen Zugang zu allen Lektionen, Karten und Geschichten.") : tr(lang, "You don't have full access yet.", "Du hast noch keinen vollen Zugang.")}
              </div>
            </div>
            {tier === "full" ? (
              <span className="rounded-full px-3 py-1 text-sm font-medium shrink-0" style={{ background: "color-mix(in srgb, var(--green-accent) 16%, transparent)", color: "var(--green-accent)" }}>✓ {tr(lang, "Active", "Aktiv")}</span>
            ) : (
              <Link href="/redeem" className="btn-gold px-4 py-2 text-sm shrink-0">{tr(lang, "Redeem a code", "Code einlösen")}</Link>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/redeem" className="btn-outline px-3 py-1.5 text-sm">{tr(lang, "Have a code?", "Du hast einen Code?")}</Link>
          </div>
        </div>

        {/* Passwort ändern */}
        <div className="card p-5">
          <div className="text-sm font-medium mb-3">{tr(lang, "Change password", "Passwort ändern")}</div>
          <form onSubmit={onPassword} className="grid sm:grid-cols-2 gap-3 max-w-xl">
            <input type="password" value={pw1} onChange={(e) => setPw1(e.target.value)} placeholder={tr(lang, "New password", "Neues Passwort")} autoComplete="new-password" className="rounded-lg bg-bordeaux-deep/60 border border-gold/25 px-3 py-2 outline-none focus:border-gold text-sm" />
            <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder={tr(lang, "Repeat new password", "Neues Passwort wiederholen")} autoComplete="new-password" className="rounded-lg bg-bordeaux-deep/60 border border-gold/25 px-3 py-2 outline-none focus:border-gold text-sm" />
            <div className="sm:col-span-2 flex items-center gap-3">
              <button type="submit" disabled={pwBusy} className="btn-gold px-5 py-2 text-sm disabled:opacity-50">{pwBusy ? tr(lang, "Saving…", "Speichert…") : tr(lang, "Update password", "Passwort aktualisieren")}</button>
              {pwMsg && <span className={`text-sm ${pwMsg.startsWith("✓") ? "text-green-700" : "text-red-700"}`}>{pwMsg}</span>}
            </div>
          </form>
        </div>

        <div>
          <button onClick={signOut} className="btn-outline px-4 py-2 text-sm">{tr(lang, "← Sign out", "← Abmelden")}</button>
        </div>

        {/* Kündigung (§312k BGB) — bewusst dezent ganz unten */}
        <div className="pt-4 mt-2 border-t border-gold/10">
          {cancelStage === "idle" && (
            <button
              onClick={() => { setCancelStage("confirm"); setCancelMsg(null); }}
              className="text-xs text-cream-dim/70 hover:text-cream-dim underline underline-offset-2"
            >
              {tr(lang, "Cancel contracts here", "Verträge hier kündigen")}
            </button>
          )}
          {cancelStage === "confirm" && (
            <div className="card p-4 max-w-md">
              <div className="text-sm font-medium mb-1">{tr(lang, "Cancel your subscription", "Dein Abo kündigen")}</div>
              <p className="text-xs text-cream-dim mb-3">
                {tr(lang,
                  "This cancels your auto-renewing subscription at the end of the current paid period. You keep full access until then; the current period is not refunded.",
                  "Dies kündigt dein sich automatisch verlängerndes Abo zum Ende des aktuell bezahlten Zeitraums. Bis dahin behältst du den vollen Zugang; der laufende Zeitraum wird nicht erstattet.")}
              </p>
              <div className="flex items-center gap-3">
                <button onClick={cancelSubscription} disabled={cancelBusy} className="btn-outline px-4 py-1.5 text-sm disabled:opacity-50">
                  {cancelBusy ? tr(lang, "Cancelling…", "Kündige…") : tr(lang, "Cancel now", "Jetzt kündigen")}
                </button>
                <button onClick={() => setCancelStage("idle")} className="text-xs text-cream-dim hover:text-cream">{tr(lang, "Keep subscription", "Abo behalten")}</button>
              </div>
              {cancelMsg && <p className="text-xs mt-3 text-red-700">{cancelMsg}</p>}
            </div>
          )}
          {cancelStage === "done" && cancelMsg && (
            <p className="text-xs text-cream-dim max-w-md">{cancelMsg}</p>
          )}
        </div>
      </section>
    </div>
  );
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="card p-4 text-center">
      <div className="text-2xl font-bold text-gold-bright">{value}</div>
      <div className="text-xs text-cream-dim mt-1">{label}</div>
    </div>
  );
}

// Kleines Balkendiagramm der letzten 30 Tage.
function ActivityChart({ data, lang }: { data: { date: string; count: number }[]; lang: Lang }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  if (data.length === 0) return <p className="text-sm text-cream-dim">{tr(lang, "No activity yet — start learning to see your history here.", "Noch keine Aktivität – fang an zu lernen, dann erscheint hier dein Verlauf.")}</p>;
  return (
    <div className="flex items-end gap-1 h-24">
      {data.map((d) => {
        const h = d.count > 0 ? Math.max(8, Math.round((d.count / max) * 100)) : 3;
        const day = new Date(d.date).toLocaleDateString(undefined, { day: "numeric", month: "short" });
        return (
          <div key={d.date} className="flex-1 rounded-t transition-all" title={`${day}: ${d.count} ${tr(lang, "reviews", "Wiederholungen")}`}
            style={{ height: `${h}%`, background: d.count > 0 ? "linear-gradient(180deg, var(--gold-bright), var(--gold))" : "color-mix(in srgb, var(--cream) 12%, transparent)" }} />
        );
      })}
    </div>
  );
}
