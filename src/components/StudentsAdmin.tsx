"use client";

import { useCallback, useEffect, useState } from "react";
import { getStudents, getStudentLessonIds, getStudentCardsByLevel, getIpMatches, type StudentOverview, type CardsByLevel, type IpMatch } from "@/lib/teacher";
import { getLessons } from "@/lib/lessons";
import { taktCode } from "@/lib/taktCode";
import type { Lesson } from "@/lib/data";
import { getBannerForTarget, saveBanner, clearBanner, type BannerTone } from "@/lib/banners";
import { getConversation, sendTeacherMessage, closeConversation, markConversationRead, getStudentsWithUnread, type Message } from "@/lib/conversations";

function timeAgo(iso: string | null): string {
  if (!iso) return "never";
  const diff = Date.now() - new Date(iso).getTime();
  const d = Math.floor(diff / 86_400_000);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 30) return `${d} days ago`;
  return new Date(iso).toLocaleDateString();
}

function fmtDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString() : "—";
}

// Zugangsstatus ableiten. Ein aktives (Test-)Abo hat IMMER Vorrang vor den
// Trial-Feldern aus dem Profil — sonst zeigt der Tab "Trial expired", obwohl der
// Schueler laengst zahlt (das Abo steht in paid_subscriptions, nicht im Profil).
function access(s: StudentOverview): { text: string; color: string } {
  const st = s.subStatus;
  if (st === "active" || st === "trialing") {
    const base = st === "trialing" ? "Subscribed (trial)" : "Subscribed";
    if (s.subCancelAtPeriodEnd && s.subRenewsAt) return { text: `${base} · ends ${fmtDate(s.subRenewsAt)}`, color: "var(--gold-bright)" };
    if (s.subRenewsAt) return { text: `${base} · renews ${fmtDate(s.subRenewsAt)}`, color: "var(--green-accent)" };
    return { text: base, color: "var(--green-accent)" };
  }
  if (st === "past_due") return { text: "Subscription past due", color: "var(--gold-bright)" };
  if (st === "canceled") return { text: "Subscription canceled", color: "var(--cream-dim)" };

  // Kein Abo -> Trial-/Code-Logik wie bisher.
  const exp = s.accessExpiresAt ? new Date(s.accessExpiresAt).getTime() : null;
  if (exp !== null) {
    const days = Math.ceil((exp - Date.now()) / 86_400_000);
    if (exp <= Date.now()) return { text: "Trial expired", color: "var(--red-accent)" };
    return { text: `Trial · ${days}d left`, color: days <= 2 ? "var(--gold-bright)" : "var(--green-accent)" };
  }
  if (s.accessScope === "full") return { text: "Full access", color: "var(--green-accent)" };
  return { text: s.accessScope || "no access", color: "var(--cream-dim)" };
}

// Zaehlt ein Schueler als zahlender Abonnent?
function isSubscribed(s: StudentOverview): boolean {
  return s.subStatus === "active" || s.subStatus === "trialing";
}

// Kurzform der Herkunft (für die Detail-Ansicht).
function sourceLine(s: StudentOverview): string {
  const parts: string[] = [];
  if (s.signupGclid) parts.push("Google Ad");
  if (s.signupSource) parts.push(`source: ${s.signupSource}`);
  if (s.signupCampaign) parts.push(`campaign: ${s.signupCampaign}`);
  if (s.signupRef) parts.push(`ref: ${s.signupRef}`);
  if (parts.length === 0 && s.signupReferrer) parts.push(`from: ${s.signupReferrer}`);
  return parts.length ? parts.join(" · ") : "direct / unknown";
}

