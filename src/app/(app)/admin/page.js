"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useRequireAuth } from "@/hooks/use-require-auth";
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
import { Trash2, Plus } from "lucide-react";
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
        <h1 className="text-2xl font-bold">Admin</h1>
        <p className="text-muted-foreground">Content publishing, reports, resources, and anonymised usage metrics.</p>
      </div>
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
          <TabsTrigger value="resources">Resources</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-4"><Overview /></TabsContent>
        <TabsContent value="content" className="mt-4"><ContentManager /></TabsContent>
        <TabsContent value="reports" className="mt-4"><Reports /></TabsContent>
        <TabsContent value="resources" className="mt-4"><Resources /></TabsContent>
      </Tabs>
    </div>
  );
}

function Overview() {
  const supabase = getSupabaseBrowserClient();
  const [metrics, setMetrics] = useState(undefined);

  useEffect(() => {
    getUsageMetrics(supabase).then(setMetrics).catch((e) => toast.error(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

function ContentManager() {
  const supabase = getSupabaseBrowserClient();
  const [courses, setCourses] = useState(undefined);
  const [newModule, setNewModule] = useState({ courseId: "", title: "", weekNumber: "" });
  const [newLesson, setNewLesson] = useState({ moduleId: "", title: "", description: "" });

  async function refresh() {
    setCourses(await listCourseTree(supabase));
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
  const [reports, setReports] = useState(undefined);

  async function refresh() {
    setReports(await listReports(supabase));
  }
  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function setStatus(id, status) {
    await updateReportStatus(supabase, id, status, user.id);
    refresh();
  }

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
  const [resources, setResources] = useState(undefined);
  const [form, setForm] = useState({ title: "", url: "", provider: "", description: "", resource_type: "external_link" });

  async function refresh() {
    setResources(await listAllResources(supabase));
  }
  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
            <Button size="icon" variant="ghost" onClick={() => handleDelete(r.id)}><Trash2 className="size-4" /></Button>
          </div>
        ))}
      </div>
    </div>
  );
}
