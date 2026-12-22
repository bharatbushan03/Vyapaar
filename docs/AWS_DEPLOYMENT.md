# Deploy Vyapaar with ECS Fargate, Amplify Hosting, and Supabase

The FastAPI API runs on ECS Fargate behind an internal HTTPS load balancer. Amplify Hosting serves the static Next.js management console. The browser calls the API directly over the VPN. Fargate connects to your existing Supabase PostgreSQL database through the IPv4 **Session pooler on port 5432**. Your shops, demo records, and account password hashes stay in that project. [Supabase database connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres) · [ECS Application Load Balancer guide](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/alb.html)

## 1. Set the deployment inputs

Run in **PowerShell 7.4+** in the project root. Use AWS CLI v2, Docker Desktop with Linux containers, Node.js and npm, and Python with `python-dotenv`. Run the blocks in the same terminal. The first-time infrastructure commands create billable AWS resources.

Have a VPC with two private subnets in separate Availability Zones, outbound NAT from those subnets, a working AWS Client VPN (or equivalent trusted private access), an associated Route 53 **private** hosted zone, and an issued ACM certificate for the API hostname. The VPN must be authorized to reach both private subnets and resolve the private zone. If Supabase network restrictions are enabled, allow the AWS NAT public IPs. Set the AWS region to the region of your VPC and certificate. [AWS Client VPN access to a VPC](https://docs.aws.amazon.com/vpn/latest/clientvpn-admin/scenario-vpc.html) · [Supabase network restrictions](https://supabase.com/docs/guides/platform/network-restrictions)

```powershell
Set-Location C:\Users\dell\Desktop\vyapaar
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$env:AWS_PAGER = ''
$region = 'ap-south-1'
$env:AWS_REGION = $env:AWS_DEFAULT_REGION = $region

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

function Save-AwsJson($name, $value) {
    $path = Join-Path ([IO.Path]::GetTempPath()) $name
    $value | ConvertTo-Json -Depth 20 | Set-Content $path -Encoding utf8NoBOM
    "file://$path"
}

function Wait-EfsAvailable([scriptblock]$readStatus, [string]$resource) {
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        $status = & $readStatus
        if ($status -eq 'available') { return }
        if ($status -in @('error', 'deleted', 'deleting')) { throw "$resource entered state $status" }
        Start-Sleep -Seconds 5
    }
    throw "$resource did not become available"
}
```

## 2. Store the Supabase connection and get its CA certificate

Your `backend/.env` holds the Supabase Session pooler URL and Gemini key. Download the **server root certificate** for the same Supabase project from the dashboard, then copy it into the API build context. The code below imports your current credentials without printing them, sets `sslmode=verify-full` for ECS, leaves `backend/.env` intact, and deletes its temporary secret file. [Supabase verified TLS setup](https://supabase.com/docs/guides/database/psql) · [ECS Secrets Manager injection](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html)

```powershell
$caDownload = "$env:USERPROFILE\Downloads\prod-ca-2021.crt"  # Adjust to the file you downloaded
Copy-Item -LiteralPath $caDownload -Destination '.\backend\supabase-ca.crt'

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
    "DATABASE_URL": url._replace(query=urlencode(query)).geturl(),
    "GEMINI_API_KEY": values.get("GEMINI_API_KEY") or "",
}), encoding="utf-8")
'@ | python - $tmp
    $secretArn = aws secretsmanager create-secret --name vyapaar/runtime --secret-string "file://$tmp" --query ARN --output text
} finally {
    Remove-Item -LiteralPath $tmp -Force
}
```

If `vyapaar/runtime` already exists with those keys and current values, skip secret creation and get its ARN. After a deliberate credential change, use `put-secret-value` with the new secret JSON and redeploy the ECS service to load it. [ECS secret rotation behavior](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html)

```powershell
$secretArn = aws secretsmanager describe-secret --secret-id vyapaar/runtime --query ARN --output text
```

## 3. Create the Amplify site and capture the origin

The API needs the exact browser origin for CORS. If you already created a manual Amplify Hosting site and branch, use the reuse block in place of app and branch creation. [Amplify manual deployments](https://docs.aws.amazon.com/amplify/hosting/userguide/manual-deploys.html)

```powershell
$amplify = aws amplify create-app --name vyapaar-admin --platform WEB --query app --output json | ConvertFrom-Json
$appId = $amplify.appId
aws amplify create-branch --app-id $appId --branch-name $branch --stage PRODUCTION
$adminOrigin = "https://$branch.$($amplify.defaultDomain)"
```

For an existing site, set `$branch` to the deployed branch and run:

```powershell
$appId = 'dREPLACE_EXISTING_APP_ID'
$amplify = aws amplify get-app --app-id $appId --query app --output json | ConvertFrom-Json
$adminOrigin = "https://$branch.$($amplify.defaultDomain)"
```

If the site uses a custom dashboard domain, set `$adminOrigin` to that HTTPS origin, without a trailing slash.

## 4. Create the internal HTTPS endpoint and persistent upload storage

For a first deployment, create the security groups, ALB, IP target group, listener, Route 53 alias, and encrypted EFS upload directory. If you already built this infrastructure, reuse it and set `$apiSg`, `$targetArn`, `$fsId`, and `$accessPointId` to your existing values. ECS needs only the API load balancer and target group for this setup. [ECS load balancing](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/alb.html) · [Route 53 alias to a load balancer](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-to-elb-load-balancer.html) · [ECS EFS volumes](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/efs-volumes.html)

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

$dns = Save-AwsJson 'vyapaar-dns.json' @{
    Changes = @(@{ Action = 'UPSERT'; ResourceRecordSet = @{
        Name = $apiHost; Type = 'A'; AliasTarget = @{
            DNSName = $alb.DNSName; HostedZoneId = $alb.CanonicalHostedZoneId; EvaluateTargetHealth = $false
        }
    }})
}
aws route53 change-resource-record-sets --hosted-zone-id $privateZone --change-batch $dns

$fsId = aws efs create-file-system --creation-token vyapaar-uploads --encrypted --query FileSystemId --output text
Wait-EfsAvailable { aws efs describe-file-systems --file-system-id $fsId --query 'FileSystems[0].LifeCycleState' --output text } 'EFS file system'
foreach ($subnet in $subnets) {
    $mountId = aws efs create-mount-target --file-system-id $fsId --subnet-id $subnet --security-groups $efsSg --query MountTargetId --output text
    Wait-EfsAvailable { aws efs describe-mount-targets --mount-target-id $mountId --query 'MountTargets[0].LifeCycleState' --output text } "EFS mount target $mountId"
}
$accessPointId = aws efs create-access-point --file-system-id $fsId --posix-user 'Uid=1000,Gid=1000' --root-directory 'Path=/vyapaar,CreationInfo={OwnerUid=1000,OwnerGid=1000,Permissions=750}' --query AccessPointId --output text
Wait-EfsAvailable { aws efs describe-access-points --access-point-id $accessPointId --query 'AccessPoints[0].LifeCycleState' --output text } 'EFS access point'
```

## 5. Create the ECS roles and push the API image

Create the IAM roles once. If reusing roles, set `$execRole` and `$taskRole` to their ARNs and verify the secret and EFS access-point permissions below. The deployer needs permission to pass both roles. The ECR repository and log group are also created once. [ECS execution role](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html) · [ECR image pushes](https://docs.aws.amazon.com/AmazonECR/latest/userguide/docker-push-ecr-image.html)

```powershell
$trust = Save-AwsJson 'vyapaar-ecs-trust.json' @{
    Version = '2012-10-17'; Statement = @(@{
        Effect = 'Allow'; Principal = @{ Service = 'ecs-tasks.amazonaws.com' }; Action = 'sts:AssumeRole'
    })
}
$execRole = aws iam create-role --role-name vyapaar-ecs-execution --assume-role-policy-document $trust --query Role.Arn --output text
$taskRole = aws iam create-role --role-name vyapaar-ecs-task --assume-role-policy-document $trust --query Role.Arn --output text

aws iam attach-role-policy --role-name vyapaar-ecs-execution --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy
$secretPolicy = Save-AwsJson 'vyapaar-ecs-secret.json' @{
    Version = '2012-10-17'; Statement = @(@{
        Effect = 'Allow'; Action = 'secretsmanager:GetSecretValue'; Resource = $secretArn
    })
}
aws iam put-role-policy --role-name vyapaar-ecs-execution --policy-name ReadVyapaarSecret --policy-document $secretPolicy

$fsArn = "arn:aws:elasticfilesystem:$($region):$($account):file-system/$fsId"
$apArn = "arn:aws:elasticfilesystem:$($region):$($account):access-point/$accessPointId"
$efsPolicy = Save-AwsJson 'vyapaar-efs-access.json' @{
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

Run the image build for every backend release. This adds the downloaded public CA certificate to the image without copying Supabase credentials.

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

## 6. Register and deploy the Fargate task

The task uses the existing Supabase database and refuses to start if the PostgreSQL URL is missing. The browser build receives only the API address. The `DATABASE_URL` and `GEMINI_API_KEY` values are injected into the backend task from Secrets Manager. The task mounts EFS for new uploads. Previously uploaded files on your local disk need a separate copy if you want them available from AWS. [ECS secrets with JSON keys](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html)

```powershell
$task = Save-AwsJson 'vyapaar-task.json' @{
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

First deployment:

```powershell
aws ecs create-cluster --cluster-name vyapaar
$service = Save-AwsJson 'vyapaar-service.json' @{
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

Existing service:

```powershell
aws ecs update-service --cluster vyapaar --service vyapaar-api --task-definition $taskArn
```

Connect to the VPN, then verify the active task revision, database health, and dashboard CORS:

```powershell
aws ecs wait services-stable --cluster vyapaar --services vyapaar-api
$activeTask = aws ecs describe-services --cluster vyapaar --services vyapaar-api --query 'services[0].taskDefinition' --output text
if ($activeTask -ne $taskArn) { throw 'The requested task revision is not active. Check ECS service events and CloudWatch logs.' }

curl.exe --fail-with-body "$apiUrl/health"
curl.exe -i --fail-with-body -X OPTIONS "$apiUrl/api/v1/auth/login" -H "Origin: $adminOrigin" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: content-type,authorization"
```

Expect HTTP 200, `"database":"connected"` on health, and an `access-control-allow-origin` header with your exact dashboard origin on the preflight. If ECS cannot connect to Supabase, check outbound TCP `5432` via NAT, any Supabase network allowlist, and the CA certificate in the image.

```powershell
aws ecs describe-services --cluster vyapaar --services vyapaar-api --query 'services[0].events[0:5].message'
aws logs tail /ecs/vyapaar-api --since 15m
```

## 7. Build and upload the management console

The project already supports `AMPLIFY_STATIC_EXPORT=1`. The archive contains the contents of `admin/out` at its root. Keep the backend origin set to the HTTPS API hostname before building. [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports) · [Amplify manual upload](https://docs.aws.amazon.com/amplify/hosting/userguide/manual-deploys.html)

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

After the Amplify job reports `SUCCEED`, open `$adminOrigin` from the VPN and sign in with your existing platform admin and shopkeeper accounts. Verify the platform overview has your existing shops, sales, and pickup queue, and that the shopkeeper sees only **Vyapaar Demo Market**. If Chromium prompts for local network access, allow the dashboard origin to reach the private API. [Amplify CLI deployment](https://docs.aws.amazon.com/cli/latest/reference/amplify/start-deployment.html) · [Chrome Local Network Access](https://developer.chrome.com/blog/local-network-access)

For later releases, push a new image tag, register a new task revision, update the existing ECS service, and rebuild and upload the Amplify ZIP. For the private pilot, mobile testers need VPN access and `EXPO_PUBLIC_API_URL` set to the same HTTPS API origin before building the mobile app.
