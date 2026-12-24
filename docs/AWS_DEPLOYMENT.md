# Private API deployment on AWS

Use this alternative when staff and mobile testers reach the API through a VPN. The main hosted setup uses [Render for the API](RENDER_DEPLOYMENT.md) and [Amplify for the dashboard](FRONTEND_CI.md). The GitHub dashboard workflow does not deploy an ECS service.

This runbook creates billable resources. Use it in an approved AWS account and region. The commands are examples for a private pilot and assume an existing network, database, certificate and private DNS zone. They do not discover or recreate an earlier deployment automatically.

| Connection | Route |
| --- | --- |
| Dashboard | Browser downloads the static Next.js export from Amplify. |
| API traffic | Browser or Android device reaches a private HTTPS hostname over the VPN. An internal Application Load Balancer forwards requests to Fargate on port 8000. |
| Database | Fargate connects to the existing Supabase PostgreSQL session pooler over TLS. |
| Files | An encrypted EFS access point mounts at `/app/storage`. The optional R2 integration has separate settings. |

For an existing installation, record the active task definition, image tag, service, subnet IDs, security groups, DNS records, IAM roles, EFS IDs and secret ARN before changing anything. Skip resource creation for resources you already own. For subsequent releases, repeat the image, task revision, service update and verification steps.

## 1. Check prerequisites and set inputs

Use PowerShell 7.4 or later, AWS CLI v2, Docker with Linux containers and Python with `python-dotenv`. Manual dashboard publication also needs Node.js and npm. Run the blocks in one terminal at the repository root. Replace all sample identifiers before running any resource-creation command.

