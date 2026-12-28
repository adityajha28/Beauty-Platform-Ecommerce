# Backend restoration and deployment

The workspace had source files but no Git history. This restoration uses the ten supplied setup-chat prompts and the frontend API contracts; it is not a byte-for-byte recovery of deleted files.

## Implemented

- Customer activity now has `/bookings`, `/orders` and owner-protected `/:id` detail routes. Checkout redirects directly to the saved record's tracking screen. Lists offer search/active/closed filters; details show real fulfillment status, appointment/date/slot, line items/packages, address/contact/instructions, price breakdown and payment state. They refresh on focus and every 30 seconds while visible, with explicit error/retry states instead of browser-only history fallbacks.
- Catalog and account navigation expose Your bookings and Your orders. Legacy success and profile-tab URLs lead into the new screens. Admin Orders now supports pending, confirmed, processing, shipped, delivered and cancelled fulfillment statuses; changing fulfillment does not mark cash collected or execute refunds. Closed orders cannot be reopened through that control.

- Customer services and products now open responsive detail dialogs with catalog-authored descriptions, included steps/preparation or ingredients/usage, cart actions, stock notices and item-specific published reviews. Admin catalog forms expose these detail fields.
- Review buttons on both catalog pages, item dialogs and checkout success open one shared rating/feedback form. Customer login is required. The server supplies the author/contact details and catalog item name, creates a pending review and admin notification atomically, and ignores client-supplied approval/identity claims.
- Admin Reviews shows customer contact and account information, item/type, rating, feedback and timestamps with status/type/search filters, refresh and explicit failure handling. Approval/rejection is the only publication control; review text is not overwritten by moderation requests.
- A combined, filterable Client reviews section appears once on each customer route, outside the admin routes. Public review responses omit customer email/phone/account IDs. Public feeds are fetched from the server, never browser-only review caches; ratings are calculated from published reviews. The feed refreshes on focus and every 60 seconds while visible. Revoked approvals disappear on the next successful refresh; failed requests clear the displayed feed rather than reviving cached reviews.

- Per-item `isAvailable` controls are independent of `isActive` visibility. Unavailable services and zero-stock/unavailable products stay listed with Notify me. Checkout, including package components, rechecks availability; transactional conditions prevent an availability change during checkout from slipping through.
- Customer availability subscriptions persist in ContentItems under a user-specific collection. In-app alerts are checked on login/page focus and every 60 seconds while the customer tab is visible, then acknowledged. No email, WhatsApp, or browser push is sent. Existing records without `isAvailable` default to available, subject to product stock.
- Storefront footer is excluded from admin routes; the admin footer editor remains available without embedding the storefront footer.

- Shared DynamoDB configuration for runtime, table provisioning, seeds and migrations. Local development defaults to Docker on port 8000. Production uses the AWS region and SDK credential chain, including IAM roles and temporary credentials.
- Fifteen tables, optional environment prefix, on-demand billing, schema/index checks and wait-for-active provisioning. `db:plan` is read-only. Existing incompatible tables fail with an actionable error rather than being silently recreated.
- Authenticated customer profile and address APIs, preserving recipient, alternate phone, landmark, directions and default address. Profile updates whitelist fields. Concurrent address edits return 409 rather than silently overwriting each other.
- Admin customer activity counts; persisted orders/bookings; checkout address snapshots and legacy profile-address fallbacks clearly marked for confirmation. Existing frontend CSV exports use these enriched API results.
- Admin image uploads: multipart PNG/JPEG/WebP up to 5 MB; random filenames; local development storage or S3 upload with a CloudFront URL. AWS credentials never enter the frontend. S3 objects have no public ACL.
- Admin-editable welcome coupon codes, percentages and first-N checkout limits; public hero offers and footer settings. The frontend's existing dropdowns, responsive emblem, hero composition, carousel and footer editor were preserved.
- Catalog-derived checkout pricing, owned saved addresses, conditional stock decrement, atomic per-customer checkout counters and booking-slot locks. Repeating a successful checkout ID returns the saved record. Counts include previous persisted checkouts and are not reset when offer codes change.
- Distinct admin/customer frontend sessions retained and tested. Backend customer APIs reject admin tokens. Refresh tokens now rotate atomically and persist their replacements.
- Refund request ownership/payment checks; notification list/read APIs; review input validation. Listing repositories follow DynamoDB pagination.
- Missing frontend package manifest reconstructed from source imports and installed package versions; lockfile regenerated. CRA/Jest mapping restored for React Router 7.

## Local Windows setup

From the project root on a new device:

```powershell
docker compose -f docker/compose.yml pull
docker compose -f docker/compose.yml up -d
cd beauty-platform-backend
npm.cmd ci
npm.cmd run env:init
npm.cmd run db:plan
npm.cmd run db:setup
npm.cmd run db:seed
npm.cmd run db:seed:demo
npm.cmd run dev
```

The Compose container is `beauty-dynamodb`, bound only to localhost. Its named volume persists data across container restarts. If that container already exists, use it; do not delete it or its volume to rerun setup. This workspace already had a working container, so it was reused. The existing `docker/dynamodb/shared-local-instance.db` was preserved. To move that old database to a new named volume, stop the database and perform an explicit backup/import; the Compose file does not automatically import it. For reproducible deployments, pin the DynamoDB Local image digest after pulling.

