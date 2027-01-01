import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { LESSON } from "@/lib/config";
import { syncStudentGoogleEvents } from "@/lib/google";
import { sendGroupCourseConfirmation } from "@/lib/groupCourseEmails";

// Stripe meldet hierher: bezahlt / gekündigt / Zahlung fehlgeschlagen.
// Zwei Abos laufen über diesen Endpunkt:
//   1) All-Access-App-Abo → paid_subscriptions (per E-Mail), Pay-first.
//   2) 1-zu-1 Stunden-Abo  → lesson_subscriptions + lesson_credit_grants (per user_id,
//      erkennbar an subscription.metadata.kind === "lesson").
//
// Nötige Umgebungsvariablen: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET,
//   SUPABASE_SERVICE_ROLE_KEY

export const runtime = "nodejs";

function admin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

// ---- All-Access-Abo (unverändert) -----------------------------------------
async function upsertPaid(
  email: string | null | undefined,
  customerId: string | null | undefined,
  status: string,
  extra?: { periodEnd?: string | null; cancelAtPeriodEnd?: boolean },
) {
  if (!email) return;
  const row: Record<string, unknown> = { email: email.toLowerCase(), stripe_customer_id: customerId ?? null, status, updated_at: new Date().toISOString() };
  if (extra?.periodEnd !== undefined) row.current_period_end = extra.periodEnd;
  if (extra?.cancelAtPeriodEnd !== undefined) row.cancel_at_period_end = extra.cancelAtPeriodEnd;
  await admin().from("paid_subscriptions").upsert(row, { onConflict: "email" });
}
async function setStatusByCustomer(customerId: string, status: string, sub?: Stripe.Subscription) {
  const patch: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
  if (sub) { patch.current_period_end = periodEndISO(sub); patch.cancel_at_period_end = sub.cancel_at_period_end; }
  await admin().from("paid_subscriptions").update(patch).eq("stripe_customer_id", customerId);
}

// ---- 1-zu-1 Stunden-Abo ----------------------------------------------------
function subQuantity(sub: Stripe.Subscription): number {
  return sub.items.data[0]?.quantity ?? 0;
}
function periodEndISO(sub: Stripe.Subscription): string {
  // Stripe hat current_period_end je nach API-Version am Abo oder am Item.
  const item = sub.items.data[0] as unknown as { current_period_end?: number };
  const subLvl = sub as unknown as { current_period_end?: number };
  const secs = item?.current_period_end ?? subLvl.current_period_end;
  return secs ? new Date(secs * 1000).toISOString() : new Date().toISOString();
}

// Lehrer aus den Stripe-Metadaten lesen (Default 1 = Marvin; alte Abos ohne
// teacher_id landen dadurch unverändert bei Marvin).
function teacherIdOf(meta: Stripe.Metadata | null | undefined): number {
  const t = Number(meta?.teacher_id);
  return Number.isFinite(t) && t > 0 ? Math.round(t) : 1;
}

// Manuelles Upsert nach (user_id, teacher_id) — bewusst OHNE onConflict, damit es
// vor UND nach der Phase-2-Migration (zusammengesetzter PK) funktioniert und es
// kein Bruchfenster für den laufenden Betrieb gibt.
async function upsertLessonSub(userId: string, teacherId: number, customerId: string | null, sub: Stripe.Subscription) {
  const custom = customerId ?? (typeof sub.customer === "string" ? sub.customer : sub.customer.id);
  const row = {
    user_id: userId,
    teacher_id: teacherId,
    stripe_customer_id: custom,
    stripe_subscription_id: sub.id,
    quantity: subQuantity(sub),
    status: sub.status,
    current_period_end: periodEndISO(sub),
    cancel_at_period_end: sub.cancel_at_period_end,
    updated_at: new Date().toISOString(),
  };
  const db = admin();
  const { data: existing } = await db.from("lesson_subscriptions")
    .select("user_id").eq("user_id", userId).eq("teacher_id", teacherId).maybeSingle();
  if (existing) await db.from("lesson_subscriptions").update(row).eq("user_id", userId).eq("teacher_id", teacherId);
  else await db.from("lesson_subscriptions").insert(row);
}

