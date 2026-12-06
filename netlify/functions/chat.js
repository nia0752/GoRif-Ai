// Semua API key hanya dibaca di server, dari Environment Variables Netlify.
//
// MENAMBAH MODEL: tambahkan satu baris di MODELS.
//   provider 'gemini'  -> API Google Gemini
//   provider 'openai'  -> API format OpenAI (Groq, OpenRouter, dll.), isi `url`
//   key                -> nama Environment Variable yang menyimpan API key-nya
//   vision: true       -> model boleh menerima gambar
// Model hanya muncul di aplikasi kalau key-nya sudah diisi.
const MODELS = [
  { id: 'gemini', name: 'Gemini Flash Lite', provider: 'gemini', model: 'gemini-3.5-flash-lite', key: 'GEMINI_API_KEY', vision: true },
  { id: 'groq-llama', name: 'Llama 3.3 70B (Groq)', provider: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile', key: 'GROQ_API_KEY' },
  { id: 'groq-gpt-oss', name: 'GPT-OSS 120B (Groq)', provider: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'openai/gpt-oss-120b', key: 'GROQ_API_KEY' },
  { id: 'openrouter-free', name: 'OpenRouter Gratis', provider: 'openai', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/free', key: 'OPENROUTER_API_KEY', vision: true },
];

const SYSTEM = 'Kamu adalah GoRif AI, asisten cerdas, ramah, dan langsung pada intinya. Jawab dalam bahasa pengguna. Gunakan Markdown seperlunya.';

const json = (statusCode, obj) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(obj),
});

const available = () => MODELS.filter((m) => process.env[m.key]);

async function callGemini(m, key, history, prompt, image) {
  const parts = [];
  if (prompt) parts.push({ text: prompt });
  if (image) parts.push({ inline_data: { mime_type: image.mime, data: image.data } });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m.model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM }] },
      contents: [
        ...history.map((h) => ({ role: h.role, parts: [{ text: h.text }] })),
        { role: 'user', parts },
      ],
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data));
  return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
}

async function callOpenAI(m, key, history, prompt, image) {
  const content = image
    ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.data}` } }]
    : prompt;
  const res = await fetch(m.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: m.model,
      messages: [
        { role: 'system', content: SYSTEM },
        ...history.map((h) => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text })),
        { role: 'user', content },
      ],
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data));
  return data.choices?.[0]?.message?.content || '';
}

exports.handler = async (event) => {
  // GET: daftar model yang key-nya sudah terpasang
  if (event.httpMethod === 'GET') {
    return json(200, { models: available().map(({ id, name, vision }) => ({ id, name, vision: !!vision })) });
  }
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method tidak diizinkan.' });

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'Permintaan tidak valid.' }); }

  const list = available();
  if (!list.length) return json(500, { error: 'Belum ada API key yang dipasang di server.' });
  const m = list.find((x) => x.id === body.model) || list[0];

  const prompt = String(body.prompt || '').slice(0, 8000);
  const { image } = body;
  if (!prompt && !image) return json(400, { error: 'Pesan kosong.' });
  if (image) {
    if (!m.vision) return json(400, { error: `${m.name} belum bisa membaca gambar. Pilih model lain.` });
    if (!(/^image\/(jpeg|png|webp)$/.test(image.mime) && typeof image.data === 'string')) {
      return json(400, { error: 'Format gambar tidak didukung.' });
    }
  }
  const history = (Array.isArray(body.history) ? body.history : []).slice(-20).map((h) => ({
    role: h.role === 'model' ? 'model' : 'user',
    text: String(h.text).slice(0, 4000),
  }));

  try {
    const call = m.provider === 'gemini' ? callGemini : callOpenAI;
    const reply = await call(m, process.env[m.key], history, prompt || 'Jelaskan gambar ini.', image);
    return json(200, { reply: reply || 'Maaf, tidak ada jawaban.' });
  } catch (e) {
    console.error(`${m.name} error:`, e.message);
    return json(502, { error: `${m.name} sedang bermasalah. Coba lagi atau pilih model lain.` });
  }
};
