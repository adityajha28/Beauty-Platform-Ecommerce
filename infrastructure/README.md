# Oraya AWS access

The backend release is built independently of this infrastructure. The manual
deployment uses ECS on EC2 in Mumbai. Keep credentials and local AWS configuration
outside Git. No CI/CD service is needed.

## Deployment record

On 2026-12-30 the `oraya` profile was used to verify the production resources
in Mumbai (`ap-south-1`). The site is still offline. The application data,
website files and uploaded media have not been migrated.

| Stack | Configuration |
| --- | --- |
| `oraya-prod-registry` | [Immutable ECR repository](registry.yml) with scan on push. Release `v1.0.1` at `e02cb07` had nine high OS findings. Check the replacement scan before selecting its digest. |
| `oraya-prod-tables` | [Schema generator](render-tables.cjs) for 15 on-demand tables with deletion protection and 11 indexes. Sessions and Otps expire via `ttl`. The other 13 tables use point-in-time recovery. |
| `oraya-prod-storage` | [Private storage](storage.yml) with versioning, encryption and HTTPS policies on both buckets, plus 30-day retention for `/ecs/oraya-prod-backend`. |
| `oraya-prod-network` | [Network](network.yml) with private backend subnets and NAT deferred until launch. |
| `oraya-prod-ecs-iam` | [Roles](ecs-iam.yml) for the EC2 host, ECS execution and application access. |

To review future schema changes, install the backend dependencies first.
Run from the repository root. The generator uses the application table
definitions and writes a local CloudFormation template without seeding data.

```powershell
$schema = Join-Path $env:TEMP 'oraya-prod-tables.json'
node infrastructure/render-tables.cjs $schema
if ($LASTEXITCODE) { throw 'Schema generation failed' }
aws cloudformation validate-template --profile oraya --region ap-south-1 --template-body "file://$schema"
```

Review the change set for replacements and index changes before applying it.
The tables, buckets, log group and repository have retention policies.
Deleting the stacks can leave retained resources and ongoing charges.

### Remaining launch checks

1. Complete provider settings below and review the ECR scan and application
   dependencies. Exclude the rejected ECR candidate `v1.0.2` (one critical
   and 14 high OS findings). Use only the tested, approved manifest digest
   for the task definition. Alpine updates are applied during image build.
   Rebuilding later can change the package set and requires a new scan.
2. Request the ALB certificate for `api.orayabeauty.in` in Mumbai and the
   CloudFront certificate for `www.orayabeauty.in` in `us-east-1`.
   Validate ownership through GoDaddy before switching traffic.
3. Keep both buckets private. Configure CloudFront origin access control for
   the frontend origin and a separate `/media/*` behavior for the media bucket.
   Preserve the `media/` key prefix and exclude media from SPA route rewrites.
4. Enable shared NAT at ECS launch. Start the private EC2 hosts and service,
   verify ALB target health at `/api/ready`, and test sign-in, uploads,
   payment webhooks and booking flows before the public DNS cutover.

The 2026-12-30 npm audit with development dependencies omitted found zero
backend issues. All 35 frontend findings (16 high, 10 moderate, 9 low)
traced to `react-scripts` in the lockfile. None of those packages appeared
in the production source maps. Build tooling remains affected. Review its
upgrade separately, keep development servers private and rerun the audit
and tests before publishing. Never upload source maps or development files
to the public distribution.

The Mumbai CloudFormation stack `oraya-prod-ecs-iam` reached
`CREATE_COMPLETE`. The host role is in its instance profile. The ECS task
and execution roles have separate inline policies. For later changes, update
this stack rather than recreating the roles manually.

The account-wide monthly cost budget `oraya-monthly-usd-100` was verified at
USD 100 with zero notifications. **Email alerts are pending.** When a monitored
address is available, edit this budget in AWS Billing and Cost Management and
add actual-cost notifications at 50%, 80% and 100%. Verify the recipient for each.
The deployment identity could not read the account primary email.

## Verify the deployment account

Use a fresh PowerShell window after installing AWS CLI v2. Renew an expired
session with `aws login --profile oraya --region ap-south-1` and sign in through
the browser. Use the organization's approved identity. For IAM Identity Center,
use the [SSO profile flow](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html)
instead. Check the account and role before provisioning anything.

```powershell
aws configure get region --profile oraya
aws sts get-caller-identity --profile oraya
aws cloudformation validate-template --profile oraya --region ap-south-1 --template-body file://infrastructure/ecs-iam.yml
```

