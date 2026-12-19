-- Bug found by tests/integration/rls.test.js: creating a study_groups row
-- and immediately .select()-ing it back (standard Supabase insert-then-
-- return pattern) failed under RLS, because the creator is not yet a row
-- in group_members at that instant (that insert happens right after, in
-- the same client-side flow). The SELECT policy must also allow the
-- creator to read their own just-created group.

drop policy if exists "study_groups: members can select" on public.study_groups;

create policy "study_groups: members or creator can select" on public.study_groups for select
  using (public.is_group_member(id) or created_by = auth.uid() or public.is_admin());