- Use two private subnets in different Availability Zones with outbound access for image pulls, logging, secret retrieval, database connections and enabled APIs.
- Confirm the VPN can reach both subnets and resolve the private zone. Use the VPN association’s security group as the intended client source. See [Client VPN access](https://docs.aws.amazon.com/vpn/latest/clientvpn-admin/scenario-vpc.html).
- Choose an issued ACM certificate covering the API hostname in the load balancer region. Verify [database network restrictions](https://supabase.com/docs/guides/platform/network-restrictions) against outbound addresses.
- Take a database backup. Follow [the schema check](RENDER_DEPLOYMENT.md#prepare-the-database) for an existing installation.

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$env:AWS_PAGER = ''
$region = 'ap-south-1'
$env:AWS_REGION = $region
$env:AWS_DEFAULT_REGION = $region

$vpc = 'vpc-REPLACE'
$subnets = @('subnet-REPLACE-A', 'subnet-REPLACE-B')
$vpnSg = 'sg-REPLACE-VPN-ASSOCIATION'
$privateZone = 'Z_REPLACE_PRIVATE_ZONE'
$apiHost = 'api.internal.example.com'
$certArn = 'arn:aws:acm:ap-south-1:ACCOUNT:certificate/REPLACE'
$apiUrl = "https://$apiHost"

$account = aws sts get-caller-identity --query Account --output text
$registry = "$account.dkr.ecr.$region.amazonaws.com"
$branch = 'main'
$tag = Get-Date -Format 'yyyyMMdd-HHmmss'
$image = "$registry/vyapaar-api:$tag"

$work = (New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) "vyapaar-$tag")).FullName

function Save-VyapaarAwsJson($name, $value) {
    $path = Join-Path $work $name
    $value | ConvertTo-Json -Depth 20 | Set-Content $path -Encoding utf8NoBOM
    "file://$path"
}

function Wait-VyapaarEfsAvailable([scriptblock]$readStatus, [string]$resource) {
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        $status = & $readStatus
        if ($status -eq 'available') { return }
        if ($status -in @('error', 'deleted', 'deleting')) { throw "$resource entered state $status" }
        Start-Sleep -Seconds 5
    }
    throw "$resource did not become available"
}
```

Inspect `$account` and `$region` before continuing. The helper stores generated resource definitions in `$work` under the current user’s temporary directory. The API image uses an immutable timestamp tag.

## 2. Configure PostgreSQL and secrets

Use the [Supabase session pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) on port 5432. Obtain the correct public root certificate for your database and adjust the download path. The image step needs this file even if the secret already exists.

```powershell
$caDownload = "$env:USERPROFILE\Downloads\prod-ca-2021.crt"  # Adjust to the file you downloaded
Copy-Item -LiteralPath $caDownload -Destination '.\backend\supabase-ca.crt'
```

**New secret.** Confirm that `backend/.env` contains the intended database URL. This example imports that URL and the optional Gemini key. It sets full certificate verification for the container, writes a temporary secret file and removes that file after use. See [Supabase verified TLS](https://supabase.com/docs/guides/database/psql).

```powershell
$tmp = (New-TemporaryFile).FullName
try {
@'
import json
import sys
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit
from dotenv import dotenv_values

values = dotenv_values("backend/.env")
url = urlsplit(values.get("DATABASE_URL") or "")
if not url.hostname or not url.hostname.endswith(".pooler.supabase.com") or url.port != 5432:
    raise SystemExit("Set DATABASE_URL to the existing Supabase Session pooler URL on port 5432.")
query = dict(parse_qsl(url.query, keep_blank_values=True))
query.update(sslmode="verify-full", sslrootcert="/app/certs/supabase-ca.crt")
Path(sys.argv[1]).write_text(json.dumps({
    "DATABASE_URL": url._replace(scheme="postgresql+psycopg", query=urlencode(query)).geturl(),
    "GEMINI_API_KEY": values.get("GEMINI_API_KEY") or "",
}), encoding="utf-8")
'@ | python - $tmp
    $secretArn = aws secretsmanager create-secret --name vyapaar/runtime --secret-string "file://$tmp" --query ARN --output text
} finally {
    Remove-Item -LiteralPath $tmp -Force
}
```

**Existing secret.** Read its ARN instead of creating a duplicate.

```powershell
$secretArn = aws secretsmanager describe-secret --secret-id vyapaar/runtime --query ARN --output text
```

Ensure the JSON keys used in the task definition exist. After updating a value, replace running tasks so they load the new value. See [Secrets Manager injection in ECS](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html).

## 3. Choose the dashboard origin

The API needs the exact browser origin for CORS. Use only one of the following branches. For a custom domain, set `$adminOrigin` to that HTTPS origin without a trailing slash.

**Existing Amplify site**

```powershell
$appId = 'dREPLACE_EXISTING_APP_ID'
$amplify = aws amplify get-app --app-id $appId --query app --output json | ConvertFrom-Json
$adminOrigin = "https://$branch.$($amplify.defaultDomain)"
```

**New manually deployed site**

```powershell
$amplify = aws amplify create-app --name vyapaar-admin --platform WEB --query app --output json | ConvertFrom-Json
$appId = $amplify.appId
aws amplify create-branch --app-id $appId --branch-name $branch --stage PRODUCTION
$adminOrigin = "https://$branch.$($amplify.defaultDomain)"
```

An Amplify dashboard can be publicly reachable while its API is private. The browser itself needs VPN connectivity and private DNS. See [manual Amplify deployments](https://docs.aws.amazon.com/amplify/hosting/userguide/manual-deploys.html).

## 4. Create the private endpoint and upload volume

For existing infrastructure, populate `$apiSg`, `$targetArn`, `$fsId` and `$accessPointId` with verified values and skip the block. For new infrastructure, inspect the hostname in the private zone first. The example uses `UPSERT` and can replace an existing alias.

Traffic follows three security group rules. The VPN group reaches the load balancer on 443, the load balancer reaches the tasks on 8000 and the task group reaches EFS on 2049. Verify these against the network design before applying them. See [ECS load balancing](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/alb.html), [Route 53 aliases](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-to-elb-load-balancer.html) and [EFS volumes](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/efs-volumes.html).

```powershell
$albSg = aws ec2 create-security-group --group-name vyapaar-alb --description 'Vyapaar private HTTPS' --vpc-id $vpc --query GroupId --output text
$apiSg = aws ec2 create-security-group --group-name vyapaar-api --description 'Vyapaar Fargate API' --vpc-id $vpc --query GroupId --output text
$efsSg = aws ec2 create-security-group --group-name vyapaar-efs --description 'Vyapaar EFS mount targets' --vpc-id $vpc --query GroupId --output text

aws ec2 authorize-security-group-ingress --group-id $albSg --protocol tcp --port 443 --source-group $vpnSg
aws ec2 authorize-security-group-ingress --group-id $apiSg --protocol tcp --port 8000 --source-group $albSg
aws ec2 authorize-security-group-ingress --group-id $efsSg --protocol tcp --port 2049 --source-group $apiSg

