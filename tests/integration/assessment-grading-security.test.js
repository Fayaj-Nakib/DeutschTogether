import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { adminClient, createSignedInUser, deleteUser, hasTestCredentials } from "./helpers";
import { finalizeAttempt, startOrResumeAttempt, submitAnswer } from "../../src/lib/queries/assessments";

// 00051: assessment scores are computed by the database, not trusted from the
// learner's browser. Every request below is made with a real learner session
// (role authenticated), the same way a modified client would send it.

const skip = !hasTestCredentials();
if (skip) console.warn("Skipping assessment grading security test: no .env.test.local found.");

describe.skipIf(skip)("server-authoritative assessment grading (00051)", () => {
  const admin = adminClient();
  let learner;
  let assessment;
  let other;
  const q = {}; // sort_order -> question

  beforeAll(async () => {
    learner = await createSignedInUser(admin, { displayName: "Grading Security Tester" });
    const { data } = await admin
      .from("assessments")
      .select("id, assessment_questions(id, sort_order, grading_mode, max_score, correct_answer)")
      .eq("week_number", 4)
      .eq("status", "published")
      .single();
    assessment = data;
    for (const question of data.assessment_questions) q[question.sort_order] = question;
    const { data: otherAssessment } = await admin
      .from("assessments")
      .select("id, assessment_questions(id)")
      .eq("week_number", 8)
      .single();
    other = otherAssessment;
  }, 30000);

  afterAll(async () => {
    if (learner) await deleteUser(admin, learner.userId);
  });

  const stored = async (attemptId) => {
    const { data } = await admin.from("assessment_answers").select("question_id, score, graded_by").eq("attempt_id", attemptId);
    return Object.fromEntries(data.map((a) => [a.question_id, a]));
  };

  it("a new attempt always starts in progress, whatever the client sends", async () => {
    const { data, error } = await learner.client
      .from("assessment_attempts")
      .insert({ assessment_id: assessment.id, user_id: learner.userId, status: "graded", total_score: 999, max_score: 1, auto_score: 999 })
      .select()
      .single();
    expect(error).toBeNull();
    expect(data.status).toBe("in_progress");
    expect(data.total_score).toBeNull();
    expect(data.auto_score).toBeNull();
    expect(data.submitted_at).toBeNull();
  });

  it("recomputes auto-graded scores and clamps self-ratings; totals come from the server", async () => {
    const attempt = await startOrResumeAttempt(learner.client, assessment.id, learner.userId);
    const send = (question, response, score, gradedBy) =>
      learner.client.from("assessment_answers").upsert(
        { attempt_id: attempt.id, question_id: question.id, response, score, graded_by: gradedBy },
        { onConflict: "attempt_id,question_id" }
      );

    const wrongIndex = q[1].correct_answer.index === 0 ? 1 : 0;
    expect((await send(q[1], { value: wrongIndex }, 999, "auto")).error).toBeNull(); // wrong, claims 999
    expect((await send(q[2], { value: q[2].correct_answer.index }, 0, "auto")).error).toBeNull(); // right, claims 0
    expect((await send(q[3], { value: "  BIN " }, 0, "self")).error).toBeNull(); // right (normalized), mislabelled
    expect((await send(q[5], { text: "Ich heiße Test.", selfScore: 99 }, 99, "manual")).error).toBeNull(); // self, inflated

    const answers = await stored(attempt.id);
    expect(answers[q[1].id]).toMatchObject({ score: 0, graded_by: "auto" });
    expect(answers[q[2].id]).toMatchObject({ score: Number(q[2].max_score), graded_by: "auto" });
    expect(answers[q[3].id]).toMatchObject({ score: Number(q[3].max_score), graded_by: "auto" });
    expect(answers[q[5].id]).toMatchObject({ score: Number(q[5].max_score), graded_by: "self" });

    const { error: finalizeError } = await learner.client
      .from("assessment_attempts")
      .update({ status: "graded", total_score: 5000, max_score: 1, auto_score: 5000, auto_max_score: 1 })
      .eq("id", attempt.id);
    expect(finalizeError).toBeNull();

    const { data: graded } = await admin.from("assessment_attempts").select("*").eq("id", attempt.id).single();
    const maxAll = assessment.assessment_questions.reduce((s, x) => s + Number(x.max_score), 0);
    const maxAuto = assessment.assessment_questions.filter((x) => x.grading_mode === "auto").reduce((s, x) => s + Number(x.max_score), 0);
    const auto = Number(q[2].max_score) + Number(q[3].max_score);
    expect(graded.status).toBe("graded");
    expect(graded.submitted_at).not.toBeNull();
    expect(Number(graded.auto_score)).toBe(auto);
    expect(Number(graded.auto_max_score)).toBe(maxAuto);
    expect(Number(graded.total_score)).toBe(auto + Number(q[5].max_score));
    expect(Number(graded.max_score)).toBe(maxAll);

    // Replay: a submitted attempt and its answers cannot be changed afterwards.
    await learner.client.from("assessment_attempts").update({ total_score: 9999, status: "in_progress" }).eq("id", attempt.id);
    const { data: replayed } = await admin.from("assessment_attempts").select("*").eq("id", attempt.id).single();
    expect(replayed).toEqual(graded);
    const late = await send(q[1], { value: q[1].correct_answer.index }, 2, "auto");
    expect(late.error?.message).toMatch(/already been submitted/);
    expect((await stored(attempt.id))[q[1].id].score).toBe(0);
  });

  it("rejects an answer to a question from a different assessment", async () => {
    const attempt = await startOrResumeAttempt(learner.client, assessment.id, learner.userId);
    const { error } = await learner.client
      .from("assessment_answers")
      .insert({ attempt_id: attempt.id, question_id: other.assessment_questions[0].id, response: { value: 0 }, score: 10, graded_by: "auto" });
    expect(error?.message).toMatch(/does not belong/);
  });

  it("the app's own submit path still works end to end (retake)", async () => {
    const attempt = await startOrResumeAttempt(learner.client, assessment.id, learner.userId);
    expect(attempt.status).toBe("in_progress");
    await submitAnswer(learner.client, attempt.id, q[1].id, { value: q[1].correct_answer.index }, 0, "auto");
    await finalizeAttempt(learner.client, attempt.id);
    const { data } = await admin.from("assessment_attempts").select("*").eq("id", attempt.id).single();
    expect(data.status).toBe("graded");
    expect(Number(data.auto_score)).toBe(Number(q[1].max_score));
    const { count } = await admin
      .from("assessment_attempts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", learner.userId)
      .eq("status", "graded");
    expect(count).toBe(2); // the earlier graded attempt is preserved
  });
});
