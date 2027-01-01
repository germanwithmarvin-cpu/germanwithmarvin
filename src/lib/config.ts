// Zentrale Einstellungen, die du leicht anpassen kannst.
//
// VIDEOS: Du lädst deine Videos bei YouTube als "nicht gelistet" (unlisted) hoch.
// Aus dem Link https://www.youtube.com/watch?v=ABC123  ist die Video-ID = "ABC123".

export const SITE = {
  // Eigenes Video NUR für die Startseite (YouTube). Kann Link oder reine ID sein.
  homeVideoId: "BexPAdwbHuU",
  // Gemeinsames „So funktioniert's"-Video auf den übrigen Seiten
  // (/german-course, /b1-course, /marvin, Audience-Landing, Leveltest).
  introVideoId: "1U2sTcL5BBA",
  contactEmail: "marvin@germanwithmarvin.com",
  // WhatsApp-Direktdraht für heiße Leads (z. B. am B1-Test-Ergebnis). Internationale
  // Nummer OHNE +, Leerzeichen oder Bindestriche — z. B. "4915112345678" (49 = DE).
  // Leer lassen = kein WhatsApp-Button (dann greift nur der E-Mail-Draht).
  whatsappNumber: "",
  // Für "Nur Vokabel"-Nutzer (Skool): Link zu deinem Skool-Kurs mit den Videos.
  skoolUrl: "https://www.skool.com/german-with-marvin-5887/about",
  // Verkaufskanäle (Zugang läuft über diese Plattformen – dort gibt es die Codes).
  preplyUrl: "https://preply.com/en/tutor/6416829",
  // Social Media (englische Kurzvideos für Deutschlerner).
  tiktokUrl: "https://www.tiktok.com/@germanwithmarvin",
  instagramUrl: "https://www.instagram.com/germanwithmarvin/",
  // Rabattierter Zahlungslink für Trial-Absolventen ($19, Preis fest eingebaut).
  // Diese sind schon registriert → im Stripe-Link Success-URL auf .../dashboard setzen.
  discountPaymentLink: "https://buy.stripe.com/7sY00j5AF5hccsx6X17Re01",
};

// Alle Abo-CTAs führen jetzt auf die /pricing-Seite (Plan-Wähler: Monat $29 /
// Jahr $19 als Einmalzahlung). Der eigentliche Checkout läuft login-pflichtig
// über /api/course-checkout. Der frühere direkte Stripe-Payment-Link wird nicht
// mehr verlinkt; der email-Parameter bleibt nur aus Kompatibilität erhalten.
export function checkoutUrl(_email?: string): string {
  return "/pricing";
}
export function discountCheckoutUrl(_email?: string): string {
  return "/pricing";
}
export const hasDiscountLink = (): boolean => Boolean(SITE.discountPaymentLink);

// WhatsApp-Chat-Link mit vorbefüllter Nachricht. Nutzt SITE.whatsappNumber (nur
// Ziffern). Ist keine Nummer gesetzt → null, damit der Aufrufer den Button ausblendet.
export function whatsappUrl(message: string): string | null {
  const num = SITE.whatsappNumber.replace(/[^0-9]/g, "");
  if (!num) return null;
  return `https://wa.me/${num}?text=${encodeURIComponent(message)}`;
}

// ---- Preis- & Zugangsmodell -------------------------------------------------
// App-Abo pro Monat (alles inklusive: Videos, Aufgaben, Flashcards, Stories).
export const APP_PRICE = 29; // Monatspreis (neues Modell); Jahr günstiger über /pricing
export const DISCOUNT_PRICE = 19; // vergünstigt für Preply/Skool-Trial-Absolventen
export const APP_CURRENCY = "USD";

// Neues Preismodell (wird über /pricing + /api/course-checkout scharf geschaltet).
// Monat $29 (flexibel) · Jahr $228 am Stück = $19/Mon (Einmalzahlung).
// WICHTIG: Diese Zahlen sind nur die Anzeige — berechnet wird, was hinter den
// Stripe-Price-IDs steht. Bitte die Beträge mit Stripe abgleichen.
export const APP_PRICE_MONTHLY = 29;
export const APP_YEARLY_PER_MONTH = 19;
export const APP_YEARLY_TOTAL = 228;
export const COURSE = {
  monthlyPriceId: "price_1UNweyEsa6rPVhI2vU6lsJgC",
  yearlyPriceId: "price_1UNwh9Esa6rPVhI2cyDCS6qY",
};

