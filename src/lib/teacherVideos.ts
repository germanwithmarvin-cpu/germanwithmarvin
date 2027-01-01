import { SITE } from "@/lib/config";

// Vorstellungsvideos der Lehrer für den Buchungs-Auswahlbildschirm (/booking).
// Primärquelle ist jetzt die DB-Spalte teachers.intro_video_id (Migration
// supabase/teacher-intro-video.sql); getTeachers liest sie. Diese Map dient nur
// noch als FALLBACK, falls die Migration auf einer Umgebung noch nicht lief.
// Marvins ID = SITE.introVideoId (wie /marvin), Has = feste ID (wie /ha).
export const TEACHER_INTRO_VIDEO: Record<string, string> = {
  marvin: SITE.introVideoId, // "1U2sTcL5BBA"
  "thanh-ha": "BGkoXmYfQ-A",
};

export function introVideoForSlug(slug: string): string {
  return TEACHER_INTRO_VIDEO[slug] ?? "";
}