export default function StudentsAdmin() {
  const [students, setStudents] = useState<StudentOverview[] | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showGlobal, setShowGlobal] = useState(false);
  const [unread, setUnread] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showIp, setShowIp] = useState(false);
  const [ipMatches, setIpMatches] = useState<IpMatch[] | null>(null);
  const [subsOnly, setSubsOnly] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  // Holt Abo-Status + Verlaengerungsdatum frisch aus Stripe (befuellt Bestandsabos).
  async function syncSubs() {
    if (syncing) return;
    setSyncing(true); setSyncMsg(null);
    try {
      const res = await fetch("/api/admin/sync-subscriptions", { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setSyncMsg(j.error || "Sync failed"); }
      else { setSyncMsg(`Updated ${j.updated ?? 0} subscription${j.updated === 1 ? "" : "s"}`); getStudents().then(setStudents); }
    } catch { setSyncMsg("Sync failed"); }
    setSyncing(false);
  }

  const [gsync, setGsync] = useState(false);
  // Holt fehlende Google-Termine fuer alle kuenftigen gebuchten Stunden nach.
  async function syncLessons() {
    if (gsync) return;
    setGsync(true); setSyncMsg(null);
    try {
      const res = await fetch("/api/google/sync-bookings", { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setSyncMsg(j.error || "Google sync failed");
      else if (j.connected === false) setSyncMsg("Google Calendar isn’t connected — connect it on the 1-on-1 lessons page first, then click again.");
      else setSyncMsg(`Added ${j.created ?? 0} lesson${j.created === 1 ? "" : "s"} to your Google Calendar${j.created === 0 ? " (all already synced)" : ""}.`);
    } catch { setSyncMsg("Google sync failed"); }
    setGsync(false);
  }

  // Duplikat-Pruefung (geteilte IPs) beim ersten Aufklappen laden.
  function toggleIp() {
    setShowIp((v) => {
      const nv = !v;
      if (nv && ipMatches === null) getIpMatches().then(setIpMatches).catch(() => setIpMatches([]));
      return nv;
    });
  }

  // E-Mail in die Zwischenablage; kurz "copied" anzeigen.
  function copyEmail(email: string, id: string) {
    navigator.clipboard?.writeText(email).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1200);
    }).catch(() => { /* Clipboard nicht verfuegbar */ });
  }

  const refreshUnread = useCallback(() => { getStudentsWithUnread().then(setUnread).catch(() => {}); }, []);

  useEffect(() => {
    getStudents().then(setStudents);
    getLessons().then(setLessons);
    refreshUnread();
  }, [refreshUnread]);

  if (students === null) return <p className="text-sm text-cream-dim">Loading students…</p>;
  if (students.length === 0) {
    return (
      <p className="text-sm text-cream-dim">
        No students yet — or the teacher functions aren’t installed. Run <code>supabase/students-tracking-banners.sql</code> once.
      </p>
    );
  }

  const totalLessons = lessons.length;
  const consented = students.filter((s) => s.marketingConsent).length;
  const subbed = students.filter(isSubscribed).length;
  const trialing = students.filter((s) => !isSubscribed(s) && s.accessExpiresAt && new Date(s.accessExpiresAt).getTime() > Date.now()).length;
  const shown = subsOnly ? students.filter(isSubscribed) : students;

  return (
    <div className="space-y-3">
      {/* Kopf: Zusammenfassung + globales Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-cream-dim">
          {students.length} student{students.length === 1 ? "" : "s"} ·{" "}
          <span className="text-green-accent font-semibold">{subbed}</span> subscribed 💳 ·{" "}
          <span className="text-cream">{trialing}</span> in trial ·{" "}
          <span className="text-cream">{consented}</span> allow marketing 📣
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setSubsOnly((v) => !v)} className={`px-3 py-1.5 text-sm ${subsOnly ? "btn-gold" : "btn-outline"}`}>
            💳 Subscribers only
          </button>
          <button onClick={syncSubs} disabled={syncing} className="btn-outline px-3 py-1.5 text-sm disabled:opacity-50" title="Fetch subscription status & renewal dates from Stripe">
            {syncing ? "Syncing…" : "🔄 Sync subscriptions"}
          </button>
          <button onClick={syncLessons} disabled={gsync} className="btn-outline px-3 py-1.5 text-sm disabled:opacity-50" title="Add any booked lessons that are missing from your Google Calendar">
            {gsync ? "Syncing…" : "🗓️ Sync lessons → Google"}
          </button>
          <button onClick={toggleIp} className="btn-outline px-3 py-1.5 text-sm">🕵️ Duplicate check</button>
          <button onClick={() => setShowGlobal((v) => !v)} className="btn-outline px-3 py-1.5 text-sm">
            📣 Banner for everyone
          </button>
        </div>
      </div>
      {syncMsg && <p className="text-xs text-cream-dim">{syncMsg}</p>}

      {showGlobal && (
        <div className="card p-4">
          <BannerEditor targetUserId={null} title="Website banner shown to ALL students after login" />
        </div>
      )}

      {showIp && (
        <div className="card p-4 space-y-3">
          <div>
            <h3 className="font-bold text-sm">Possible duplicate accounts (shared IP)</h3>
            <p className="text-xs text-cream-dim mt-0.5">
              Accounts seen from the same IP (sign-up or login). ⚠️ Only a hint — households, Wi-Fi and mobile
              networks share one IP, and a single person often has several. Your own test logins appear here too.
            </p>
          </div>
          {ipMatches === null ? (
            <p className="text-sm text-cream-dim">Checking…</p>
          ) : ipMatches.length === 0 ? (
            <p className="text-sm text-cream-dim">
              No shared IPs found. (If this stays empty, run <code>supabase/ip-abuse-check.sql</code> once.)
            </p>
          ) : (
            <div className="space-y-2">
              {ipMatches.map((m) => (
                <div key={m.ip} className="rounded-lg p-3" style={{ background: "var(--bordeaux-deep)" }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-cream">{m.ip}</span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded-full font-semibold"
                      style={{ background: "color-mix(in srgb, var(--gold-bright) 25%, transparent)", color: "var(--gold-bright)" }}>
                      {m.accountCount} accounts
                    </span>
                  </div>
                  <div className="text-xs text-cream-dim mt-1 break-words">{m.emails.join("  ·  ")}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subsOnly && shown.length === 0 && (
        <p className="text-sm text-cream-dim">No active subscribers yet. Tip: click “🔄 Sync subscriptions” to pull the latest from Stripe.</p>
      )}

      {shown.map((s) => {
        const open = openId === s.studentId;
        const a = access(s);
        return (
          <div key={s.studentId} className="card p-0 overflow-hidden">
            <button
              onClick={() => setOpenId(open ? null : s.studentId)}
              className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-gold/5"
            >
              <div className="min-w-0">
                <div className="font-medium truncate">{s.fullName || s.email || "Student"}</div>
                {s.email && (
                  <div className="text-xs text-cream-dim flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{s.email}</span>
                    <span
                      role="button"
                      tabIndex={0}
                      title="Copy email address"
                      onClick={(e) => { e.stopPropagation(); copyEmail(s.email!, s.studentId); }}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.stopPropagation(); e.preventDefault(); copyEmail(s.email!, s.studentId); } }}
                      className="shrink-0 cursor-pointer rounded px-1 hover:text-cream"
                      style={{ color: copiedId === s.studentId ? "var(--green-accent)" : undefined }}
                    >
                      {copiedId === s.studentId ? "✓ copied" : "⧉ copy"}
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <span
                    className="text-[11px] px-1.5 py-0.5 rounded-full font-semibold"
                    style={s.marketingConsent
                      ? { background: "color-mix(in srgb, var(--green-accent) 20%, transparent)", color: "var(--green-accent)" }
                      : { background: "color-mix(in srgb, var(--cream-dim) 15%, transparent)", color: "var(--cream-dim)" }}
                  >
                    {s.marketingConsent ? "📣 Ads OK" : "🔕 No ads"}
                  </span>
                  <span className="text-[11px] px-1.5 py-0.5 rounded-full" style={{ background: "color-mix(in srgb, var(--gold) 12%, transparent)", color: a.color }}>
                    {a.text}
                  </span>
                  {(s.lessonCredits > 0 || s.lessonsBooked > 0) && (
                    <span className="text-[11px] px-1.5 py-0.5 rounded-full font-semibold" style={{ background: "color-mix(in srgb, var(--gold-bright) 18%, transparent)", color: "var(--gold-bright)" }}>
                      🎟️ {s.lessonCredits}h{s.lessonsUpcoming > 0 ? ` · next ${fmtDate(s.nextLessonAt)}` : ""}
                    </span>
                  )}
                  {unread.has(s.studentId) && (
                    <span className="text-[11px] px-1.5 py-0.5 rounded-full font-semibold" style={{ background: "color-mix(in srgb, var(--gold-bright) 25%, transparent)", color: "var(--gold-bright)" }}>
                      💬 new reply
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-4 text-sm shrink-0">
                <div className="text-center">
                  <div className="text-gold-bright font-semibold">🎬 {s.lessonsCompleted}{totalLessons ? `/${totalLessons}` : ""}</div>
                  <div className="text-[11px] text-cream-dim">lessons</div>
                </div>
                <div className="text-center">
                  <div className="text-gold-bright font-semibold">🗂️ {s.cardsLearned}</div>
                  <div className="text-[11px] text-cream-dim">cards</div>
                </div>
                <div className="text-center hidden sm:block">
                  <div className="text-cream">{timeAgo(s.lastActive)}</div>
                  <div className="text-[11px] text-cream-dim">last active</div>
                </div>
                <span className="text-cream-dim">{open ? "▲" : "▼"}</span>
              </div>
            </button>

            {open && (
              <StudentDetail
                student={s}
                lessons={lessons}
                onConversationRead={refreshUnread}
                onDeleted={(id) => {
                  setStudents((prev) => (prev ? prev.filter((x) => x.studentId !== id) : prev));
                  setOpenId(null);
                  setSyncMsg("Account deleted.");
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function StudentDetail({ student, lessons, onConversationRead, onDeleted }: { student: StudentOverview; lessons: Lesson[]; onConversationRead: () => void; onDeleted: (studentId: string) => void }) {
  const [lessonIds, setLessonIds] = useState<string[] | null>(null);
  const [cards, setCards] = useState<CardsByLevel[] | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);

  useEffect(() => {
    getStudentLessonIds(student.studentId).then(setLessonIds);
    getStudentCardsByLevel(student.studentId).then(setCards);
  }, [student.studentId]);

  const doneSet = new Set(lessonIds ?? []);
  const a = access(student);
  const code = taktCode(student.studentId);
  function copyCode() {
    navigator.clipboard?.writeText(code).then(() => { setCodeCopied(true); setTimeout(() => setCodeCopied(false), 1200); }).catch(() => { /* ignore */ });
  }

  return (
    <div className="border-t border-gold/15 p-4 space-y-5 bg-bordeaux-deep/30">
      {/* Profil & Herkunft */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
        <Fact label="Marketing" value={student.marketingConsent ? "✅ Allowed" : "🔕 Not allowed"} />
        <Fact label="Access" value={a.text} color={a.color} />
        <Fact label="Joined" value={fmtDate(student.joined)} />
        <Fact label="Reviews (total)" value={String(student.totalReviews)} />
        <div className="sm:col-span-2 lg:col-span-4">
          <div className="text-[11px] uppercase tracking-wide text-cream-dim">Where they came from</div>
          <div className="text-cream mt-0.5">{sourceLine(student)}</div>
          {student.signupReferrer && <div className="text-xs text-cream-dim mt-0.5 truncate">referrer: {student.signupReferrer}</div>}
        </div>
      </div>

      {/* 1-zu-1 Stunden: Guthaben + Buchungen */}
      <div className="grid sm:grid-cols-3 gap-3 text-sm">
        <Fact label="🎟️ Lesson credits" value={`${student.lessonCredits} h`} color={student.lessonCredits > 0 ? "var(--green-accent)" : undefined} />
        <Fact label="🗓️ Upcoming lessons" value={student.lessonsUpcoming > 0 ? `${student.lessonsUpcoming} · next ${fmtDate(student.nextLessonAt)}` : "none"} />
        <Fact label="✅ Booked (total)" value={String(student.lessonsBooked)} />
      </div>

      {/* Takt-Code: anonymer Kalender-Titel; in Takt beim Schueler als calendar_match eintragen */}
      <div className="rounded-lg p-3 text-sm flex flex-wrap items-center gap-2" style={{ background: "var(--bordeaux-deep)" }}>
        <span className="text-[11px] uppercase tracking-wide text-cream-dim">Takt-Code</span>
        <code className="font-mono text-gold-bright">{code}</code>
        <span
          role="button"
          tabIndex={0}
          onClick={copyCode}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); copyCode(); } }}
          className="cursor-pointer rounded px-1 text-cream-dim hover:text-cream"
          style={{ color: codeCopied ? "var(--green-accent)" : undefined }}
        >
          {codeCopied ? "✓ copied" : "⧉ copy"}
        </span>
        <span className="text-[11px] text-cream-dim">→ in Takt bei diesem Schüler als „calendar match“ eintragen; der Kalender zeigt „Unterricht · {code}“ (Preply sieht nur den Code).</span>
      </div>

      {/* Konversation mit genau diesem Schüler */}
      <div className="card p-4">
        <ConversationPanel studentId={student.studentId} name={student.fullName || student.email} onRead={onConversationRead} />
      </div>

      {/* Fortschritt */}
      <div className="grid sm:grid-cols-2 gap-6">
        <div>
          <div className="text-sm font-semibold mb-2">🎬 Video lessons</div>
          {lessonIds === null ? (
            <p className="text-xs text-cream-dim">Loading…</p>
          ) : lessons.length === 0 ? (
            <p className="text-xs text-cream-dim">No lessons yet.</p>
          ) : (
            <ul className="space-y-1">
              {lessons.map((l) => {
                const done = doneSet.has(l.id);
                return (
                  <li key={l.id} className="flex items-center gap-2 text-sm">
                    <span>{done ? "✅" : "⬜"}</span>
                    <span className={done ? "text-cream" : "text-cream-dim"}>
                      <span className="text-xs text-gold-bright">{l.level}</span> · {l.title}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div>
          <div className="text-sm font-semibold mb-2">🗂️ Flashcards by level</div>
          {cards === null ? (
            <p className="text-xs text-cream-dim">Loading…</p>
          ) : cards.length === 0 ? (
            <p className="text-xs text-cream-dim">No flashcards studied yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {cards.map((c) => (
                <li key={c.level} className="text-sm">
                  <div className="flex justify-between">
                    <span className="text-gold-bright">{c.level}</span>
                    <span className="text-cream-dim">{c.learned} learned · {c.seen} seen</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-bordeaux-deep/70 mt-1">
                    <div className="h-1.5 rounded-full bg-gold-bright" style={{ width: `${c.seen ? (c.learned / c.seen) * 100 : 0}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Gefahrenzone: Konto endgültig löschen (nur Lehrer, serverseitig abgesichert) */}
      <DangerZone student={student} onDeleted={onDeleted} />
    </div>
  );
}

// Konto endgültig löschen. Tippe-die-E-Mail-Bestätigung; bei aktivem Abo gesperrt
// (Löschen stoppt die Stripe-Abrechnung nicht). Der Server prüft alles noch einmal.
function DangerZone({ student, onDeleted }: { student: StudentOverview; onDeleted: (studentId: string) => void }) {
  const [armed, setArmed] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const subscribed = isSubscribed(student);
  const email = (student.email || "").trim();
  const canDelete = email.length > 0 && confirmText.trim().toLowerCase() === email.toLowerCase();

  async function doDelete() {
    if (!canDelete || busy) return;
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/admin/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: student.studentId, confirmEmail: confirmText.trim() }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error || "Delete failed."); setBusy(false); return; }
      onDeleted(student.studentId);
    } catch {
      setErr("Delete failed — network error.");
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg p-3 space-y-2" style={{ background: "var(--bordeaux-deep)" }}>
      <span className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--red-accent)" }}>Danger zone</span>

      {subscribed ? (
        <p className="text-xs" style={{ color: "var(--gold-bright)" }}>
          This student has an active subscription. Deleting the account does <strong>not</strong> stop Stripe billing —
          cancel the subscription first, then you can delete.
        </p>
      ) : !armed ? (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-cream-dim">Permanently delete this account and all its data. This cannot be undone.</p>
          <button
            onClick={() => { setArmed(true); setErr(null); }}
            className="btn-outline px-3 py-1.5 text-sm shrink-0"
            style={{ color: "var(--red-accent)", borderColor: "var(--red-accent)" }}
          >
            🗑️ Delete account
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-cream-dim">
            This deletes the account, progress, bookings and messages — permanently. To confirm, type the email{" "}
            <span className="text-cream font-mono break-all">{email}</span> below.
          </p>
          <input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="Type the email to confirm"
            autoComplete="off"
            className="w-full rounded-lg bg-bordeaux-deep/60 border border-gold/25 px-3 py-2 text-sm outline-none focus:border-gold"
          />
          {err && <p className="text-xs" style={{ color: "var(--red-accent)" }}>{err}</p>}
          <div className="flex items-center gap-2">
            <button
              onClick={doDelete}
              disabled={!canDelete || busy}
              className="px-4 py-2 text-sm rounded-lg font-semibold disabled:opacity-40"
              style={{ background: "var(--red-accent)", color: "var(--cream)" }}
            >
              {busy ? "Deleting…" : "Delete permanently"}
            </button>
            <button onClick={() => { setArmed(false); setConfirmText(""); setErr(null); }} disabled={busy} className="btn-outline px-3 py-2 text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Fact({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-cream-dim">{label}</div>
      <div className="mt-0.5 font-medium" style={color ? { color } : undefined}>{value}</div>
    </div>
  );
}

function ConversationPanel({ studentId, name, onRead }: { studentId: string; name: string; onRead: () => void }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [convId, setConvId] = useState<string | null>(null);
  const [status, setStatus] = useState<"open" | "closed" | null>(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { conversation, messages: msgs } = await getConversation(studentId);
    setConvId(conversation?.id ?? null);
    setStatus(conversation?.status ?? null);
    setMessages(msgs);
    setLoading(false);
    if (conversation && msgs.some((m) => m.sender === "student" && !m.readByTeacher)) {
      await markConversationRead(conversation.id);
      onRead();
    }
  }, [studentId, onRead]);

  useEffect(() => { load(); }, [load]);

  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    const { error } = await sendTeacherMessage(studentId, body);
    setBusy(false);
    if (error) return;
    setText("");
    load();
  }
  async function close() {
    if (!convId || busy) return;
    setBusy(true);
    await closeConversation(convId);
    setBusy(false);
    load();
  }

  const inputCls = "flex-1 rounded-lg bg-bordeaux-deep/60 border border-gold/25 px-3 py-2 text-sm outline-none focus:border-gold";

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">💬 Conversation with {name}</span>
        {status === "open" && convId && (
          <button onClick={close} disabled={busy} className="btn-outline px-3 py-1 text-xs">Close conversation</button>
        )}
        {status === "closed" && <span className="text-[11px] text-cream-dim">closed</span>}
      </div>
      {loading ? (
        <p className="text-xs text-cream-dim">Loading…</p>
      ) : (
        <>
          {messages.length > 0 && (
            <div className="max-h-56 overflow-y-auto space-y-2 rounded-lg bg-bordeaux-deep/40 p-2">
              {messages.map((m) => (
                <div key={m.id} className={`flex ${m.sender === "teacher" ? "justify-end" : "justify-start"}`}>
                  <div className={`px-3 py-1.5 rounded-lg text-sm max-w-[80%] whitespace-pre-wrap ${m.sender === "teacher" ? "bg-gold-bright text-[#3b2116]" : "bg-bordeaux-deep/70 text-cream"}`}>
                    {m.body}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") send(); }}
              placeholder={messages.length ? "Write a reply…" : "Start a conversation — the student sees it after login."}
              className={inputCls}
            />
            <button onClick={send} disabled={busy} className="btn-gold px-4 py-2 text-sm disabled:opacity-50 shrink-0">Send</button>
          </div>
          {status === "closed" && <p className="text-[11px] text-cream-dim">Sending a new message reopens the conversation.</p>}
        </>
      )}
    </div>
  );
}

const TONES: { key: BannerTone; label: string }[] = [
  { key: "info", label: "Info (bordeaux)" },
  { key: "success", label: "Success (green)" },
  { key: "warning", label: "Highlight (gold)" },
];

function BannerEditor({ targetUserId, title }: { targetUserId: string | null; title: string }) {
  const [message, setMessage] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaHref, setCtaHref] = useState("");
  const [tone, setTone] = useState<BannerTone>("info");
  const [hasActive, setHasActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getBannerForTarget(targetUserId).then((b) => {
      if (cancelled) return;
      if (b) { setMessage(b.message); setCtaLabel(b.ctaLabel ?? ""); setCtaHref(b.ctaHref ?? ""); setTone(b.tone); setHasActive(true); }
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [targetUserId]);

  async function save() {
    if (!message.trim()) { setStatus("Please enter a message."); return; }
    setSaving(true); setStatus(null);
    const { error } = await saveBanner({ targetUserId, message, ctaLabel, ctaHref, tone });
    setSaving(false);
    if (error) { setStatus(error); return; }
    setHasActive(true); setStatus("Saved — it’s live ✓");
  }

  async function remove() {
    setSaving(true); setStatus(null);
    const { error } = await clearBanner(targetUserId);
    setSaving(false);
    if (error) { setStatus(error); return; }
    setHasActive(false); setMessage(""); setCtaLabel(""); setCtaHref(""); setStatus("Banner turned off.");
  }

  const inputCls = "w-full rounded-lg bg-bordeaux-deep/60 border border-gold/25 px-3 py-2 text-sm outline-none focus:border-gold";

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold">📣 {title}</span>
        {hasActive && <span className="text-[11px] text-green-accent font-semibold">● live</span>}
      </div>
      {loading ? (
        <p className="text-xs text-cream-dim">Loading…</p>
      ) : (
        <>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={2}
            placeholder="e.g. Welcome back! Your next 1-on-1 slot is open — book it now."
            className={inputCls}
          />
          <div className="grid sm:grid-cols-3 gap-2">
            <input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} placeholder="Button text (optional)" className={inputCls} />
            <input value={ctaHref} onChange={(e) => setCtaHref(e.target.value)} placeholder="Button link, e.g. /booking (optional)" className={`${inputCls} sm:col-span-2`} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={tone} onChange={(e) => setTone(e.target.value as BannerTone)} className={`${inputCls} w-auto`}>
              {TONES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <button onClick={save} disabled={saving} className="btn-gold px-4 py-2 text-sm disabled:opacity-50">
              {saving ? "Saving…" : hasActive ? "Update banner" : "Show banner"}
            </button>
            {hasActive && (
              <button onClick={remove} disabled={saving} className="btn-outline px-3 py-2 text-sm">Turn off</button>
            )}
            {status && <span className="text-xs text-cream-dim">{status}</span>}
          </div>
        </>
      )}
    </div>
  );
}
