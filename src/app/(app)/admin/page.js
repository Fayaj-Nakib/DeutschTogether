"use client";

import { useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useRequireAuth } from "@/hooks/use-require-auth";
import { useAsyncData } from "@/hooks/use-async-data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  getUsageMetrics,
  listCourseTree,
  setContentStatus,
  listReports,
  updateReportStatus,
  listAllResources,
  createResource,
  deleteResource,
  createCourse,
  createModule,
  createLesson,
  listBetaInvitations,
  sendBetaInvitation,
  revokeBetaInvitation,
  getAdminRegistrationMode,
  setRegistrationMode,
  listRegistrationLinks,
  createRegistrationLink,
  revokeRegistrationLink,
} from "@/lib/queries/admin";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { Trash2, Plus, Mail, Copy, RefreshCw, AlertCircle } from "lucide-react";
import { toast } from "sonner";

export default function AdminPage() {
  // Found during the beta-readiness audit: this page had no admin-only
  // route guard of its own -- any signed-in learner who typed /admin
  // directly would see the whole admin shell (RLS still blocked the
  // underlying privileged reads/writes, but the UI itself should never
  // have been reachable in the first place).
  const { ready } = useRequireAuth({ adminOnly: true });
  if (!ready) return <Skeleton className="h-64" />;

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow mb-1">Operate the platform</p>
        <h1>Admin</h1>
        <p className="text-muted-foreground">Content publishing, reports, resources, and anonymised usage metrics.</p>
      </div>
      <Tabs defaultValue="overview">
        {/* A 6th tab (Registration, 00043_registration_modes.sql) no longer
            fits on one line at mobile widths with the default inline-flex,
            w-fit TabsList (src/components/ui/tabs.jsx) -- it silently
            overflowed/auto-scrolled instead of wrapping, and Playwright
            caught a real consequence: a tab's position shifting mid-click
            animation made a click land on the wrong tab. Wrapping keeps
            every tab visible and reachable without horizontal scrolling. */}
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="registration">Registration</TabsTrigger>
          <TabsTrigger value="invitations">Invitations</TabsTrigger>
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
          <TabsTrigger value="resources">Resources</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-4"><Overview /></TabsContent>
        <TabsContent value="registration" className="mt-4"><Registration /></TabsContent>
        <TabsContent value="invitations" className="mt-4"><Invitations /></TabsContent>
        <TabsContent value="content" className="mt-4"><ContentManager /></TabsContent>
        <TabsContent value="reports" className="mt-4"><Reports /></TabsContent>
        <TabsContent value="resources" className="mt-4"><Resources /></TabsContent>
      </Tabs>
    </div>
  );
}

