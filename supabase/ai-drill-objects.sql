-- ============================================================================
-- KI-OBJEKT-POOL für Wortstellungs-Drills (Objekt-Tausch statt Neu-Erfindung)
-- ----------------------------------------------------------------------------
-- Die Wortstellungs-Einheiten zeigen eine Aufgabe beim ERSTEN Mal im Original
-- (fest in drills.ts definiert). Wiederholt der Schüler dieselbe Aufgabe, wird
-- NUR EIN Baustein (das „Objekt") gegen ein gleichartiges getauscht – die
-- Reihenfolge und damit die Antwort bleiben unberührt. Die KI erfindet KEINE
-- Aufgaben und liefert NIE die Antwort; sie füllt nur diesen Vorrat an
-- zusätzlichen Objekten je Vorlage. Fällt die KI aus, rotiert der Drill durch
-- die in drills.ts hinterlegten Start-Objekte – er bricht nie.
--
-- template_key = die kanonische Reihenfolge der Vorlage (order.join("|")),
--   stabil gegen Umsortieren der Liste.
-- Geschrieben wird ausschließlich über die Service-Role (/api/drill-generate).
--
-- In der Supabase-SQL-Konsole ausführen. Idempotent.
-- ============================================================================

create table if not exists public.tr_drill_objects (
  id uuid primary key default gen_random_uuid(),
  unit_slug text not null,          -- an welche Trainingseinheit gekoppelt
  template_key text not null,       -- kanonische Reihenfolge der Vorlage (order.join('|'))
  obj text not null,                -- EIN zusätzliches Objekt für den Slot (reiner Text)
  created_at timestamptz not null default now(),
  unique (unit_slug, template_key, obj)   -- keine Dubletten je Vorlage
);

create index if not exists tr_drill_objects_unit_idx
  on public.tr_drill_objects (unit_slug);

alter table public.tr_drill_objects enable row level security;

-- Lesen: identisch zum Aufgaben-Pool (Vollzugang ODER Einheit ist gratis).
drop policy if exists "read drill objects" on public.tr_drill_objects;
create policy "read drill objects" on public.tr_drill_objects
  for select to authenticated, anon
  using (
    public.my_access() = 'full'
    or exists (
      select 1 from public.tr_units u
      where u.slug = tr_drill_objects.unit_slug and u.is_free
    )
  );

-- KEINE insert/update/delete-Policy -> nur die Service-Role (API-Route) schreibt.

-- ============================================================================
-- Kontrolle (optional): wie viele Objekte liegen je Einheit/Vorlage im Pool?
--   select unit_slug, template_key, count(*) from public.tr_drill_objects
--     group by 1, 2 order by 3 desc;
-- Zurückrollen:
--   drop table if exists public.tr_drill_objects;
-- ============================================================================