// ---- Prüfungstrainer / KI-Schreibkorrektur ---------------------------------
// Tokenlimit mehrschichtig: günstiges Modell + pro-Abgabe-Deckel + Tageslimit
// pro Nutzer + globale Monats-Notbremse. Zahlen hier zentral anpassbar.
export const EXAM_AI = {
  model: "claude-haiku-5-5",     // günstig & schnell, reicht für A1–B2-Feedback
  maxOutputTokens: 1600,         // Deckel pro Antwort (Puffer, damit das JSON nicht abgeschnitten wird)
  maxInputChars: 1800,           // Schülertext wird darauf gekürzt (kein Roman)
  dailyLimitTrial: 3,            // KI-Korrekturen/Tag im Trial (Häppchen)
  dailyLimitPaid: 20,            // KI-Korrekturen/Tag für zahlende Nutzer
  monthlyOutputTokenCap: 2_000_000, // globale Notbremse (~hunderte Korrekturen); drüber: KI pausiert
};

// ---- Dynamisches Training / KI-Aufgaben-Generator -------------------------
// Haiku erzeugt rotierende Lückenaufgaben je Thema in einen GETEILTEN DB-Pool
// (tr_drill_pool): einmal generiert, danach kostenlose DB-Reads für alle. Der
// Pool füllt sich automatisch nach, wenn er dünn wird – gedeckelt wie beim
// Prüfungstrainer (Tageslimit/Nutzer + globale Monats-Notbremse).
export const DRILL_AI = {
  // Welche Einheiten KI greifen lassen. Für diese Einheiten TAUSCHT die KI bei
  // Wiederholung nur EIN Objekt aus (objekt-basiert, Antwort bleibt fest) – sie
  // erfindet keine Aufgaben. Freigeschaltet sind bewusst NUR die
  // Wortstellungs-/Satzbau-Einheiten (order-Typ): dort ist der Tausch
  // beweisbar sicher, weil das getauschte Objekt an fester Position steht und
  // die richtige Reihenfolge (= die Antwort) nicht verändert. Gap-Einheiten, bei
  // denen die Antwort vom Objekt abhängt (Artikel, Plural, Adjektivendungen,
  // Genitiv, n-Deklination …), bleiben bewusst draußen.
  enabledUnits: [
    "verb-position",
    "subordinate-clauses",
    "subordinate-modals",
    "sentence-builder-a1",
    "sentence-builder-a2",
    "sentence-builder-b1",
    "sentence-builder-b2",
  ] as string[],
  model: "claude-haiku-5-5",      // gleiches günstiges Modell wie die Korrektur
  maxOutputTokens: 2000,          // Puffer für ~12 Gap-Aufgaben als JSON
  genCount: 12,                   // neue Aufgaben pro Generierung (gap-Pfad, ruht)
  poolCap: 120,                   // max. gecachte Gap-Aufgaben je Einheit (gap-Pfad)
  poolMin: 24,                    // darunter stößt der Client eine Nachfüllung an (gap-Pfad)
  dailyLimitTrial: 15,            // Generierungen/Tag/Nutzer im Trial
  dailyLimitPaid: 60,             // Generierungen/Tag/Nutzer zahlend
  monthlyOutputTokenCap: 2_000_000, // GETEILTE Notbremse mit der KI-Korrektur
  // ── Objekt-Tausch (order-Einheiten) ──────────────────────────────────────
  objGenPerTemplate: 4,           // neue Objekte je Vorlage pro Generierung
  objPerTemplateCap: 16,          // max. KI-Objekte je Vorlage (kein Endloswachstum)
  objPerTemplateMin: 3,           // hat eine Vorlage weniger KI-Objekte, wird nachgefüllt
};

// Lead-Magnet: gratis A1-Story-PDF gegen E-Mail. Datei nach public/materials/
// legen (Marvin lädt sein A1-Story-PDF genau unter diesem Namen hoch).
export const LEAD_MAGNET_PDF = "/materials/a1-stories.pdf";

// Preis hübsch formatiert, z. B. "$39".
export function priceLabel(): string {
  return `$${APP_PRICE % 1 === 0 ? APP_PRICE : APP_PRICE.toFixed(2)}`;
}
export function discountPriceLabel(): string {
  return `$${DISCOUNT_PRICE % 1 === 0 ? DISCOUNT_PRICE : DISCOUNT_PRICE.toFixed(2)}`;
}

// Preise sind netto; Stripe schlägt an der Kasse standortabhängig Steuer (VAT/
// Sales Tax) auf. Kurzer, rechtssicherer Hinweis überall an den Preisen.
export const TAX_NOTE = "net — VAT/sales tax added at checkout based on your country";
export const TAX_NOTE_LONG =
  "Prices shown exclude tax. Applicable VAT/sales tax is added at checkout based on your location.";

