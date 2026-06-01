const express = require('express');
const fetch = require('node-fetch');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

const HF_API_KEY = process.env.HF_API_KEY;
const HF_BASE = 'https://api-inference.huggingface.co/models';

// Generic proxy route for any HF model
app.post('/models/:org/:model', async (req, res) => {
  const modelPath = `${req.params.org}/${req.params.model}`;

  try {
    const response = await fetch(`${HF_BASE}/${modelPath}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${HF_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(req.body)
    });

    const contentType = response.headers.get('content-type');

    if (contentType && contentType.includes('application/json')) {
      const data = await response.json();
      res.status(response.status).json(data);
    } else {
      const buffer = await response.buffer();
      res.status(response.status)
        .set('Content-Type', contentType)
        .send(buffer);
    }

  } catch (err) {
    console.error('Proxy error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`HF Proxy running on port ${PORT}`);
});