function Overview() {
  const supabase = getSupabaseBrowserClient();
  const { data: metrics, error, reload } = useAsyncData(() => getUsageMetrics(supabase), []);

  if (error) return <ErrorState message={`Could not load usage metrics: ${error}`} onRetry={reload} />;
  if (metrics === undefined) return <Skeleton className="h-32" />;

  const items = [
    ["Total learners", metrics.total_learners],
    ["Active in last 7 days", metrics.active_learners_7d],
    ["Lessons completed", metrics.total_lessons_completed],
    ["Study minutes logged", metrics.total_study_minutes_logged],
    ["Flashcard reviews", metrics.total_flashcard_reviews],
    ["Active groups", metrics.total_active_groups],
    ["Open reports", metrics.total_open_reports],
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(([label, value]) => (
        <Card key={label}>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-2xl font-bold">{value}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// Three admin-configurable registration modes (supabase/migrations/
// 00043_registration_modes.sql), for classes/groups too large to invite
// one email at a time: invite_only (today's allow-list, below, unchanged),
// link (the default -- the allow-list still works, plus any signup
// carrying a valid link token), open (no gate at all). The individual
// allow-list in the Invitations tab keeps working no matter which mode is
// selected here.
const MODE_LABELS = {
  invite_only: "Invite-only (individual email invitations)",
  link: "Registration links (default)",
  open: "Open to the public",
};

function Registration() {
  const supabase = getSupabaseBrowserClient();
  const [label, setLabel] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [creating, setCreating] = useState(false);
  const [modeSaving, setModeSaving] = useState(false);

  const {
    data: mode,
    error: modeError,
    reload: reloadMode,
  } = useAsyncData(() => getAdminRegistrationMode(supabase), []);

  const {
    data: links,
    error: linksError,
    reload: reloadLinks,
  } = useAsyncData(() => listRegistrationLinks(supabase), []);

  async function handleModeChange(newMode) {
    setModeSaving(true);
    const { error } = await setRegistrationMode(supabase, newMode);
    setModeSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Registration mode set to "${MODE_LABELS[newMode]}".`);
    reloadMode();
  }

  async function handleCreateLink(e) {
    e.preventDefault();
    if (!label.trim()) return;
    setCreating(true);
    try {
      await createRegistrationLink(
        supabase,
        label,
        expiresAt ? new Date(expiresAt).toISOString() : null,
        maxUses ? Number(maxUses) : null
      );
      toast.success("Registration link created.");
      setLabel("");
      setExpiresAt("");
      setMaxUses("");
      reloadLinks();
    } catch (err) {
      toast.error(err.message || "Could not create the registration link.");
    } finally {
      setCreating(false);
    }
  }

  async function handleCopyLink(token) {
    const link = `${window.location.origin}/signup?link=${token}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Registration link copied.");
    } catch {
      toast.error("Could not copy to clipboard. The link is " + link);
    }
  }

  async function handleRevokeLink(token) {
    const { error } = await revokeRegistrationLink(supabase, token);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Registration link revoked.");
    reloadLinks();
  }

  if (modeError) return <ErrorState message={`Could not load registration mode: ${modeError}`} onRetry={reloadMode} />;
  if (linksError) return <ErrorState message={`Could not load registration links: ${linksError}`} onRetry={reloadLinks} />;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Registration mode</CardTitle>
          <CardDescription>
            Controls how a brand-new learner may create an account. Changing this never affects
            an existing account, a pending/accepted individual invitation, or an existing
            registration link&apos;s own validity -- it only changes what a *new* signup, with no
            link and no individual invitation, is allowed to do.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {mode === undefined ? (
            <Skeleton className="h-10 w-full max-w-sm" />
          ) : (
            <Select value={mode} onValueChange={handleModeChange} disabled={modeSaving}>
              <SelectTrigger aria-label="Registration mode" className="w-full max-w-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(MODE_LABELS).map(([value, text]) => (
                  <SelectItem key={value} value={value}>
                    {text}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Registration links</CardTitle>
          <CardDescription>
            Share one link with an entire class or group -- each person registers, verifies their
            own email, and completes onboarding independently. Set an expiry date, a maximum
            number of signups, both, or neither (unlimited, no expiry). A link still works for
            new signups even while the mode above is set to something else, as long as it&apos;s
            not expired, revoked, or at its use limit, and the signup includes the link.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateLink} className="flex flex-wrap gap-2">
            <Input
              aria-label="Link label"
              placeholder="Label (e.g. Fall 2026 German A1 class)"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="min-w-56 flex-1"
            />
            <Input
              aria-label="Expires on"
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-40"
            />
            <Input
              aria-label="Maximum signups"
              type="number"
              min="1"
              placeholder="Max signups"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              className="w-32"
            />
            <Button type="submit" disabled={creating}>
              <Plus className="size-4" /> {creating ? "Creating..." : "Create link"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {links === undefined ? (
        <Skeleton className="h-48" />
      ) : links.length === 0 ? (
        <p className="text-sm text-muted-foreground">No registration links yet.</p>
      ) : (
        <div className="space-y-2">
          {links.map((link) => {
            const expired = link.expires_at && new Date(link.expires_at) <= new Date();
            const exhausted = link.max_uses != null && link.use_count >= link.max_uses;
            const effectivelyActive = link.status === "active" && !expired && !exhausted;
            return (
              <Card key={link.id}>
                <CardContent className="pt-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{link.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {link.use_count} {link.max_uses != null ? `/ ${link.max_uses}` : ""} signup
                      {link.use_count === 1 && link.max_uses == null ? "" : "s"}
                      {link.expires_at && <> &middot; expires {new Date(link.expires_at).toLocaleDateString()}</>}
                      {" "}&middot; created {new Date(link.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={
                        effectivelyActive ? "secondary" : link.status === "revoked" ? "outline" : "destructive"
                      }
                    >
                      {link.status === "revoked" ? "revoked" : expired ? "expired" : exhausted ? "exhausted" : "active"}
                    </Badge>
                    {effectivelyActive && (
                      <Button size="sm" variant="ghost" onClick={() => handleCopyLink(link.token)}>
                        <Copy className="size-3" /> Copy link
                      </Button>
                    )}
                    {link.status === "active" && (
                      <Button size="sm" variant="ghost" onClick={() => handleRevokeLink(link.token)}>
                        Revoke
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Confirmed production bug (comprehensive-overhaul brief, section 20): this
// button used to call inviteToBeta(), which only ever inserts an allow-list
// row -- no email was ever sent despite the label. It now calls
// sendBetaInvitation(), which authorizes the allow-list row AND genuinely
// attempts delivery through the send-beta-invitation Edge Function. A
// provider-level send failure still authorizes the learner (so "Copy
// signup link" below always works as a fallback) but is reported honestly,
// never silently treated as success.
function Invitations() {
  const supabase = getSupabaseBrowserClient();
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(null);

  const {
    data: invitations,
    error,
    reload,
  } = useAsyncData(() => listBetaInvitations(supabase), []);

  async function sendInvite(targetEmail, targetNote) {
    const { data, error: invokeError } = await sendBetaInvitation(supabase, targetEmail, targetNote);
    if (invokeError) {
      toast.error(invokeError.message || "Could not reach the invitation service.");
      return false;
    }
    if (data.emailSent) {
      toast.success(`Invitation emailed to ${targetEmail.trim().toLowerCase()}.`);
    } else {
      toast.warning(data.error || "Authorized, but the invitation email could not be sent.");
    }
    reload();
    return true;
  }

  async function handleInvite(e) {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    await sendInvite(email, note);
    setSubmitting(false);
    setEmail("");
    setNote("");
  }

  async function handleResend(inv) {
    setResendingEmail(inv.email);
    await sendInvite(inv.email, inv.note);
    setResendingEmail(null);
  }

  async function handleCopyLink(inviteEmail) {
    const link = `${window.location.origin}/signup`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success(`Signup link copied. Share it with ${inviteEmail} directly.`);
    } catch {
      toast.error("Could not copy to clipboard. The signup link is " + link);
    }
  }

  async function handleRevoke(inviteEmail) {
    const { error: revokeError } = await revokeBetaInvitation(supabase, inviteEmail);
    if (revokeError) {
      toast.error(revokeError.message);
      return;
    }
    toast.success("Invitation revoked");
    reload();
  }

  if (error) return <ErrorState message={`Could not load invitations: ${error}`} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Invite a learner</CardTitle>
          <CardDescription>
            This is a private beta: signup is rejected at the database level for any email that
            isn&apos;t on this list, not just hidden from the UI. Sending an invitation authorizes
            the email and attempts to email them a signup link -- if delivery fails for any reason
            (no provider configured, a provider outage), the email stays authorized and you can
            use &quot;Copy signup link&quot; to share it yourself.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleInvite} className="flex flex-wrap gap-2">
            <Input
              aria-label="Invite email"
              type="email"
              placeholder="friend@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-w-56 flex-1"
            />
            <Input
              aria-label="Invite note"
              placeholder="Note (optional, e.g. their name)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="min-w-56 flex-1"
            />
            <Button type="submit" disabled={submitting}>
              <Mail className="size-4" /> {submitting ? "Sending..." : "Send invitation"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {invitations === undefined ? (
        <Skeleton className="h-48" />
      ) : invitations.length === 0 ? (
        <p className="text-sm text-muted-foreground">No invitations yet.</p>
      ) : (
        <div className="space-y-2">
          {invitations.map((inv) => (
            <Card key={inv.id}>
              <CardContent className="pt-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{inv.email}</p>
                  {inv.note && <p className="text-xs text-muted-foreground">{inv.note}</p>}
                  <p className="text-xs text-muted-foreground">
                    Invited {new Date(inv.created_at).toLocaleDateString()}
                    {inv.email_status === "sent" && inv.email_sent_at && (
                      <> &middot; emailed {new Date(inv.email_sent_at).toLocaleDateString()}</>
                    )}
                  </p>
                  {inv.email_status === "failed" && inv.email_error && (
                    <p className="flex items-center gap-1 text-xs text-destructive">
                      <AlertCircle className="size-3" /> {inv.email_error}
                    </p>
                  )}
                </div>
                {(() => {
                  // status "accepted" alone only means an auth.users row
                  // exists -- inviteUserByEmail creates it immediately at
                  // send time, before the learner has clicked anything.
                  // account_confirmed (00033, from auth.users.email_confirmed_at)
                  // is the real "the learner actually used the link"
                  // signal. A still-unconfirmed account can legitimately
                  // be resent to (verified against the real Admin API) --
                  // only a genuinely confirmed account has nothing left
                  // to (re)invite.
                  const registered = inv.status === "accepted" && inv.account_confirmed;
                  const canResend = inv.status !== "revoked" && !registered;
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={registered ? "default" : inv.status === "revoked" ? "outline" : "secondary"}>
                        {inv.status === "accepted" && !inv.account_confirmed ? "invited, unconfirmed" : inv.status}
                      </Badge>
                      {inv.email_status && inv.email_status !== "not_sent" && (
                        <Badge variant={inv.email_status === "sent" ? "secondary" : inv.email_status === "failed" ? "destructive" : "outline"}>
                          email {inv.email_status}
                        </Badge>
                      )}
                      {!registered && (
                        <Button size="sm" variant="ghost" onClick={() => handleCopyLink(inv.email)}>
                          <Copy className="size-3" /> Copy signup link
                        </Button>
                      )}
                      {canResend && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={resendingEmail === inv.email}
                          onClick={() => handleResend(inv)}
                        >
                          <RefreshCw className="size-3" /> {inv.email_status === "failed" ? "Retry" : "Resend"}
                        </Button>
                      )}
                      {inv.status === "pending" && (
                        <Button size="sm" variant="ghost" onClick={() => handleRevoke(inv.email)}>
                          Revoke
                        </Button>
                      )}
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function ContentManager() {
  const supabase = getSupabaseBrowserClient();
  const [newModule, setNewModule] = useState({ courseId: "", title: "", weekNumber: "" });
  const [newLesson, setNewLesson] = useState({ moduleId: "", title: "", description: "" });

  const {
    data: courses,
    error,
    reload: refresh,
  } = useAsyncData(() => listCourseTree(supabase), []);

  async function toggleStatus(table, id, current, options) {
    const next = options[(options.indexOf(current) + 1) % options.length];
    await setContentStatus(supabase, table, id, next);
    refresh();
  }

  async function handleCreateModule(e) {
    e.preventDefault();
    const { error } = await createModule(supabase, {
      course_id: newModule.courseId,
      title: newModule.title,
      week_number: Number(newModule.weekNumber),
      status: "draft",
    });
    if (error) toast.error(error.message);
    else {
      toast.success("Module created");
      setNewModule({ courseId: "", title: "", weekNumber: "" });
      refresh();
    }
  }

  async function handleCreateLesson(e) {
    e.preventDefault();
    const { error } = await createLesson(supabase, {
      module_id: newLesson.moduleId,
      title: newLesson.title,
      description: newLesson.description,
      status: "draft",
    });
    if (error) toast.error(error.message);
    else {
      toast.success("Lesson created (draft)");
      setNewLesson({ moduleId: "", title: "", description: "" });
      refresh();
    }
  }

  if (error) return <ErrorState message={`Could not load course content: ${error}`} onRetry={refresh} />;
  if (courses === undefined) return <Skeleton className="h-64" />;

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Dialog>
          <DialogTrigger asChild><Button size="sm" variant="outline"><Plus className="size-4" /> New module</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New module</DialogTitle></DialogHeader>
            <form onSubmit={handleCreateModule} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="new-module-course">Course</Label>
                <Select value={newModule.courseId} onValueChange={(v) => setNewModule((f) => ({ ...f, courseId: v }))}>
                  <SelectTrigger id="new-module-course"><SelectValue placeholder="Select course" /></SelectTrigger>
                  <SelectContent>{courses.map((c) => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label htmlFor="new-module-title">Title</Label><Input id="new-module-title" value={newModule.title} onChange={(e) => setNewModule((f) => ({ ...f, title: e.target.value }))} /></div>
              <div className="space-y-1"><Label htmlFor="new-module-week">Week number</Label><Input id="new-module-week" type="number" value={newModule.weekNumber} onChange={(e) => setNewModule((f) => ({ ...f, weekNumber: e.target.value }))} /></div>
              <DialogFooter><Button type="submit">Create</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
        <Dialog>
          <DialogTrigger asChild><Button size="sm" variant="outline"><Plus className="size-4" /> New lesson</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New lesson</DialogTitle></DialogHeader>
            <form onSubmit={handleCreateLesson} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="new-lesson-module">Module</Label>
                <Select value={newLesson.moduleId} onValueChange={(v) => setNewLesson((f) => ({ ...f, moduleId: v }))}>
                  <SelectTrigger id="new-lesson-module"><SelectValue placeholder="Select module" /></SelectTrigger>
                  <SelectContent>
                    {courses.flatMap((c) => c.modules).map((m) => <SelectItem key={m.id} value={m.id}>{m.title}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label htmlFor="new-lesson-title">Title</Label><Input id="new-lesson-title" value={newLesson.title} onChange={(e) => setNewLesson((f) => ({ ...f, title: e.target.value }))} /></div>
              <div className="space-y-1"><Label htmlFor="new-lesson-description">Description</Label><Input id="new-lesson-description" value={newLesson.description} onChange={(e) => setNewLesson((f) => ({ ...f, description: e.target.value }))} /></div>
              <DialogFooter><Button type="submit">Create draft</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <p className="text-xs text-muted-foreground">
        New lessons/exercises start as drafts and are invisible to learners until published.
        Fine-grained exercise authoring (JSON content) is done via Supabase Studio for now -- see
        docs/CURRICULUM.md for the content schema.
      </p>

      {courses.map((c) => (
        <Card key={c.id}>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">{c.title} <Badge variant="secondary" className="ml-2">{c.cefr_levels?.code}</Badge></CardTitle>
            <Button size="sm" variant="outline" onClick={() => toggleStatus("courses", c.id, c.status, ["draft", "published"])}>
              {c.status}
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {c.modules.sort((a, b) => a.week_number - b.week_number).map((m) => (
              <div key={m.id} className="rounded-md border p-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Week {m.week_number}: {m.title}</span>
                  <Button size="sm" variant="ghost" onClick={() => toggleStatus("modules", m.id, m.status, ["planned", "draft", "published"])}>
                    <Badge variant={m.status === "published" ? "default" : "outline"}>{m.status}</Badge>
                  </Button>
                </div>
                <div className="pl-3 mt-1 space-y-1">
                  {(m.lessons ?? []).map((l) => (
                    <div key={l.id} className="flex items-center justify-between text-xs">
                      <span>{l.title}</span>
                      <Button size="sm" variant="ghost" className="h-6" onClick={() => toggleStatus("lessons", l.id, l.status, ["draft", "published"])}>
                        <Badge variant={l.status === "published" ? "default" : "outline"}>{l.status}</Badge>
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Reports() {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const {
    data: reports,
    error,
    reload: refresh,
  } = useAsyncData(() => listReports(supabase), []);

  async function setStatus(id, status) {
    await updateReportStatus(supabase, id, status, user.id);
    refresh();
  }

  if (error) return <ErrorState message={`Could not load reports: ${error}`} onRetry={refresh} />;
  if (reports === undefined) return <Skeleton className="h-64" />;
  if (reports.length === 0) return <p className="text-sm text-muted-foreground">No reports.</p>;

  return (
    <div className="space-y-2">
      {reports.map((r) => (
        <Card key={r.id}>
          <CardContent className="pt-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">{r.reason}</p>
              <p className="text-xs text-muted-foreground">
                By {r.reporter?.display_name}{r.reported ? ` about ${r.reported.display_name}` : ""}
              </p>
              {r.description && <p className="text-sm mt-1">{r.description}</p>}
            </div>
            <Select value={r.status} onValueChange={(v) => setStatus(r.id, v)}>
              <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["open", "reviewed", "actioned", "dismissed"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Resources() {
  const supabase = getSupabaseBrowserClient();
  const [form, setForm] = useState({ title: "", url: "", provider: "", description: "", resource_type: "external_link" });

  const {
    data: resources,
    error,
    reload: refresh,
  } = useAsyncData(() => listAllResources(supabase), []);

  async function handleCreate(e) {
    e.preventDefault();
    const { error } = await createResource(supabase, form);
    if (error) toast.error(error.message);
    else {
      toast.success("Resource added");
      setForm({ title: "", url: "", provider: "", description: "", resource_type: "external_link" });
      refresh();
    }
  }

  async function handleDelete(id) {
    await deleteResource(supabase, id);
    refresh();
  }

  if (error) return <ErrorState message={`Could not load resources: ${error}`} onRetry={refresh} />;
  if (resources === undefined) return <Skeleton className="h-64" />;

  return (
    <div className="space-y-4">
      <form onSubmit={handleCreate} className="grid grid-cols-2 gap-2 rounded-md border p-3">
        <Input aria-label="Resource title" placeholder="Title" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
        <Input aria-label="Resource provider" placeholder="Provider" value={form.provider} onChange={(e) => setForm((f) => ({ ...f, provider: e.target.value }))} />
        <Input aria-label="Resource URL" className="col-span-2" placeholder="https://..." value={form.url} onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))} />
        <Input aria-label="Resource description" className="col-span-2" placeholder="Description" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
        <Button type="submit" className="col-span-2">Add resource</Button>
      </form>
      <div className="space-y-2">
        {resources.map((r) => (
          <div key={r.id} className="flex items-center justify-between text-sm border-b py-2">
            <span>{r.title} <span className="text-muted-foreground">({r.provider})</span></span>
            <Button size="icon" variant="ghost" aria-label={`Delete resource: ${r.title}`} onClick={() => handleDelete(r.id)}><Trash2 className="size-4" /></Button>
          </div>
        ))}
      </div>
    </div>
  );
}
