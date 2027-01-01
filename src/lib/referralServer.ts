// Server-seitige Helfer für Empfehlungs-/Provisions-Codes (Affiliate).
// Bewusst OHNE "use client" — dieses Modul läuft in Route-Handlern und im
// Stripe-Webhook. Das Client-Pendant (referral.ts) schreibt den Code beim Landen
// über ?ref=CODE in den gs_ref-Cookie; von hier aus entnehmen wir ihn der
// Checkout-Anfrage und geben ihn als Stripe-Session-Metadatum (metadata.ref)
// weiter, damit der Webhook die Zahlung dem Code zuordnen kann.

// Codeformat (identisch zu referral.ts): Buchstaben/Ziffern/Bindestrich, 3–32
// Zeichen. Eine Supabase-User-ID (36-stellige UUID) fällt durch die Längengrenze
// bewusst heraus und wird so nie fälschlich als Empfehlungscode gewertet.
export const REF_CODE_RE = /^[A-Za-z0-9-]{3,32}$/;

// Liest den Empfehlungscode aus dem gs_ref-Cookie der Anfrage. Same-Origin-
// Fetches schicken den Cookie (Path=/; SameSite=Lax) automatisch mit, daher
// braucht der Checkout keine zusätzliche Client-Änderung. Gibt null zurück,
// wenn kein gültiger Code vorliegt.
export function refCodeFromRequest(req: Request): string | null {
  const cookie = req.headers.get("cookie");
  if (!cookie) return null;
  const m = cookie.match(/(?:^|;\s*)gs_ref=([^;]*)/);
  if (!m) return null;
  let value: string;
  try {
    value = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  return REF_CODE_RE.test(value) ? value : null;
}
