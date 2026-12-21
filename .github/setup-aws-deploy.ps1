$ErrorActionPreference = 'Stop'
$env:AWS_PAGER = ''

function Invoke-DeployAws {
    & aws @args
    if ($LASTEXITCODE -ne 0) { throw "AWS CLI failed with exit code $LASTEXITCODE." }
}

$account = '604006981821'
$region = 'ap-southeast-2'
$roleName = 'vyapaar-github-deploy'
$oidcHost = 'token.actions.githubusercontent.com'
$audience = 'sts.amazonaws.com'

$caller = Invoke-DeployAws sts get-caller-identity --query Account --output text
if ($caller -ne $account) { throw "Sign in to AWS account $account first." }

$providerArn = "arn:aws:iam::${account}:oidc-provider/$oidcHost"
$providerJson = Invoke-DeployAws iam list-open-id-connect-providers --query 'OpenIDConnectProviderList[].Arn' --output json
if (($providerJson | ConvertFrom-Json) -notcontains $providerArn) {
    Invoke-DeployAws iam create-open-id-connect-provider --url "https://$oidcHost" --client-id-list $audience | Out-Null
} else {
    $clientIds = Invoke-DeployAws iam get-open-id-connect-provider --open-id-connect-provider-arn $providerArn --query ClientIDList --output json
    if (($clientIds | ConvertFrom-Json) -notcontains $audience) {
        Invoke-DeployAws iam add-client-id-to-open-id-connect-provider --open-id-connect-provider-arn $providerArn --client-id $audience
    }
}

$trust = @{
    Version = '2012-10-17'
    Statement = @(@{
        Effect = 'Allow'
        Principal = @{ Federated = $providerArn }
        Action = 'sts:AssumeRoleWithWebIdentity'
        Condition = @{
            StringEquals = @{
                "${oidcHost}:aud" = $audience
                "${oidcHost}:sub" = 'repo:bharatbushan03@183580987/Vyapaar@1503392818:ref:refs/heads/master'
            }
        }
    })
}

$ecsService = "arn:aws:ecs:${region}:${account}:service/vyapaar/vyapaar-api"
$taskDefinitions = "arn:aws:ecs:${region}:${account}:task-definition/vyapaar-api:*"
$ecrRepository = "arn:aws:ecr:${region}:${account}:repository/vyapaar-api"
$amplifyBranch = "arn:aws:amplify:${region}:${account}:apps/d215e6lauoo35n/branches/main"
$permissions = @{
    Version = '2012-10-17'
    Statement = @(
        @{ Effect = 'Allow'; Action = @('ecr:GetAuthorizationToken', 'ecs:DescribeTaskDefinition'); Resource = '*' }
        @{
            Effect = 'Allow'
            Action = @(
                'ecr:BatchCheckLayerAvailability', 'ecr:InitiateLayerUpload',
                'ecr:UploadLayerPart', 'ecr:CompleteLayerUpload', 'ecr:PutImage', 'ecr:BatchGetImage',
                'ecr:DescribeImages'
            )
            Resource = $ecrRepository
        }
        @{ Effect = 'Allow'; Action = 'ecs:RegisterTaskDefinition'; Resource = $taskDefinitions }
        @{ Effect = 'Allow'; Action = @('ecs:UpdateService', 'ecs:DescribeServices'); Resource = $ecsService }
        @{
            Effect = 'Allow'
            Action = 'iam:PassRole'
            Resource = @(
                "arn:aws:iam::${account}:role/vyapaar-ecs-execution"
                "arn:aws:iam::${account}:role/vyapaar-ecs-task"
            )
            Condition = @{ StringEquals = @{ 'iam:PassedToService' = 'ecs-tasks.amazonaws.com' } }
        }
        @{
            Effect = 'Allow'
            Action = @('amplify:CreateDeployment', 'amplify:StartDeployment')
            Resource = @($amplifyBranch, "$amplifyBranch/deployments/*", "$amplifyBranch/jobs/*")
        }
        @{ Effect = 'Allow'; Action = 'amplify:GetJob'; Resource = "$amplifyBranch/jobs/*" }
    )
}

$trustFile = (New-TemporaryFile).FullName
$policyFile = (New-TemporaryFile).FullName
try {
    $utf8 = [Text.UTF8Encoding]::new($false)
    [IO.File]::WriteAllText($trustFile, ($trust | ConvertTo-Json -Depth 12), $utf8)
    [IO.File]::WriteAllText($policyFile, ($permissions | ConvertTo-Json -Depth 12), $utf8)
    $existingRole = Invoke-DeployAws iam list-roles --query "Roles[?RoleName=='$roleName'].RoleName | [0]" --output text
    if ($existingRole -eq $roleName) {
        Invoke-DeployAws iam update-assume-role-policy --role-name $roleName --policy-document "file://$trustFile"
    } else {
        Invoke-DeployAws iam create-role --role-name $roleName --assume-role-policy-document "file://$trustFile" | Out-Null
    }
    Invoke-DeployAws iam put-role-policy --role-name $roleName --policy-name 'DeployVyapaar' --policy-document "file://$policyFile"
    Invoke-DeployAws iam get-role --role-name $roleName --query Role.Arn --output text
} finally {
    Remove-Item -LiteralPath $trustFile, $policyFile -Force
}
