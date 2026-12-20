# OurCloud

OurCloud is a distributed video storage and processing platform with erasure-coded storage nodes, Kafka-based background jobs, Redis coordination, MongoDB metadata, a React dashboard, and an API gateway.

## Services

| Service | Directory | Default address |
| --- | --- | --- |
| Dashboard | `dashboard/` | http://localhost:5173 |
| API gateway | `gateway/` | http://localhost:3000 |
| Storage nodes | `storage-node/` | http://localhost:7001-7009 |
| Processing worker | `processing-worker/` | Kafka consumer |
| Maintenance | `maintenance/` | Kafka and Redis service |
| Infrastructure | Docker | MongoDB 27017, Redis 6379, Kafka 9092 |

Storage nodes are configured in `shared/nodes.json`. The platform launcher starts nine configured nodes, zones A-C, plus the gateway, worker, maintenance service, dashboard, MongoDB, Redis, and Kafka.

## Requirements

- Windows with PowerShell
- Node.js 20 or newer
- npm
- Docker Desktop
- FFmpeg dependencies are supplied by the Node packages used by the processing worker

## Installation

From the project root, install dependencies for each Node.js service:

```powershell
Set-Location dashboard
npm install
Set-Location ..\gateway
npm install
Set-Location ..\processing-worker
npm install
Set-Location ..\storage-node
npm install
Set-Location ..\maintenance
npm install
Set-Location ..
```

Create or verify `.env` files in `gateway`, `processing-worker`, `storage-node`, and `maintenance`. The `dashboard` service may use `.env` for `VITE_GATEWAY_URL`.

Use consistent values across services for:

- `MONGO_URL`
- `REDIS_URL`
- `KAFKA_BROKER`
- `INTERNAL_TOKEN`

The gateway also requires `PORT`, `JWT_SECRET`, `MASTER_KEY`, and `LOGIN_TOKEN_EXPIRES_IN`. Generate new secrets for deployments rather than using development values.

Example local infrastructure:

```text
MONGO_URL=mongodb://localhost:27017/ourcloud
REDIS_URL=redis://localhost:6379
KAFKA_BROKER=localhost:9092
```

## Start the platform

Start Docker Desktop, then run:

```powershell
node start.js
```

The launcher checks dependencies, starts or reuses the infrastructure containers, starts all storage nodes and application services, performs health checks, and shuts the started services down when Ctrl+C is pressed.

Useful URLs:

- Dashboard: http://localhost:5173
- Gateway: http://localhost:3000
- Storage node health: http://localhost:7001/health

## Dashboard development

```powershell
Set-Location dashboard
npm run dev
npm run lint
npm run build
```

Set `VITE_GATEWAY_URL=http://localhost:3000` in `dashboard/.env` if needed.

## Storage layout

Runtime data is stored under `storage-node/data/<node-id>/`. Each storage node exposes HTTP health and file operations. The shared cluster module defines placement, erasure coding, and repair behavior.

Do not commit:

- `.env` files
- Node modules
- Runtime storage data
- Generated dashboard builds

## Tests

Gateway documentation tests:

```powershell
Set-Location gateway
npm test
Set-Location ..
```

## Projects
https://claude.ai/artifact/3FBnq8TTA2KDbR2NFPckFh#hls-abr https://claude.ai/artifact/SLG1SK377BScpqcBecATxr