Confirm the account will persist for the life of the site. Check with the
organization administrator if account expiry, billing access, MFA enforcement
or allowed regions are uncertain. An organization policy may restrict actions
even for a role with broad permissions. Set the agreed monthly budget and alert
recipient in the account that manages billing. Alerts do not limit spending.

## IAM stack contract

The [CloudFormation template](ecs-iam.yml) defines three named IAM roles and
one instance profile. Use one stack in the intended production account and
region. Role names are account-wide. Check for name collisions before creation.

| Resource | Used by | Permissions |
| --- | --- | --- |
| oraya-prod-ecs-instance | EC2 launch template through its instance profile | AWS-managed ECS container instance policy |
| oraya-prod-ecs-execution | ECS task definition execution role | Get ECR auth token, pull oraya-backend, write log streams, inject the backend secret |
| oraya-prod-ecs-task | Application containers | Data operations on 15 oraya_prod_ tables, queries on 11 indexes, write only under the media prefix |

The ECS task trust policies limit the source to this account and region.
The execution role expects an existing log group named `/ecs/oraya-prod-backend`
and a Secrets Manager secret named `oraya/prod/backend` using the AWS-managed
key. If you choose a customer-managed key, review the key policy and scoped
decrypt permission. The application assumes the bucket name
`oraya-prod-media-<account-id>` and object keys starting with `media/`.
The stack does not create the bucket, tables, secret, log group, ECR repository,
VPC or ECS cluster. Use a separate provisioning identity for database setup.

For manual image publishing, the operator needs
[`ecr:GetAuthorizationToken` and repository-scoped push permissions](https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-push-iam.html).
Keep image publishing separate from the running application. Record the ECR
digest after upload and use the digest in the ECS task definition.

## Review before applying

After account confirmation, create an unexecuted change set for review. This
command writes CloudFormation metadata. Inspect the stack events and proposed
resources before executing any change set. For an existing stack with no
changes, the CLI can report an empty change set.

```powershell
aws cloudformation deploy --profile oraya --region ap-south-1 --stack-name oraya-prod-ecs-iam --template-file infrastructure/ecs-iam.yml --capabilities CAPABILITY_NAMED_IAM --no-execute-changeset
```

After an approved deployment reaches CREATE_COMPLETE or UPDATE_COMPLETE,
retrieve the instance profile and both task role ARNs.

```powershell
aws cloudformation describe-stacks --profile oraya --region ap-south-1 --stack-name oraya-prod-ecs-iam --query 'Stacks[0].Outputs'
```

Before launch, test a task against the intended resources. Template validation
does not check organization permissions, resource existence or live service access.
See the [backend release guide](../docs/backend-container-release.md) for the
image and [production settings](../docs/production-readiness.md) for application configuration.

## Secrets Manager at deployment

Both entries exist in Mumbai with the AWS-managed encryption key. The examples
are public templates. Enter live values only in Secrets Manager and never
save a populated copy in this repository. Leave the local development
`.env` files and Docker Compose settings separate.

| Name | Initial shape | Consumer |
| --- | --- | --- |
| `oraya/prod/backend` | [Backend example](backend.example.json) | ECS execution role injects the entire current JSON value as `ORAYA_CONFIG` |
| `oraya/prod/frontend` | [Public frontend example](frontend.example.json) | The manual build reads this entry with the `oraya` CLI profile |

### Backend

1. Preserve the generated JWT secrets, OTP pepper and production bucket.
   The allowed origin and media base URL are `https://www.orayabeauty.in`.
   Fill in the blank Razorpay keys, webhook secret and live WhatsApp settings
   in Secrets Manager. Use a fresh Meta token. Check the domain, sender, API
   version, language and templates. Keep notification flags off until tested.
   Keep `PORT` at 5000 to match the task definition and security groups.
   Check that the ALB is the only proxy before using `TRUST_PROXY=1`.
2. Store a flat JSON object with uppercase environment keys and string values,
   including numbers and booleans such as `"false"`. ECS supplies the AWS
   region and task role credentials. Do not add AWS keys, local database
   endpoints, node runtime switches or one-time admin passwords. Use a
   separate short-lived secret for admin provisioning if required.
3. Use an approved image with the settings loader. The original
   `v1.0.0` release predates this integration. Verify the log group and enable
   the planned NAT route before starting ECS. Use [backend-task.yml](backend-task.yml)
   with the new ECR manifest digest and the full backend secret ARN.
   The task definition contains one secret reference and no individual settings.
   The template registers a task definition only. Configure the ECS service
   separately. The example uses one combined API and worker process.
