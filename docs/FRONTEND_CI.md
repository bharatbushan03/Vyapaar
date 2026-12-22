# Dashboard CI and Amplify deployment

The workflow in `.github/workflows/deploy.yml` builds the static dashboard on
pull requests and pushes to `master`. A successful push to `master` publishes
the build to the existing manually deployed Amplify branch. It can also be
started using Actions → Frontend CI and deployment → Run workflow on master.
Changing repository variables alone does not trigger a run.

In GitHub open Settings → Secrets and variables → Actions → Variables and add:

| Variable | Value |
| --- | --- |
| NEXT_PUBLIC_API_URL | HTTPS origin of the deployed Render backend, without /api/v1 |
| AWS_REGION | ap-southeast-2 |
| AMPLIFY_APP_ID | d215e6lauoo35n |
| AMPLIFY_BRANCH | main |
| DASHBOARD_URL | https://main.d215e6lauoo35n.amplifyapp.com |
| AWS_ROLE_ARN | ARN of the AWS IAM role trusted by this repository's master branch |

The API URL is included in the public JavaScript bundle. Never put passwords,
database URLs, Cashfree secrets, or other private credentials in this variable.
Put backend secrets in Render's environment settings. Set the Render backend
`API_CORS_ORIGINS` to the exact dashboard origin.

The deploy job uses GitHub OIDC and short-lived AWS credentials. The IAM role
must trust GitHub's OIDC provider for this repository and master branch, and
allow `amplify:CreateDeployment`, `amplify:StartDeployment` and
`amplify:GetJob` on the app's branch and deployment/job resources. Restrict
the trust policy to the repository and branch. The existing
`vyapaar-github-deploy` role was created for both ECS and Amplify. Review its
trust and permissions and remove obsolete backend permissions if appropriate.
The older `.github/setup-aws-deploy.ps1` script grants backend deployment
permissions and should not be used for this frontend-only setup unchanged.

The workflow and settings must be committed and pushed before GitHub can run
them. It uploads the static export as a workflow artifact and only deploys on
master. Its verification checks the website and static asset responses.
Pull requests from forks cannot normally read repository variables, so those
builds require an explicit trusted configuration.
