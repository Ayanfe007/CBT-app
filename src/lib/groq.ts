import 'server-only';

import {
  renderExplanationPrompt,
  type ExplanationPromptInput,
} from './explanation-prompt';

const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';
const EXPLANATION_TEMPERATURE = 0.2;
const EXPLANATION_MAX_TOKENS = 300;

export interface GroqExplanationResult {
  explanation: string;
  model: string;
}

/** Call Groq only from a server route; credentials never enter client code. */
export async function generateGroqExplanation(
  input: ExplanationPromptInput,
): Promise<GroqExplanationResult> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  const model = process.env.GROQ_MODEL?.trim();
  if (!apiKey || !model) {
    throw new Error('AI explanations are not configured.');
  }

  const response = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: renderExplanationPrompt(input) }],
      temperature: EXPLANATION_TEMPERATURE,
      max_tokens: EXPLANATION_MAX_TOKENS,
    }),
    signal: AbortSignal.timeout(20_000),
    cache: 'no-store',
  });

  if (!response.ok) {
    console.error('[groq] explanation request failed:', { status: response.status });
    throw new Error('The explanation service could not complete the request.');
  }

  const payload = await response.json().catch(() => null) as any;
  const explanation = payload?.choices?.[0]?.message?.content;
  if (typeof explanation !== 'string' || !explanation.trim()) {
    throw new Error('The explanation service returned an empty response.');
  }

  return { explanation: explanation.trim(), model };
}
