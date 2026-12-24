# Publish the management console to Amplify

The [Frontend CI and deployment workflow](../.github/workflows/deploy.yml) builds the Next.js dashboard and sends its static export to an existing manual Amplify Hosting branch. The API and Android app have separate release procedures.

## When the workflow runs

| Event | Build dashboard | Publish to Amplify |
| --- | --- | --- |
| Pull request changing a watched path | Yes | No |
| Push to `master` changing a watched path | Yes | After a successful build |
| Manual run on `master` | Yes | After a successful build |
| Manual run on another branch | Yes | No |

The watched paths are `admin/**`, `.github/workflows/deploy.yml` and `.github/deploy-amplify.py`. Changes to repository variables alone do not trigger a run. To publish a new API origin, use **Actions → Frontend CI and deployment → Run workflow** and select `master`.

## Repository variables

In GitHub, open **Settings → Secrets and variables → Actions → Variables**. Verify the destination in the target AWS account. The values below describe the project’s documented dashboard target. A fork should use its own resources.

| Variable | Expected value |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Public HTTPS API origin without a path, for example `https://vyapaar-api-8b98.onrender.com`. |
| `AWS_REGION` | `ap-southeast-2` for the documented Amplify target. |
| `AMPLIFY_APP_ID` | `d215e6lauoo35n` for the documented application. |
| `AMPLIFY_BRANCH` | `main` on Amplify. GitHub deployment runs from `master`. |
| `DASHBOARD_URL` | `https://main.d215e6lauoo35n.amplifyapp.com` or the intended custom HTTPS origin. |
| `AWS_ROLE_ARN` | ARN of the branch-scoped dashboard deployment role. |

The build embeds `NEXT_PUBLIC_API_URL` in public JavaScript. Backend secrets belong in the API host’s environment. Add the exact dashboard origin to `API_CORS_ORIGINS` on the API.

## AWS access

The deploy job requests an OpenID Connect token and assumes an AWS role. Restrict trust to this repository and `refs/heads/master`. Limit the deployment role to `amplify:CreateDeployment`, `amplify:StartDeployment` and `amplify:GetJob` on the intended resources. See [GitHub’s AWS OIDC guide](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws).

The documented frontend role is `vyapaar-frontend-github-deploy`. Verify its actual trust and permissions before use. The [older setup script](../.github/setup-aws-deploy.ps1) targets a specific account and includes backend permissions. It is unsuitable as a default for this dashboard workflow.

## What the jobs verify

1. **Build** uses Node.js 22, runs `npm ci` and `npm run build` in `admin` with `AMPLIFY_STATIC_EXPORT=1`, and checks `admin/out/index.html`. It retains the `dashboard-build` artifact for seven days.
2. **Deploy** downloads that artifact and calls [deploy-amplify.py](../.github/deploy-amplify.py). The script maps export files to upload URLs, uploads each file with a content type, starts a deployment and polls its status for up to ten minutes.
3. **Live asset check** reads the dashboard HTML and validates referenced JavaScript and CSS responses. This verifies asset delivery. Check authentication and catalog access separately in the browser.

## Diagnose a release

| Failure | Check |
| --- | --- |
| URL validation | Use an HTTPS origin. Remove `/api/v1`, other paths, query strings and placeholders. Ensure the variable is available to the run. |
| No deploy job | Confirm the event and branch in the table above. A pull request only builds. |
| Role assumption denied | Check the configured role ARN, GitHub OIDC provider, repository identity, branch and audience. |
| Missing or stale assets | Compare the deployment job and artifact with the intended commit. Check the branch and dashboard domain. |
| Dashboard loads but login fails | Inspect the browser request URL and CORS response. See [sign-in diagnostics](TROUBLESHOOTING.md#sign-in-and-access). |

For a rollback, identify the last compatible dashboard revision and API URL. Restore them through the normal review and release process, then check sign-in, shop assignments, inventory and order history.

[Project home](../README.md) · [Console guide](../admin/README.md) · [Render API](RENDER_DEPLOYMENT.md)
