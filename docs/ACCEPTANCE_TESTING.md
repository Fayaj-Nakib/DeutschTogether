# Hosted Acceptance Testing Checklist

A by-hand checklist for exercising **every significant application module** against the real
deployed site (`https://deutsch.fayajnakib.com`), safely. This is a superset of
`DEPLOYMENT_CHECKLIST.md` section E's smaller smoke test -- that section stays as the minimal
"did the deploy actually work" check; this document is for a fuller pre-launch pass, and for
re-running after any change that touches auth, RLS, or a user-facing flow.

**Ground rules, no exceptions:**

- Never run `npm run test` or `npm run test:e2e` against this URL -- those suites create and
  tear down data with a service-role key and assume a disposable local/staging database. Every
  check below is a human clicking through the real UI with a real browser session.
- Use one or two **disposable test accounts** created through this checklist itself (see Module 1)
  -- never reuse a real learner's account, and never promote a real learner to admin for the sake
  of testing.
- Every destructive-looking action below (delete account, decline invitation, revoke invitation)
  is scoped to target only data this checklist itself created in the current pass. If a step
  would touch anything else, stop and re-read it -- it's written wrong.
- Do not use the Supabase SQL editor or any service-role key during this checklist. If a module
  can't be reached through the app's own UI, that's a finding, not a reason to reach for the
  service role.
- If any step fails, stop, record it as a blocker, and don't continue past it assuming later
  steps are unaffected -- auth and RLS issues especially tend to cascade.

## 0. Before starting

- [ ] Confirm which admin account will grant the first test account's beta invitation (this must
      already be an existing admin on the production project -- see
      `DEPLOYMENT_CHECKLIST.md` section A).
- [ ] Have two throwaway email addresses available that you control and can receive mail at (a
      "+tag" alias on an existing inbox is fine), referred to below as **Learner A** and
      **Learner B**.

## 1. Signup, confirmation, and first login

