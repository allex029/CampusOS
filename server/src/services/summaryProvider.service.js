import Groq from 'groq-sdk';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { recordAiUsage } from '../middleware/aiQuota.js';
import { AppError, Errors } from '../utils/AppError.js';
import {
  estimateTokens,
  isDailyQuotaError,
  parseRetryAfterMs,
  reconcileGroqTokens,
  reserveGroqBudget,
  reserveNvidiaBudget,
} from './llmLimiter.service.js';

export const SUMMARY_JSON_SCHEMA = Object.freeze({
  name: 'campusos_document_summary',
  schema: {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      keyPoints: {
        type: 'array',
        items: { type: 'string' },
      },
    },
    required: ['summary', 'keyPoints'],
    additionalProperties: false,
  },
});

export class PacingPauseError extends Error {
  constructor(reason, delayMs, resumeAt, message, provider = 'nvidia') {
    super(message);
    this.name = 'PacingPauseError';
    this.reason = reason; // 'minute' | 'daily'
    this.delayMs = delayMs;
    this.resumeAt = resumeAt;
    this.provider = provider;
  }
}

let groqClient = null;
let testProviderOverride = null;
let testFetchOverride = null;

function canUseStubs() {
  return (
    env.NODE_ENV !== 'production' &&
    process.env.NODE_ENV !== 'production' &&
    env.stubsEnabled
  );
}

export function setSummaryProviderOverrideForTests(override) {
  if (!canUseStubs()) {
    throw new Error('Summary provider test override is disabled outside test/stub mode.');
  }
  testProviderOverride = override;
}

export function resetSummaryProviderOverrideForTests() {
  if (!canUseStubs()) return;
  testProviderOverride = null;
}

export function setSummaryFetchForTests(fetchFn) {
  if (!canUseStubs()) {
    throw new Error('Summary fetch test override is disabled outside test/stub mode.');
  }
  testFetchOverride = fetchFn;
}

export function resetSummaryFetchForTests() {
  if (!canUseStubs()) return;
  testFetchOverride = null;
}

export function getSummaryProviderOverride() {
  return canUseStubs() ? testProviderOverride : null;
}

function getGroqClient() {
  if (!env.GROQ_API_KEY) {
    throw Errors.llmUnavailable('Groq API is not configured (missing GROQ_API_KEY).');
  }
  if (!groqClient) {
    groqClient = new Groq({
      apiKey: env.GROQ_API_KEY,
      timeout: env.GROQ_TIMEOUT_MS,
      maxRetries: 0,
    });
  }
  return groqClient;
}

export function stripThinkingBlocks(text = '') {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
}

