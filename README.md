# GoRif AI

Chat AI dengan banyak model gratis. Backend: Netlify Function. API key hanya ada di Environment variables Netlify.

## Environment variables (isi minimal satu)

| Nama | Model | Ambil key di |
|---|---|---|
| `GEMINI_API_KEY` | Gemini | aistudio.google.com/apikey |
| `GROQ_API_KEY` | Llama, GPT-OSS | console.groq.com/keys |
| `OPENROUTER_API_KEY` | OpenRouter Gratis | openrouter.ai/keys |

Model baru muncul di dropdown hanya kalau key-nya sudah diisi.

## Menambah model

Buka `netlify/functions/chat.js`, tambahkan satu baris di daftar `MODELS`.
