-- JetEdit 0.2.0 — tables for cloud accounts, teams and friends.
-- Run this once in the Supabase SQL editor.

create extension if not exists "pgcrypto";

-- --- rights ----------------------------------------------------------------
-- The API roles need table rights. RLS policies then limit the rows.
-- A guest (anon) gets nothing: the app asks guests to sign in first.

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;

-- --- profiles --------------------------------------------------------------
-- One row per account: id, name, email, avatar and how the person signed in.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null default '',
  avatar_url text,
  provider text not null default 'email' check (provider in ('email', 'google', 'github')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles: read" on public.profiles;
create policy "profiles: read" on public.profiles
  for select to authenticated using (true);

drop policy if exists "profiles: insert own" on public.profiles;
create policy "profiles: insert own" on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- The profile row appears as soon as the account is made, by email or OAuth.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email, avatar_url, provider)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'name',
      new.raw_user_meta_data ->> 'full_name',
      split_part(coalesce(new.email, 'user'), '@', 1)
    ),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'),
    coalesce(new.raw_app_meta_data ->> 'provider', 'email')
  )
  on conflict (id) do update set
    name = excluded.name,
    email = excluded.email,
    avatar_url = excluded.avatar_url,
    provider = excluded.provider;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert or update on auth.users
  for each row execute function public.handle_new_user();

-- --- teams -----------------------------------------------------------------

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  invited_by uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  status text not null default 'invited' check (status in ('invited', 'active')),
  created_at timestamptz not null default now(),
  -- One row per person per team: a second invitation is impossible.
  primary key (team_id, user_id)
);

alter table public.teams enable row level security;
alter table public.team_members enable row level security;

-- Helper: avoids asking team_members inside a team_members policy (recursion).
create or replace function public.is_team_member(t uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.team_members m
    where m.team_id = t and m.user_id = auth.uid() and m.status = 'active'
  );
$$;

drop policy if exists "teams: read" on public.teams;
create policy "teams: read" on public.teams
  for select to authenticated
  using (owner_id = auth.uid() or public.is_team_member(id));

drop policy if exists "teams: insert own" on public.teams;
create policy "teams: insert own" on public.teams
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "teams: update owner" on public.teams;
create policy "teams: update owner" on public.teams
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "teams: delete owner" on public.teams;
create policy "teams: delete owner" on public.teams
  for delete to authenticated using (owner_id = auth.uid());

drop policy if exists "members: read" on public.team_members;
create policy "members: read" on public.team_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_team_member(team_id));

drop policy if exists "members: insert" on public.team_members;
create policy "members: insert" on public.team_members
  for insert to authenticated
  with check (
    -- The owner joins their own new team.
    (
      user_id = auth.uid()
      and status = 'active'
      and exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
    )
    or
    -- Members invite other people.
    (
      invited_by = auth.uid()
      and user_id <> auth.uid()
      and status = 'invited'
      and (
        exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
        or public.is_team_member(team_id)
      )
    )
  );

drop policy if exists "members: answer" on public.team_members;
create policy "members: answer" on public.team_members
  for update to authenticated
  using (user_id = auth.uid() or invited_by = auth.uid())
  with check (user_id = auth.uid() or invited_by = auth.uid());

drop policy if exists "members: leave" on public.team_members;
create policy "members: leave" on public.team_members
  for delete to authenticated
  using (user_id = auth.uid() or invited_by = auth.uid());

-- Anti-spam: no more than 10 open outgoing invitations per person.
create or replace function public.check_invite_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  open_count int;
begin
  if new.status = 'invited' then
    select count(*) into open_count
    from public.team_members m
    where m.invited_by = new.invited_by
      and m.status = 'invited'
      and not (m.team_id = new.team_id and m.user_id = new.user_id);

    if open_count >= 10 then
      raise exception 'Слишком много непринятых приглашений: не больше 10';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists team_members_invite_limit on public.team_members;
create trigger team_members_invite_limit
  before insert or update on public.team_members
  for each row execute function public.check_invite_limit();

-- --- friends ---------------------------------------------------------------

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users (id) on delete cascade,
  addressee_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active')),
  created_at timestamptz not null default now(),
  check (requester_id <> addressee_id)
);

-- One link between two people, in either direction.
create unique index if not exists friendships_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

alter table public.friendships enable row level security;

drop policy if exists "friends: read" on public.friendships;
create policy "friends: read" on public.friendships
  for select to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

drop policy if exists "friends: ask" on public.friendships;
create policy "friends: ask" on public.friendships
  for insert to authenticated
  with check (requester_id = auth.uid() and status = 'pending');

drop policy if exists "friends: answer" on public.friendships;
create policy "friends: answer" on public.friendships
  for update to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid())
  with check (requester_id = auth.uid() or addressee_id = auth.uid());

drop policy if exists "friends: remove" on public.friendships;
create policy "friends: remove" on public.friendships
  for delete to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

-- --- rights again ----------------------------------------------------------
-- Tables and functions made above get their rights here, so a second run of
-- this file repairs a project where the API roles had no access.

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated, service_role;
