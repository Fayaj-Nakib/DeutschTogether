import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import path from "node:path";

config({ path: path.resolve(process.cwd(), ".env.test.local") });

let counter = 0;

/**
 * Service-role client for test setup only (e.g. promoting a test user to
 * admin so an E2E test can exercise admin-only pages). Never shipped to
 * the app; only works against the local Supabase instance started by
 * `npx supabase start`. Returns null if .env.test.local isn't set up, so
 * callers can skip admin-only tests gracefully instead of crashing.
 */
export function adminTestClient() {
  const url = process.env.SUPABASE_URL || "http://127.0.0.1:54321";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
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
 * recent message to `toEmail`, and extracts the first URL in its body
 * matching `linkPattern`. Used to exercise the real password-reset email
 * link end to end, the same way a real learner would click it.
 */
export async function getLatestEmailLink(toEmail, linkPattern, { timeout = 10000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const list = await fetch(`${MAILPIT_URL}/api/v1/messages`).then((r) => r.json());
    const match = (list.messages || []).find((m) => m.To?.some((t) => t.Address === toEmail));
    if (match) {
      const full = await fetch(`${MAILPIT_URL}/api/v1/message/${match.ID}`).then((r) => r.json());
      const body = full.Text || full.HTML || "";
      const urlMatch = body.match(linkPattern);
      if (urlMatch) return urlMatch[0].replace(/["'<>]+$/, "");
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
 * Opens the mobile hamburger menu if it's visible (no-op on desktop
 * viewports). Waits for the app shell to finish its auth-loading skeleton
 * first -- found during the beta-readiness audit: calling this right
 * after a page.reload() could check visibility at the exact instant
 * neither shell variant had rendered yet, mistaking "still loading" for
 * "desktop viewport, no hamburger needed" and failing the subsequent nav
 * click outright.
 */
export async function openNavIfMobile(page) {
  const hamburger = page.getByRole("button", { name: "Open navigation" });
  const desktopNav = page.getByRole("link", { name: "Dashboard" });
  await Promise.race([
    hamburger.waitFor({ state: "visible" }).catch(() => {}),
    desktopNav.waitFor({ state: "visible" }).catch(() => {}),
  ]);
  if (await hamburger.isVisible().catch(() => false)) {
    await hamburger.click();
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
  await page.getByRole("button", { name: "Start learning" }).click();
  await page.waitForURL("**/dashboard", { timeout: 15000 });
}
