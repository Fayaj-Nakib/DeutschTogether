/**
 * Client-side grading for objective exercise types. Pure, so it is unit
 * tested directly (see tests/unit/grading.test.js).
 *
 * Known limitation (documented in docs/SECURITY.md): because this grades
 * in the browser, a technically sophisticated learner could read
 * `correct_answer` from the network response before answering. Acceptable
 * for a non-commercial educational MVP with no grades at stake; the fix
 * before any higher-stakes use is to move grading into a Supabase Edge
 * Function that holds the answer key server-side.
 *
 * `assessmentMethod` on every result distinguishes how a score was derived,
 * so the UI and the lesson-mastery calculation (see complete_lesson() in
 * 00028_lesson_mastery_system.sql) never conflate them:
 *   'auto'       - computed here from an objective answer key.
 *   'self'       - the learner's own rubric self-assessment (writing/speaking).
 *   'partner'    - a partner's rubric feedback during roleplay practice.
 *   'completion' - nothing to grade; merely viewed/acknowledged.
 */

function normalize(text) {
  return (text ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** Score a rubric self/partner-assessment: { criteria: [{ label, met }] }. */
function scoreRubricAssessment(assessment, maxScore) {
  const criteria = assessment?.criteria ?? [];
  if (criteria.length === 0) return null;
  const metCount = criteria.filter((c) => c.met).length;
  return Math.round((metCount / criteria.length) * maxScore);
}

export function gradeExercise(exercise, response) {
  const maxScore = exercise.points ?? 10;

  switch (exercise.type) {
    case "multiple_choice": {
      const isCorrect = response?.index === exercise.correct_answer?.index;
      return { isCorrect, score: isCorrect ? maxScore : 0, maxScore, gradable: true, assessmentMethod: "auto" };
    }
    case "fill_blank": {
      const accepted = (exercise.correct_answer?.accepted ?? []).map(normalize);
      const isCorrect = accepted.includes(normalize(response?.text));
      return { isCorrect, score: isCorrect ? maxScore : 0, maxScore, gradable: true, assessmentMethod: "auto" };
    }
    case "sentence_order": {
      const isCorrect = normalize(response?.sentence) === normalize(exercise.correct_answer?.sentence);
      return { isCorrect, score: isCorrect ? maxScore : 0, maxScore, gradable: true, assessmentMethod: "auto" };
    }
    case "reading_comprehension":
    case "listening_comprehension": {
      const questions = exercise.content?.questions ?? [];
      const answers = response?.answers ?? [];
      const perQuestion = questions.map((q, i) => ({
        isCorrect: answers[i] === q.answerIndex,
        correctIndex: q.answerIndex,
      }));
      const correctCount = perQuestion.filter((p) => p.isCorrect).length;
      const isCorrect = questions.length > 0 && correctCount === questions.length;
      const score = questions.length ? Math.round((correctCount / questions.length) * maxScore) : 0;
      return {
        isCorrect,
        score,
        maxScore,
        gradable: true,
        correctCount,
        totalQuestions: questions.length,
        perQuestion,
        assessmentMethod: "auto",
      };
    }
    case "writing_prompt":
    case "speaking_prompt": {
      // Subjective: graded via a rubric-criteria self- or partner-assessment
      // recorded by the UI as `response.assessment = { criteria }`, never a
      // bare 1-5 number. `response.method` says who assessed it.
      const score = scoreRubricAssessment(response?.assessment, maxScore);
      return {
        isCorrect: null,
        score,
        maxScore,
        gradable: false,
        assessmentMethod: response?.method === "partner" ? "partner" : "self",
      };
    }
    case "flashcard_set":
      return { isCorrect: null, score: null, maxScore: 0, gradable: false, assessmentMethod: "completion" };
    case "explanation":
      // Teach/demonstrate content: nothing to grade, just acknowledged.
      return { isCorrect: null, score: null, maxScore: 0, gradable: false, assessmentMethod: "completion" };
    default:
      return { isCorrect: null, score: null, maxScore, gradable: false, assessmentMethod: "completion" };
  }
}

/** Display text for the correct answer of an objective exercise, used in
 * feedback. Returns "" for types with no single correct-answer string
 * (comprehension types show a per-question breakdown instead). */
export function correctAnswerText(exercise) {
  switch (exercise.type) {
    case "multiple_choice": {
      const idx = exercise.correct_answer?.index;
      return exercise.content?.options?.[idx] ?? "";
    }
    case "sentence_order":
      return exercise.correct_answer?.sentence ?? "";
    case "fill_blank":
      return exercise.correct_answer?.accepted?.[0] ?? "";
    default:
      return "";
  }
}
