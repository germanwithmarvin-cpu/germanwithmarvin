-- ============================================================================
-- Kursbereich (/course): eingeloggter Schüler darf seine EIGENE Einschreibung lesen
-- Im Supabase SQL-Editor "Run". Idempotent.
-- Nur SELECT der eigenen Zeile (user_id = auth.uid()). Inserts/Updates bleiben
-- service_role (nur der Stripe-Webhook schreibt) -> keine Rechteausweitung.
-- ============================================================================

alter table public.course_enrollments enable row level security;

drop policy if exists "own course enrollment readable" on public.course_enrollments;
create policy "own course enrollment readable"
  on public.course_enrollments for select
  to authenticated
  using (user_id = auth.uid());

select 'course-area.sql angewandt' as status;
