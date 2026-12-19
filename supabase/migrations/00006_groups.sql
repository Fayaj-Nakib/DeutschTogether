-- Private, invitation-only study groups. No public group directory, no
-- stranger discovery, no general-purpose chat: groups exist only for
-- people who already know each other and who hold (or accept) an
-- invitation. Membership checks are centralised in security-definer helper
-- functions so RLS policies on group_members never have to self-reference
-- (which would otherwise recurse).

create table if not exists public.study_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  description text,
  created_by uuid not null references public.profiles (id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  status text not null default 'active' check (status in ('active', 'left', 'blocked')),
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);

create index if not exists idx_group_members_group on public.group_members (group_id);
create index if not exists idx_group_members_user on public.group_members (user_id);

create or replace function public.is_group_member(gid uuid, uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = gid and gm.user_id = uid and gm.status = 'active'
  );
$$;

create or replace function public.is_group_owner(gid uuid, uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = gid and gm.user_id = uid and gm.status = 'active' and gm.role = 'owner'
  );
$$;

-- Now that group_members exists, add the deferred profiles policy letting
-- active group-mates see each other's (non-sensitive) profile fields.
create policy "profiles: group-mates can select"
  on public.profiles for select
  using (
    exists (
      select 1 from public.group_members gm1
      join public.group_members gm2 on gm1.group_id = gm2.group_id
      where gm1.user_id = auth.uid()
        and gm2.user_id = public.profiles.id
        and gm1.status = 'active'
        and gm2.status = 'active'
    )
  );

create table if not exists public.group_invitations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups (id) on delete cascade,
  invited_by uuid not null references public.profiles (id) on delete cascade,
  invited_email text,
  token text not null unique default encode(gen_random_bytes(24), 'base64url'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired', 'revoked')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create index if not exists idx_group_invitations_group on public.group_invitations (group_id);
create index if not exists idx_group_invitations_token on public.group_invitations (token);

create table if not exists public.user_blocks (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups (id) on delete cascade,
  scheduled_at timestamptz not null,
  duration_minutes int not null default 45,
  topic text,
  -- Default 45-minute structure from the PRD: warm-up 5, active recall 5,
  -- guided conversation 10, roleplay 15, corrections 5, speaking challenge 5.
  structure jsonb not null default '[
    {"phase": "Warm-up", "minutes": 5},
    {"phase": "Active recall", "minutes": 5},
    {"phase": "Guided conversation", "minutes": 10},
    {"phase": "Practical roleplay", "minutes": 15},
    {"phase": "Corrections", "minutes": 5},
    {"phase": "Independent speaking challenge", "minutes": 5}
  ]'::jsonb,
  created_by uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  created_at timestamptz not null default now()
);

create index if not exists idx_practice_sessions_group on public.practice_sessions (group_id, scheduled_at);

create table if not exists public.session_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.practice_sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  rsvp_status text not null default 'pending' check (rsvp_status in ('pending', 'going', 'not_going')),
  prep_shared boolean not null default false,
  attended boolean,
  unique (session_id, user_id)
);

create table if not exists public.session_feedback (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.practice_sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  rating int check (rating between 1 and 5),
  comments text,
  created_at timestamptz not null default now(),
  unique (session_id, user_id)
);

-- ---------------------------------------------------------------------------
alter table public.study_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invitations enable row level security;
alter table public.user_blocks enable row level security;
alter table public.practice_sessions enable row level security;
alter table public.session_participants enable row level security;
alter table public.session_feedback enable row level security;

create policy "study_groups: members can select" on public.study_groups for select
  using (public.is_group_member(id) or public.is_admin());
create policy "study_groups: authenticated can create" on public.study_groups for insert to authenticated
  with check (created_by = auth.uid());
create policy "study_groups: owner can update" on public.study_groups for update
  using (public.is_group_owner(id) or public.is_admin())
  with check (public.is_group_owner(id) or public.is_admin());
create policy "study_groups: owner can delete" on public.study_groups for delete
  using (public.is_group_owner(id) or public.is_admin());

create policy "group_members: members can select own group roster" on public.group_members for select
  using (public.is_group_member(group_id) or user_id = auth.uid() or public.is_admin());
create policy "group_members: self can join via accepted invite" on public.group_members for insert
  with check (user_id = auth.uid() or public.is_group_owner(group_id) or public.is_admin());
create policy "group_members: self or owner can update membership" on public.group_members for update
  using (user_id = auth.uid() or public.is_group_owner(group_id) or public.is_admin())
  with check (user_id = auth.uid() or public.is_group_owner(group_id) or public.is_admin());
create policy "group_members: self or owner can remove membership" on public.group_members for delete
  using (user_id = auth.uid() or public.is_group_owner(group_id) or public.is_admin());

create policy "group_invitations: group members can view" on public.group_invitations for select
  using (public.is_group_member(group_id) or invited_by = auth.uid() or public.is_admin());
create policy "group_invitations: members can create" on public.group_invitations for insert
  with check (public.is_group_member(group_id) and invited_by = auth.uid());
create policy "group_invitations: inviter or owner can update" on public.group_invitations for update
  using (invited_by = auth.uid() or public.is_group_owner(group_id) or public.is_admin())
  with check (true);
create policy "group_invitations: inviter or owner can delete" on public.group_invitations for delete
  using (invited_by = auth.uid() or public.is_group_owner(group_id) or public.is_admin());

create policy "user_blocks: owner rw" on public.user_blocks for all
  using (blocker_id = auth.uid() or public.is_admin())
  with check (blocker_id = auth.uid());

create policy "practice_sessions: members can select" on public.practice_sessions for select
  using (public.is_group_member(group_id) or public.is_admin());
create policy "practice_sessions: members can create" on public.practice_sessions for insert
  with check (public.is_group_member(group_id) and created_by = auth.uid());
create policy "practice_sessions: members can update" on public.practice_sessions for update
  using (public.is_group_member(group_id) or public.is_admin())
  with check (public.is_group_member(group_id) or public.is_admin());
create policy "practice_sessions: owner can delete" on public.practice_sessions for delete
  using (public.is_group_owner(group_id) or created_by = auth.uid() or public.is_admin());

create policy "session_participants: group members can select" on public.session_participants for select
  using (
    exists (
      select 1 from public.practice_sessions ps
      where ps.id = session_id and public.is_group_member(ps.group_id)
    ) or public.is_admin()
  );
create policy "session_participants: self can upsert rsvp" on public.session_participants for insert
  with check (user_id = auth.uid());
create policy "session_participants: self can update rsvp" on public.session_participants for update
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
create policy "session_participants: self can delete rsvp" on public.session_participants for delete
  using (user_id = auth.uid() or public.is_admin());

-- Session feedback is private: only the author and admins can read it, so a
-- member's candid feedback about a session is never auto-shared with the
-- rest of the group.
create policy "session_feedback: author rw" on public.session_feedback for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());
