"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { useAsyncData } from "@/hooks/use-async-data";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  listMyGroups,
  createGroup,
  getGroupDetail,
  createInvitation,
  leaveGroup,
  createSession,
  setRsvp,
  submitSessionFeedback,
  submitReport,
  blockUser,
} from "@/lib/queries/groups";
import { createGroupSchema, inviteMemberSchema, createSessionSchema, sessionFeedbackSchema, reportSchema } from "@/lib/validation/schemas";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { ArrowLeft, Plus, Copy, LogOut, Flag } from "lucide-react";
import { toast } from "sonner";

export default function GroupsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <GroupsContent />
    </Suspense>
  );
}

function GroupsContent() {
  const params = useSearchParams();
  const groupId = params.get("group");
  const inviteToken = params.get("invite");

  if (inviteToken) return <AcceptInvite token={inviteToken} />;
  if (groupId) return <GroupDetail groupId={groupId} />;
  return <GroupList />;
}

function AcceptInvite({ token }) {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const { data: preview, error } = useAsyncData(async () => {
    const { data, error: rpcError } = await supabase.rpc("get_invitation_preview", { invite_token: token });
    if (rpcError) throw rpcError;
    return data?.[0] ?? null;
  }, [token]);

  async function accept() {
    const { data, error } = await supabase.rpc("accept_group_invitation", { invite_token: token });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("You joined the group!");
    router.replace(`/groups?group=${data}`);
  }

  async function decline() {
    const { error } = await supabase.rpc("decline_group_invitation", { invite_token: token });
    if (error) {
      toast.error(error.message);
      return;
    }
    router.replace("/groups");
  }

  if (!user) return <p>Please log in to accept this invitation.</p>;
  if (error) return <ErrorState message={`Could not load this invitation: ${error}`} />;
  if (preview === undefined) return <Skeleton className="h-48" />;
  if (!preview) return <p>This invitation is invalid or has expired.</p>;

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <CardHeader>
          <CardTitle>Join &quot;{preview.group_name}&quot;?</CardTitle>
          <CardDescription>{preview.invited_by_name} invited you to their private study group.</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button onClick={accept}>Accept</Button>
          <Button variant="outline" onClick={decline}>Decline</Button>
        </CardContent>
      </Card>
    </div>
  );
}