// ---- 1-zu-1 Stunden: Monats-Abo mit Stunden-Guthaben ------------------------
export const LESSON = {
  stripePriceId: "price_1UGCpOEsa6rPVhI2woGYgISc", // Volume-Staffel: bis 7 = $59, ab 8 = $56,05
  pricePerHour: 33, // USD netto, 50-Min-Stunde (Preis liegt auf Stripe; hier nur Anzeige)
  discountedPerHour: 33, // aktuell kein Volumen-Rabatt (flat $33)
  discountThreshold: 8, // no-op, solange discountedPerHour == pricePerHour
  minHours: 4, // Mindestpaket
  maxHours: 40, // Obergrenze (Sicherheit)
  currency: "USD",
  durationMin: 50,
  cancelHours: 24, // spätestens 24 h vorher absagen
  creditValidityDays: 35, // Guthaben 5 Wochen gültig
};

// Monatspreis für eine gewählte Stundenzahl (inkl. 5 % ab 8 Stunden).
export function lessonMonthlyPrice(hours: number): number {
  const per = hours >= LESSON.discountThreshold ? LESSON.discountedPerHour : LESSON.pricePerHour;
  return Math.round(per * hours * 100) / 100;
}

// z. B. "$236.00" oder "$448.40".
export function lessonPriceLabel(hours: number): string {
  return `$${lessonMonthlyPrice(hours).toFixed(2)}`;
}

// ---- B1-Gruppenkurs (Live) + Probestunde -----------------------------------
// Live-Gruppenkurs zur B1-Prüfungsvorbereitung. Einmalzahlung in EUR über Stripe
// (Managed Payments / Merchant of Record – Stripe führt die USt ab). ALLE Werte
// hier zentral und vorläufig: jederzeit OHNE Code-Änderung anpassbar.
// Du legst in Stripe EINEN EUR-Einmalpreis (290 €) an und trägst die Price-ID
// unten bei stripePriceId ein.
export const GROUP_COURSE = {
  slug: "b1-exam-prep",
  name: "B1 Weekend Course",
  stripePriceId: "price_1UfFXhEsa6rPVhI2iJonB4ya",  // 290 € (einmalig)
  founderPriceId: "",       // ungenutzt – kein reduzierter Preis aktiv
  priceEur: 290,
  founderPriceEur: 290,     // ungenutzt, solange founderActive = false
  founderActive: false,     // kein Gründer-/Reduziertpreis – es gilt immer priceEur
  currency: "EUR",
  weeks: 6,
  sessionsPerWeek: 2,
  totalSessions: 12,
  durationMin: 50,          // 50 Min pro Session
  minSeats: 4,              // darunter findet die Runde nicht statt (Geld zurück)
  maxSeats: 10,
  days: ["Sat", "Sun"] as const,  // Wochenend-Kurs (Samstag + Sonntag)
  time: "09:00",            // Startzeit (lokale Zeit in `timezone`)
  endTime: "09:50",
  timezone: "Europe/Berlin",
  startDate: "2027-02-13",  // ISO-Datum, Samstag – erster Termin (2. Februar-Wochenende)
  appAccessDays: 70,        // Kurskauf schaltet zusätzlich das Selbstlern-Abo so viele Tage frei
  joinActive: false,        // Join-Button im Kursbereich erst aktiv, wenn true UND meetLink gesetzt
  meetLink: "",             // wiederkehrender Google-Meet-Link (du trägst ihn ein – Workspace-Abo vorhanden)
};

// Kostenlose Live-Probestunde (Gruppen-Schnupperstunde) zur FESTEN Zeit.
export const PROBESTUNDE = {
  date: "2027-02-07",       // fester Einzeltermin (ISO-Datum, So); leer lassen für wiederkehrend per weekday
  weekday: "Sun",           // Fallback-Wochentag, wenn `date` leer ist
  time: "10:00",            // feste Uhrzeit (Wandzeit in `timezone`) = 16:00 Vietnam-Zeit (ICT)
  durationMin: 60,          // 10:00–11:00 Berlin (= 16:00–17:00 Vietnam)
  timezone: "Europe/Berlin",
  meetLink: "https://meet.google.com/jdf-onmq-vzb",  // Google-Meet-Link der Probestunde
};

// EUR-Preis hübsch, z. B. "€250" / "€199".
export function eurLabel(amount: number): string {
  return `€${amount % 1 === 0 ? amount : amount.toFixed(2)}`;
}

// Aktuell gültiger Kurspreis + passende Stripe-Price-ID (Gründerpreis, solange aktiv).
export function groupCoursePrice(): number {
  return GROUP_COURSE.founderActive ? GROUP_COURSE.founderPriceEur : GROUP_COURSE.priceEur;
}
export function groupCoursePriceId(): string {
  return GROUP_COURSE.founderActive ? GROUP_COURSE.founderPriceId : GROUP_COURSE.stripePriceId;
}

// ~Preis pro Live-Session (für die "so viel sparst du"-Anzeige): 290 € / 12 ≈ 24 €.
export function groupCoursePerSession(): number {
  return Math.round(groupCoursePrice() / GROUP_COURSE.totalSessions);
}
