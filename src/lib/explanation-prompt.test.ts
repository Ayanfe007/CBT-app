import { describe, expect, it } from 'vitest';
import { EXPLANATION_PROMPT, renderExplanationPrompt } from './explanation-prompt';

describe('explanation prompt', () => {
  it('matches the approved tutor template exactly', () => {
    expect(EXPLANATION_PROMPT).toBe(
      "You are a concise university tutor for {courseCode}. Question ({questionType}): {questionText} Student's wrong answer: {studentAnswer} Correct answer: {correctAnswer} In 2-4 short sentences: 1. Explain why the student's answer is wrong. 2. Explain why the correct answer is right. Keep it direct and easy to remember.",
    );
  });

  it('substitutes the tutor inputs literally', () => {
    const prompt = renderExplanationPrompt({
      courseCode: 'CSC 101',
      questionType: 'german',
      questionText: 'The brain is called ______',
      studentAnswer: 'CPU $&',
      correctAnswer: 'Central Processing Unit',
    });

    expect(prompt).toContain('university tutor for CSC 101');
    expect(prompt).toContain("Student's wrong answer: CPU $&");
    expect(prompt).toContain('Correct answer: Central Processing Unit');
    expect(prompt).toContain('In 2-4 short sentences');
    expect(prompt).not.toContain('{questionText}');
  });
});
