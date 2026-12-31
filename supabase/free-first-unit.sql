-- ============================================================================
-- GRATIS-EINSTIEG: erste Einheit je Level dauerhaft frei (Content-Gate)
-- ----------------------------------------------------------------------------
-- Ziel (Babbel/Busuu-Stil): Ein frisch registrierter Gratis-Account
-- (access_scope='none', kein Trial mehr) darf PRO LEVEL die erste Video-Lektion
-- und die erste Trainingseinheit sehen – damit er echten Wert erlebt, bevor die
-- Abo-Wand am Wert-Moment kommt. Alles andere (restliche Lektionen/Einheiten,
-- Vokabel-Karten, Geschichten) bleibt hinter dem Abo.
--
-- WARUM SQL: Die Paywall wird SERVERSEITIG über RLS erzwungen
-- (lock-content-to-subscribers.sql, RESTRICTIVE-Policy require_subscription).
-- RESTRICTIVE-Policies verknüpfen mit UND – eine zusätzliche "erlaubende"
-- Policy kann das Loch NICHT aufmachen. Man MUSS die require_subscription-Policy
-- selbst umschreiben auf "... OR is_free". Reiner Code reicht nicht, weil der
-- Client mit dem öffentlichen Anon-Key liest.
--
-- GRATIS wird NUR für Videos (lessons) + Training (tr_units/tr_exercises)
-- geöffnet. Karten (fc_decks/fc_cards) und Geschichten (stories) bleiben zu.
--
-- Gratis-Inhalte brauchen weiterhin ein (kostenloses) Konto: die Basis-Policies
-- verlangen auth.uid() -> ausgeloggt sieht niemand etwas. Der Vor-Signup-Wert
-- läuft über die öffentliche /level-test-Seite (LevelTaste), nicht hier.
--
-- ⚠️  In der Supabase-SQL-Konsole ausführen und DANACH testen:
--       1) frischer Gratis-Account -> sieht PRO LEVEL genau die erste Lektion +
--          erste Trainingseinheit, sonst Paywall/Schloss
--       2) Trial / zahlend / Lehrer -> sieht ALLES
--       3) ausgeloggt               -> sieht nichts
--     Zurückrollen: Block ganz unten.
--     Idempotent: beliebig oft ausführbar (setzt die Gratis-Flags jedes Mal neu).
-- ============================================================================

-- 1) Gratis-Markierung an den Inhalts-Tabellen ------------------------------
alter table public.lessons  add column if not exists is_free boolean not null default false;
alter table public.tr_units add column if not exists is_free boolean not null default false;

-- 2) Gratis-Zeilen bestimmen (reset-then-apply = deterministisch) -----------
-- Lektionen: je Level die ERSTE (kleinste sort_order) + die ganze Intro-Stufe
-- ("Hier starten & Lerntipps" ist bewusst gratis).
update public.lessons set is_free = false where is_free;

update public.lessons set is_free = true
where id in (
  select id from (
    select id, row_number() over (partition by level order by sort_order, id) as rn
    from public.lessons
  ) s where s.rn = 1
);

update public.lessons set is_free = true where level = 'Intro';

-- Trainingseinheiten: je Level die erste (kleinste sort_order).
update public.tr_units set is_free = false where is_free;

update public.tr_units set is_free = true
where id in (
  select id from (
    select id, row_number() over (partition by level order by sort_order, id) as rn
    from public.tr_units
  ) s where s.rn = 1
);

-- 3) RLS: das Gratis-Loch in die Paywall schneiden --------------------------
-- Exakt die bestehende require_subscription-Policy, ergänzt um "OR is_free".
drop policy if exists require_subscription on public.lessons;
create policy require_subscription on public.lessons
  as restrictive for select
  using (public.my_access() = 'full' or is_free);

drop policy if exists require_subscription on public.tr_units;
create policy require_subscription on public.tr_units
  as restrictive for select
  using (public.my_access() = 'full' or is_free);

-- Aufgaben haben kein eigenes Level -> Gratis-Status von der Einheit erben.
drop policy if exists require_subscription on public.tr_exercises;
create policy require_subscription on public.tr_exercises
  as restrictive for select
  using (
    public.my_access() = 'full'
    or exists (
      select 1 from public.tr_units u
      where u.id = tr_exercises.unit_id and u.is_free
    )
  );

-- ============================================================================
-- KONTROLLE (optional ausführen): welche Zeilen sind gratis?
-- ----------------------------------------------------------------------------
-- select level, count(*) filter (where is_free) as gratis, count(*) as gesamt
--   from public.lessons group by level order by level;
-- select level, count(*) filter (where is_free) as gratis, count(*) as gesamt
--   from public.tr_units group by level order by level;

-- ============================================================================
-- ZURÜCKROLLEN (Gratis-Einstieg wieder schließen) ---------------------------
-- ----------------------------------------------------------------------------
-- drop policy if exists require_subscription on public.lessons;
-- create policy require_subscription on public.lessons
--   as restrictive for select using (public.my_access() = 'full');
-- drop policy if exists require_subscription on public.tr_units;
-- create policy require_subscription on public.tr_units
--   as restrictive for select using (public.my_access() = 'full');
-- drop policy if exists require_subscription on public.tr_exercises;
-- create policy require_subscription on public.tr_exercises
--   as restrictive for select using (public.my_access() = 'full');
-- (Die is_free-Spalten können bleiben; sie stören nichts.)
-- ============================================================================
