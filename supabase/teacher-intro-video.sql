-- ============================================================================
-- Teacher-Intro-Videos in die DB + Thanh Ha aktiv + Marvin-Preis korrigieren
-- ----------------------------------------------------------------------------
-- Im Supabase SQL-Editor einfügen und "Run". Idempotent / gefahrlos mehrfach
-- ausführbar. WICHTIG: VOR dem Deploy von PR #19 ausführen — getTeachers() liest
-- die neue Spalte (der Code hat einen Fallback, aber mit Spalte ist es sauber).
--
-- 1) Spalte intro_video_id: YouTube-ID fürs Vorstellungsvideo im /booking-Chooser
-- 2) Videos je Lehrer setzen (Marvin + Thanh Ha)
-- 3) Thanh Ha sichtbar/buchbar schalten (active = true)
-- 4) Marvins Kachelpreis korrigieren: 5900 ($59, veraltet) -> 3300 ($33, echt)
-- ============================================================================

alter table public.teachers add column if not exists intro_video_id text;

update public.teachers set intro_video_id = '1U2sTcL5BBA' where id = 1; -- Marvin
update public.teachers set intro_video_id = 'BGkoXmYfQ-A' where id = 2; -- Thanh Ha

update public.teachers set active = true where id = 2;            -- Ha buchbar
update public.teachers set hourly_rate_cents = 3300 where id = 1;  -- Marvin $33

-- Kontrolle:
select id, slug, name, active, hourly_rate_cents, intro_video_id
from public.teachers order by sort_order;
