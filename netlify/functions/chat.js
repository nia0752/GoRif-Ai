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

const crypto = require('crypto');
const { connectLambda, getStore } = require('@netlify/blobs');

// Pembatas pemakaian. Atur lewat Environment variables (ada nilai bawaan).
const OWNER = process.env.OWNER_PHRASE || '';          // frasa unlock owner
const DAILY = Number(process.env.DAILY_LIMIT) || 15;   // pesan per orang per hari
const TOTAL = Number(process.env.TOTAL_LIMIT) || 100;  // pesan semua orang per hari

const same = (a, b) => {
  if (!a || !b) return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const isOwner = (event) => {
  try { return same(decodeURIComponent(event.headers['x-owner'] || ''), OWNER); } catch { return false; }
};
const day = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // hari WIB
// shortcut: orang dikenali dari IP, IP seluler bisa berganti dan satu WiFi berbagi jatah; upgrade ke login kalau perlu
const ipOf = (event) => String(event.headers['x-nf-client-connection-ip'] || event.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim().replace(/[^\w.:-]/g, '_');
const count = async (store, key) => (await store.get(key, { type: 'json' })) || 0;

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
  connectLambda(event);
  const owner = isOwner(event);
  const ip = ipOf(event);
  const d = day();

  // GET: daftar model yang key-nya sudah terpasang + sisa jatah
  if (event.httpMethod === 'GET') {
    let used = null;
    if (!owner) { try { used = await count(getStore('usage'), `${d}/${ip}`); } catch (e) { console.error(e.message); } }
    return json(200, { models: available().map(({ id, name, vision }) => ({ id, name, vision: !!vision })), used, limit: owner ? null : DAILY });
  }
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method tidak diizinkan.' });

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'Permintaan tidak valid.' }); }

  // Mengetik frasa owner = membuka batas di perangkat itu
  if (OWNER && same(String(body.prompt || '').trim(), OWNER)) {
    return json(200, { unlocked: true, reply: 'Mode owner aktif. Kamu tanpa batas pemakaian di perangkat ini.' });
  }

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

  let store, used = 0;
  if (!owner) {
    try {
      store = getStore('usage');
      used = await count(store, `${d}/${ip}`);
      if (used >= DAILY) return json(429, { error: `Jatah ${DAILY} pesan hari ini sudah habis. Coba lagi besok.`, used, limit: DAILY });
      if ((await count(store, `${d}/_all`)) >= TOTAL) return json(429, { error: 'Kuota harian aplikasi sudah penuh. Coba lagi besok.' });
    } catch (e) {
      console.error('limit error:', e.message);
      return json(503, { error: 'Pembatas pemakaian sedang bermasalah. Coba lagi nanti.' });
    }
  }

  try {
    const call = m.provider === 'gemini' ? callGemini : callOpenAI;
    const reply = await call(m, process.env[m.key], history, prompt || 'Jelaskan gambar ini.', image);
    if (!owner) {
      try {
        await store.setJSON(`${d}/${ip}`, used + 1);
        await store.setJSON(`${d}/_all`, (await count(store, `${d}/_all`)) + 1);
      } catch (e) { console.error('hitung gagal:', e.message); }
    }
    return json(200, { reply: reply || 'Maaf, tidak ada jawaban.', used: owner ? null : used + 1, limit: owner ? null : DAILY });
  } catch (e) {
    console.error(`${m.name} error:`, e.message);
    return json(502, { error: `${m.name} sedang bermasalah. Coba lagi atau pilih model lain.` });
  }
};
