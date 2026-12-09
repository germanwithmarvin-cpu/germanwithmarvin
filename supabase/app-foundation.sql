-- ============================================================================
-- App-Fundament (Fritz-App, iOS/Android) – Meilenstein 1+2
-- ----------------------------------------------------------------------------
-- Rein ADDITIV und idempotent (mehrfach ausführbar). Löscht keine Daten.
-- Ändert für die Web-Plattform NICHTS am Zugang: my_access() bleibt unverändert.
--
--  1) FSRS-Lernstatus     fc_card_states.state / reps_total, fc_review_log-Zusatzfelder
--  2) Gratis-Decks        die ersten 5 A1-Pfad-Decks (über sort_order, re-seed-fest)
--  3) App-Zugang          app_entitlements + app_access() = 'pro' | 'free' | 'none'
--                         Pro bekommen: RevenueCat-Käufer, AKTIVE Stripe-Abonnenten
--                         (Monatsabo in paid_subscriptions + Jahres-Vorauszahlung),
--                         Lehrer. NICHT: 5-Tage-Trial, Codes, Demo, Gruppenkurs.
--  4) RLS                 Vokabeln/Grammatik lesbar für Web-'full' ODER App-'pro'
--                         ODER (eingeloggt + Gratis-Deck). Videos/Stories bleiben Web-only.
--  5) Signup              App-Registrierungen (Metadaten platform='app' bzw. mark_app_signup()) bekommen
--                         KEINEN 5-Tage-Web-Trial → fallen damit auch aus den Trial-Mails.
--  6) Streak + Tageslimit record_activity(), daily_usage()
--
-- VORHER prüfen – erwartet: fc_decks.id + fc_cards.deck_id = uuid,
-- fc_card_states.created_at vorhanden, fc_card_states.state fehlt oder ist text:
--   select table_name, column_name, data_type from information_schema.columns
--   where table_name in ('fc_card_states','fc_cards','fc_decks')
--     and column_name in ('created_at','state','deck_id','id')
--   order by 1, 2;
--
-- DANACH testen: siehe Block ganz unten.
-- ============================================================================


-- ---------------------------------------------------------------------------
-- 1) FSRS-Lernstatus
-- ---------------------------------------------------------------------------
-- Falls add-fsrs.sql noch nie lief: hier gleich mit nachziehen (idempotent).
alter table public.fc_card_states
  add column if not exists stability  double precision,
  add column if not exists difficulty double precision,
  add column if not exists state      text,
  add column if not exists reps_total int not null default 0,
  -- fehlte live (Abfrage 09.12.2026). Bestehende Zeilen bleiben NULL (= "nicht
  -- heute begonnen"), nur neue Zeilen bekommen den Zeitstempel. Damit greift
  -- auch das Web-Tageslimit DAILY_NEW_LIMIT (15 neue Karten/Tag) erstmals richtig.
  add column if not exists created_at timestamptz;
alter table public.fc_card_states alter column created_at set default now();

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fc_card_states_state_chk') then
    alter table public.fc_card_states
      add constraint fc_card_states_state_chk
      check (state is null or state in ('new', 'learning', 'review', 'relearning'));
  end if;
end $$;

-- Backfill, SELBSTREPARIEREND: korrigiert auch Zeilen, die alter Web-Code nach
-- dem ersten Lauf ohne Status geschrieben hat. Datei nach dem Web-Deploy
-- einfach noch einmal ausführen. Der neue Code erzeugt diese Kombinationen nie.
update public.fc_card_states
set state = case
  when repetitions >= 1 then 'review'
  when state in ('review', 'relearning') then 'relearning'
  when last_reviewed_at is not null then 'learning'
  else 'new'
end
where state is null
   or (repetitions >= 1 and state <> 'review')
   or (repetitions = 0 and state = 'review')
   or (state = 'new' and last_reviewed_at is not null);

-- reps_total = Anzahl aller Bewertungen (repetitions fällt bei "Again" auf 0).
update public.fc_card_states s
set reps_total = l.n
from (select user_id, card_id, count(*)::int as n from public.fc_review_log group by 1, 2) l
where l.user_id = s.user_id and l.card_id = s.card_id and s.reps_total < l.n;

-- Verlauf: Zusatzfelder für spätere FSRS-Gewichts-Optimierung (alle optional).
alter table public.fc_review_log
  add column if not exists state_before   text,
  add column if not exists elapsed_days   double precision,
  add column if not exists scheduled_days int,
  add column if not exists duration_ms    int,
  add column if not exists client         text;   -- 'web' | 'app'


-- ---------------------------------------------------------------------------
-- 2) Gratis-Decks: die ersten 5 veröffentlichten A1-Pfad-Decks
-- ---------------------------------------------------------------------------
-- Bewusst KEINE is_free-Spalte: die Seeds legen Decks neu an, eine Spalte wäre
-- danach weg. Die Rangfolge über sort_order übersteht Re-Seeds.
create or replace function public.app_free_deck_count()
returns int language sql immutable as $$ select 5 $$;