async function onLessonSubChange(sub: Stripe.Subscription, forceStatus?: string) {
  const userId = sub.metadata?.user_id;
  const teacherId = teacherIdOf(sub.metadata);
  const patch = {
    quantity: subQuantity(sub),
    status: forceStatus ?? sub.status,
    current_period_end: periodEndISO(sub),
    cancel_at_period_end: sub.cancel_at_period_end,
    updated_at: new Date().toISOString(),
  };
  const db = admin();
  if (userId) await db.from("lesson_subscriptions").update(patch).eq("user_id", userId).eq("teacher_id", teacherId);
  else await db.from("lesson_subscriptions").update(patch).eq("stripe_subscription_id", sub.id);
}

async function grantLessonCredits(userId: string, teacherId: number, credits: number, invoiceId: string) {
  if (credits <= 0) return;
  const expires = new Date(Date.now() + LESSON.creditValidityDays * 86400000).toISOString();
  await admin().from("lesson_credit_grants").upsert(
    { user_id: userId, teacher_id: teacherId, credits_granted: credits, credits_remaining: credits, expires_at: expires, stripe_invoice_id: invoiceId },
    { onConflict: "stripe_invoice_id", ignoreDuplicates: true },
  );
}

// ---- Empfehlungs-/Provisions-Codes (Affiliate) ----------------------------
// Kam die Zahlung über ?ref=CODE, steht der Code als client_reference_id in der
// Checkout-Session. Nur verbuchen, wenn der Code existiert (sonst ignorieren).
// Idempotent über stripe_session_id. Fehler hier dürfen den Webhook nie stören.
async function recordReferral(s: Stripe.Checkout.Session) {
  const code = s.client_reference_id;
  if (!code) return;
  try {
    const db = admin();
    const { data: rc } = await db.from("referral_codes").select("code").eq("code", code).maybeSingle();
    if (!rc) return; // client_reference_id war kein Empfehlungscode (z. B. Lesson-user_id)
    const email = s.customer_details?.email ?? s.customer_email ?? null;
    await db.from("referral_conversions").upsert(
      {
        code,
        email: email ? email.toLowerCase() : null,
        stripe_session_id: s.id,
        amount_total: s.amount_total ?? null,
        currency: s.currency ?? null,
      },
      { onConflict: "stripe_session_id", ignoreDuplicates: true },
    );
  } catch { /* best effort */ }
}

