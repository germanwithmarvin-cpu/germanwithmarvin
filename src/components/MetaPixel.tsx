"use client";

import { useEffect } from "react";

// Meta- (Facebook/Instagram) Pixel. Lädt NUR nach ausdrücklicher Einwilligung
// (Cookie-Banner „Accept") und nur, wenn NEXT_PUBLIC_META_PIXEL_ID gesetzt ist.
// Ohne Zustimmung wird der Pixel gar nicht erst geladen (DSGVO, EU-Publikum).
// Hinweis: NEXT_PUBLIC_*-Variablen werden beim Build eingebacken (DefinePlugin).
// Eine Env-Wertänderung allein invalidiert den Vercel-Build-Cache NICHT — ein
// Redeploy "mit Cache" liefert dann das alte (leere) Modul erneut aus. Nach dem
// Setzen in Vercel also einen Build OHNE Cache auslösen, oder diese Datei ändern
// (neuer Datei-Hash = Cache-Miss = frisches Einbacken der aktuellen ID).
const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID;
const CONSENT_KEY = "gs_consent_v1";

function loadPixel() {
  if (!PIXEL_ID) return;
  const w = window as unknown as { fbq?: (...a: unknown[]) => void };
  if (w.fbq) return; // schon geladen
  /* eslint-disable @typescript-eslint/no-explicit-any, prefer-spread, prefer-rest-params, @typescript-eslint/no-unused-expressions */
  (function (f: any, b: any, e: string, v: string) {
    if (f.fbq) return;
    const n: any = (f.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
    });
    if (!f._fbq) f._fbq = n;
    n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
    const t = b.createElement(e); t.async = true; t.src = v;
    const s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
  })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
  /* eslint-enable @typescript-eslint/no-explicit-any, prefer-spread, prefer-rest-params, @typescript-eslint/no-unused-expressions */
  w.fbq!("init", PIXEL_ID);
  w.fbq!("track", "PageView");
}

export default function MetaPixel() {
  useEffect(() => {
    if (!PIXEL_ID) return;
    let granted = false;
    try { granted = localStorage.getItem(CONSENT_KEY) === "granted"; } catch { /* egal */ }
    if (granted) { loadPixel(); return; }
    // Noch keine Einwilligung → Pixel NICHT laden. Auf „Accept" warten
    // (ConsentBanner feuert dieses Event).
    const onGranted = () => loadPixel();
    window.addEventListener("gs-consent-granted", onGranted);
    return () => window.removeEventListener("gs-consent-granted", onGranted);
  }, []);
  return null;
}