export function resolveSummaryProviderConfig({
  provider = env.SUMMARY_PROVIDER,
  model,
  fallback = env.SUMMARY_FALLBACK,
} = {}) {
  const normalizedProvider = provider === 'groq' ? 'groq' : 'nvidia';
  const defaultModel = normalizedProvider === 'nvidia' ? env.NVIDIA_MODEL : env.GROQ_MODEL;
  return {
    provider: normalizedProvider,
    model: model || defaultModel,
    fallback: fallback === 'groq' ? 'groq' : 'none',
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getHttpStatus(err) {
  if (typeof err?.status === 'number') return err.status;
  if (typeof err?.statusCode === 'number') return err.statusCode;
  if (typeof err?.response?.status === 'number') return err.response.status;
  return null;
}

function isTimeoutError(err) {
  const name = err?.name || '';
  const message = err?.message || '';
  return (
    name === 'AbortError' ||
    name === 'APIConnectionTimeoutError' ||
    err?.code === 'ETIMEDOUT' ||
    /timed? ?out|abort/i.test(message)
  );
}

function createHttpError(status, message, headers) {
  const err = new Error(message);
  err.status = status;
  err.headers = headers;
  return err;
}

/**
 * NVIDIA OpenAI-compatible summary provider (https://integrate.api.nvidia.com/v1).
 * Uses its own RPM limiter separate from Groq. Never logs API keys or Authorization headers.
 */
export function createNvidiaProvider({
  apiKey = env.NVIDIA_API_KEY,
  baseUrl = env.NVIDIA_BASE_URL,
  model = env.NVIDIA_MODEL,
  rpmLimit = env.NVIDIA_RPM_LIMIT,
  timeoutMs = env.NVIDIA_TIMEOUT_MS,
  maxRetries = env.NVIDIA_MAX_RETRIES,
  fetchImpl = null,
} = {}) {
  const cleanBaseUrl = String(baseUrl || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
  const endpoint = `${cleanBaseUrl}/chat/completions`;

  return {
    name: 'nvidia',
    model,
    async complete({ messages, jsonMode = false, jsonSchema = SUMMARY_JSON_SCHEMA, maxTokens }) {
      if (!apiKey) {
        throw Errors.llmUnavailable(
          'NVIDIA summary provider is not configured (missing NVIDIA_API_KEY). Add it to .env or set SUMMARY_PROVIDER=groq.',
        );
      }

      const promptText = messages.map((m) => m.content).join('\n');
      const estimated = estimateTokens(promptText) + 450;
      const budget = await reserveNvidiaBudget({ model, rpmLimit });
      if (!budget.allowed) {
        throw new PacingPauseError(
          'minute',
          budget.retryAfterMs,
          budget.resumeAt,
          'Pacing summary requests to respect NVIDIA API rate limit.',
          'nvidia',
        );
      }

      const doFetch = fetchImpl || (canUseStubs() && testFetchOverride) || globalThis.fetch;
      const totalAttempts = Math.max(1, Number(maxRetries) + 1);
      let useJsonSchema = jsonMode && Boolean(jsonSchema);
      let disableThinking = /nemotron|qwen/i.test(String(model || ''));
      let downgradeRetries = 0;
      let lastErr = null;

      for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        try {
          const body = {
            model,
            messages,
            temperature: 0.2,
            max_tokens: maxTokens ?? (jsonMode ? 1500 : 550),
            ...(disableThinking ? { chat_template_kwargs: { enable_thinking: false } } : {}),
            ...(jsonMode
              ? useJsonSchema
                ? { response_format: { type: 'json_schema', json_schema: jsonSchema } }
                : { response_format: { type: 'json_object' } }
              : {}),
          };

          const response = await doFetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify(body),
            signal: controller.signal,
          });

          if (!response.ok) {
            const rawText = await response.text().catch(() => '');
            let errMsg = `NVIDIA API returned HTTP ${response.status}.`;
            try {
              const parsed = JSON.parse(rawText);
              const detail = parsed?.error?.message || parsed?.detail || parsed?.message;
              if (detail && typeof detail === 'string') {
                errMsg = detail.slice(0, 260);
              }
            } catch {
              if (rawText) errMsg = rawText.slice(0, 220);
            }

            // Exhausted credits or account access denied — fail immediately with clear message
            if (response.status === 402 || response.status === 403) {
              throw new AppError(
                503,
                'SUMMARY_CREDITS_EXHAUSTED',
                `NVIDIA API credits exhausted or access denied (HTTP ${response.status}). Check your NVIDIA Build account quota, or set SUMMARY_FALLBACK=groq to fall back to Groq.`,
              );
            }

            // Some models reject chat_template_kwargs or json_schema; downgrade cleanly once even if maxRetries === 0
            if (
              response.status === 400 &&
              disableThinking &&
              downgradeRetries < 2 &&
              /chat_template_kwargs|enable_thinking|extra/i.test(errMsg)
            ) {
              disableThinking = false;
              downgradeRetries += 1;
              attempt -= 1;
              continue;
            }
            if (
              response.status === 400 &&
              useJsonSchema &&
              downgradeRetries < 2 &&
              /json_schema|response_format/i.test(errMsg)
            ) {
              useJsonSchema = false;
              downgradeRetries += 1;
              attempt -= 1;
              continue;
            }

            if (response.status === 429) {
              recordAiUsage({ provider: 'nvidia', model, isError: true, is429: true }).catch(() => {});
              const httpErr = createHttpError(429, errMsg, response.headers);
              const daily = isDailyQuotaError(httpErr);
              const retryAfterMs = parseRetryAfterMs(httpErr) ?? (daily ? 60 * 60 * 1000 : 15_000);
              const resumeAt = new Date(Date.now() + retryAfterMs);
              throw new PacingPauseError(
                daily ? 'daily' : 'minute',
                retryAfterMs,
                resumeAt,
                daily
                  ? 'NVIDIA API daily quota reached. Summary paused with progress saved and will resume automatically.'
                  : 'NVIDIA API rate limit hit. Honoring retry-after header and resuming automatically.',
                'nvidia',
              );
            }

            if (response.status >= 500 && attempt < totalAttempts - 1) {
              lastErr = createHttpError(response.status, errMsg, response.headers);
              await sleep(Math.min(500 * 2 ** attempt, 4000));
              continue;
            }

            throw Errors.llmUnavailable(`NVIDIA API error (HTTP ${response.status}): ${errMsg}`);
          }

          const payload = await response.json();
          const rawContent = payload?.choices?.[0]?.message?.content;
          const content = stripThinkingBlocks(rawContent);
          if (!content) {
            throw Errors.llmUnavailable('NVIDIA API returned an empty summary response.');
          }

          const tokensUsed = payload?.usage?.total_tokens ?? estimated;
          const remReq = response.headers?.get?.('x-ratelimit-remaining-requests');
          const remTok = response.headers?.get?.('x-ratelimit-remaining-tokens');
          recordAiUsage({
            provider: 'nvidia',
            model: payload?.model || model,
            tokens: tokensUsed,
            remainingRequests: remReq !== null && remReq !== undefined ? Number(remReq) : null,
            remainingTokens: remTok !== null && remTok !== undefined ? Number(remTok) : null,
          }).catch(() => {});
          return {
            content,
            provider: 'nvidia',
            model: payload?.model || model,
            tokensUsed,
          };
        } catch (err) {
          if (err instanceof PacingPauseError || err instanceof AppError) {
            throw err;
          }
          lastErr = err;
          if (isTimeoutError(err)) {
            if (attempt < totalAttempts - 1) {
              await sleep(Math.min(500 * 2 ** attempt, 4000));
              continue;
            }
            throw Errors.llmTimeout('NVIDIA API request timed out while summarizing.');
          }
          if (attempt < totalAttempts - 1) {
            await sleep(Math.min(500 * 2 ** attempt, 4000));
            continue;
          }
        } finally {
          clearTimeout(timer);
        }
      }

      throw Errors.llmUnavailable(
        lastErr?.message || 'NVIDIA API summary request failed after retries.',
      );
    },
  };
}

