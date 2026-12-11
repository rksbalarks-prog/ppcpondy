// Voice-over via OpenAI TTS (same engine PM uses: gpt-4o-mini-tts). Cached by
// text so the same narration is never paid for twice. Costs money → only
// called when the Voice switch is on. Needs OPENAI_API_KEY in .env.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const axios = require('axios');

const DIR = path.resolve(__dirname, '..', 'brand', 'voice-cache');

// opts: { voice, instructions }. `instructions` steers tone/emotion so the
// voice sounds human and natural (gpt-4o-mini-tts feature), not robotic.
async function speak(text, opts = {}) {
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY not set');
  fs.mkdirSync(DIR, { recursive: true });
  const model = process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts';
  const voice = opts.voice || process.env.OPENAI_TTS_VOICE || 'nova';
  const instructions = opts.instructions || '';
  const key = crypto.createHash('md5').update(model + '|' + voice + '|' + instructions + '|' + text).digest('hex');
  const out = path.join(DIR, key + '.mp3');
  if (fs.existsSync(out) && fs.statSync(out).size > 0) return out;
  const body = { model, voice, input: text, response_format: 'mp3' };
  if (instructions) body.instructions = instructions;
  const r = await axios.post(
    'https://api.openai.com/v1/audio/speech',
    body,
    { headers: { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY, 'Content-Type': 'application/json' }, responseType: 'arraybuffer', timeout: 60000 }
  );
  fs.writeFileSync(out, Buffer.from(r.data));
  return out;
}

module.exports = { speak };
