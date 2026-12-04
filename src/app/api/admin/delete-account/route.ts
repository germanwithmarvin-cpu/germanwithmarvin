import { createClient } from "@/lib/supabase/server";
import { createClient as createAdmin } from "@supabase/supabase-js";

export const runtime = "nodejs";

// Löscht ein (Test-/Alt-)Konto endgültig. NUR Lehrer. Das eigentliche Löschen läuft
// über die Service-Role (umgeht RLS): `auth.admin.deleteUser()` entfernt den
// auth.users-Eintrag, und weil fast alle Nutzer-Tabellen per FK `on delete cascade`
// an auth.users(id) hängen, räumt sich der Rest automatisch ab.
//
// Schutzmaßnahmen (siehe Kommentare unten): kein Selbst-Löschen, kein Lehrer-Konto,
// keine Konten mit eigenen Flashcard-Decks (Cascade würde die geteilte Inhalts-
// Bibliothek + fremde Lernstände mitreißen), und Blockade bei aktivem Abo
// (Löschen stoppt die Stripe-Abrechnung NICHT).

function admin() {
  return createAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

function json(d: unknown, s = 200) {
  return new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });
}

export async function POST(req: Request) {
  // 1) Login + Lehrer-Gate über den SSR-Cookie-Client (RPC zuerst, Profil als Fallback).
  //    Zuerst gaten — ein anonymer/fremder Aufruf erfährt nichts über die Server-Config.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: "Not signed in." }, 401);

  let isTeacher = false;
  const rpc = await supabase.rpc("is_teacher");
  if (rpc.data === true) isTeacher = true;
  else {
    const { data: profile } = await supabase.from("profiles").select("is_teacher").eq("id", user.id).maybeSingle();
    isTeacher = Boolean(profile?.is_teacher);
  }
  if (!isTeacher) return json({ error: "Teachers only." }, 403);

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: "Server not configured (service role key missing)." }, 500);
  }

  // 2) Eingabe defensiv lesen.
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const targetId = String(body.userId ?? "").trim();
  const confirmEmail = String(body.confirmEmail ?? "").trim().toLowerCase();
  if (!targetId) return json({ error: "Missing userId." }, 400);

  // 3) Selbst-Schutz: niemand löscht sein eigenes Konto hierüber.
  if (targetId === user.id) return json({ error: "You cannot delete your own account." }, 400);

  const db = admin();

  // 4) Ziel-Profil laden (Service-Role, umgeht RLS).
  const { data: target, error: targetErr } = await db
    .from("profiles")
    .select("id, is_teacher")
    .eq("id", targetId)
    .maybeSingle();
  if (targetErr) return json({ error: targetErr.message }, 500);

  // 5) Kein Lehrer darf einen anderen Lehrer löschen.
  if (target?.is_teacher) return json({ error: "Refusing to delete a teacher account." }, 400);

  // 6) E-Mail des Ziels holen — für die Tipp-Bestätigung und das e-mail-gebundene Aufräumen.
  const { data: targetUser, error: getErr } = await db.auth.admin.getUserById(targetId);
  if (getErr || !targetUser?.user) return json({ error: getErr?.message || "Account not found." }, 404);
  const email = (targetUser.user.email ?? "").trim().toLowerCase();

  // 7) Tipp-die-E-Mail-Bestätigung serverseitig gegenprüfen (nicht nur im UI).
  if (!email || confirmEmail !== email) {
    return json({ error: "Confirmation email does not match the account." }, 400);
  }

  // 8) ☢️ Inhalts-Bibliothek schützen: Konten, die Flashcard-Decks besitzen, NIE hart
  //    löschen — Cascade würde fc_decks → fc_cards → fremde fc_card_states mitreißen.
  //    (Der eigentliche Eigentümer ist der Lehrer, der schon in Schritt 5 blockiert ist;
  //    das hier ist zusätzliche Absicherung. Fehlt die Tabelle, greift weiter das Lehrer-Gate.)
  {
    const { count, error } = await db.from("fc_decks").select("id", { count: "exact", head: true }).eq("owner_id", targetId);
    if (!error && (count ?? 0) > 0) {
      return json({ error: "This account owns flashcard decks (shared content). Refusing to delete." }, 400);
    }
  }

  // 9) Zahlendes Abo? → blockieren. Das Löschen des Kontos stoppt die Stripe-Abrechnung
  //    NICHT (paid_subscriptions ist e-mail-basiert, kein FK). Erst Abo kündigen.
  if (email) {
    const { data: sub } = await db.from("paid_subscriptions").select("status").eq("email", email).maybeSingle();
    if (sub?.status === "active" || sub?.status === "trialing") {
      return json(
        { error: "This account has an active subscription — cancel it in Stripe first, then delete.", code: "active_subscription" },
        409,
      );
    }
  }

  // 10) Eigentliche Löschung: auth.users-Eintrag weg → Cascade räumt alle
  //     auth.users-gebundenen Tabellen (Profil, Fortschritt, Prüfungen, Buchungen …) ab.
  const { error: delErr } = await db.auth.admin.deleteUser(targetId);
  if (delErr) return json({ error: delErr.message }, 400);

  // 11) E-Mail-gebundene Reste entfernen, die NICHT cascaden. paid_subscriptions ist
  //     access-relevant (my_access() prüft per E-Mail) — sonst bekäme ein Re-Signup mit
  //     derselben E-Mail sofort wieder Vollzugriff. Best-effort.
  if (email) {
    await db.from("paid_subscriptions").delete().eq("email", email);
  }

  // 12) Best-effort: Avatar-Dateien im Storage (Ordner = user-id) entfernen.
  try {
    const { data: files } = await db.storage.from("avatars").list(targetId);
    if (files && files.length) {
      await db.storage.from("avatars").remove(files.map((f) => `${targetId}/${f.name}`));
    }
  } catch { /* Storage optional */ }

  // 13) Best-effort Audit-Log (Tabelle optional — fehlt sie, einfach weiter; siehe
  //     supabase/account-deletion.sql).
  try {
    await db.from("account_deletions").insert({
      deleted_user_id: targetId,
      deleted_email: email || null,
      deleted_by: user.id,
      deleted_by_email: (user.email ?? "").toLowerCase() || null,
    });
  } catch { /* kein Audit-Log vorhanden */ }

  return json({ ok: true, email });
}