create or replace function public.free_deck_ids()
returns setof uuid
language sql stable security definer set search_path = public as $$
  select d.id
  from (
    select id, row_number() over (order by sort_order, id) as rn
    from public.fc_decks
    where level = 'A1'
      and coalesce(category, 'path') = 'path'
      and is_published
  ) d
  where d.rn <= public.app_free_deck_count();
$$;
grant execute on function public.free_deck_ids() to authenticated, anon;


-- ---------------------------------------------------------------------------
-- 3) App-Zugang
-- ---------------------------------------------------------------------------
-- Stammt aus add-stripe-customer.sql – hier sicherheitshalber, app_access() braucht sie.
alter table public.profiles add column if not exists stripe_customer_id text;

create table if not exists public.app_entitlements (
  user_id                 uuid not null references auth.users(id) on delete cascade,
  source                  text not null check (source in ('revenuecat', 'stripe_yearly', 'manual')),
  product_id              text,
  status                  text not null default 'active' check (status in ('active', 'expired')),
  expires_at              timestamptz,            -- NULL = unbefristet
  store                   text,                   -- APP_STORE | PLAY_STORE | stripe
  environment             text,                   -- PRODUCTION | SANDBOX
  original_transaction_id text,
  last_event_id           text,
  last_event_at           timestamptz,            -- gegen Webhooks in falscher Reihenfolge
  updated_at              timestamptz not null default now(),
  primary key (user_id, source)
);

alter table public.app_entitlements enable row level security;

-- Nutzer dürfen nur ihre eigenen Zeilen LESEN; geschrieben wird nur per Service-Role.
drop policy if exists app_entitlements_read_own on public.app_entitlements;
create policy app_entitlements_read_own on public.app_entitlements
  for select to authenticated using (user_id = auth.uid());

-- 'pro' | 'free' (eingeloggt) | 'none' (ausgeloggt)
create or replace function public.app_access()
returns text
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then 'none'
    when exists (
      select 1 from public.profiles p where p.id = auth.uid() and p.is_teacher
    ) then 'pro'
    when exists (
      select 1 from public.app_entitlements e
      where e.user_id = auth.uid()
        and e.status = 'active'
        and (e.expires_at is null or e.expires_at > now())
        -- Jahreszahlung hängt am Web-Zugang: wird der im Profil entzogen
        -- (Erstattung, manuell), endet auch App Pro.
        and (e.source <> 'stripe_yearly' or exists (
          select 1 from public.profiles p
          where p.id = e.user_id and p.access_scope = 'full' and p.access_expires_at > now()
        ))
    ) then 'pro'
    -- Aktives Stripe-Monatsabo: per Login-E-Mail ODER per am Konto gespeicherter
    -- Kundennummer (setzt der Stripe-Webhook beim eingeloggten Kauf). Eine Apple-
    -- Relay-Adresse ist ein ANDERES Konto – dafür muss die App per
    -- auth.linkIdentity() Apple an das bestehende Web-Konto hängen.
    when exists (
      select 1 from public.paid_subscriptions ps
      where ps.status in ('active', 'trialing')
        and (
          lower(ps.email) = lower(auth.jwt() ->> 'email')
          or ps.stripe_customer_id = (select p.stripe_customer_id from public.profiles p where p.id = auth.uid())
        )
    ) then 'pro'
    else 'free'
  end;