4. To change a setting, edit the existing secret, preserving its other keys.
   Start a **new deployment** of each consuming ECS service. Wait for healthy
   tasks and check `/api/ready`. Running processes retain their startup values.
   Adding a key needs no new image or task revision if the application already
   understands it. A new feature may still require code. Port, resource name
   and IAM changes can require corresponding infrastructure changes.
5. If a configuration change fails, restore the previous secret version to
   AWSCURRENT and redeploy. A task definition rollback alone still reads the
   current secret. Rotating JWT keys can sign users out. Avoid overlapping
   incompatible key versions during a rollout.

ECS environment values can be inspected by privileged container operators.
Restrict console, task debugging and log access. Never dump the environment or
the raw JSON. See [ECS secret injection](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html).

### Frontend

Use a clean frontend directory without dotenv files. `REACT_APP_API_URL`
is `https://api.orayabeauty.in/api`. Future public settings must
start with `REACT_APP_PUBLIC_`. All values here must be safe for visitors.
Never enter tokens, private API keys or passwords. The browser never calls
Secrets Manager. After an edit, rebuild and republish the static files and
refresh the cached entry point.

```powershell
Push-Location beauty-platform-frontend
npm.cmd ci
node --test scripts/build-aws.test.cjs
npm.cmd run build:aws
Pop-Location
```

## Backend networking

The Mumbai stack was deployed with `NatMode=Deferred`. The two public subnets
have an Internet gateway route. The private subnets have S3 and DynamoDB
gateway endpoints and no Internet default route. No NAT gateway or Elastic IP
was allocated. **At ECS launch, update this stack to Shared before starting
the EC2 Auto Scaling group.** The planned one-gateway configuration incurs
hourly NAT and IPv4 charges plus data processing and possible transfer fees.
Place the initial single host in the same zone as the gateway when feasible.

| Zone | Public CIDR | Private CIDR |
| --- | --- | --- |
| ap-south-1a | 10.0.1.0/24 | 10.0.11.0/24 |
| ap-south-1b | 10.0.2.0/24 | 10.0.12.0/24 |

Use [network.yml](network.yml) for the Mumbai stack `oraya-prod-network`.
The backend uses ECS on EC2 with `awsvpc` networking and an ALB target
group of type `ip`. Use the stack outputs when creating services.

| Stack output | Use |
| --- | --- |
| PublicSubnetIds | Internet-facing ALB across two zones. Public NAT gateways also live here. |
| PrivateSubnetIds | EC2 Auto Scaling group and ECS tasks, with public IPs disabled. |
| LoadBalancerSecurityGroup | Public TCP 443 and TCP 80 for a redirect to HTTPS. Configure that redirect on the ALB listener. |
| HostSecurityGroup | EC2 hosts, no inbound rules. No public SSH. |
| TaskSecurityGroup | API task network interfaces. TCP 5000 only from the ALB security group. |

Use the no-ingress host group for worker-only tasks that do not serve HTTP.
Allow HTTPS egress for the hosts and tasks. The S3 and DynamoDB gateway
endpoints add service routes to both private route tables. IAM still controls
access. Meta, Razorpay and public AWS APIs use the NAT default route.
NAT does not filter destinations. The security groups limit outbound ports.

| NatMode | Private routing and trade-offs |
| --- | --- |
| Deferred | No default route or public IP charge. Enable NAT before launching the ECS hosts. |
| Shared | Both private subnets use NAT in zone A. Traffic from B can incur inter-zone charges. An outage in A interrupts Internet egress in both zones. |
| PerZone | Each private subnet uses its local NAT. Two NAT gateways and two public IPv4 addresses accrue hourly charges. |

For a change, preserve the current mode unless deliberately changing it.
Switching to Deferred removes the gateways and releases their public IPs.
Check the account identity first. Review the change set before execution.

```powershell
aws cloudformation describe-stacks --profile oraya --region ap-south-1 --stack-name oraya-prod-network --query 'Stacks[0].Outputs'
aws cloudformation deploy --profile oraya --region ap-south-1 --stack-name oraya-prod-network --template-file infrastructure/network.yml --parameter-overrides NatMode=Shared --no-execute-changeset
```

For the Shared update expect one Elastic IP, one NAT gateway and two private
default routes. The command above only prepares a change set. Execute the
reviewed change set in CloudFormation and wait for UPDATE_COMPLETE.
Before starting EC2, check that both private subnets route the default IPv4
destination through an available NAT, never directly through the Internet
gateway. Verify the ALB can reach `/api/ready` and test actual outbound HTTPS
from a running task after ECS deployment.
