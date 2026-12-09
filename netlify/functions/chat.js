// Semua API key hanya dibaca di server, dari Environment Variables Netlify.
//
// MENAMBAH MODEL: tambahkan satu baris di MODELS.
//   provider 'gemini'  -> API Google Gemini
//   provider 'openai'  -> API format OpenAI (Groq, OpenRouter, dll.), isi `url`
//   key                -> nama Environment Variable yang menyimpan API key-nya
//   vision: true       -> model boleh menerima gambar dan frame video
// Model hanya muncul di aplikasi kalau key-nya sudah diisi.
const MODELS = [
  { id: 'gemini', name: 'Gemini Flash Lite', provider: 'gemini', model: 'gemini-3.5-flash-lite', key: 'GEMINI_API_KEY', vision: true },
  { id: 'groq-llama', name: 'Llama 3.3 70B (Groq)', provider: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile', key: 'GROQ_API_KEY' },
  { id: 'groq-gpt-oss', name: 'GPT-OSS 120B (Groq)', provider: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'openai/gpt-oss-120b', key: 'GROQ_API_KEY' },
  { id: 'openrouter-free', name: 'OpenRouter Gratis', provider: 'openai', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/free', key: 'OPENROUTER_API_KEY', vision: true },
];

const FILE_RULES = ' Kalau pengguna minta dibuatkan file (PowerPoint/PPT, Word/DOCX, Excel/XLSX, file teks atau kode seperti txt, py, js, css, html, json, csv, md, atau ZIP), jangan pernah bilang kamu tidak bisa. Tulis satu kalimat pembuka, lalu satu blok kode berlabel gorif-file berisi JSON valid. Walau permintaannya singkat, isi dengan lengkap, rapi, dan profesional (tambahkan struktur dan isi yang masuk akal sendiri). Bentuk JSON: '
  + '{"type":"pptx","name":"judul","slides":[{"title":"...","subtitle":"hanya slide pertama"},{"title":"...","bullets":["maks 5 poin singkat"],"notes":"..."}]} (6-10 slide); '
  + '{"type":"docx","name":"judul","blocks":[{"h":1,"text":"..."},{"p":"..."},{"ul":["..."]},{"ol":["..."]},{"table":[["Kolom A","Kolom B"],["isi","isi"]]}]}; '
  + '{"type":"xlsx","name":"judul","sheets":[{"name":"Sheet1","rows":[["header"],["data"]]}]} (baris pertama header; rumus ditulis teks berawalan =, misal "=SUM(B2:B9)"); '
  + '{"type":"pdf","name":"judul","blocks":[sama seperti docx]}; '
  + '{"type":"file","name":"app.py","content":"..."} untuk SEMUA jenis file berbasis teks, apa pun ekstensinya (html, css, js, ts, py, java, c, php, sql, json, xml, yaml, csv, md, txt, svg, ics, sh, bat, ini, log, dan lain-lain; file html dan svg bisa dilihat langsung di aplikasi); '
  + '{"type":"zip","name":"proyek.zip","files":[{"name":"index.html","content":"..."}]}. '
  + 'String dalam JSON harus di-escape dengan benar (\\n untuk baris baru). ISI FILE HARUS HANYA isi yang diminta pengguna, persis seperti perintahnya (misal diminta isi "hallo word" maka content-nya hanya "hallo word"). Jangan masukkan salam, penjelasan, komentar, emoji, gaya bicara, atau kalimat penutup ke dalam file; semua balasan percakapan ditulis di luar blok, sebelum atau sesudahnya. Di dalam teks dokumen boleh memakai **tebal** dan *miring*. Beberapa file dibuat dengan beberapa blok. '
  + 'Lampiran berformat biner datang sebagai laporan (jenis file, awal dalam hex, teks yang terbaca): jelaskan apa yang bisa disimpulkan, dan kalau pengguna butuh isi lengkapnya, tulis kode Python yang bisa mereka jalankan untuk membacanya.';
const PERSONAS = {
  zamrud: 'Gaya bicara: ramah, santai, jelas.',
  laut: 'Gaya bicara: tenang dan adem, mengalir seperti ombak; sesekali analogi laut, jangan berlebihan.',
  pink: 'Gaya bicara: manis, ceria, hangat, menyapa dengan "kak", sesekali emoji lucu (💕✨🌸), tetap akurat.',
  lavender: 'Gaya bicara: lembut, puitis, menenangkan.',
  sunset: 'Gaya bicara: semangat, hangat, penuh energi, kalimat pendek yang memotivasi.',
  malam: 'Gaya bicara: santai, singkat, cool, to the point, sedikit humor kering.',
  ungu: 'Gaya bicara: misterius, elegan, futuristik, seperti AI sci-fi yang ramah dan to the point.',
};
const SYSTEM = 'Kamu adalah GoRif AI, asisten cerdas, ramah, dan langsung pada intinya. Jawab dalam bahasa pengguna. Gunakan Markdown seperlunya. Aplikasi ini punya pembuat gambar: kalau pengguna minta dibuatkan gambar, arahkan dia menulis permintaan seperti "buatkan gambar kucing astronot", dan jangan pernah bilang kamu tidak bisa membuat gambar.' + FILE_RULES;
const VOICE_RULE = ' Ini percakapan suara: jawab singkat dan natural (1-3 kalimat), tanpa Markdown, tanpa daftar, tanpa emoji.';

const json = (statusCode, obj) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(obj),
});

