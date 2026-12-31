-- ============================================================================
-- KI-TRAININGS-POOL: geteilter, von Haiku befüllter Vorrat an Drill-Aufgaben
-- ----------------------------------------------------------------------------
-- Der Intensiv-Drill zieht seine „endlos frischen" Aufgaben bisher aus einer
-- FESTEN Liste (nur umgeschichtet). Künftig liest er aus diesem Pool, den eine
-- Server-Route (/api/drill-generate) mit Haiku befüllt. Der Pool ist für ALLE
-- Schüler geteilt: einmal generiert → danach kostenlose DB-Reads.
--
-- Nur Gap-Aufgaben (Lückentext), passend zum heutigen Drill. Geschrieben wird
-- ausschließlich über die Service-Role (kein Insert-Recht für Schüler).
--
-- In der Supabase-SQL-Konsole ausführen. Idempotent.
-- ============================================================================

create table if not exists public.tr_drill_pool (
  id uuid primary key default gen_random_uuid(),
  unit_slug text not null,          -- an welche Trainingseinheit gekoppelt
  kind text not null default 'gap',
  prompt text not null,             -- Satz mit genau einer ___-Lücke
  answers jsonb not null default '[]',  -- akzeptierte Lösungen (Array von Strings)
  explain text not null default '',     -- kurze Erklärung nach dem Prüfen (Markdown)
  created_at timestamptz not null default now()
);

create index if not exists tr_drill_pool_unit_idx
  on public.tr_drill_pool (unit_slug, created_at desc);

alter table public.tr_drill_pool enable row level security;

-- Lesen: wie Trainingsinhalt. Vollzugang ODER die Einheit ist gratis.
-- (Der Drill ist im UI ohnehin nur für Vollzugang sichtbar; die Gratis-Klausel
--  hält es konsistent mit tr_units/tr_exercises.)
drop policy if exists "read drill pool" on public.tr_drill_pool;
create policy "read drill pool" on public.tr_drill_pool
  for select to authenticated, anon
  using (
    public.my_access() = 'full'
    or exists (
      select 1 from public.tr_units u
      where u.slug = tr_drill_pool.unit_slug and u.is_free
    )
  );

-- KEINE insert/update/delete-Policy -> nur die Service-Role (API-Route) schreibt.

-- ============================================================================
-- Kontrolle (optional): wie viele Aufgaben liegen je Einheit im Pool?
--   select unit_slug, count(*) from public.tr_drill_pool group by unit_slug order by 2 desc;
-- Zurückrollen:
--   drop table if exists public.tr_drill_pool;
-- ============================================================================
