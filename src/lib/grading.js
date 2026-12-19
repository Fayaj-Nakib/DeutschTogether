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
 */

function normalize(text) {
  return (text ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function gradeExercise(exercise, response) {
  const maxScore = exercise.points ?? 10;

  switch (exercise.type) {
    case "multiple_choice": {
      const isCorrect = response?.index === exercise.correct_answer?.index;
      return { isCorrect, score: isCorrect ? maxScore : 0, maxScore, gradable: true };
    }
    case "fill_blank": {
      const accepted = (exercise.correct_answer?.accepted ?? []).map(normalize);
      const isCorrect = accepted.includes(normalize(response?.text));
      return { isCorrect, score: isCorrect ? maxScore : 0, maxScore, gradable: true };
    }
    case "sentence_order": {
      const isCorrect = normalize(response?.sentence) === normalize(exercise.correct_answer?.sentence);
      return { isCorrect, score: isCorrect ? maxScore : 0, maxScore, gradable: true };
    }
    case "reading_comprehension":
    case "listening_comprehension": {
      const questions = exercise.content?.questions ?? [];
      const answers = response?.answers ?? [];
      let correctCount = 0;
      questions.forEach((q, i) => {
        if (answers[i] === q.answerIndex) correctCount += 1;
      });
      const isCorrect = questions.length > 0 && correctCount === questions.length;
      const score = questions.length ? Math.round((correctCount / questions.length) * maxScore) : 0;
      return { isCorrect, score, maxScore, gradable: true, correctCount, totalQuestions: questions.length };
    }
    case "writing_prompt":
    case "speaking_prompt":
      // Subjective: graded via the learner's own rubric self-assessment,
      // recorded as `response.selfScore` by the UI, not computed here.
      return { isCorrect: null, score: response?.selfScore ?? null, maxScore, gradable: false };
    case "flashcard_set":
      return { isCorrect: null, score: null, maxScore: 0, gradable: false };
    case "explanation":
      // Teach/demonstrate content: nothing to grade, just acknowledged.
      return { isCorrect: null, score: null, maxScore: 0, gradable: false };
    default:
      return { isCorrect: null, score: null, maxScore, gradable: false };
  }
}
