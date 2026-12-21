import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import path from "node:path";
import { assertNotProduction } from "../support/guard-against-production.js";

config({ path: path.resolve(process.cwd(), ".env.test.local") });

let counter = 0;

/**
 * Service-role client for test setup only (e.g. promoting a test user to
 * admin so an E2E test can exercise admin-only pages, or inviting a fresh
 * email past the private-beta gate). Never shipped to the app. Normally
 * targets the local Supabase instance started by `npx supabase start`;
 * can target a remote project (e.g. disposable staging, per
 * docs/DEPLOYMENT.md Step 6) only with an explicit opt-in -- see
 * assertNotProduction. Returns null if .env.test.local isn't set up, so
 * callers can skip admin-only tests gracefully instead of crashing.
 */
export function adminTestClient() {
  const url = process.env.SUPABASE_URL || "http://127.0.0.1:54321";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  assertNotProduction(url);
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Promotes a user (by email) to admin directly via the service role -- there is no self-service path in the app itself, by design. */
export async function promoteToAdminByEmail(email) {
  const admin = adminTestClient();
  if (!admin) throw new Error("No .env.test.local -- copy .env.test.example to run admin E2E tests.");

  const { data: userList, error: listError } = await admin.auth.admin.listUsers();
  if (listError) throw listError;
  const match = userList.users.find((u) => u.email === email);
  if (!match) throw new Error(`No user found for ${email}`);

  const { error } = await admin.from("user_roles").upsert({ user_id: match.id, role: "admin" }, { onConflict: "user_id" });
  if (error) throw error;
  return match.id;
}

const MAILPIT_URL = process.env.MAILPIT_URL || "http://127.0.0.1:54324";

/**
 * Polls the local Supabase stack's Mailpit inbox (its built-in SMTP
 * catch-all, see docs/DEPLOYMENT.md's auth email strategy) for the most
 * recent message to `toEmail`, and returns the full URL of the one link
 * in its body matching `linkPattern`. Used to exercise real auth email
 * links (password reset, beta invitation) end to end, the same way a real
 * learner would click them.
 *
 * Found while verifying the invitation-email fix (2026-12-20): Supabase's
 * default local email template wraps every auth link (confirmation,
 * recovery, invite, magic link) through its own verify-then-redirect
 * endpoint -- `http://127.0.0.1:<port>/auth/v1/verify?token=...&type=...
 * &redirect_to=<app-url>` -- not a direct link to the app. The previous
 * version of this helper matched `linkPattern` directly against the raw
 * body text and returned only *that* regex match, which (for a pattern
 * like `/http:\/\/localhost:\d+\/reset-password.../`) captured just the
 * embedded `redirect_to` value with no token at all -- visiting it
 * directly never established a session, so this was silently returning a
 * link that looks plausible but can't actually work. It still wasn't
 * caught here because the only caller before this pass (password-reset
 * E2E) happened to still read that captured substring as an opaque
 * "found it" signal immediately followed by one hard-coded assertion,
 * which... still should have failed the same way; it isn't clear from
 * code alone whether the local CLI's email template changed since that
 * test last ran clean, or it was already silently broken. Either way, the
 * fix is the same: extract every full URL in the body first, then return
 * whichever whole URL matches `linkPattern` anywhere in it (not a
 * sub-match carved out of the body text), so the returned link always
 * includes its real token.
 */
export async function getLatestEmailLink(toEmail, linkPattern, { timeout = 10000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const list = await fetch(`${MAILPIT_URL}/api/v1/messages`).then((r) => r.json());
    const match = (list.messages || []).find((m) => m.To?.some((t) => t.Address === toEmail));
    if (match) {
      const full = await fetch(`${MAILPIT_URL}/api/v1/message/${match.ID}`).then((r) => r.json());
      const body = full.Text || full.HTML || "";
      const urls = body.match(/https?:\/\/[^\s"'<)]+/g) || [];
      const urlMatch = urls.find((u) => linkPattern.test(u));
      if (urlMatch) return urlMatch.replace(/["'<>]+$/, "");
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`No email to ${toEmail} with a link matching ${linkPattern} arrived within ${timeout}ms`);
}

export function freshEmail(prefix = "e2e") {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}@example.test`;
}

/**
 * Waits for the authenticated app shell (the layout wrapping every page
 * under (app)/) to have actually painted -- either its desktop sidebar nav
 * or its mobile hamburger button, whichever this viewport renders -- and
 * returns which one appeared.
 *
 * Reaching a protected route's URL is not the same as the shell being
 * ready to interact with: useRequireAuth keeps the layout on a skeleton
 * until AuthProvider's session+profile+role fetch resolves (always at
 * least one network round trip; a full one on a hard page.goto/reload,
 * since that remounts AuthProvider from scratch rather than reusing an
 * already-warm in-memory session from client-side navigation). Asserting
 * on a nav element with only the default assertion timeout, right after a
 * URL match, intermittently failed under system load for exactly this
 * reason (see docs/BETA_READINESS_REPORT.md's test-reliability section) --
 * not a bug in the redirect/guard logic itself, which is correct, just
 * genuinely slower than 5s in that situation. This makes the real
 * precondition explicit and waits for it directly, with a timeout sized
 * for a full reauth round trip rather than a cheap client-side check.
 */
export async function waitForAppShell(page, { timeout = 20000 } = {}) {
  const hamburger = page.getByRole("button", { name: "Open navigation" });
  const desktopNav = page.getByRole("link", { name: "Dashboard" });
  const winner = await Promise.race([
    hamburger.waitFor({ state: "visible", timeout }).then(() => "mobile"),
    desktopNav.waitFor({ state: "visible", timeout }).then(() => "desktop"),
  ]);
  return winner;
}

/**
 * Opens the mobile hamburger menu if it's visible (no-op on desktop
 * viewports). Waits for the app shell to actually be ready first -- see
 * waitForAppShell.
 */
export async function openNavIfMobile(page) {
  const variant = await waitForAppShell(page);
  if (variant === "mobile") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
}

/**
 * Invites `email` directly via the service role, exactly as an admin would
 * through the Invitations tab. Private-beta signup (00015_beta_invitations.sql)
 * rejects any email not on this allow-list, so every E2E test that signs up
 * a fresh account needs this first.
 */
export async function inviteToBeta(email) {
  const admin = adminTestClient();
  if (!admin) throw new Error("No .env.test.local -- copy .env.test.example to run E2E tests.");
  const { error } = await admin.from("beta_invitations").insert({ email });
  if (error) throw error;
}

export async function signUpAndOnboard(page, { displayName, email, password = "Test-password-123!" }) {
  await inviteToBeta(email);
  await page.goto("/signup");
  await page.getByLabel("Display name").fill(displayName);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await page.waitForURL("**/onboarding", { timeout: 15000 });
  // The onboarding wizard (2026-12-21 redesign, learner-experience
  // priority 4) has four steps, each with sensible defaults already
  // filled in -- clicking through with no other interaction completes it
  // exactly like before, just across four screens instead of one long
  // form. "Next" appears 3 times (steps 1-3); the 4th step's button is
  // "Start learning".
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "Next" }).click();
  }
  await page.getByRole("button", { name: "Start learning" }).click();
  await page.waitForURL("**/dashboard", { timeout: 15000 });
  // Every test built on this helper should start from a shell that has
  // actually painted, not just a URL match -- see waitForAppShell.
  await waitForAppShell(page);
}

/**
 * Signs up and confirms email (via the real UI signup form, so the
 * private-beta/email-confirmation flow is exercised exactly as a real
 * learner would hit it), but deliberately stops the moment /onboarding is
 * reached, without clicking "Start learning" -- reproducing the
 * hosted-beta finding of a confirmed, logged-in user who has never
 * completed onboarding. Used by tests of the onboarding route guard
 * (see useRequireAuth's requireOnboarding option).
 */
export async function signUpWithoutOnboarding(page, { displayName, email, password = "Test-password-123!" }) {
  await inviteToBeta(email);
  await page.goto("/signup");
  await page.getByLabel("Display name").fill(displayName);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/onboarding", { timeout: 15000 });
}

/**
 * Marks a signed-up user's onboarding as completed directly via the
 * service role, without creating an enrollment row -- the one state the
 * UI itself cannot easily produce (its own onboarding form always
 * auto-enrolls), needed to exercise the Learn page's direct enrollment UI
 * for a learner who has finished onboarding but has no course yet.
 */
export async function markOnboardingCompletedWithoutEnrolling(email) {
  const admin = adminTestClient();
  if (!admin) throw new Error("No .env.test.local -- copy .env.test.example to run E2E tests.");
  const { data: userList, error: listError } = await admin.auth.admin.listUsers();
  if (listError) throw listError;
  const match = userList.users.find((u) => u.email === email);
  if (!match) throw new Error(`No user found for ${email}`);
  const { error } = await admin
    .from("learner_preferences")
    .update({ onboarding_completed_at: new Date().toISOString() })
    .eq("user_id", match.id);
  if (error) throw error;
}
