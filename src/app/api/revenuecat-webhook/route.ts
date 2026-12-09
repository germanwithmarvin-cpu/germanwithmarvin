import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

// RevenueCat → Supabase: App-Store-/Play-Store-Käufe der Fritz-App schalten
// "App Pro" frei (Tabelle app_entitlements, source='revenuecat').
//
// Einrichtung im RevenueCat-Dashboard → Integrations → Webhooks:
//   URL:                  https://germanwithmarvin.com/api/revenuecat-webhook
//   Authorization header: derselbe Wert wie REVENUECAT_WEBHOOK_AUTH (z. B. "Bearer <zufällig>")
// Die App muss Purchases.logIn(<Supabase-User-ID>) VOR der Paywall aufrufen,
// damit app_user_id die Supabase-UUID ist (nie unter anonymer ID kaufen lassen).
//
// Umgebungsvariablen: REVENUECAT_WEBHOOK_AUTH, REVENUECAT_SECRET_API_KEY (v1 Secret Key),
//   SUPABASE_SERVICE_ROLE_KEY, optional REVENUECAT_ENTITLEMENT_ID (Standard "pro").
//
// Prinzip (von RevenueCat empfohlen): Das Event ist nur der ANSTOSS. Der echte
// Stand wird jedes Mal per REST-API geholt. Dadurch sind Reihenfolge, mehrere
// Produkte, Kündigung, Erstattung, Kulanzfrist und Konto-Übertragungen
// automatisch richtig, ohne jeden Event-Typ einzeln nachzubauen.
// SANDBOX wird bewusst akzeptiert: Apples App-Review und TestFlight kaufen in
// der Sandbox gegen das echte Backend.

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RcEvent = {
  id?: string;
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  transferred_from?: string[];
  transferred_to?: string[];
};

type RcEntitlement = { expires_date: string | null; grace_period_expires_date?: string | null; product_identifier?: string };
type RcSubscription = { store?: string; is_sandbox?: boolean; store_transaction_id?: string };

function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

function authorized(req: Request): boolean {
  const expected = process.env.REVENUECAT_WEBHOOK_AUTH;
  const got = req.headers.get("authorization");
  if (!expected || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Alle Supabase-UUIDs, die das Event betrifft (anonyme $RCAnonymousID ignorieren).
function affectedUsers(ev: RcEvent): string[] {
  const ids = [
    ev.app_user_id,
    ev.original_app_user_id,
    ...(ev.aliases ?? []),
    ...(ev.transferred_from ?? []),
    ...(ev.transferred_to ?? []),
  ];
  return Array.from(new Set(ids.filter((x): x is string => typeof x === "string" && UUID.test(x))));
}

// Aktuellen Pro-Stand eines Nutzers bei RevenueCat holen und spiegeln.
async function syncUser(userId: string, eventId: string | null) {
  const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${process.env.REVENUECAT_SECRET_API_KEY}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`RevenueCat API ${res.status}`);

  const subscriber = ((await res.json()) as {
    subscriber?: { entitlements?: Record<string, RcEntitlement>; subscriptions?: Record<string, RcSubscription> };
  }).subscriber;
  const ent = subscriber?.entitlements?.[process.env.REVENUECAT_ENTITLEMENT_ID || "pro"];
  const sub = ent?.product_identifier ? subscriber?.subscriptions?.[ent.product_identifier] : undefined;

  // expires_date === null = Lifetime-Kauf; fehlt das Entitlement ganz = kein Pro.
  // Bei Zahlungsproblemen gilt die Kulanzfrist (grace period) des Stores.
  const expiresAt = ent ? (ent.grace_period_expires_date ?? ent.expires_date ?? null) : null;
  const active = !!ent && (expiresAt === null || new Date(expiresAt).getTime() > Date.now());

  const { error } = await admin().from("app_entitlements").upsert(
    {
      user_id: userId,
      source: "revenuecat",
      product_id: ent?.product_identifier ?? null,
      status: active ? "active" : "expired",
      expires_at: ent ? expiresAt : null,
      store: sub?.store?.toUpperCase() ?? null,
      environment: sub ? (sub.is_sandbox ? "SANDBOX" : "PRODUCTION") : null,
      original_transaction_id: sub?.store_transaction_id ?? null,
      last_event_id: eventId,
      last_event_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,source" },
  );
  // 23503 = Fremdschlüssel: Supabase-Konto existiert nicht (mehr) → nichts zu tun,
  // 200 zurückgeben, damit RevenueCat nicht endlos wiederholt.
  if (error && error.code !== "23503") throw new Error(error.message);
}

export async function POST(req: Request) {
  if (!process.env.REVENUECAT_WEBHOOK_AUTH || !process.env.REVENUECAT_SECRET_API_KEY) {
    return new Response("RevenueCat not configured", { status: 500 });
  }
  if (!authorized(req)) return new Response("Unauthorized", { status: 401 });

  let ev: RcEvent;
  try {
    const body = (await req.json()) as { event?: RcEvent };
    if (!body?.event?.type) return new Response("Bad payload", { status: 400 });
    ev = body.event;
  } catch {
    return new Response("Bad payload", { status: 400 });
  }

  if (ev.type === "TEST") return Response.json({ ok: true, test: true });

  const users = affectedUsers(ev);
  if (users.length === 0) return Response.json({ ok: true, ignored: "no supabase user id" });

  try {
    for (const userId of users) await syncUser(userId, ev.id ?? null);
    return Response.json({ ok: true, synced: users.length });
  } catch (e) {
    // 5xx → RevenueCat wiederholt den Webhook später.
    return new Response(`Sync error: ${(e as Error).message}`, { status: 500 });
  }
}
