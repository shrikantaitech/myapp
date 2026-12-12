// JSON completion with fallback: Groq -> Gemini -> OpenAI. Keys come from env only.
const env = process.env;
const list = (v, d) => (v || d).split(',').map(x => x.trim()).filter(Boolean);

const openaiStyle = (url, key) => async (model, system, user) => {
  const data = await post(url, { Authorization: `Bearer ${key}` }, { model, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] });
  return data.choices?.[0]?.message?.content;
};
const gemini = key => async (model, system, user) => {
  const data = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': key },
    { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { responseMimeType: 'application/json' } });
  return data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
};
async function post(url, headers, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
const providers = () => [
  env.GROQ_API_KEY && { name: 'groq', models: list(env.GROQ_MODEL, 'openai/gpt-oss-120b'), call: openaiStyle('https://api.groq.com/openai/v1/chat/completions', env.GROQ_API_KEY) },
  env.GEMINI_API_KEY && { name: 'gemini', models: list(env.GEMINI_MODEL, 'gemini-2.5-flash,gemini-3.5-flash-lite'), call: gemini(env.GEMINI_API_KEY) },
  env.OPENAI_API_KEY && { name: 'openai', models: list(env.OPENAI_MODEL, 'gpt-6-luna'), call: openaiStyle('https://api.openai.com/v1/chat/completions', env.OPENAI_API_KEY) }
].filter(Boolean);

export const aiConfigured = () => providers().length > 0;

export async function askJson(system, user) {
  for (const p of providers()) {
    for (const model of p.models) {
      try {
        const data = JSON.parse(await p.call(model, system, user));
        if (data && typeof data === 'object') return { data, provider: p.name };
      } catch (error) { console.warn(`AI ${p.name}/${model} failed: ${error.message}`); }
    }
  }
  return null;
}
