const DEFAULT_MODEL = process.env.CHATBOT_MODEL || 'claude-haiku-4-5-20251001';
const API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const TIMEOUT_MS = 12000;
const MAX_TOKENS = 400;

let dailyCount = 0;
let dailyDate = '';

function getDailyLimit() {
  const n = parseInt(process.env.CHATBOT_DAILY_LIMIT || '200', 10);
  return Number.isInteger(n) && n > 0 ? n : 200;
}

function bumpDaily() {
  const today = new Date().toISOString().slice(0, 10);
  if (dailyDate !== today) { dailyDate = today; dailyCount = 0; }
  dailyCount += 1;
  return dailyCount;
}

function isEnabled() {
  return String(process.env.CHATBOT_LLM || 'off').toLowerCase() === 'on' && !!process.env.ANTHROPIC_API_KEY;
}

async function callAnthropic({ system, messages }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': ANTHROPIC_VERSION,
      },
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        max_tokens: MAX_TOKENS,
        temperature: 0.2,
        system,
        messages,
      }),
      signal: controller.signal,
    });

    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    if (!res.ok) {
      const err = new Error('llm_error');
      err.status = res.status;
      err.safeMessage = data && data.error && data.error.message ? String(data.error.message).slice(0, 120) : 'LLM request failed';
      throw err;
    }

    const content = Array.isArray(data && data.content) ? data.content : [];
    const answer = content.filter((c) => c && c.type === 'text').map((c) => c.text).join('\n').trim();
    return { answer, model: data && data.model ? data.model : DEFAULT_MODEL };
  } finally {
    clearTimeout(timer);
  }
}

async function generateReply({ system, messages }) {
  if (!isEnabled()) return { ok: false, reason: 'disabled' };
  if (bumpDaily() > getDailyLimit()) return { ok: false, reason: 'daily_limit' };

  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await callAnthropic({ system, messages });
      if (!result.answer) return { ok: false, reason: 'empty' };
      return { ok: true, answer: result.answer.slice(0, 1200), model: result.model };
    } catch (error) {
      lastError = error;
      const status = error && error.status;
      const retryable = !status || status >= 500 || status === 429 || error.name === 'AbortError';
      if (!retryable || attempt === 1) break;
    }
  }

  return { ok: false, reason: lastError && lastError.name === 'AbortError' ? 'timeout' : 'error' };
}

module.exports = { generateReply, isEnabled, getDailyLimit };
