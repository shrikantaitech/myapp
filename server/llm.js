// JSON completion with fallback: Groq -> Gemini (@google/genai Interactions API) -> OpenAI. Keys come from env only.
import { GoogleGenAI } from '@google/genai';

const env = process.env;
const list = (v, d) => (v || d).split(',').map(x => x.trim()).filter(Boolean);

// JSON mode on Groq/OpenAI rejects the request (HTTP 400) unless the prompt itself mentions JSON, and Groq also
// answers 400 "json_validate_failed" when the model's output is not strict JSON. So: always tell the model to
// return JSON, and if a 400 still comes back, retry once without response_format (extractJsonText parses it).
const JSON_RULE = 'Respond with one valid JSON object only: no markdown fences, no text before or after it.';
const openaiStyle = (url, key) => async (model, system, user) => {
  const body = {
    model,
    messages: [{ role: 'system', content: `${system}\n\n${JSON_RULE}` }, { role: 'user', content: user }]
  };
  // gpt-oss models are reasoning models: low effort keeps them from burning tokens and truncating the JSON.
  if (/gpt-oss/i.test(model)) body.reasoning_effort = 'low';
  const headers = { Authorization: `Bearer ${key}` };
  try {
    const data = await post(url, headers, { ...body, response_format: { type: 'json_object' } });
    return data.choices?.[0]?.message?.content;
  } catch (error) {
    if (error.status !== 400) throw error;
    console.warn(`AI ${model} JSON mode rejected (${error.message}); retrying without response_format.`);
    const data = await post(url, headers, body);
    return data.choices?.[0]?.message?.content;
  }
};

let geminiClient = null;
function getGeminiClient() {
  if (!env.GEMINI_API_KEY) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });
  }
  return geminiClient;
}

const gemini = () => async (model, system, user) => {
  const ai = getGeminiClient();
  if (!ai) throw new Error('Gemini API key is not configured.');
  const interaction = await ai.interactions.create({
    model,
    input: user,
    system_instruction: system,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json'
    }
  });
  return interaction.output_text?.trim() || '';
};

async function post(url, headers, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000)
  });
  if (!res.ok) {
    // Keep the provider's own reason in the log (e.g. json_validate_failed, model_not_found, invalid API key).
    const detail = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
    const err = new Error(`HTTP ${res.status}${detail ? ` - ${detail}` : ''}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

const providers = () => [
  env.GROQ_API_KEY && {
    name: 'groq',
    models: list(env.GROQ_MODEL, 'openai/gpt-oss-120b'),
    call: openaiStyle('https://api.groq.com/openai/v1/chat/completions', env.GROQ_API_KEY)
  },
  env.GEMINI_API_KEY && {
    name: 'gemini',
    models: list(env.GEMINI_MODEL, 'gemini-4-hydrogen,gemini-3.5-flash-lite'),
    call: gemini()
  },
  env.OPENAI_API_KEY && {
    name: 'openai',
    models: list(env.OPENAI_MODEL, 'gpt-6-luna'),
    call: openaiStyle('https://api.openai.com/v1/chat/completions', env.OPENAI_API_KEY)
  }
].filter(Boolean);

export const aiConfigured = () => providers().length > 0;

function extractJsonText(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) throw new Error('Empty AI response');
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : trimmed;
}

// `prefer` ('gemini' | 'groq' | 'openai') tries that provider first, e.g. Gemini for Marathi/Hindi copy editing.
export async function askJson(system, user, { prefer } = {}) {
  const ordered = providers().sort((a, b) => (b.name === prefer) - (a.name === prefer));
  for (const p of ordered) {
    for (const model of p.models) {
      try {
        const raw = await p.call(model, system, user);
        const data = JSON.parse(extractJsonText(raw));
        if (data && typeof data === 'object') return { data, provider: p.name, model };
      } catch (error) {
        console.warn(`AI ${p.name}/${model} failed: ${error.message}`);
      }
    }
  }
  return null;
}