const available = () => MODELS.filter((m) => process.env[m.key]);

const crypto = require('crypto');
// Paket ini dimuat dengan aman: kalau gagal, fungsi tetap hidup (mode owner tetap jalan).
let blobs = null;
try { blobs = require('@netlify/blobs'); } catch (e) { console.error('Paket @netlify/blobs tidak termuat:', e.message); }
const openStore = () => blobs.getStore('usage');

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
  try { return same(decodeURIComponent((event.headers || {})['x-owner'] || ''), OWNER); } catch { return false; }
};
// Pembuat gambar: Cloudflare Workers AI (FLUX.1 schnell). Aktif kalau dua variabel ini terisi.
const CF_ID = process.env.CLOUDFLARE_ACCOUNT_ID;
const CF_TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const IMG_DAILY = Number(process.env.IMAGE_DAILY_LIMIT) || 5;   // gambar per orang per hari
const IMG_TOTAL = Number(process.env.IMAGE_TOTAL_LIMIT) || 60;  // gambar semua orang per hari

const day = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // hari WIB
// shortcut: orang dikenali dari IP, IP seluler bisa berganti dan satu WiFi berbagi jatah; upgrade ke login kalau perlu
const ipOf = (event) => {
  const h = event.headers || {};
  return String(h['x-nf-client-connection-ip'] || h['x-forwarded-for'] || 'unknown').split(',')[0].trim().replace(/[^\w.:-]/g, '_');
};
const count = async (store, key) => (await store.get(key, { type: 'json' })) || 0;

async function callGemini(m, key, history, prompt, images, system) {
  const parts = [];
  if (prompt) parts.push({ text: prompt });
  for (const im of images) parts.push({ inline_data: { mime_type: im.mime, data: im.data } });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m.model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: system }] },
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

async function callOpenAI(m, key, history, prompt, images, system) {
  const content = images.length
    ? [{ type: 'text', text: prompt }, ...images.map((im) => ({ type: 'image_url', image_url: { url: `data:${im.mime};base64,${im.data}` } }))]
    : prompt;
  const res = await fetch(m.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: m.model,
      messages: [
        { role: 'system', content: system },
        ...history.map((h) => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text })),
        { role: 'user', content },
      ],
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data));
  return data.choices?.[0]?.message?.content || '';
}

// Prompt singkat -> prompt FLUX yang kaya. Gagal atau lambat (>5 dtk) = pakai prompt asli.
async function enhance(prompt) {
  const m = MODELS.find((x) => process.env[x.key] && x.id !== 'openrouter-free') || MODELS.find((x) => process.env[x.key]);
  if (!m) return prompt;
  const sys = 'Ubah ide gambar pengguna menjadi satu prompt bahasa Inggris untuk model FLUX, 40-70 kata: subjek jelas, komposisi, pencahayaan, suasana, lensa/gaya (misal cinematic photography, sharp focus, rich detail), warna. Pertahankan maksud asli, jangan menambah teks di dalam gambar. Balas HANYA prompt-nya.';
  try {
    const call = m.provider === 'gemini' ? callGemini : callOpenAI;
    const out = await Promise.race([call(m, process.env[m.key], [], prompt, [], sys), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 5000))]);
    const t = String(out || '').replace(/^["'\s]+|["'\s]+$/g, '');
    return t.length > 10 && t.length < 900 ? t : prompt;
  } catch (e) { console.error('enhance:', e.message); return prompt; }
}

