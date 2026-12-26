import { describe, it, expect } from 'vitest';
import { parseQuestions, getAcceptedAnswers, type ParseResult, type ParsedQuestion, type ParseError, isParsedQuestion } from './parser';

function questionsOnly(results: ParseResult[]): ParsedQuestion[] {
  return results.filter(isParsedQuestion);
}
function errorsOnly(results: ParseResult[]): ParseError[] {
  return results.filter((r) => !isParsedQuestion(r)) as ParseError[];
}

describe('parser', () => {
  it('parses the §6 example correctly', () => {
    const input = '1. What is 15 - 7? a. 5 b. 6 c. 7 d. 8 [Ans: D]';
    const results = parseQuestions(input);
    const qs = questionsOnly(results);
    expect(qs.length).toBe(1);
    expect(qs[0].question_text).toBe('What is 15 - 7?');
    expect(qs[0].option_a).toBe('5');
    expect(qs[0].option_b).toBe('6');
    expect(qs[0].option_c).toBe('7');
    expect(qs[0].option_d).toBe('8');
    expect(qs[0].correct_option).toBe('D');
    expect(errorsOnly(results)).toHaveLength(0);
  });

  it('handles separate-line options', () => {
    const input = `1. What is 2+2?\na. Three\nb. Four\nc. Five\nd. Six\n[Ans: B]`;
    const qs = questionsOnly(parseQuestions(input));
    expect(qs.length).toBe(1);
    expect(qs[0].question_text).toBe('What is 2+2?');
    expect(qs[0].option_b).toBe('Four');
    expect(qs[0].correct_option).toBe('B');
  });

  it('keeps a bare numeric continuation line inside the preceding answer option', () => {
    const input = `1. Which offset is invalid?\nA. 1283\nB. 2258\nC. 2224\nD. The offset must be less than\n975)\n[Ans: D]\n2. Next question?\na. One\nb. Two\nc. Three\nd. Four\n[Ans: A]`;
    const results = parseQuestions(input);
    const qs = questionsOnly(results);
    expect(results).toHaveLength(2);
    expect(qs).toHaveLength(2);
    expect(qs[0].option_d).toBe('The offset must be less than 975)');
    expect(qs[1].question_text).toBe('Next question?');
  });

  it('handles Q1. / Q1: / 1) numbering', () => {
    const input = `Q1. What is HTML? a. Markup b. Snake c. Bird d. Car [Ans: A]
2) What is CSS? a. Style b. Soup c. Sand d. Rock [Ans: A]
Q3: What is JS? a. Logic b. Bread c. Juice d. Hat [Ans: A]`;
    const qs = questionsOnly(parseQuestions(input));
    expect(qs.length).toBe(3);
    expect(qs[0].question_text).toBe('What is HTML?');
    expect(qs[1].question_text).toBe('What is CSS?');
    expect(qs[2].question_text).toBe('What is JS?');
  });

  it('handles answer tag variants', () => {
    const cases: [string, 'A' | 'B' | 'C' | 'D'][] = [
      ['1. Q? a. A b. B c. C d. D Ans: C', 'C'],
      ['1. Q? a. A b. B c. C d. D (Answer - B)', 'B'],
      ['1. Q? a. A b. B c. C d. D Answer: D', 'D'],
      ['1. Q? a. A b. B c. C d. D Correct: A', 'A'],
    ];
    for (const [input, expected] of cases) {
      const qs = questionsOnly(parseQuestions(input));
      expect(qs[0].correct_option).toBe(expected);
    }
  });

  it('trims whitespace', () => {
    const input = '   1.   What is 15 - 7?   a. 5   b. 6   c. 7   d. 8   [Ans: D]   ';
    const qs = questionsOnly(parseQuestions(input));
    expect(qs[0].question_text).toBe('What is 15 - 7?');
    expect(qs[0].option_a).toBe('5');
    expect(qs[0].correct_option).toBe('D');
  });

  it('returns a readable error for missing answer', () => {
    const input = '1. What is 15 - 7? a. 5 b. 6 c. 7 d. 8';
    const results = parseQuestions(input);
    expect(questionsOnly(results)).toHaveLength(0);
    const errs = errorsOnly(results);
    expect(errs.length).toBe(1);
    expect(errs[0].reason).toContain('missing answer tag');
    expect(errs[0].originalText).toContain('What is 15 - 7?');
  });

  it('returns a readable error for fewer than 4 options', () => {
    const input = '1. What is 15 - 7? a. 5 b. 6 c. 7 [Ans: D]';
    const results = parseQuestions(input);
    expect(questionsOnly(results)).toHaveLength(0);
    const errs = errorsOnly(results);
    expect(errs.length).toBe(1);
    expect(errs[0].reason).toContain('missing options');
  });

  it('returns a readable error for missing options and answer', () => {
    const input = '1. What is 15 - 7? a. 5 b. 6';
    const results = parseQuestions(input);
    expect(questionsOnly(results)).toHaveLength(0);
    const errs = errorsOnly(results);
    expect(errs.length).toBe(1);
    expect(errs[0].reason).toContain('missing answer tag');
    expect(errs[0].reason).toContain('missing options');
  });

  it('parses multiple questions and isolates failures', () => {
    const input = `1. Good one? a. A b. B c. C d. D [Ans: A]
2. Broken one? a. Only one b. Only two
3. Another good? a. W b. X c. Y d. Z [Ans: D]`;
    const results = parseQuestions(input);
    expect(questionsOnly(results).length).toBe(2);
    expect(errorsOnly(results).length).toBe(1);
  });

  it('returns empty array for empty input', () => {
    expect(parseQuestions('')).toEqual([]);
    expect(parseQuestions('\n\n')).toEqual([]);
  });

  describe('German (fill-in-the-gap) parsing', () => {
    it('parses a gap question with a primary answer and accepted variant', () => {
      const input = '2. The brain of the computer is called ______ [Ans: CPU | Central Processing Unit]';
      const qs = questionsOnly(parseQuestions(input));
      expect(qs.length).toBe(1);
      expect(qs[0].question_type).toBe('german');
      expect(qs[0].question_text).toBe('The brain of the computer is called ______');
      expect(qs[0].correct_option).toBe('CPU | Central Processing Unit');
      expect(getAcceptedAnswers(qs[0].correct_option)).toEqual(['CPU', 'Central Processing Unit']);
      expect(qs[0].option_a).toBe('');
      expect(qs[0].option_d).toBe('');
    });

    it('parses a gap question with only a primary answer', () => {
      const input = 'The capital of France is ______ [Ans: Paris]';
      const qs = questionsOnly(parseQuestions(input));
      expect(qs.length).toBe(1);
      expect(qs[0].question_type).toBe('german');
      expect(qs[0].question_text).toBe('The capital of France is ______');
      expect(qs[0].correct_option).toBe('Paris');
      expect(getAcceptedAnswers(qs[0].correct_option)).toEqual(['Paris']);
    });

    it('strips a leading number from a gap question', () => {
      const input = '3. Water boils at ______ [Ans: 100°C | 100 degrees Celsius]';
      const qs = questionsOnly(parseQuestions(input));
      expect(qs.length).toBe(1);
      expect(qs[0].question_type).toBe('german');
      expect(qs[0].question_text).toBe('Water boils at ______');
      expect(qs[0].correct_option).toBe('100°C | 100 degrees Celsius');
      expect(getAcceptedAnswers(qs[0].correct_option)).toEqual(['100°C', '100 degrees Celsius']);
    });

    it('errors when a gap question has no answer', () => {
      const input = 'The sky is ______ [Ans: ]';
      const results = parseQuestions(input);
      expect(questionsOnly(results)).toHaveLength(0);
      expect(errorsOnly(results)).toHaveLength(1);
      expect(errorsOnly(results)[0].reason).toContain('missing answer');
    });

    it('errors when a gap question has no answer tag', () => {
      const input = 'The sky is ______';
      const results = parseQuestions(input);
      expect(questionsOnly(results)).toHaveLength(0);
      expect(errorsOnly(results)).toHaveLength(1);
      expect(errorsOnly(results)[0].reason).toContain('missing answer tag');
    });

    it('keeps MCQ behaviour unchanged alongside German questions', () => {
      const input = `1. What is fish? a. Meat b. Goat c. Aquatic animal d. Bird [Ans: C]
2. The brain of the computer is called ______ [Ans: CPU | Central Processing Unit]`;
      const qs = questionsOnly(parseQuestions(input));
      expect(qs.length).toBe(2);
      expect(qs[0].question_type).toBe('mcq');
      expect(qs[0].correct_option).toBe('C');
      expect(qs[0].option_c).toBe('Aquatic animal');
      expect(qs[1].question_type).toBe('german');
      expect(qs[1].correct_option).toBe('CPU | Central Processing Unit');
      expect(getAcceptedAnswers(qs[1].correct_option)).toEqual(['CPU', 'Central Processing Unit']);
    });
  });
});
