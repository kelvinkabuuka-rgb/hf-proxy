const crypto = require('crypto');
const express = require('express');
const fetch = require('node-fetch');
const cors = require('cors');

// ---- Configuration (all from environment variables; see .env.example) ----
const HF_API_KEY = process.env.HF_API_KEY;
const PROXY_TOKEN = process.env.PROXY_TOKEN;
const HF_BASE = (process.env.HF_BASE || 'https://api-inference.huggingface.co/models').replace(/\/+$/, '');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 3000;
const BODY_LIMIT = process.env.BODY_LIMIT || '50mb';
const ALLOWED_ORIGINS = splitList(process.env.ALLOWED_ORIGINS);
const ALLOWED_MODELS = splitList(process.env.ALLOWED_MODELS);
const MIN_TOKEN_LENGTH = 32;

function splitList(value) {
  return (value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function checkConfig() {
  const problems = [];
  if (!HF_API_KEY) problems.push('HF_API_KEY is not set');
  if (!PROXY_TOKEN) problems.push('PROXY_TOKEN is not set');
  else if (PROXY_TOKEN.length < MIN_TOKEN_LENGTH) {
    problems.push(`PROXY_TOKEN must be at least ${MIN_TOKEN_LENGTH} characters`);
  }
  return problems;
}

// Constant-time comparison, so the token can't be guessed from response timing.
function tokenMatches(given) {
  if (typeof given !== 'string') return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(PROXY_TOKEN).digest();
  return crypto.timingSafeEqual(a, b);
}

function requireToken(req, res, next) {
  const header = req.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match || !tokenMatches(match[1])) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// Hugging Face model ids: letters, digits, '-', '_', '.'; no path tricks.
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/;
function validModelPath(org, model) {
  return SEGMENT.test(org) && SEGMENT.test(model) && !org.includes('..') && !model.includes('..');
}

const app = express();
app.disable('x-powered-by');

// Browsers may call the proxy only from origins listed in ALLOWED_ORIGINS.
// With none listed, no browser origin is allowed; server-to-server calls (no Origin header) still work.
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      callback(null, ALLOWED_ORIGINS.includes(origin));
    },
    methods: ['POST', 'GET'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  })
);

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.post('/models/:org/:model', requireToken, express.json({ limit: BODY_LIMIT }), async (req, res) => {
  const { org, model } = req.params;
  if (!validModelPath(org, model)) {
    return res.status(400).json({ error: 'Invalid model id' });
  }
  const modelPath = `${org}/${model}`;
  if (ALLOWED_MODELS.length && !ALLOWED_MODELS.includes(modelPath)) {
    return res.status(403).json({ error: 'Model not allowed' });
  }

  try {
    const response = await fetch(`${HF_BASE}/${modelPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${HF_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(req.body),
    });

    const contentType = response.headers.get('content-type') || 'application/octet-stream';

    if (contentType.includes('application/json')) {
      const data = await response.json();
      res.status(response.status).json(data);
    } else {
      const buffer = await response.buffer();
      res.status(response.status).set('Content-Type', contentType).send(buffer);
    }
  } catch (err) {
    // Log details locally; don't send internal error text to the caller.
    console.error('Proxy error:', err);
    res.status(502).json({ error: 'Upstream request failed' });
  }
});

// Reject oversized or malformed JSON bodies with a clear status.
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal error' });
});

if (require.main === module) {
  const problems = checkConfig();
  if (problems.length) {
    console.error(`HF Proxy not started:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  app.listen(PORT, HOST, () => {
    console.log(`HF Proxy listening on http://${HOST}:${PORT}`);
  });
}

module.exports = { app, checkConfig };