$alb = aws elbv2 create-load-balancer --name vyapaar-api --scheme internal --type application --subnets $subnets --security-groups $albSg --query 'LoadBalancers[0]' --output json | ConvertFrom-Json
$targetArn = aws elbv2 create-target-group --name vyapaar-api --vpc-id $vpc --target-type ip --protocol HTTP --port 8000 --health-check-path /health --query 'TargetGroups[0].TargetGroupArn' --output text
aws elbv2 wait load-balancer-available --load-balancer-arns $alb.LoadBalancerArn
aws elbv2 create-listener --load-balancer-arn $alb.LoadBalancerArn --protocol HTTPS --port 443 --certificates "CertificateArn=$certArn" --default-actions "Type=forward,TargetGroupArn=$targetArn"

$dns = Save-VyapaarAwsJson 'vyapaar-dns.json' @{
    Changes = @(@{ Action = 'UPSERT'; ResourceRecordSet = @{
        Name = $apiHost; Type = 'A'; AliasTarget = @{
            DNSName = $alb.DNSName; HostedZoneId = $alb.CanonicalHostedZoneId; EvaluateTargetHealth = $false
        }
    }})
}
aws route53 change-resource-record-sets --hosted-zone-id $privateZone --change-batch $dns

$fsId = aws efs create-file-system --creation-token vyapaar-uploads --encrypted --query FileSystemId --output text
Wait-VyapaarEfsAvailable { aws efs describe-file-systems --file-system-id $fsId --query 'FileSystems[0].LifeCycleState' --output text } 'EFS file system'
foreach ($subnet in $subnets) {
    $mountId = aws efs create-mount-target --file-system-id $fsId --subnet-id $subnet --security-groups $efsSg --query MountTargetId --output text
    Wait-VyapaarEfsAvailable { aws efs describe-mount-targets --mount-target-id $mountId --query 'MountTargets[0].LifeCycleState' --output text } "EFS mount target $mountId"
}
$accessPointId = aws efs create-access-point --file-system-id $fsId --posix-user 'Uid=1000,Gid=1000' --root-directory 'Path=/vyapaar,CreationInfo={OwnerUid=1000,OwnerGid=1000,Permissions=750}' --query AccessPointId --output text
Wait-VyapaarEfsAvailable { aws efs describe-access-points --access-point-id $accessPointId --query 'AccessPoints[0].LifeCycleState' --output text } 'EFS access point'
```

## 5. Prepare roles, image storage and logging

Run the following block once for a new environment. For an existing deployment, set `$execRole` and `$taskRole` to the role ARNs. Verify the execution role can retrieve the exact secret and the task role can mount and write through the intended access point. The deployer needs permission to pass both roles. See [ECS task execution roles](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html).

```powershell
$trust = Save-VyapaarAwsJson 'vyapaar-ecs-trust.json' @{
    Version = '2012-10-17'; Statement = @(@{
        Effect = 'Allow'; Principal = @{ Service = 'ecs-tasks.amazonaws.com' }; Action = 'sts:AssumeRole'
    })
}
$execRole = aws iam create-role --role-name vyapaar-ecs-execution --assume-role-policy-document $trust --query Role.Arn --output text
$taskRole = aws iam create-role --role-name vyapaar-ecs-task --assume-role-policy-document $trust --query Role.Arn --output text

aws iam attach-role-policy --role-name vyapaar-ecs-execution --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy
$secretPolicy = Save-VyapaarAwsJson 'vyapaar-ecs-secret.json' @{
    Version = '2012-10-17'; Statement = @(@{
        Effect = 'Allow'; Action = 'secretsmanager:GetSecretValue'; Resource = $secretArn
    })
}
aws iam put-role-policy --role-name vyapaar-ecs-execution --policy-name ReadVyapaarSecret --policy-document $secretPolicy

$fsArn = "arn:aws:elasticfilesystem:$($region):$($account):file-system/$fsId"
$apArn = "arn:aws:elasticfilesystem:$($region):$($account):access-point/$accessPointId"
$efsPolicy = Save-VyapaarAwsJson 'vyapaar-efs-access.json' @{
    Version = '2012-10-17'; Statement = @(@{
        Effect = 'Allow'; Resource = $fsArn
        Action = @('elasticfilesystem:ClientMount','elasticfilesystem:ClientWrite')
        Condition = @{ StringEquals = @{ 'elasticfilesystem:AccessPointArn' = $apArn } }
    })
}
aws iam put-role-policy --role-name vyapaar-ecs-task --policy-name VyapaarUploadStorage --policy-document $efsPolicy

