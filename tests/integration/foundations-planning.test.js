import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { findNextLesson } from "@/lib/planner";
import { listEnrolledCourseTree, setFoundationsSkipped, getNextLessonId } from "@/lib/queries/curriculum";

describe.skipIf(!hasTestCredentials())("Optional foundations preserve evidence and privacy", () => {
  const admin = adminClient();
  let learner, other, course;
  beforeAll(async () => {
    learner = await createSignedInUser(admin);
    other = await createSignedInUser(admin);
    const { data, error } = await admin.from("courses").select("id").eq("title", "A1 Foundations").single();
    if(error) throw error;
    course=data.id;
    const { error: enrollError } = await learner.client.from("enrollments").insert({ user_id:learner.userId,course_id:course });
    if(enrollError) throw enrollError;
  });
  afterAll(async()=> { if(learner) await deleteUser(admin,learner.userId); if(other) await deleteUser(admin,other.userId); });
  it("starts with Unit 0, allows a reversible skip, and never awards mastery",async()=>{
    const before = await listEnrolledCourseTree(learner.client,learner.userId);
    const unit0 = before.modules.find(m=>m.week_number===0);
    expect(unit0.lessons).toHaveLength(4);
    expect((await findNextLesson(learner.client,learner.userId)).id).toBe(unit0.lessons[0].id);
    await setFoundationsSkipped(learner.client,learner.userId,true);
    const after = await listEnrolledCourseTree(learner.client,learner.userId);
    const unit1 = after.modules.find(m=>m.week_number===1);
    expect(after.nextLessonId).toBe(unit1.lessons[0].id);
    expect((await findNextLesson(learner.client,learner.userId)).id).toBe(unit1.lessons[0].id);
    for(const table of ['lesson_progress','competency_evidence']) {
      const {data,error}=await learner.client.from(table).select('*').eq('user_id',learner.userId);
      expect(error).toBeNull(); expect(data).toEqual([]);
    }
    await setFoundationsSkipped(learner.client,learner.userId,false);
    expect((await findNextLesson(learner.client,learner.userId)).id).toBe(unit0.lessons[0].id);
  });
  it("does not let another account change the preference",async()=>{
    const {error}=await other.client.from('learner_preferences').upsert({user_id:learner.userId,foundations_skipped:true});
    expect(error).toBeTruthy();
    const {data}=await learner.client.from('learner_preferences').select('foundations_skipped').eq('user_id',learner.userId).single();
    expect(data.foundations_skipped).toBe(false);
  });
  it("keeps job applications available but moves the default sequence to the practical email",async()=>{
    const tree=await listEnrolledCourseTree(learner.client,learner.userId);
    const unit13=tree.modules.find(m=>m.week_number===13);
    const unit14=tree.modules.find(m=>m.week_number===14);
    expect(unit14.lessons.filter(l=>l.is_optional)).toHaveLength(2);
    expect(await getNextLessonId(learner.client,unit13.lessons.at(-1).id)).toBe(unit14.lessons.find(l=>!l.is_optional).id);
  });
});
