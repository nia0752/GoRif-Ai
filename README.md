# GoRif AI

Chat AI dengan banyak model gratis. Backend: Netlify Function. API key hanya ada di Environment variables Netlify.

## Environment variables (isi minimal satu)

| Nama | Model | Ambil key di |
|---|---|---|
| `GEMINI_API_KEY` | Gemini | aistudio.google.com/apikey |
| `GROQ_API_KEY` | Llama, GPT-OSS | console.groq.com/keys |
| `OPENROUTER_API_KEY` | OpenRouter Gratis | openrouter.ai/keys |

Model baru muncul di dropdown hanya kalau key-nya sudah diisi.

## Batas pemakaian (opsional, ada nilai bawaan)

| Nama | Arti | Bawaan |
|---|---|---|
| `DAILY_LIMIT` | pesan per orang per hari | 15 |
| `TOTAL_LIMIT` | pesan semua orang per hari | 100 |
| `OWNER_PHRASE` | frasa rahasia pemilik; kalau diketik di chat, perangkat itu tanpa batas | kosong (fitur mati) |

Jatah dihitung per IP, reset tiap tengah malam WIB.

## Menambah model

Buka `netlify/functions/chat.js`, tambahkan satu baris di daftar `MODELS`.
