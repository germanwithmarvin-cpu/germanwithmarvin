import { createClient } from "@/lib/supabase/server";
import { createClient as createAdmin } from "@supabase/supabase-js";
import { deleteEvent } from "@/lib/google";
import { sendLessonCancelledByTeacher } from "@/lib/lessonEmails";

export const runtime = "nodejs";

function admin() {
  return createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
}
function json(d: unknown, s = 200) { return new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } }); }

// Sagt die Stunde ab (DB-Funktion: >24h = Guthaben zurück) und löscht den
// Google-Termin, falls vorhanden.
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: "Not signed in" }, 401);

  const { id } = await req.json().catch(() => ({}));
  if (!id) return json({ error: "Missing id" }, 400);

  // Event-ID + Lehrer + Schüler + Zeiten vorab merken (für Löschung + evtl. Mail).
  const { data: booking } = await admin()
    .from("lesson_bookings")
    .select("google_event_id, teacher_id, student_id, starts_at, ends_at")
    .eq("id", id)
    .maybeSingle();

  const { data: result, error } = await supabase.rpc("cancel_lesson", { p_booking: id });
  if (error) return json({ error: error.message }, 400);

  if (booking?.google_event_id) {
    try { await deleteEvent(booking.google_event_id, booking.teacher_id ?? 1); } catch { /* egal */ }
  }

  // Hat der LEHRER (oder Admin) abgesagt – nicht der Schüler selbst –, den Schüler
  // benachrichtigen. Ein Lehrer-Storno ist laut cancel_lesson() IMMER kostenfrei
  // (Guthaben zurück), daher stimmt der Mailtext. Best effort: eine fehlgeschlagene
  // Mail darf das bereits erfolgte Storno nicht kippen.
  if (booking?.student_id && booking.student_id !== user.id) {
    try {
      const db = admin();
      const { data: au } = await db.auth.admin.getUserById(booking.student_id as string);
      const email = au?.user?.email ?? null;
      if (email) {
        const name = (au?.user?.user_metadata?.full_name as string) || email;
        const { data: ts } = await db
          .from("lesson_teacher_settings")
          .select("timezone")
          .eq("teacher_id", booking.teacher_id ?? 1)
          .maybeSingle();
        await sendLessonCancelledByTeacher({
          bookingId: String(id),
          to: email,
          studentName: name,
          startISO: booking.starts_at as string,
          endISO: booking.ends_at as string,
          timezone: ts?.timezone ?? "Europe/Berlin",
        });
      }
    } catch { /* Mail optional */ }
  }

  return json({ result });
}