`env:init` creates `.env` only if absent, generates distinct JWT secrets and a random admin password, and prints neither. The local seed email is `admin.local@orayabeauty.in`; view `ADMIN_SEED_PASSWORD` in the ignored backend `.env`. Existing administrators are preserved, not reset. The seed password is not a recovery mechanism for an already-existing administrator. Demo seeding preserves nonempty catalogs. This workspace already had six services and three products, so those were retained.

In another terminal:

```powershell
cd beauty-platform-frontend
npm.cmd ci --legacy-peer-deps
npm.cmd start
```

Frontend: `http://localhost:3000`; API: `http://localhost:5000/api`; health: `/api/health`. Development OTP codes appear in the backend console. Configure live WhatsApp credentials before production. Use `npm.cmd` to avoid PowerShell's script-policy restriction on `npm.ps1`.

## AWS deployment configuration

Set these through the hosting platform's environment/secret manager:

```dotenv
NODE_ENV=production
AWS_REGION=ap-south-1
DYNAMODB_TABLE_PREFIX=oraya_prod_
CORS_ORIGINS=https://your-frontend.example
PUBLIC_API_ORIGIN=https://your-api.example
JWT_SECRET=<unique random secret of at least 32 characters>
JWT_REFRESH_SECRET=<different random secret of at least 32 characters>
OTP_DEV_MODE=false
WHATSAPP_PHONE_NUMBER_ID=<real value>
WHATSAPP_ACCESS_TOKEN=<secret>
WHATSAPP_OTP_TEMPLATE_NAME=<approved template>
S3_BUCKET=<private media bucket>
S3_REGION=ap-south-1
S3_PUBLIC_BASE_URL=https://your-cloudfront-domain.example
```

Remove `DYNAMODB_ENDPOINT`, the local `DYNAMODB_REGION=local`, `AWS_ACCESS_KEY_ID=local` and `AWS_SECRET_ACCESS_KEY=local`. Attach an IAM role to the compute service. Do not copy the development `.env` into production. Set `TRUST_PROXY` only to match the actual trusted proxy topology. Build the frontend with `REACT_APP_API_URL=https://your-api.example/api`, or omit it when `/api` is reverse-proxied on the frontend origin.

Provision the prefixed tables once from a deployment role using `db:plan` then `db:setup`. Runtime IAM needs GetItem, PutItem, UpdateItem, DeleteItem, Query, Scan and ConditionCheckItem on the prefixed table ARNs and Query/Scan on their indexes. DynamoDB evaluates transaction permissions through their underlying item operations. The deployment role additionally needs DescribeTable and CreateTable. Runtime should not receive DeleteTable. Use backups and point-in-time recovery for real customer data; setup does not enable these automatically. Sessions contain a seconds-based `ttl` field; enable DynamoDB TTL on it if automatic expired-session cleanup is desired. OTP `expiresAt` is milliseconds and must not be used as a TTL attribute.

For S3, runtime needs `s3:PutObject` only for `arn:aws:s3:::YOUR_BUCKET/media/*`, plus any required KMS permissions if using a customer-managed encryption key. Keep S3 Block Public Access enabled and serve objects through CloudFront with Origin Access Control and a bucket policy allowing that distribution's reads. `S3_PUBLIC_BASE_URL` must point to that distribution. No bucket/distribution was created by this restoration. Avoid lifecycle rules that delete images still referenced by CMS records.

AWS reference: [SDK credential chain](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html).

## Validation

```powershell
cd beauty-platform-backend
npm.cmd test
$env:RUN_DYNAMODB_TESTS='true'
npm.cmd run test:integration
Remove-Item Env:RUN_DYNAMODB_TESTS
cd ../beauty-platform-frontend
$env:CI='true'
npm.cmd test -- --runInBand
npm.cmd run build
```

Integration tests create unique `restore_test_<timestamp>_` tables in DynamoDB Local and delete only those tables afterward. They cover address persistence, prices/discounts, idempotency, stock, concurrent coupon checkouts, booking conflicts/cancellation and token rotation. The test suite never targets AWS. S3 delivery, live WhatsApp and actual AWS IAM must be verified in the deployment environment.

## Remaining integration limits

- Service bookings use Razorpay prepayment and can collect the remaining balance online or in cash on arrival. Product orders use COD. See [service payment setup](SERVICE_PAYMENTS.md).
- Refund APIs record eligible requests; they do not transfer money. Admin password recovery still needs a real email/token delivery provider; no insecure password-reset bypass was introduced.
- Promotional offer records display in the hero carousel; checkout redemption currently implements the first-N welcome coupons, not a general promotion rules engine.
- Browser-only historical orders or addresses cannot be reconstructed if they were deleted. The existing frontend can migrate cached addresses only when it can establish a matching account owner.
- Compatible backend audit fixes were applied, removing the reported high/critical backend findings. Three moderate findings remain (qs and the nodemon/minimatch chain). The restored frontend installation reported 60 findings in its dependency tree, including the older CRA toolchain; it needs a separate upgrade review. No forced major-version audit fix was applied.
- Production media, IAM and hosting infrastructure have not been provisioned or deployed. Original prompt image attachments were not available; the frontend's existing image assets were retained.
