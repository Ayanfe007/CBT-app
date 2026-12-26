export interface ExplanationPromptInput {
  courseCode: string;
  questionType: string;
  questionText: string;
  studentAnswer: string;
  correctAnswer: string;
}

/** The tutor prompt supplied for Step 3, with server-side values substituted. */
export const EXPLANATION_PROMPT =
  "You are a concise university tutor for {courseCode}. Question ({questionType}): {questionText} Student's wrong answer: {studentAnswer} Correct answer: {correctAnswer} In 2-4 short sentences: 1. Explain why the student's answer is wrong. 2. Explain why the correct answer is right. Keep it direct and easy to remember.";

/** Replace placeholders literally; database text may contain `$` or braces. */
export function renderExplanationPrompt(input: ExplanationPromptInput): string {
  return EXPLANATION_PROMPT
    .replaceAll('{courseCode}', () => input.courseCode)
    .replaceAll('{questionType}', () => input.questionType)
    .replaceAll('{questionText}', () => input.questionText)
    .replaceAll('{studentAnswer}', () => input.studentAnswer)
    .replaceAll('{correctAnswer}', () => input.correctAnswer);
}
