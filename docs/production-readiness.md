# Oraya production readiness

## What changed

Both projects target Node 26.x and npm 11.x. The tested versions are Node 26.13.0
and npm 11.20.0. The repository root contains the Node version in `.nvmrc`.
The package manifests declare the supported majors and the tested npm version.

| Area | Change | Operational effect |
| --- | --- | --- |
| Frontend installs | Pin TypeScript 4.9.5 for React Scripts and YAML 2.9.1 for the PostCSS peer dependency. Register the Hooks ESLint plugin. | Plain `npm ci` works with the new lockfile. Existing JavaScript stays JavaScript. |
| Dependency updates | Axios 1.23.0, React Router DOM 7.18.8, compatible transitive patches, Express-specific qs 6.16.3 and frontend websocket-driver 0.8.3 overrides. | Recheck overrides when Express or SockJS updates its own dependency range. |
| CMS | Render the banner title with React text and emphasis nodes. | Plain titles emphasize the last word. Simple `<em>text</em>` pairs retain styling. Other markup displays literally. |
| API headers | Add `nosniff` and `no-referrer`. | Apply separate HTML security headers at the frontend host. |
| OTP | New items include numeric `ttl` in Unix seconds. | The existing `expiresAt` in milliseconds remains authoritative during verification. Old records remain compatible. |
| Process lifecycle | Explicit process roles, non-overlapping polls within each worker, graceful shutdown. | A stop signal stops scheduling, drains active requests and jobs, and closes DynamoDB. The forced exit deadline is 25 seconds. Configure ECS to allow more time than that. |

## Local checks

The existing Docker Desktop DynamoDB Local instance must be listening on
`127.0.0.1:8000` for the integration test. No changes to the local `.env` are
needed for the default combined process. Run these PowerShell commands from
the repository root in a clean checkout with the complete application source.

```powershell
Push-Location beauty-platform-backend
npm.cmd ci
$env:RUN_DYNAMODB_TESTS = 'true'
npm.cmd test
Remove-Item Env:RUN_DYNAMODB_TESTS
npm.cmd audit --omit=dev
Pop-Location

Push-Location beauty-platform-frontend
npm.cmd ci
npm.cmd test -- --runInBand --silent
$env:REACT_APP_API_URL = 'https://api.orayabeauty.in/api'
npm.cmd run build
Remove-Item Env:REACT_APP_API_URL
Pop-Location
```

The API address is an example used for verification. Confirm the actual GoDaddy
DNS entry before producing the release build. Frontend values are public and
embedded at build time. Publish only the generated static assets.

## Production startup

Use `npm start` in the backend. Keep secrets out of the image and inject them
at runtime. Example keys are in
[the backend environment template](../beauty-platform-backend/.env.example).

| PROCESS_MODE | HTTP | Enabled background jobs |
| --- | --- | --- |
| combined (default) | Yes | Yes |
| api | Yes | No |
| worker | No | Yes, at least one required |

Use either a combined service or an API service paired with a worker service.
API-only mode still handles synchronous login OTPs and webhooks. A separate
worker needs the same AWS region, table prefix, WhatsApp mode, sender and
relevant notification flags. Do not register the worker with an HTTP target
group. Set `BOOKING_REFUND_WORKER=false` only when automatic refund polling
should be disabled in that process. Polling resumes after the prior poll completes.
Worker roles do not guarantee singleton execution across multiple containers.

- All production modes load shared settings. Supply a managed AWS region,
  distinct JWT secrets of at least 32 non-padding characters each, WhatsApp
  token and phone ID, disabled OTP development mode and comma-separated exact
  HTTPS CORS origins. Omit paths, trailing slashes and wildcards. Remove local
  AWS keys, local region and DynamoDB endpoint. Assign an ECS task role.
- Production HTTP startup requires a valid port (default 5000), S3 storage,
  a bucket, an HTTPS media origin without `/media`, and all three Razorpay
  values. Staging should use isolated test credentials. Local development
  remains compatible with local uploads and console OTPs.
- Configure `WHATSAPP_MODE` explicitly. For notifications the test sender must
  match the test ID in test mode and differ in production mode. With notifications
  enabled the HTTP process also requires the business account ID, app secret
  and webhook verification token. Validate actual templates and sender access
  separately. Configuration checks cannot confirm delivery.

## Load balancer and database

- `GET /api/health` checks the HTTP process. The WhatsApp state previously called
  `live` now reads `configured` when credentials are present.
- Use `GET /api/ready` for the ALB target check. Match HTTP 200 with a timeout
  greater than two seconds. A single projected `GetItem` against the prefixed
  PlatformSettings table checks connectivity and read permission. An empty
  table is valid. Failure or timeout gives HTTP 503. Concurrent checks share
  one request and the result is retained for one second. The check does not
  exercise writes, other tables, S3 or external providers.
- Enable DynamoDB TTL on attribute `ttl` for the production Otps and Sessions
  tables during provisioning. The application change alone does not enable TTL.
- Set `TRUST_PROXY=1` only after verifying the single ALB hop and restricting
  direct access to the application.

## Verification and outstanding work

The December 28, 2026 local verification passed 152 frontend tests and 34
backend tests, including the temporary-table integration test. Both clean
installs, dependency trees and the production frontend build passed. Startup
and shutdown were checked for all modes with simulated services.

At verification time the production backend npm audit reported zero findings.
The full backend audit still reported two moderate findings under nodemon.
The frontend audit reported 35 findings (16 high, 10 moderate, 9 low) and no
critical findings. The remaining names did not appear in the generated main
JavaScript source map. That check does not establish safety of the build chain.
Keep development servers private. Plan a tested React Scripts toolchain upgrade
separately. Do not use the suggested forced downgrade to react-scripts 0.0.0.

Before taking live orders, verify AWS permissions, backups, media URLs, real
OTP delivery, test payments, duplicate webhooks, concurrent refunds and rolling
deployments in staging. Review browser token storage and the frontend content
security policy. Keep all required source and lockfiles together in the release.
