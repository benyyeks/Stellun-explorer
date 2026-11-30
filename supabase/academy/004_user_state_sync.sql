-- Academy study data across devices (run once in the Supabase SQL editor).
-- Holds one row per saved key for each signed-in student: workspaces, preferences, reminders,
-- the book index, and per-book highlights and chat. Each student can only see their own rows.
create table if not exists public.academy_user_state (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key),
  constraint academy_user_state_size check (octet_length(value::text) <= 2000000)
);

alter table public.academy_user_state enable row level security;

drop policy if exists "academy_user_state read own" on public.academy_user_state;
create policy "academy_user_state read own" on public.academy_user_state
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "academy_user_state insert own" on public.academy_user_state;
create policy "academy_user_state insert own" on public.academy_user_state
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "academy_user_state update own" on public.academy_user_state;
create policy "academy_user_state update own" on public.academy_user_state
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "academy_user_state delete own" on public.academy_user_state;
create policy "academy_user_state delete own" on public.academy_user_state
  for delete to authenticated using (auth.uid() = user_id);

grant select, insert, update, delete on public.academy_user_state to authenticated;

notify pgrst, 'reload schema';