$$;
grant execute on function public.app_access() to authenticated, anon;

-- Für die App: Zugang + Quelle + Ablauf in einem Aufruf.
create or replace function public.app_access_details()
returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'access', public.app_access(),
    'free_deck_count', public.app_free_deck_count(),
    'entitlements', coalesce((
      select json_agg(json_build_object('source', e.source, 'status', e.status, 'expires_at', e.expires_at, 'product_id', e.product_id))
      from public.app_entitlements e where e.user_id = auth.uid()
    ), '[]'::json)
  );
$$;
grant execute on function public.app_access_details() to authenticated;

-- Backfill: bestehende Jahres-Vorauszahlungen (Stripe, Einmalzahlung, 365 Tage).
-- Sie stehen bisher nur als profiles.access_expires_at. Erkennungsmerkmal:
-- Zugang läuft noch > 90 Tage (Trial = 5, Codes = Tage, Gruppenkurs = 70) und
-- der Nutzer ist kein Gruppenkurs-Teilnehmer. VORHER SICHTEN:
--   select p.id, u.email, p.access_expires_at from public.profiles p join auth.users u on u.id = p.id
--   where p.access_scope = 'full' and p.access_expires_at > now() + interval '90 days';
-- Künftige Jahreszahlungen schreibt der Stripe-Webhook direkt in app_entitlements.
do $$
declare
  v_has_courses boolean := to_regclass('public.course_enrollments') is not null;
begin
  execute format($q$
    insert into public.app_entitlements (user_id, source, product_id, status, expires_at, store, environment)
    select p.id, 'stripe_yearly', 'web_yearly_backfill', 'active', p.access_expires_at, 'stripe', 'PRODUCTION'
    from public.profiles p
    where p.access_scope = 'full'
      and p.access_expires_at > now() + interval '90 days'
      and not coalesce(p.is_teacher, false)
      %s
    on conflict (user_id, source) do nothing
  $q$, case when v_has_courses
         then 'and not exists (select 1 from public.course_enrollments ce where ce.user_id = p.id)'
         else '' end);
end $$;


-- Kundennummer für bestehende Monats-Abonnenten am Konto nachtragen (gleiche E-Mail).
update public.profiles p
set stripe_customer_id = ps.stripe_customer_id
from public.paid_subscriptions ps
join auth.users u on lower(u.email) = lower(ps.email)
where u.id = p.id
  and p.stripe_customer_id is null
  and ps.stripe_customer_id is not null;


-- ---------------------------------------------------------------------------
-- 4) RLS: Vokabeln & Grammatik für App-Pro und Gratis-Decks öffnen
-- ---------------------------------------------------------------------------
-- (select f()) statt f() → Postgres wertet die Funktion EINMAL pro Abfrage aus,
-- nicht pro Zeile.
drop policy if exists require_subscription on public.fc_decks;
create policy require_subscription on public.fc_decks
  as restrictive for select
  using (
    (select public.my_access()) = 'full'
    or (select public.app_access()) = 'pro'
    or (auth.uid() is not null and id in (select public.free_deck_ids()))
  );

drop policy if exists require_subscription on public.fc_cards;
create policy require_subscription on public.fc_cards
  as restrictive for select
  using (
    (select public.my_access()) = 'full'
    or (select public.app_access()) = 'pro'
    or (auth.uid() is not null and deck_id in (select public.free_deck_ids()))
  );