aws ecr create-repository --repository-name vyapaar-api --image-tag-mutability IMMUTABLE
aws logs create-log-group --log-group-name /ecs/vyapaar-api
aws logs put-retention-policy --log-group-name /ecs/vyapaar-api --retention-in-days 30
```

## 6. Publish an API image

Use a new `$tag` and recompute `$image` for each release. The generated Dockerfile extends [the backend image](../backend/Dockerfile) with the public CA. Confirm that `backend/.env` remains excluded by [the Docker ignore file](../backend/.dockerignore). See [pushing images to ECR](https://docs.aws.amazon.com/AmazonECR/latest/userguide/docker-push-ecr-image.html).

```powershell
aws ecr get-login-password | docker login --username AWS --password-stdin $registry
$baseDockerfile = Get-Content .\backend\Dockerfile -Raw
$dockerfile = @"
$baseDockerfile
COPY supabase-ca.crt /app/certs/supabase-ca.crt
"@
$dockerfile | docker build --platform linux/amd64 -f - -t $image .\backend
docker push $image
```

## 7. Register the task revision

The example runs one Linux x86-64 API container, mounts EFS and reads the database and Gemini settings from the runtime secret. Compare the example with the current task definition before registering it. Preserve environment-specific settings, roles and secrets.

For Gnani, Elasticsearch, R2 or Cashfree, add the relevant [backend settings](../backend/README.md) to the task definition. Put secret values in Secrets Manager and reference their keys through `secrets`. A private API hostname is unreachable to an external webhook sender. Plan a provider-accessible, authenticated callback path before enabling payment webhooks.

```powershell
$task = Save-VyapaarAwsJson 'vyapaar-task.json' @{
    family = 'vyapaar-api'
    requiresCompatibilities = @('FARGATE')
    networkMode = 'awsvpc'
    cpu = '512'
    memory = '1024'
    executionRoleArn = $execRole
    taskRoleArn = $taskRole
    runtimePlatform = @{ cpuArchitecture = 'X86_64'; operatingSystemFamily = 'LINUX' }
    volumes = @(@{
        name = 'uploads'; efsVolumeConfiguration = @{
            fileSystemId = $fsId; transitEncryption = 'ENABLED'
            authorizationConfig = @{ accessPointId = $accessPointId; iam = 'ENABLED' }
        }
    })
    containerDefinitions = @(@{
        name = 'api'; image = $image; essential = $true
        portMappings = @(@{ containerPort = 8000; protocol = 'tcp' })
        mountPoints = @(@{ sourceVolume = 'uploads'; containerPath = '/app/storage'; readOnly = $false })
        environment = @(
            @{ name = 'REQUIRE_POSTGRES'; value = 'true' }
            @{ name = 'API_CORS_ORIGINS'; value = $adminOrigin }
            @{ name = 'DASHBOARD_URL'; value = $adminOrigin }
            @{ name = 'UPLOAD_DIR'; value = '/app/storage' }
        )
        secrets = @(
            @{ name = 'DATABASE_URL'; valueFrom = "$($secretArn):DATABASE_URL::" }
            @{ name = 'GEMINI_API_KEY'; valueFrom = "$($secretArn):GEMINI_API_KEY::" }
        )
        logConfiguration = @{
            logDriver = 'awslogs'
            options = @{ 'awslogs-group' = '/ecs/vyapaar-api'; 'awslogs-region' = $region; 'awslogs-stream-prefix' = 'ecs' }
        }
    })
}
$taskArn = aws ecs register-task-definition --cli-input-json $task --query taskDefinition.taskDefinitionArn --output text
```

## 8. Deploy to ECS

**First service deployment** — If the cluster already exists, skip the cluster creation line. Confirm that the target group belongs to the intended load balancer.

```powershell
aws ecs create-cluster --cluster-name vyapaar
$service = Save-VyapaarAwsJson 'vyapaar-service.json' @{
    cluster = 'vyapaar'; serviceName = 'vyapaar-api'; taskDefinition = $taskArn
    desiredCount = 1; launchType = 'FARGATE'; platformVersion = 'LATEST'; healthCheckGracePeriodSeconds = 60
    deploymentConfiguration = @{ deploymentCircuitBreaker = @{ enable = $true; rollback = $true } }
    networkConfiguration = @{ awsvpcConfiguration = @{
        subnets = $subnets; securityGroups = @($apiSg); assignPublicIp = 'DISABLED'
    }}
    loadBalancers = @(@{ targetGroupArn = $targetArn; containerName = 'api'; containerPort = 8000 })
}
aws ecs create-service --cli-input-json $service
```

**Existing service** — Record the previous revision before updating.

```powershell
$previousTaskArn = aws ecs describe-services --cluster vyapaar --services vyapaar-api --query 'services[0].taskDefinition' --output text
```

```powershell
aws ecs update-service --cluster vyapaar --service vyapaar-api --task-definition $taskArn
```

## 9. Verify the release from the VPN

Wait for a stable service and compare the active task ARN with the requested revision. A stable service can have reverted to an earlier version.

```powershell
aws ecs wait services-stable --cluster vyapaar --services vyapaar-api
$activeTask = aws ecs describe-services --cluster vyapaar --services vyapaar-api --query 'services[0].taskDefinition' --output text
if ($activeTask -ne $taskArn) { throw 'The requested task revision is not active. Check ECS service events and CloudWatch logs.' }

