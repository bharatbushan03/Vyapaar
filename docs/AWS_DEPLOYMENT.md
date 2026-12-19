# Private AWS deployment

Run the API and dashboard as separate ECS Fargate services. Use this setup for a private pilot with trusted testers and sample data. The mobile app exposes published catalogs and authenticated pickup checkout. The management console uses individual accounts and enforces shop membership.

## Build the images

Create private ECR repositories for `vyapaar-api` and `vyapaar-admin`. Authenticate Docker to your registry. Build for the same CPU architecture selected in both Fargate task definitions. These example commands use x86-64 and assume shell variables named `REGISTRY`, `TAG`, and `API_URL` are set. Use your private HTTPS API address for `API_URL`. The dashboard reads it from the browser bundle, so changing that address requires a rebuild. See the [ECR push instructions](https://docs.aws.amazon.com/AmazonECR/latest/userguide/docker-push-ecr-image.html).

```sh
docker build --platform linux/amd64 -t "$REGISTRY/vyapaar-api:$TAG" ./backend
docker build --platform linux/amd64 --build-arg NEXT_PUBLIC_API_URL="$API_URL" \
  -t "$REGISTRY/vyapaar-admin:$TAG" ./admin
docker push "$REGISTRY/vyapaar-api:$TAG"
docker push "$REGISTRY/vyapaar-admin:$TAG"
```

## Configure the services

- Put both services in private subnets without public IPs. Use an internal Application Load Balancer with HTTPS and separate hostnames for API and dashboard. Allow ingress to the load balancer from your trusted network or VPN. Allow inbound traffic to each service only from the load balancer security group. Use IP target groups with API port `8000` and health path `/health`, and admin port `3000` and health path `/`. See the [ECS load balancer guide](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/alb.html).
- Use private RDS PostgreSQL with port `5432` reachable from the API security group. Create a database and an application role that can create tables in its schema for the initial boot. Enable backups. Place the RDS CA bundle at a readable path in the deployed API container, such as `/app/certs/rds-ca.pem`, and keep it current. See the [RDS TLS guide](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html).
- Mount an encrypted EFS access point at `/app/storage` on the API task for persistent uploads. Use encryption in transit, give the API task role mount and write access, and restrict the EFS mount target security group to inbound TCP `2049` from the API. See the [ECS EFS guide](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/efs-volumes.html).
- Send both containers' logs to CloudWatch via `awslogs`. Give the task execution role access to its ECR images, log streams, and the specific secrets it consumes. Provide the tasks access to ECR and CloudWatch and give the API outbound HTTPS access to the Gemini API if live analysis is enabled. See the [ECS secrets guide](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html).

| API setting | Value |
| --- | --- |
| `REQUIRE_POSTGRES` | `true` to fail startup if the task falls back to SQLite |
| `DATABASE_URL` | Secrets Manager value such as `postgresql+psycopg://app_user:URL_ENCODED_PASSWORD@RDS_ENDPOINT:5432/vyapaar?sslmode=verify-full&sslrootcert=/app/certs/rds-ca.pem` |
| `API_CORS_ORIGINS` | Exact dashboard origin, for example `https://admin.internal.example.com` |
| `UPLOAD_DIR` | `/app/storage` |
| `STOREFRONT_SHOP_IDS` | Optional comma-separated IDs to publish alongside the demo store |
| `GEMINI_API_KEY` | Optional Secrets Manager value for live analysis |
| `GEMINI_MODEL` | Optional model override |

The app creates missing tables on startup. Existing SQLite data and uploaded photos need an explicit migration if you want them in AWS. Use versioned schema migrations before evolving the deployed database.

Set mobile `EXPO_PUBLIC_API_URL` to the same HTTPS API address before building the app. Put the browser and test phone on the network that can resolve and reach both private hostnames.

## Verify the pilot

From a trusted network, confirm that the API `/health` returns HTTP 200 and reports `"database": "connected"`. Open the admin dashboard, capture a sample product on a test phone, verify the draft, and check that the new product appears in inventory. Replace the API task and confirm the inventory and uploaded files persist.

Before public release, configure email verification, account recovery, ingress rate and request-body limits, and image retention and recovery procedures.