drop policy if exists require_subscription on public.tr_units;
create policy require_subscription on public.tr_units
  as restrictive for select
  using ((select public.my_access()) = 'full' or (select public.app_access()) = 'pro');

drop policy if exists require_subscription on public.tr_exercises;
create policy require_subscription on public.tr_exercises
  as restrictive for select
  using ((select public.my_access()) = 'full' or (select public.app_access()) = 'pro');

-- stories / lessons: unverändert (nur Web-'full').


-- ---------------------------------------------------------------------------
-- 5) Signup: App-Registrierungen ohne Web-Trial
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists signup_platform text;  -- 'web' (NULL) | 'app'

-- Basis: signup-source.sql (Trial + Opt-in + Herkunft). Neu: platform='app'
-- → kein 5-Tage-Vollzugang (die App hat ihr eigenes Free-Tier). Ohne
-- access_expires_at fällt das Konto automatisch aus trial_email_candidates()
-- (die Trial-Mails nennen Web-Preise, das wäre in der App nicht erlaubt).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer as $$
declare
  v_app boolean := coalesce(new.raw_user_meta_data ->> 'platform', '') = 'app';
begin
  insert into public.profiles (
    id, full_name, marketing_consent, access_scope, access_expires_at,
    signup_source, signup_medium, signup_campaign, signup_gclid, signup_referrer, signup_ref,
    signup_platform
  )
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    coalesce((new.raw_user_meta_data ->> 'marketing_consent')::boolean, false),
    case when v_app then 'none' else 'full' end,   -- access_scope ist NOT NULL
    case when v_app then null else now() + interval '5 days' end,
    nullif(new.raw_user_meta_data ->> 'utm_source',   ''),
    nullif(new.raw_user_meta_data ->> 'utm_medium',   ''),
    nullif(new.raw_user_meta_data ->> 'utm_campaign', ''),
    nullif(new.raw_user_meta_data ->> 'gclid',        ''),
    nullif(new.raw_user_meta_data ->> 'referrer',     ''),
    nullif(new.raw_user_meta_data ->> 'ref',          ''),
    case when v_app then 'app' else null end
  );
  return new;
end;
$$;

-- Apple-/Google-Login in der App (signInWithIdToken) kann KEINE Metadaten
-- mitschicken → der Trigger hält das Konto für eine Web-Registrierung. Die App
-- ruft deshalb direkt nach JEDEM Login supabase.rpc('mark_app_signup') auf.
-- Wirkt nur bei brandneuen Konten (< 10 Min.) mit dem automatischen 5-Tage-
-- Trial und kann nur die EIGENEN Rechte verringern → Missbrauch harmlos.
create or replace function public.mark_app_signup()
returns void
language sql security definer set search_path = public as $$
  update public.profiles p
     set signup_platform = 'app', access_scope = 'none', access_expires_at = null
   where p.id = auth.uid()
     and p.signup_platform is null
     and not coalesce(p.is_teacher, false)
     and p.access_scope = 'full'
     and p.access_expires_at is not null
     and p.access_expires_at <= now() + interval '5 days'
     and exists (select 1 from auth.users u where u.id = p.id and u.created_at > now() - interval '10 minutes');
$$;
revoke all on function public.mark_app_signup() from public, anon;
grant execute on function public.mark_app_signup() to authenticated;


-- ---------------------------------------------------------------------------
-- 6) Streak + Tageslimit
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists current_streak   int not null default 0,
  add column if not exists longest_streak   int not null default 0,
  add column if not exists last_active_date date,
  add column if not exists tz               text;