- [ ] As the admin, send a beta invitation to Learner A's email via Admin > Invitations (not the
      SQL editor). As of `send-beta-invitation` (2026-12-20), this genuinely attempts to email the
      invitation, not just authorize it -- confirm the admin UI shows "email sent" (not "email
      failed") for this address, which requires Step 1b's SMTP provider to already be configured.
- [ ] **Real invite email path:** confirm the invitation email actually arrives at Learner A's
      inbox (subject "You've been invited" or similar), and its link points at the production
      domain, not `localhost`. Click it -- it should land on `/reset-password` already signed in
      and prompt Learner A to set a password; doing so should let them log in afterward via
      `/login` with that password. This creates their `auth.users` account at send time, before
      they've clicked anything, so skip the separate `/signup` step below for this address.
- [ ] **Fallback path (separate throwaway email, call it Learner A2):** on the admin UI, use "Copy
      signup link" instead of relying on email, and sign up as Learner A2 through `/signup`
      manually with that link/email -- confirm this still works end to end (SMTP provider down or
      misconfigured must never block registration entirely).
- [ ] Confirmation email arrives for the `/signup` path specifically, and its link points at the
      production domain, not `localhost`.
- [ ] Clicking the confirmation link logs Learner A2 in (or lands on a page that lets them log in)
      and reaches `/onboarding`.
- [ ] Log out, then log back in as Learner A via `/login` -- session persists across a page
      reload.
- [ ] As the admin, attempt to sign up a brand-new account with an email that has **no**
      `beta_invitations` row -- confirm it is rejected with the beta-required message, not a
      generic error (this is the enforcement added in `00015_beta_invitations.sql`; see
      `src/app/signup/page.js`'s `BETA_REJECTION_PATTERN`).

## 2. Forgot / reset password

- [ ] From `/login`, use "forgot password" with Learner A's email.
- [ ] Reset email arrives; its link points at `<production-domain>/reset-password`, not
      `localhost`.
- [ ] Following the link lands on the reset form in a state that recognizes the recovery session
      (not the "invalid or expired link" fallback).
- [ ] Set a new password; afterward the session is signed out and Learner A must log in again
      with the new password (expected -- see `src/app/reset-password/page.js`'s documented
      reasoning).
- [ ] Old password no longer works; new password does.

## 3. Onboarding

- [ ] Complete the onboarding flow as Learner A (whatever preferences/profile fields it collects).
- [ ] Confirm it only runs once -- logging in again afterward goes straight to `/dashboard`, not
      back through onboarding.

## 4. Dashboard

- [ ] Dashboard loads with no console errors and shows Learner A's actual progress state (not
      another account's).

## 5. Learn (lessons / modules)

- [ ] `/learn` lists the curriculum roadmap: 6 modules marked available, 10 marked
      planned/"coming soon" -- matching the landing page's claim, not implying full A1-B2 content.
- [ ] Open a published Week 1 lesson; all four skill sections it's supposed to have (speaking,
      listening, reading, writing per `docs/CURRICULUM.md`) render with real content, not
      placeholders.
- [ ] Opening a *planned* week shows the "coming soon" state, not a broken or empty lesson page.
- [ ] Completing an exercise records progress that's reflected back on `/learn` or `/dashboard`.

## 6. Vocabulary / spaced repetition

- [ ] `/vocabulary` shows a flashcard review session.
- [ ] Reviewing a handful of cards and marking them (again/hard/good/easy or equivalent) doesn't
      error, and the due count changes accordingly on a page reload.

## 7. Study groups and invitations

- [ ] As Learner A, create a study group.
- [ ] Invite Learner B's email to that group.
- [ ] Sign up Learner B (via an admin-sent beta invitation first, same as Module 1) and accept the
      group invitation while logged in as Learner B -- Learner B is now a member.
- [ ] Create a second group and a second invitation, and have Learner B **decline** it instead --
      confirm Learner B is *not* added as a member (this exercises the decline-parity fix in
      `00017_decline_invitation_parity.sql`).
- [ ] As Learner A, confirm Learner B cannot see or modify the group Learner A didn't invite them
      to (basic RLS sanity check from the UI, not just the automated test suite).

## 8. Practice sessions

- [ ] Start a structured partner practice session between Learner A and Learner B inside their
      shared group; confirm the 45-minute session flow renders and can be completed or exited
      cleanly.

## 9. Assessments

- [ ] Take an assessment as Learner A; confirm a score or result is recorded and visible
      afterward.

## 10. Progress

- [ ] `/progress` reflects the lesson, vocabulary, and assessment activity performed above for
      Learner A -- not zeroed out, not another account's numbers.

## 11. Resources

- [ ] `/resources` lists `curriculum_resources` entries and that every outbound link points at an
      outside provider (DW, Goethe-Institut, etc.) rather than at reproduced material -- consistent
      with AGENTS.md rule 6.

## 12. Settings: export and delete account

- [ ] As Learner B (not A -- keep Learner A's account alive for the admin checks below), use
      Settings > Export data; confirm a download actually produces Learner B's own data.
- [ ] Use Settings > Delete account; confirm the request succeeds (this is the Edge Function
      exercised in Module 13's key-compatibility fix) and Learner B is signed out.
- [ ] Confirm logging in again with Learner B's email now fails -- the account is actually gone,
      not just hidden from the UI.

## 13. Admin

- [ ] Log in as the existing admin; Admin > Invitations shows Learner A's (and the revoked/used
      test rows from above) with correct status.
- [ ] Revoke a still-pending test invitation (not one already accepted) and confirm its status
      changes and it can no longer be used to sign up.
- [ ] Admin usage metrics page loads and shows plausible non-zero numbers now that Learner A/B
      have generated activity.
- [ ] Do **not** promote any test account to admin, and do **not** demote the real admin account,
      as part of this checklist -- `promote_to_admin`/`demote_admin` are exercised by the
      automated RLS suite locally; there is no safe reason to call them against production data.

## 14. Cleanup

- [ ] Delete Learner A's account via Settings > Delete account (same as Module 12), so no
      disposable test account is left active on the production project.
- [ ] Confirm the admin's beta invitation list no longer shows a usable pending invitation for
      either throwaway email (both should now be `accepted`-then-deleted or `revoked`).

## Recording results

For each run of this checklist, keep a dated note (outside version control -- this file is the
reusable checklist, not a log) of: date, who ran it, which modules passed, and the exact text of
any failure. Treat a failed step the same as a failed automated test: a blocker, not something to
note and move past.
