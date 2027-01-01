import { SITE } from "@/lib/config";

// Vorstellungsvideos der Lehrer für den Buchungs-Auswahlbildschirm (/booking).
// Zuordnung per teachers.slug → YouTube-ID. Bewusst hier und nicht in der DB:
// kein Migrations-/SQL-Schritt nötig, sofort einsatzbereit. Marvins ID kommt
// aus SITE.introVideoId (wie /marvin), Has aus ihrer festen ID (wie /ha).
// Wenn später eine dritte Quelle/Teacher dazukommt: hier ergänzen – oder (sauberer)
// eine Spalte teachers.intro_video_id einführen und von getTeachers lesen.
export const TEACHER_INTRO_VIDEO: Record<string, string> = {
  marvin: SITE.introVideoId, // "1U2sTcL5BBA"
  "thanh-ha": "BGkoXmYfQ-A",
};

export function introVideoForSlug(slug: string): string {
  return TEACHER_INTRO_VIDEO[slug] ?? "";
}