-- Bei jeder Lernaktivität aufrufen (Karte bewertet, Übung beantwortet).
-- Mehrfach pro Tag harmlos. Liefert den Stand für Fritz' Länge.
create or replace function public.record_activity(p_tz text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  uid     uuid := auth.uid();
  v_tz    text;
  v_today date;
  p       record;
  v_cur   int;
  v_ext   boolean := false;
begin
  if uid is null then
    return json_build_object('ok', false);
  end if;

  select * into p from public.profiles where id = uid for update;
  if not found then
    return json_build_object('ok', false);
  end if;

  v_tz := coalesce(nullif(p_tz, ''), p.tz, 'UTC');
  begin
    v_today := (now() at time zone v_tz)::date;   -- ungültige Zeitzone → UTC
  exception when others then
    v_tz := 'UTC';
    v_today := (now() at time zone 'UTC')::date;
  end;

  if p.last_active_date = v_today then
    v_cur := p.current_streak;
  elsif p.last_active_date = v_today - 1 then
    v_cur := p.current_streak + 1; v_ext := true;
  else
    v_cur := 1; v_ext := true;
  end if;

  update public.profiles
  set current_streak   = v_cur,
      longest_streak   = greatest(coalesce(p.longest_streak, 0), v_cur),
      last_active_date = v_today,
      tz               = v_tz
  where id = uid;

  return json_build_object(
    'ok', true,
    'current_streak', v_cur,
    'longest_streak', greatest(coalesce(p.longest_streak, 0), v_cur),
    'extended_today', v_ext
  );
end;
$$;
grant execute on function public.record_activity(text) to authenticated;

-- Streak lesen, ohne ihn zu verändern (0, wenn gestern UND heute nichts gelernt).
create or replace function public.my_streak()
returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'current_streak', case
      when p.last_active_date >= (now() at time zone coalesce(p.tz, 'UTC'))::date - 1 then p.current_streak
      else 0 end,
    'longest_streak', p.longest_streak,
    'last_active_date', p.last_active_date
  )
  from public.profiles p where p.id = auth.uid();
$$;
grant execute on function public.my_streak() to authenticated;

-- Heutiger Verbrauch (für das Free-Tageslimit in der App).
create or replace function public.daily_usage(p_tz text default null)
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  uid     uuid := auth.uid();
  v_tz    text;
  v_start timestamptz;
begin
  if uid is null then
    return json_build_object('ok', false);
  end if;
  select coalesce(nullif(p_tz, ''), tz, 'UTC') into v_tz from public.profiles where id = uid;
  begin
    v_start := ((now() at time zone coalesce(v_tz, 'UTC'))::date)::timestamp at time zone coalesce(v_tz, 'UTC');
  exception when others then
    v_start := ((now() at time zone 'UTC')::date)::timestamp at time zone 'UTC';
  end;

  return json_build_object(
    'ok', true,
    'access', public.app_access(),
    'reviews_today',   (select count(*) from public.fc_review_log r where r.user_id = uid and r.reviewed_at >= v_start),
    'new_cards_today', (select count(*) from public.fc_card_states s where s.user_id = uid and s.created_at >= v_start),
    'drills_today',    (select count(*) from public.tr_attempts a where a.user_id = uid and a.created_at >= v_start)
  );
end;
$$;
grant execute on function public.daily_usage(text) to authenticated;


select $$app-foundation.sql angewandt$$ as status;

-- ============================================================================
-- TESTS (nach dem Ausführen)
-- ----------------------------------------------------------------------------
--  a) Gratis-Decks – sollte die 5 ersten A1-Decks zeigen:
--       select d.sort_order, d.title from public.fc_decks d
--       where d.id in (select public.free_deck_ids()) order by d.sort_order;
--  b) Web unverändert: Lehrer-/zahlender Account sieht im Web weiter alles,
--     frischer Web-Account bekommt weiter 5 Tage Trial.
--  c) Abgelaufener Web-Account (Paywall im Web bleibt!) kann per API jetzt nur
--     die 5 Gratis-Decks lesen – das ist so gewollt (App-Free-Tier).
--  d) Status-Verteilung:
--       select state, count(*) from public.fc_card_states group by 1;
--
-- ZURÜCKROLLEN der Zugriffsänderung (alte Policies aus lock-content-to-subscribers.sql):
--   lock-content-to-subscribers.sql erneut ausführen. Alles andere ist additiv.
-- ============================================================================
