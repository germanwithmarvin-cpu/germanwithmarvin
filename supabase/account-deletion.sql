-- Optionales Audit-Log für Konto-Löschungen (Lehrerbereich → Students → „Danger zone").
-- Die Lösch-Route funktioniert AUCH OHNE diese Tabelle — der Audit-Eintrag ist
-- best-effort (schlägt er fehl, wird trotzdem gelöscht). Einmal in Supabase
-- ausführen, wenn du Löschungen protokollieren willst. Idempotent.
--
-- Geschrieben wird ausschließlich per Service-Role (umgeht RLS); gelesen nur von
-- Lehrer-Konten. Keine insert/update/delete-Policy → normale Rollen kommen nicht dran.

create table if not exists public.account_deletions (
  id               uuid primary key default gen_random_uuid(),
  deleted_user_id  uuid not null,
  deleted_email    text,
  deleted_by       uuid,
  deleted_by_email text,
  created_at       timestamptz not null default now()
);

alter table public.account_deletions enable row level security;

drop policy if exists "account_deletions teacher select" on public.account_deletions;
create policy "account_deletions teacher select" on public.account_deletions
  for select using (public.is_teacher());
