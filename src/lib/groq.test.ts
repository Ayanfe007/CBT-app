import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { generateGroqExplanation } from './groq';

const originalApiKey = process.env.GROQ_API_KEY;
const originalModel = process.env.GROQ_MODEL;

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalApiKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = originalApiKey;
  if (originalModel === undefined) delete process.env.GROQ_MODEL;
  else process.env.GROQ_MODEL = originalModel;
});

describe('Groq explanation requests', () => {
  it('uses the server model and the confirmed conservative options', async () => {
    process.env.GROQ_API_KEY = 'test-groq-key';
    process.env.GROQ_MODEL = 'test-groq-model';
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: 'A concise explanation.' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await generateGroqExplanation({
      courseCode: 'CSC 101',
      questionType: 'german',
      questionText: 'The brain is called ______',
      studentAnswer: 'CPU',
      correctAnswer: 'Central Processing Unit',
    });

    expect(result).toEqual({
      explanation: 'A concise explanation.',
      model: 'test-groq-model',
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(options.method).toBe('POST');
    expect(options.headers).toMatchObject({ Authorization: 'Bearer test-groq-key' });
    const body = JSON.parse(String(options.body));
    expect(body).toMatchObject({
      model: 'test-groq-model',
      temperature: 0.2,
      max_tokens: 300,
    });
    expect(body.messages[0].content).toContain('university tutor for CSC 101');
    expect(body.messages[0].content).toContain("Student's wrong answer: CPU");
  });
});