function GroupList() {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", description: "" });

  const {
    data: groups,
    error,
    reload: refresh,
  } = useAsyncData(() => {
    if (!user) return Promise.resolve(undefined);
    return listMyGroups(supabase, user.id);
  }, [user?.id]);

  async function handleCreate(e) {
    e.preventDefault();
    const result = createGroupSchema.safeParse(form);
    if (!result.success) {
      toast.error(result.error.issues[0].message);
      return;
    }
    const { data, error } = await createGroup(supabase, user.id, result.data);
    if (error) {
      toast.error(error.message);
      return;
    }
    setOpen(false);
    router.push(`/groups?group=${data.id}`);
  }

  if (error) return <ErrorState message={`Could not load your groups: ${error}`} onRetry={refresh} />;
  if (groups === undefined) return <Skeleton className="h-64" />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Study groups</h1>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="size-4" /> New group</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Create a private study group</DialogTitle></DialogHeader>
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="new-group-name">Group name</Label>
                <Input id="new-group-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="new-group-description">Description (optional)</Label>
                <Textarea id="new-group-description" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
              </div>
              <DialogFooter><Button type="submit">Create</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {groups.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          You&apos;re not in a study group yet. Create one and invite classmates or friends -- groups here
          are invite-only, there&apos;s no public directory or stranger matching.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {groups.map((g) => (
            <Card key={g.id} className="cursor-pointer hover:bg-accent/40" onClick={() => router.push(`/groups?group=${g.id}`)}>
              <CardHeader>
                <CardTitle className="text-base">{g.name}</CardTitle>
                {g.description && <CardDescription>{g.description}</CardDescription>}
              </CardHeader>
              <CardContent><Badge variant="secondary">{g.myRole}</Badge></CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function GroupDetail({ groupId }) {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [sessionForm, setSessionForm] = useState({ scheduledAt: "", durationMinutes: 45, topic: "" });
  const [latestInviteUrl, setLatestInviteUrl] = useState(null);

  const {
    data: detail,
    error,
    reload: refresh,
  } = useAsyncData(() => getGroupDetail(supabase, groupId), [groupId]);

  async function handleInvite(e) {
    e.preventDefault();
    const result = inviteMemberSchema.safeParse({ email });
    if (!result.success) {
      toast.error(result.error.issues[0].message);
      return;
    }
    const { data, error } = await createInvitation(supabase, groupId, user.id, result.data.email);
    if (error) {
      toast.error(error.message);
      return;
    }
    const url = `${window.location.origin}/groups?invite=${data.token}`;
    setLatestInviteUrl(url);
    setEmail("");
    refresh();
  }

  async function copyInvite(url) {
    await navigator.clipboard.writeText(url);
    toast.success("Invite link copied");
  }

  async function handleCreateSession(e) {
    e.preventDefault();
    const result = createSessionSchema.safeParse(sessionForm);
    if (!result.success) {
      toast.error(result.error.issues[0].message);
      return;
    }
    const { error } = await createSession(supabase, groupId, user.id, result.data);
    if (error) {
      toast.error(error.message);
      return;
    }
    setSessionOpen(false);
    refresh();
  }

  async function handleLeave() {
    await leaveGroup(supabase, groupId, user.id);
    router.push("/groups");
  }

  if (error) return <ErrorState message={`Could not load this group: ${error}`} onRetry={refresh} />;
  if (detail === undefined) return <Skeleton className="h-64" />;
  const { group, members, invitations, sessions } = detail;
  if (!group) return <p>Group not found.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Button variant="ghost" size="sm" className="-ml-2" onClick={() => router.push("/groups")}>
        <ArrowLeft className="size-4" /> Back
      </Button>

      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">{group.name}</h1>
          {group.description && <p className="text-muted-foreground">{group.description}</p>}
        </div>
        <Button variant="outline" size="sm" onClick={handleLeave}><LogOut className="size-4" /> Leave</Button>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Members</CardTitle>
          <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
            <DialogTrigger asChild><Button size="sm"><Plus className="size-4" /> Invite</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Invite someone you know</DialogTitle></DialogHeader>
              <form onSubmit={handleInvite} className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="invite-email">Their email (optional, for your own reference)</Label>
                  <Input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="friend@example.com" />
                </div>
                <DialogFooter><Button type="submit">Generate invite link</Button></DialogFooter>
              </form>
              {latestInviteUrl && (
                <div className="mt-3 flex items-center gap-2 rounded-md border bg-muted/40 p-2 text-xs">
                  <span className="truncate flex-1">{latestInviteUrl}</span>
                  <Button size="icon" variant="ghost" onClick={() => copyInvite(latestInviteUrl)}><Copy className="size-3.5" /></Button>
                </div>
              )}
              <p className="text-xs text-muted-foreground mt-2">Links expire in 7 days and can only be used once.</p>
            </DialogContent>
          </Dialog>
        </CardHeader>
        <CardContent className="space-y-2">
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-2 text-sm">
              <Avatar className="size-7"><AvatarFallback>{(m.profiles?.display_name || "?")[0]}</AvatarFallback></Avatar>
              {m.profiles?.display_name}
              <Badge variant="outline">{m.role}</Badge>
              {m.user_id !== user.id && <ReportBlockMenu userId={m.user_id} groupId={groupId} />}
            </div>
          ))}
          {invitations.filter((i) => i.status === "pending").length > 0 && (
            <p className="text-xs text-muted-foreground pt-2">
              {invitations.filter((i) => i.status === "pending").length} pending invitation(s)
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Practice sessions</CardTitle>
          <Dialog open={sessionOpen} onOpenChange={setSessionOpen}>
            <DialogTrigger asChild><Button size="sm" variant="outline"><Plus className="size-4" /> Schedule</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Schedule a 45-minute partner session</DialogTitle></DialogHeader>
              <form onSubmit={handleCreateSession} className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="session-scheduled-at">Date & time</Label>
                  <Input id="session-scheduled-at" type="datetime-local" value={sessionForm.scheduledAt} onChange={(e) => setSessionForm((f) => ({ ...f, scheduledAt: e.target.value }))} />
                  <p className="text-xs text-muted-foreground">Interpreted in your browser&apos;s local timezone.</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="session-topic">Topic (optional)</Label>
                  <Input id="session-topic" value={sessionForm.topic} onChange={(e) => setSessionForm((f) => ({ ...f, topic: e.target.value }))} />
                </div>
                <DialogFooter><Button type="submit">Schedule</Button></DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </CardHeader>
        <CardContent className="space-y-3">
          {sessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sessions yet.</p>
          ) : (
            sessions.map((s) => <SessionRow key={s.id} session={s} userId={user.id} supabase={supabase} onChange={refresh} />)
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SessionRow({ session, userId, supabase, onChange }) {
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedback, setFeedback] = useState({ rating: 5, comments: "" });
  const myRsvp = session.session_participants?.find((p) => p.user_id === userId)?.rsvp_status ?? "pending";
  const isPast = new Date(session.scheduled_at) < new Date();

  async function rsvp(status) {
    await setRsvp(supabase, session.id, userId, status);
    onChange();
  }

  async function handleFeedback(e) {
    e.preventDefault();
    const result = sessionFeedbackSchema.safeParse(feedback);
    if (!result.success) {
      toast.error(result.error.issues[0].message);
      return;
    }
    await submitSessionFeedback(supabase, session.id, userId, result.data);
    setFeedbackOpen(false);
    toast.success("Thanks for the feedback");
  }

  return (
    <div className="rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium text-sm">{session.topic || "Practice session"}</p>
          <p className="text-xs text-muted-foreground">
            {new Date(session.scheduled_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} &middot; {session.duration_minutes} min
          </p>
        </div>
        {!isPast ? (
          <div className="flex gap-1">
            <Button size="sm" variant={myRsvp === "going" ? "default" : "outline"} onClick={() => rsvp("going")}>Going</Button>
            <Button size="sm" variant={myRsvp === "not_going" ? "default" : "outline"} onClick={() => rsvp("not_going")}>Can&apos;t make it</Button>
          </div>
        ) : (
          <Dialog open={feedbackOpen} onOpenChange={setFeedbackOpen}>
            <DialogTrigger asChild><Button size="sm" variant="outline">Leave feedback</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Session feedback (private to you)</DialogTitle></DialogHeader>
              <form onSubmit={handleFeedback} className="space-y-3">
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Button key={n} type="button" size="sm" variant={feedback.rating === n ? "default" : "outline"} onClick={() => setFeedback((f) => ({ ...f, rating: n }))}>
                      {n}
                    </Button>
                  ))}
                </div>
                <Textarea aria-label="Session feedback notes" placeholder="Notes for yourself..." value={feedback.comments} onChange={(e) => setFeedback((f) => ({ ...f, comments: e.target.value }))} />
                <DialogFooter><Button type="submit">Save</Button></DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>
      {session.structure && (
        <div className="flex flex-wrap gap-1 mt-2">
          {(Array.isArray(session.structure) ? session.structure : []).map((phase, i) => (
            <Badge key={i} variant="secondary" className="text-xs">{phase.phase} ({phase.minutes}m)</Badge>
          ))}
        </div>
      )}
    </div>
  );
}

function ReportBlockMenu({ userId, groupId }) {
  const { user } = useAuth();
  const supabase = getSupabaseBrowserClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");

  async function handleReport(e) {
    e.preventDefault();
    const result = reportSchema.safeParse({ reason, description: "" });
    if (!result.success) {
      toast.error(result.error.issues[0].message);
      return;
    }
    await submitReport(supabase, user.id, result.data, { reported_user_id: userId, group_id: groupId });
    setOpen(false);
    setReason("");
    toast.success("Report submitted to admins");
  }

  async function handleBlock() {
    if (!window.confirm("Block this user? They will no longer be able to invite you into a new group.")) return;
    const { error } = await blockUser(supabase, user.id, userId);
    if (error) toast.error(error.message);
    else toast.success("User blocked -- they can no longer send you new group invitations");
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" className="ml-auto size-6"><Flag className="size-3.5" /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Report or block</DialogTitle></DialogHeader>
        <p className="text-xs text-muted-foreground -mt-2">
          Blocking prevents this person from inviting you into a new group. It does not remove them
          from groups you already share -- use &quot;Submit report&quot; below if you need an admin to review
          this group.
        </p>
        <form onSubmit={handleReport} className="space-y-3">
          <Input aria-label="Reason for report" placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={handleBlock}>Block this user</Button>
            <Button type="submit">Submit report</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