/**
 * Groq summary provider (used when SUMMARY_PROVIDER=groq or SUMMARY_FALLBACK=groq).
 * Shares Groq's limiter with chat/MCQs/flashcards and reserves interactive headroom.
 */
export function createGroqSummaryProvider({
  clientOverride = null,
  model = env.GROQ_MODEL,
  timeoutMs = env.GROQ_TIMEOUT_MS,
  priority = 'background',
} = {}) {
  return {
    name: 'groq',
    model,
    async complete({ messages, jsonMode = false }) {
      const client = clientOverride || getGroqClient();
      const promptText = messages.map((m) => m.content).join('\n');
      const estimated = estimateTokens(promptText) + 450;

      const budget = await reserveGroqBudget({
        model,
        estimatedTokens: estimated,
        priority,
      });

      if (!budget.allowed) {
        throw new PacingPauseError(
          budget.reason,
          budget.retryAfterMs,
          budget.resumeAt,
          budget.reason === 'daily'
            ? 'Daily Groq quota reached. Summary paused and will resume automatically after quota resets.'
            : 'Pacing requests to respect Groq free-tier rate limit.',
          'groq',
        );
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const isGptOss = /^openai\/gpt-oss/i.test(String(model || ''));
        const completion = await client.chat.completions.create(
          {
            model,
            messages,
            temperature: 0.2,
            ...(isGptOss ? { reasoning_effort: 'low' } : {}),
            ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
          },
          {
            signal: controller.signal,
            timeout: timeoutMs,
          },
        );

        const content = stripThinkingBlocks(completion?.choices?.[0]?.message?.content);
        if (!content) {
          throw Errors.llmUnavailable('AI service returned an empty response.');
        }

        const actualTokens = completion?.usage?.total_tokens ?? estimated;
        await reconcileGroqTokens({
          model,
          reservedTokens: budget.reservedTokens,
          actualTokens,
        });
        recordAiUsage({
          provider: 'groq',
          model: completion?.model || model,
          tokens: actualTokens,
        }).catch(() => {});

        return {
          content,
          provider: 'groq',
          model: completion?.model || model,
          tokensUsed: actualTokens,
        };
      } catch (err) {
        if (getHttpStatus(err) === 429 || err?.name === 'RateLimitError') {
          recordAiUsage({ provider: 'groq', model, isError: true, is429: true }).catch(() => {});
          const daily = isDailyQuotaError(err);
          const retryAfterMs = parseRetryAfterMs(err) ?? (daily ? 60 * 60 * 1000 : 15_000);
          const resumeAt = new Date(Date.now() + retryAfterMs);
          throw new PacingPauseError(
            daily ? 'daily' : 'minute',
            retryAfterMs,
            resumeAt,
            daily
              ? 'Daily Groq quota reached. Summary paused with progress saved.'
              : 'Groq rate limit hit. Honoring retry-after header and resuming automatically.',
            'groq',
          );
        }
        if (err instanceof AppError) throw err;
        if (isTimeoutError(err)) throw Errors.llmTimeout();
        throw Errors.llmUnavailable();
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/**
 * Invokes the primary summary provider, falling back to Groq ONLY when SUMMARY_FALLBACK=groq.
 */
export async function invokeSummaryWithFallback({
  primary,
  fallback = null,
  messages,
  jsonMode = false,
  jsonSchema = SUMMARY_JSON_SCHEMA,
  maxTokens,
}) {
  try {
    return await primary.complete({ messages, jsonMode, jsonSchema, maxTokens });
  } catch (err) {
    if (!fallback || primary.name === fallback.name) {
      throw err;
    }

    logger.warn(
      {
        primaryProvider: primary.name,
        fallbackProvider: fallback.name,
        reason: err?.code || err?.name || 'error',
      },
      'Primary summary provider failed; falling back to configured SUMMARY_FALLBACK provider',
    );
    return fallback.complete({ messages, jsonMode, jsonSchema, maxTokens });
  }
}
