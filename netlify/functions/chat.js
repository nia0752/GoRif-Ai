// API key hanya dibaca di sini (server), dari Environment Variable GEMINI_API_KEY.
const MODEL = 'gemini-3.5-flash-lite';
const SYSTEM = 'Kamu adalah GoRif AI, asisten cerdas, ramah, dan langsung pada intinya. Jawab dalam bahasa pengguna.';

const json = (statusCode, obj) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(obj),
});

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method tidak diizinkan.' });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return json(500, { error: 'Server belum dikonfigurasi.' });

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'Permintaan tidak valid.' }); }

  const { history = [], prompt = '', image } = body;
  if (!prompt && !image) return json(400, { error: 'Pesan kosong.' });
  if (image && !(/^image\/(jpeg|png|webp)$/.test(image.mime) && typeof image.data === 'string')) {
    return json(400, { error: 'Format gambar tidak didukung.' });
  }

  const parts = [];
  if (prompt) parts.push({ text: String(prompt).slice(0, 8000) });
  if (image) parts.push({ inline_data: { mime_type: image.mime, data: image.data } });

  const contents = [
    ...history.slice(-20).map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(m.text).slice(0, 4000) }],
    })),
    { role: 'user', parts },
  ];

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ system_instruction: { parts: [{ text: SYSTEM }] }, contents }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      console.error('Gemini error:', JSON.stringify(data));
      return json(502, { error: 'Layanan AI sedang bermasalah. Coba lagi.' });
    }
    const reply = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    return json(200, { reply: reply || 'Maaf, tidak ada jawaban.' });
  } catch (e) {
    console.error(e);
    return json(500, { error: 'Terjadi kesalahan server.' });
  }
};
