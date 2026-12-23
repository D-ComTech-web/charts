-- Vantick initial schema (Supabase / Postgres)
-- Every user-owned table has Row Level Security enabled with owner-only policies.
-- IDs for user content are text so the client can generate sortable IDs offline and sync them later.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users) + preferences
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles for select using (auth.uid() = id);
create policy "profiles_insert_own" on public.profiles for insert with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

-- Create a profile row automatically when a user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'display_name', split_part(coalesce(new.email, ''), '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;
create policy "user_preferences_all_own" on public.user_preferences
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists user_preferences_updated_at on public.user_preferences;
create trigger user_preferences_updated_at before update on public.user_preferences
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Watchlists
-- ---------------------------------------------------------------------------

create table if not exists public.watchlists (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists watchlists_user_idx on public.watchlists(user_id, position);

alter table public.watchlists enable row level security;
create policy "watchlists_all_own" on public.watchlists
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists watchlists_updated_at on public.watchlists;
create trigger watchlists_updated_at before update on public.watchlists
for each row execute function public.set_updated_at();

create table if not exists public.watchlist_items (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  watchlist_id text not null references public.watchlists(id) on delete cascade,
  provider text not null check (provider in ('binance', 'yahoo', 'demo')),
  symbol text not null,
  note text,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (watchlist_id, provider, symbol)
);
create index if not exists watchlist_items_user_idx on public.watchlist_items(user_id, watchlist_id, position);

alter table public.watchlist_items enable row level security;
create policy "watchlist_items_all_own" on public.watchlist_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Chart layouts, drawings, indicator presets
-- ---------------------------------------------------------------------------

create table if not exists public.chart_layouts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  data jsonb not null default '{}'::jsonb,
  saved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chart_layouts_user_idx on public.chart_layouts(user_id, saved_at desc);

alter table public.chart_layouts enable row level security;
create policy "chart_layouts_all_own" on public.chart_layouts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists chart_layouts_updated_at on public.chart_layouts;
create trigger chart_layouts_updated_at before update on public.chart_layouts
for each row execute function public.set_updated_at();

create table if not exists public.chart_drawings (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('binance', 'yahoo', 'demo')),
  symbol text not null,
  timeframe text not null,
  context_key text not null,
  data jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, context_key)
);
create index if not exists chart_drawings_user_idx on public.chart_drawings(user_id, context_key);

alter table public.chart_drawings enable row level security;
create policy "chart_drawings_all_own" on public.chart_drawings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.indicator_presets (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  data jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.indicator_presets enable row level security;
create policy "indicator_presets_all_own" on public.indicator_presets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Scanner presets
-- ---------------------------------------------------------------------------

create table if not exists public.scanner_presets (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  provider text not null check (provider in ('binance', 'yahoo', 'demo')),
  timeframe text not null,
  bias text not null default 'all' check (bias in ('all', 'bullish', 'bearish', 'neutral')),
  min_score numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.scanner_presets enable row level security;
create policy "scanner_presets_all_own" on public.scanner_presets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Alerts + alert events
-- ---------------------------------------------------------------------------

create table if not exists public.alerts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  provider text not null check (provider in ('binance', 'yahoo', 'demo')),
  symbol text not null,
  timeframe text not null,
  condition_type text not null,
  threshold double precision,
  params jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  state jsonb not null default '{}'::jsonb,
  last_triggered_at timestamptz,
  last_observed double precision,
  last_message text,
  trigger_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists alerts_user_idx on public.alerts(user_id, created_at desc);
create index if not exists alerts_active_idx on public.alerts(active) where active = true;

alter table public.alerts enable row level security;
create policy "alerts_all_own" on public.alerts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists alerts_updated_at on public.alerts;
create trigger alerts_updated_at before update on public.alerts
for each row execute function public.set_updated_at();

create table if not exists public.alert_events (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  alert_id text not null references public.alerts(id) on delete cascade,
  alert_name text not null,
  provider text not null,
  symbol text not null,
  timeframe text not null,
  condition_type text not null,
  message text not null,
  observed double precision,
  triggered_at timestamptz not null default now()
);
create index if not exists alert_events_user_idx on public.alert_events(user_id, triggered_at desc);
create index if not exists alert_events_alert_idx on public.alert_events(alert_id, triggered_at desc);

alter table public.alert_events enable row level security;
create policy "alert_events_all_own" on public.alert_events
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Journal
-- ---------------------------------------------------------------------------

create table if not exists public.journal_trades (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null,
  direction text not null check (direction in ('long', 'short')),
  status text not null check (status in ('open', 'closed')),
  opened_at timestamptz not null,
  closed_at timestamptz,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists journal_trades_user_idx on public.journal_trades(user_id, opened_at desc);

alter table public.journal_trades enable row level security;
create policy "journal_trades_all_own" on public.journal_trades
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists journal_trades_updated_at on public.journal_trades;
create trigger journal_trades_updated_at before update on public.journal_trades
for each row execute function public.set_updated_at();

create table if not exists public.journal_attachments (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  trade_id text not null references public.journal_trades(id) on delete cascade,
  storage_path text not null,
  file_name text,
  created_at timestamptz not null default now()
);
create index if not exists journal_attachments_user_idx on public.journal_attachments(user_id, trade_id);

alter table public.journal_attachments enable row level security;
create policy "journal_attachments_all_own" on public.journal_attachments
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Private bucket for trade screenshots; each object lives under the owner's uid folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('journal-screenshots', 'journal-screenshots', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "journal_screenshots_select_own" on storage.objects
  for select using (bucket_id = 'journal-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "journal_screenshots_insert_own" on storage.objects
  for insert with check (bucket_id = 'journal-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "journal_screenshots_update_own" on storage.objects
  for update using (bucket_id = 'journal-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "journal_screenshots_delete_own" on storage.objects
  for delete using (bucket_id = 'journal-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- AI conversations
-- ---------------------------------------------------------------------------

create table if not exists public.ai_conversations (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  provider text not null check (provider in ('binance', 'yahoo', 'demo')),
  symbol text not null,
  timeframe text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_conversations_user_idx on public.ai_conversations(user_id, updated_at desc);

alter table public.ai_conversations enable row level security;
create policy "ai_conversations_all_own" on public.ai_conversations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists ai_conversations_updated_at on public.ai_conversations;
create trigger ai_conversations_updated_at before update on public.ai_conversations
for each row execute function public.set_updated_at();

create table if not exists public.ai_messages (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id text not null references public.ai_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  error boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists ai_messages_user_idx on public.ai_messages(user_id, conversation_id, created_at);

alter table public.ai_messages enable row level security;
create policy "ai_messages_all_own" on public.ai_messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