export async function POST(req: Request) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secretKey || !webhookSecret) return new Response("Stripe not configured", { status: 500 });

  const stripe = new Stripe(secretKey);
  const sig = req.headers.get("stripe-signature");
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig ?? "", webhookSecret);
  } catch (err) {
    return new Response(`Webhook signature verification failed: ${(err as Error).message}`, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        if (s.metadata?.kind === "lesson") {
          const userId = s.client_reference_id ?? s.metadata?.user_id;
          const subId = typeof s.subscription === "string" ? s.subscription : s.subscription?.id;
          const customerId = typeof s.customer === "string" ? s.customer : s.customer?.id ?? null;
          if (userId && subId) {
            const teacherId = teacherIdOf(s.metadata);
            const sub = await stripe.subscriptions.retrieve(subId);
            await upsertLessonSub(userId, teacherId, customerId, sub);
            // Initiale Stunden-Gutschrift schon HIER vergeben (nicht erst bei invoice.paid):
            //  - Bei Managed Payments/MoR ist invoice.paid als Fulfillment-Event nicht garantiert;
            //    checkout.session.completed ist der von Stripe dokumentierte MoR-Fulfillment-Event.
            //  - Die aktuelle Stripe-API (2026-06-24.dahlia) hat KEIN top-level invoice.subscription
            //    mehr, weshalb die invoice.paid-Branche zuvor stumm abbrach und nie gutschrieb.
            // Idempotenz: Schlüssel = erste Rechnung (latest_invoice). Eine evtl. doch noch kommende
            // invoice.paid-Gutschrift trägt für die 1. Periode dieselbe inv.id → dedupliziert über
            // stripe_invoice_id (onConflict, ignoreDuplicates) auf eine einzige Zeile.
            const firstInvoice = typeof sub.latest_invoice === "string" ? sub.latest_invoice : sub.latest_invoice?.id;
            await grantLessonCredits(userId, teacherId, subQuantity(sub), firstInvoice ?? `${sub.id}_initial`);
          }
        } else if (s.metadata?.kind === "group_course") {
          // B1-Live-Gruppenkurs (Einmalzahlung EUR). WICHTIG: dieser Zweig MUSS vor
          // dem generischen `s.mode === "payment"` stehen, sonst würde der Kurskauf
          // dort fälschlich 365 Tage App-Zugang auslösen. Idempotent über die
          // Session-ID (course_enrollments.stripe_session_id ist UNIQUE).
          const db = admin();
          const { data: existing } = await db.from("course_enrollments").select("id").eq("stripe_session_id", s.id).maybeSingle();
          if (!existing) {
            const userId = s.client_reference_id ?? s.metadata?.user_id ?? null;
            const email = s.customer_details?.email ?? s.customer_email ?? null;
            const name = s.customer_details?.name ?? null;
            const days = Number(s.metadata?.grant_days ?? 70) || 70;
            await db.from("course_enrollments").insert({
              user_id: userId,
              course_id: s.metadata?.course_id ?? "b1-exam-prep",
              email: email ? email.toLowerCase() : null,
              stripe_session_id: s.id,
              amount_total: s.amount_total ?? null,
              currency: s.currency ?? null,
              status: "active",
            });
            // Kurs enthält das Selbstlern-Abo für die Laufzeit → befristeter Zugang.
            if (userId) {
              const until = new Date(Date.now() + days * 86400000).toISOString();
              await db.from("profiles").update({ access_scope: "full", access_expires_at: until }).eq("id", userId);
            }
            if (email) { try { await sendGroupCourseConfirmation({ to: email, name }); } catch { /* best effort */ } }
            await recordReferral(s);
          }
        } else if (s.mode === "payment") {
          // Einmalzahlung fürs Jahr (einmaliger Stripe-Preis): Zugang 365 Tage ab
          // jetzt über profiles — my_access() wertet access_expires_at bereits aus,
          // keine automatische Verlängerung. Der Checkout ist login-pflichtig, daher
          // steht die user_id in client_reference_id.
          const userId = s.client_reference_id ?? s.metadata?.user_id ?? null;
          const days = Number(s.metadata?.grant_days ?? 365) || 365;
          if (userId) {
            const until = new Date(Date.now() + days * 86400000).toISOString();
            await admin().from("profiles").update({ access_scope: "full", access_expires_at: until }).eq("id", userId);
            // Jahres-Abonnenten bekommen die Fritz-App (App Pro) für dieselbe Laufzeit gratis.
            // Nur bei tatsächlich bezahlter Session (keine verzögerten, noch offenen Zahlungen).
            // Best effort: fehlt app_entitlements (app-foundation.sql noch nicht ausgeführt), bricht nichts.
            if (s.payment_status === "paid") try {
              await admin().from("app_entitlements").upsert(
                {
                  user_id: userId,
                  source: "stripe_yearly",
                  product_id: "web_yearly",
                  status: "active",
                  expires_at: until,
                  store: "stripe",
                  environment: "PRODUCTION",
                  last_event_id: s.id,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: "user_id,source" },
              );
            } catch { /* best effort */ }
          }
          await recordReferral(s);
        } else {
          const email = s.customer_details?.email ?? s.customer_email ?? null;
          const customerId = typeof s.customer === "string" ? s.customer : s.customer?.id ?? null;
          // Verlaengerungsdatum + Kuendigungsflag fuer den Students-Tab mitschreiben (best effort).
          let extra: { periodEnd?: string | null; cancelAtPeriodEnd?: boolean } | undefined;
          const appSubId = typeof s.subscription === "string" ? s.subscription : s.subscription?.id;
          if (appSubId) {
            try {
              const appSub = await stripe.subscriptions.retrieve(appSubId);
              extra = { periodEnd: periodEndISO(appSub), cancelAtPeriodEnd: appSub.cancel_at_period_end };
            } catch { /* Datum optional — Status wird trotzdem gesetzt */ }
          }
          await upsertPaid(email, customerId, "active", extra);
          // Kundennummer am Konto merken (falls eingeloggt gekauft): app_access() erkennt das
          // Abo dann auch, wenn die App-Login-E-Mail abweicht. client_reference_id kann bei
          // Payment-Links ein Empfehlungscode sein → nur echte UUIDs übernehmen.
          const refUid = s.client_reference_id;
          if (customerId && refUid && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(refUid)) {
            await admin().from("profiles").update({ stripe_customer_id: customerId }).eq("id", refUid);
          }
          await recordReferral(s); // Provision: Zahlung ggf. einem Empfehlungscode zuordnen
        }
        break;
      }

      case "invoice.paid": {
        const inv = event.data.object as Stripe.Invoice;
        // Stripe-API 2025-03-31.basil+ (wir: 2026-06-24.dahlia) hat kein top-level
        // invoice.subscription mehr → jetzt unter invoice.parent.subscription_details.subscription.
        // Beide Pfade lesen, damit Verlängerungen (subscription_cycle) wieder gutgeschrieben werden.
        const invAny = inv as unknown as {
          subscription?: string | { id: string };
          parent?: { subscription_details?: { subscription?: string | { id: string } } };
        };
        const subField = invAny.subscription ?? invAny.parent?.subscription_details?.subscription;
        const subId = typeof subField === "string" ? subField : subField?.id;
        if (!subId) break;
        const sub = await stripe.subscriptions.retrieve(subId);
        if (sub.metadata?.kind !== "lesson") break; // nur unser Stunden-Abo
        const userId = sub.metadata?.user_id;
        if (!userId) break;
        const teacherId = teacherIdOf(sub.metadata);
        await upsertLessonSub(userId, teacherId, null, sub); // Zustand aktuell halten
        // Nur saubere Monats-Gutschriften; Upgrades schreibt die Verwaltungs-Route direkt gut.
        if (inv.billing_reason === "subscription_create" || inv.billing_reason === "subscription_cycle") {
          await grantLessonCredits(userId, teacherId, subQuantity(sub), inv.id ?? `${subId}_${inv.period_end}`);
          // Feste Zeit + Google-Termine gibt es bislang nur für Marvin (Lehrer 1);
          // für weitere Lehrer folgt das in einer späteren Phase.
          if (teacherId === 1) {
            try {
              await admin().rpc("materialize_recurring", { p_student: userId });
              await syncStudentGoogleEvents(userId);
            } catch { /* best effort */ }
          }
        }
        break;
      }

      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        if (sub.metadata?.kind === "lesson") {
          await onLessonSubChange(sub);
        } else {
          const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
          await setStatusByCustomer(customerId, sub.status, sub);
        }
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        if (sub.metadata?.kind === "lesson") {
          await onLessonSubChange(sub, "canceled");
        } else {
          const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
          await setStatusByCustomer(customerId, "canceled");
        }
        break;
      }
    }
  } catch (err) {
    return new Response(`Handler error: ${(err as Error).message}`, { status: 500 });
  }

  return new Response("ok", { status: 200 });
}