curl.exe --fail-with-body "$apiUrl/health"
curl.exe -i --fail-with-body -X OPTIONS "$apiUrl/api/v1/auth/login" -H "Origin: $adminOrigin" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: content-type,authorization"
```

Expect a connected database and an `access-control-allow-origin` response header matching `$adminOrigin`. Run [the API route checks](RENDER_DEPLOYMENT.md#verify-the-deployed-revision) against the private origin. If startup fails, inspect the service events and logs.

```powershell
aws ecs describe-services --cluster vyapaar --services vyapaar-api --query 'services[0].events[0:5].message'
aws logs tail /ecs/vyapaar-api --since 15m
```

| Symptom | Check |
| --- | --- |
| Unhealthy targets | Container port, security group rules, `/health`, secret access and EFS mounts |
| PostgreSQL connection failure | Outbound access to port 5432, network allowlist, pooler hostname and CA file inside the image |
| Browser loads only the dashboard | VPN route, private DNS, trusted certificate, browser network permissions and API CORS |
| Existing photos missing | EFS access point, mount path and migration of earlier files or R2 references |

For an unsuccessful release, check the active revision first. If rollback is needed and the earlier version is compatible with the current schema, repeat the service update with the recorded previous task ARN. Recheck health, receipts, inventory and pending payments before resuming normal traffic.

## 10. Connect the dashboard and Android clients

Prefer [the dashboard workflow](FRONTEND_CI.md) when its repository variables point to this environment. To publish manually, use the block below. The ZIP contains the contents of `admin/out` at its root. See [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports).

```powershell
Push-Location .\admin
try {
    $env:AMPLIFY_STATIC_EXPORT = '1'
    $env:NEXT_PUBLIC_API_URL = $apiUrl
    npm.cmd ci
    npm.cmd run build
    $zip = Join-Path ([IO.Path]::GetTempPath()) "vyapaar-admin-$tag.zip"
    Compress-Archive -Path '.\out\*' -DestinationPath $zip -Force
} finally {
    Remove-Item Env:AMPLIFY_STATIC_EXPORT, Env:NEXT_PUBLIC_API_URL -ErrorAction SilentlyContinue
    Pop-Location
}

$deployment = aws amplify create-deployment --app-id $appId --branch-name $branch --output json | ConvertFrom-Json
curl.exe --fail-with-body --upload-file $zip $deployment.zipUploadUrl
aws amplify start-deployment --app-id $appId --branch-name $branch --job-id $deployment.jobId
aws amplify get-job --app-id $appId --branch-name $branch --job-id $deployment.jobId --query 'job.summary.status' --output text
```

Wait for the Amplify job to reach `SUCCEED`. Open the console on the VPN, sign in and check that the platform admin sees the directory and a shopkeeper sees only assigned shops.

Use the same private HTTPS origin in [mobile/backend.ts](../mobile/backend.ts). Verify VPN access on the phone itself. Follow [Android connection and release instructions](../mobile/README.md#connect-a-phone-to-the-api) and the [first pickup test](TESTING.md#first-pickup-acceptance-test).

[Project home](../README.md) · [Architecture](ARCHITECTURE.md)
