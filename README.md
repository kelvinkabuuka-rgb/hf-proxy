# hf-proxy

A small service that forwards requests to Hugging Face models while keeping the
Hugging Face API key on the server. Used by
[Editorial-agent](https://github.com/kelvinkabuuka-rgb/editorial-agent) for
transcription and generative models; it runs as a separate service on the same
machine as the agent and DaVinci Resolve.

## Security

- Every model request needs `Authorization: Bearer <PROXY_TOKEN>`.
- Listens on `127.0.0.1` by default, so only the local machine can reach it.
- Browsers can call it only from origins listed in `ALLOWED_ORIGINS`.
- Model ids are validated; `ALLOWED_MODELS` can restrict which models may be called.
- The server refuses to start without `HF_API_KEY` and a `PROXY_TOKEN` of 32+ characters.

## Run

```bash
npm install
cp .env.example .env      # fill in HF_API_KEY and PROXY_TOKEN
set -a; . ./.env; set +a  # load the settings into the shell
npm start
```

## Use

```bash
curl -X POST http://127.0.0.1:3000/models/<org>/<model> \
  -H "Authorization: Bearer $PROXY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"inputs": "..."}'
```

`GET /health` returns `{"status":"ok"}` without a token.