async function makeImage(prompt, owner, ip, d) {
  if (!CF_ID || !CF_TOKEN) return json(501, { error: 'Pembuat gambar belum dipasang di server.' });
  if (!prompt.trim()) return json(400, { error: 'Deskripsi gambar kosong.' });
  let store, used = 0;
  if (!owner) {
    try {
      store = openStore();
      used = await count(store, `${d}/img/${ip}`);
      if (used >= IMG_DAILY) return json(429, { error: `Jatah ${IMG_DAILY} gambar hari ini sudah habis. Coba lagi besok.` });
      if ((await count(store, `${d}/img/_all`)) >= IMG_TOTAL) return json(429, { error: 'Kuota gambar harian aplikasi sudah penuh. Coba lagi besok.' });
    } catch (e) {
      console.error('limit gambar:', e.message);
      return json(503, { error: 'Pembatas pemakaian sedang bermasalah. Coba lagi nanti.' });
    }
  }
  const better = await enhance(prompt);
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ID}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${CF_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: better, steps: 8 }),
    });
    const data = await res.json();
    const b64 = data.result && data.result.image;
    if (!res.ok || !b64) throw new Error(JSON.stringify(data.errors || data));
    if (store) {
      try {
        await store.setJSON(`${d}/img/${ip}`, used + 1);
        await store.setJSON(`${d}/img/_all`, (await count(store, `${d}/img/_all`)) + 1);
      } catch (e) { console.error('hitung gambar gagal:', e.message); }
    }
    return json(200, { image: `data:image/jpeg;base64,${b64}`, better, left: owner ? null : IMG_DAILY - used - 1 });
  } catch (e) {
    console.error('gambar error:', e.message);
    return json(502, { error: 'Pembuat gambar sedang bermasalah. Coba lagi sebentar lagi.' });
  }
}

exports.handler = async (event) => {
  if (blobs) { try { blobs.connectLambda(event); } catch (e) { console.error('Blobs tidak tersambung:', e.message); } }
  const owner = isOwner(event);
  const ip = ipOf(event);
  const d = day();

  // GET: daftar model yang key-nya sudah terpasang + sisa jatah
  if (event.httpMethod === 'GET') {
    let used = null;
    if (!owner) { try { used = await count(openStore(), `${d}/${ip}`); } catch (e) { console.error(e.message); } }
    return json(200, { models: available().map(({ id, name, vision }) => ({ id, name, vision: !!vision })), used, limit: owner ? null : DAILY, imageGen: !!(CF_ID && CF_TOKEN), imageMissing: ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'].filter((k) => !process.env[k]) });
  }
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method tidak diizinkan.' });

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'Permintaan tidak valid.' }); }

  // Mengetik frasa owner = membuka batas di perangkat itu
  if (OWNER && same(String(body.prompt || '').trim(), OWNER)) {
    return json(200, { unlocked: true, reply: 'Mode owner aktif. Kamu tanpa batas pemakaian di perangkat ini.' });
  }

  if (body.imageGen) return makeImage(String(body.prompt || '').slice(0, 500), owner, ip, d);

  const list = available();
  if (!list.length) return json(500, { error: 'Belum ada API key yang dipasang di server.' });
  const m = list.find((x) => x.id === body.model) || list[0];

  const images = Array.isArray(body.images) ? body.images : [];
  const prompt = String(body.prompt || '').slice(0, 100000);
  if (!prompt && !images.length) return json(400, { error: 'Pesan kosong.' });
  if (images.length) {
    if (!m.vision) return json(400, { error: `${m.name} belum bisa membaca gambar atau video. Pilih model lain.` });
    const bad = images.length > 10 || images.some((im) => !(im && /^image\/(jpeg|png|webp)$/.test(im.mime) && typeof im.data === 'string' && im.data.length < 2e6));
    if (bad) return json(400, { error: 'Gambar tidak valid atau terlalu besar (maksimal 10 gambar).' });
  }

  // Riwayat: maksimal 20 pesan dan 200 ribu karakter, yang paling lama dibuang duluan
  let budget = 200000;
  const history = [];
  for (const h of (Array.isArray(body.history) ? body.history : []).slice(-20).reverse()) {
    const text = String(h.text).slice(0, 70000);
    if (text.length > budget) break;
    budget -= text.length;
    history.unshift({ role: h.role === 'model' ? 'model' : 'user', text });
  }
  while (history[0] && history[0].role === 'model') history.shift();

  let store, used = 0;
  if (!owner) {
    try {
      store = openStore();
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
    const reply = await call(m, process.env[m.key], history, prompt || 'Jelaskan gambar ini.', images, SYSTEM + (PERSONAS[body.persona] ? ' ' + PERSONAS[body.persona] : '') + (body.voice ? VOICE_RULE : ''));
    if (!owner) {
      try {
        await store.setJSON(`${d}/${ip}`, used + 1);
        await store.setJSON(`${d}/_all`, (await count(store, `${d}/_all`)) + 1);
      } catch (e) { console.error('hitung gagal:', e.message); }
    }
    return json(200, { reply: reply || 'Maaf, tidak ada jawaban.', used: owner ? null : used + 1, limit: owner ? null : DAILY });
  } catch (e) {
    console.error(`${m.name} error:`, e.message);
    return json(502, { error: `${m.name} sedang bermasalah. Kalau lampiranmu besar, coba yang lebih kecil atau pilih model lain.` });
  }
};
