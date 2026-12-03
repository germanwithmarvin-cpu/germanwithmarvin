// Kurzer B1-Einstufungs-Check für die Ad-Landing (/b1-test). Bewusst KURZ und
// OHNE Uhr: Kalt-Traffic von Meta soll nicht von einer vollen Mock-Prüfung
// abgeschreckt werden. 8 Fragen, ~3 Min, danach E-Mail-Gate → Ergebnis.
// Die volle Mock-Prüfung bleibt erhalten (/free-exam), nur tiefer im Funnel.
//
// Die Fragen sind echte A2/B1-Items mit je EINER eindeutig richtigen Antwort.
// `correct` = Index der richtigen Option (die richtige Position variiert bewusst,
// damit sie nicht immer vorne steht). `topic`/`explain` sind intern (werden
// aktuell nicht angezeigt), helfen aber bei späterer Pflege/Übersetzung.

export type LevelCheckQuestion = {
  id: string;
  prompt: string;      // der Satz mit Lücke (Deutsch)
  options: string[];   // 4 Optionen
  correct: number;     // Index der richtigen Option
  topic: string;       // Grammatikthema (intern)
  explain: string;     // kurze Begründung (intern)
};

export const B1_LEVEL_CHECK: LevelCheckQuestion[] = [
  {
    id: "lc1",
    prompt: "___ Sie mir bitte sagen, wie spät es ist?",
    options: ["Kannst", "Könnten", "Könnte", "Konnten"],
    correct: 1,
    topic: "Konjunktiv II – höfliche Bitte",
    explain: "Höfliche Bitte mit „Sie“: Konjunktiv II „Könnten Sie …“.",
  },
  {
    id: "lc2",
    prompt: "Stell die Flasche bitte auf ___ Tisch.",
    options: ["dem", "der", "den", "das"],
    correct: 2,
    topic: "Wechselpräposition – Akkusativ (Wohin?)",
    explain: "„stellen“ = Richtung → Akkusativ, maskulin: „auf den Tisch“.",
  },
  {
    id: "lc3",
    prompt: "Das ist der Film, ___ ich letzte Woche gesehen habe.",
    options: ["den", "der", "dem", "das"],
    correct: 0,
    topic: "Relativpronomen – Akkusativ, maskulin",
    explain: "„sehen“ + Akkusativ, maskulin: „der Film, den ich gesehen habe“.",
  },
  {
    id: "lc4",
    prompt: "In Deutschland ___ an Weihnachten viele Geschenke gekauft.",
    options: ["wird", "sind", "haben", "werden"],
    correct: 3,
    topic: "Passiv Präsens",
    explain: "Passiv mit „werden“; Subjekt „viele Geschenke“ (Plural) → „werden“.",
  },
  {
    id: "lc5",
    prompt: "Gestern ___ ich den ganzen Tag gearbeitet.",
    options: ["bin", "habe", "war", "wurde"],
    correct: 1,
    topic: "Perfekt – Hilfsverb haben",
    explain: "„arbeiten“ bildet das Perfekt mit „haben“: „habe gearbeitet“.",
  },
  {
    id: "lc6",
    prompt: "Ich habe mir ___ neues Fahrrad gekauft.",
    options: ["einen", "einem", "ein", "eines"],
    correct: 2,
    topic: "Artikel – Neutrum, Akkusativ",
    explain: "„Fahrrad“ ist neutral, Akkusativ: „ein neues Fahrrad“.",
  },
  {
    id: "lc7",
    prompt: "Viele Menschen ärgern sich ___ die hohen Preise.",
    options: ["über", "auf", "für", "an"],
    correct: 0,
    topic: "Verb mit fester Präposition",
    explain: "„sich ärgern über“ + Akkusativ.",
  },
  {
    id: "lc8",
    prompt: "___ es stark regnete, ging er ohne Regenschirm nach draußen.",
    options: ["Weil", "Deshalb", "Trotzdem", "Obwohl"],
    correct: 3,
    topic: "Konnektor – konzessiv (Nebensatz)",
    explain: "Gegensatz + Nebensatz (Verb am Ende „regnete“): „Obwohl es stark regnete, …“.",
  },
];
