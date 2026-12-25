-- Leveling — Free Supabase PostgreSQL + Auth Schema with Row-Level Security (RLS)
-- Run this once inside Supabase Dashboard -> SQL Editor -> New query -> Run.

-- 1. User profiles (strictly scoped to auth.uid())
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text,
  age integer check (age is null or (age >= 13 and age <= 120)),
  gender text,
  goal text,
  goal_mode text check (goal_mode is null or goal_mode in ('gain', 'loss', 'maintain')),
  activity_level text default 'Beginner',
  diet_type text default 'nonveg' check (diet_type in ('veg', 'vegan', 'nonveg')),
  training_mode text default 'gym' check (training_mode in ('gym', 'home')),
  gym_frequency integer default 3 check (gym_frequency between 1 and 6),
  height_cm numeric(5, 1) check (height_cm is null or (height_cm >= 120 and height_cm <= 230)),
  weight_kg numeric(5, 1) check (weight_kg is null or (weight_kg >= 30 and weight_kg <= 350)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Users can delete own profile"
  on public.profiles for delete
  using (auth.uid() = id);

-- Auto-create an empty profile row when a new user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Workout logs
create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workout_name text not null,
  workout_type text default 'Strength',
  duration_minutes integer,
  exercises jsonb not null default '[]'::jsonb,
  logged_at timestamptz not null default now()
);

alter table public.workouts enable row level security;

create policy "Users manage own workouts"
  on public.workouts for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Food logs
create table if not exists public.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  log_date date not null default current_date,
  name text not null,
  meal text,
  calories numeric(7, 1) default 0,
  protein_g numeric(6, 1) default 0,
  carbs_g numeric(6, 1) default 0,
  fat_g numeric(6, 1) default 0,
  created_at timestamptz not null default now()
);

alter table public.food_logs enable row level security;

create policy "Users manage own food logs"
  on public.food_logs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Dated body stats
create table if not exists public.body_stats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  recorded_date date not null,
  weight_kg numeric(5, 1) not null check (weight_kg between 30 and 350),
  height_cm numeric(5, 1) not null check (height_cm between 120 and 230),
  unique (user_id, recorded_date)
);

alter table public.body_stats enable row level security;

create policy "Users manage own body stats"
  on public.body_stats for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
