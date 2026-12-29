# Backend container and manual Git release

Run these PowerShell commands at the repository root with Docker Desktop in Linux
container mode. The backend directory is the build context. Keep the frontend,
local environment, database files and uploaded images outside the image.

## 1. Test without touching the development database

```powershell
docker compose -f docker/compose.test.yml up --build --exit-code-from tests
$testExit = $LASTEXITCODE
docker compose -f docker/compose.test.yml down
if ($testExit -ne 0) { throw 'Backend tests failed' }
```

The test target installs the full lockfile and includes the tests and schema
setup script. The test service shares the network namespace of a disposable
in-memory DynamoDB so the suite can use localhost:8000. The network is internal
and publishes no ports. No development credentials or data directories are mounted.
The database process can show exit 143 when Compose stops it after the tests.
Check the **tests** exit code and ensure the integration test ran.

## 2. Start the API against an existing DynamoDB Local

Check the running database before starting anything else.

```powershell
docker inspect beauty-dynamodb --format '{{json .Mounts}}'
docker inspect beauty-dynamodb --format '{{json .NetworkSettings.Networks}}'
```

On the reviewed machine the running database uses the host directory
`docker/dynamodb` and the network `beauty-platform-ecommerce_default`.
The separate `docker/compose.yml` declares a named volume. Starting that
file against this installation can cause a name conflict or select different
storage. Leave the existing container intact. If your own network name differs,
set `$env:DYNAMODB_NETWORK` to the actual network name. The database must
resolve as `beauty-dynamodb` there and already have the application tables.

```powershell
docker compose --env-file beauty-platform-backend/.env -f docker/compose.backend.yml up -d --build --wait
Invoke-RestMethod http://127.0.0.1:5001/api/health
Invoke-RestMethod http://127.0.0.1:5001/api/ready
(Invoke-RestMethod http://127.0.0.1:5001/api/services/categories).items.Count
```

The API is bound to loopback port 5001 to coexist with a host API on 5000.
Set `$env:BACKEND_HOST_PORT` before starting Compose to change the binding.
For a local React session, set `$env:REACT_APP_API_URL='http://localhost:5001/api'`
in the frontend shell before starting React. The existing frontend configuration
is unchanged.

The local service uses the runtime image with development settings, a read-only
root filesystem and a writable bind mount at /app/uploads. Compose reads JWT
secrets, CORS origins and the optional table prefix from local settings.
Payment and WhatsApp credentials are omitted. OTPs go to the container log.
Do not publish logs or expanded Compose configuration. Only the HTTP process
runs, so no refund or notification worker consumes existing jobs. **Requests
that write data still affect the existing development database.** Use the
isolated suite for write tests. When finished, stop only the API project.

```powershell
docker compose --env-file beauty-platform-backend/.env -f docker/compose.backend.yml down
```

## 3. Prepare a reviewed Git release

The following commands are a manual release procedure. Check each command's
result before continuing. No CI/CD service is required.

1. Confirm the intended branch, remote tracking state and available version.
   Fetch remote refs when preparing the actual release. Resolve any divergence
   before tagging. Check the version in both package manifests and lockfiles.

   ```powershell
   git fetch origin --tags
   git status --short --branch
   git rev-list --left-right --count origin/main...HEAD
   git tag --list
   git log -1 --oneline
   ```

2. Stage just this step, review the complete staged diff and verify exclusions.
   The final command should print nothing. Also review the actual content for
   secrets, including any other changes that have been staged.

   ```powershell
   git add -- beauty-platform-backend/Dockerfile beauty-platform-backend/.dockerignore docker/compose.backend.yml docker/compose.test.yml docs/backend-container-release.md
   git diff --cached --check
   git diff --cached --stat
   git diff --cached
   git ls-files | Select-String '(^|/)(\.env($|\.(?!example$))|\.aws/|uploads/|node_modules/|build/|.*\.(key|pem|db|pfx|p12)$)'
   ```

3. After review, commit. Confirm a clean working tree, rerun the isolated tests
   and run the frontend checks in [production readiness](production-readiness.md)
   before tagging a full website release. Follow your branch review process.
   If a change is merged, tag the final tested commit on main.

   ```powershell
   git commit -m "Containerize the backend and isolate DynamoDB integration tests"
   git status --short
   ```

4. Once approved, create an annotated tag and build from that exact clean revision.
   Keep the Node image digest and lockfile under review when applying patches.

   ```powershell
   $version = 'v' + (Get-Content beauty-platform-backend/package.json -Raw | ConvertFrom-Json).version
   if (git status --porcelain) { throw 'Review pending changes before tagging' }
   if (git tag --list $version) { throw 'Select a new version' }
   $revision = git rev-parse HEAD
   git tag -a $version $revision -m "Oraya $version"
   if ($LASTEXITCODE -ne 0) { throw 'Tag creation failed' }
   docker build --platform linux/amd64 --provenance=false --target runtime --label "org.opencontainers.image.revision=$revision" -t "oraya-backend:$version" beauty-platform-backend
   docker image inspect "oraya-backend:$version" --format '{{.Id}} {{.Os}}/{{.Architecture}} {{.Config.User}}'
   ```

5. Publish only when authorized. Push the reviewed branch using the team's
   normal process and then the specific tag with `git push origin $version`.
   If a tag already exists, use a new version instead of moving it.
   Record the commit SHA, published ECR image digest, ECS task definition
   revision and last known working revision for rollback. The local image ID
   and ECR manifest digest are different identifiers.

## 4. Production handoff

The final image runs Node directly as user 1000 with production dependencies.
It defaults to production mode and expects runtime secrets. Do not deploy the
local Compose configuration or the test target to ECS. Use the same runtime
image for `api` and `worker` roles or choose `combined`. Configure an HTTP
health check only for roles serving HTTP. Use container port 5000, ALB path
`/api/ready`, a probe timeout over two seconds and at least 30 seconds of
shutdown grace. See [production configuration](production-readiness.md)
for the required settings and remaining checks. The database schema must be
provisioned separately. The runtime image does not contain seed or setup scripts.
