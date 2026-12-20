# OurCloud Console

Responsive React + TypeScript console for OurCloud accounts, video libraries, API credentials, and infrastructure guidance.

## Development

```sh
npm install
Copy-Item .env.example .env
npm run dev
```

The Vite development server proxies `/api/*` to the gateway. Set `VITE_GATEWAY_URL` in `.env` when the gateway is not available at `http://localhost:3000`. The browser uses same-origin `/api` requests; production deployments must route `/api` to the gateway at the web server or ingress layer.

## Build and checks

```sh
npm run lint
npm run build
```

## Backend integration

The console uses the existing gateway endpoints:

- `POST /accounts/login`, `POST /accounts/signup`, `GET /accounts/me`, `POST /accounts/logout-all`
- `GET /keys`, `POST /keys`, `DELETE /keys/:apiKey`
- `GET /videos`
- Public playback at `/play/:cloud/:publicId/:file`

Video status refreshes every five seconds while uploads or processing are active. API-key secrets continue to be shown only once after creation. Upload and streaming workflows remain with the existing signed-upload SDK and public HLS playback API.

The current backend does not expose user-facing telemetry or operational actions for storage-node heartbeats/capacity, storage distribution, worker queues and durations, Kafka/Redis/MongoDB health, repair or scrub history, notifications, video deletion, or in-console upload. Related pages label these values and actions unavailable instead of using sample data or internal worker logs.

For production operational dashboards, add authenticated and tenant-scoped gateway endpoints for node inventory/heartbeat and capacity, queue/job metrics and retry actions, dependency health, and blob integrity/repair summaries. Avoid returning internal logs, secrets, or cross-tenant storage metadata.
