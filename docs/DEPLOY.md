# Deploying Speak Telugu

How code gets from GitHub to Firebase.

```
pull request ──► CI (content check, unit + API tests, build, rules tests)
push to main ──► CI ──passes──► Deploy to STAGING (automatic)
Actions > Deploy > Run workflow (environment: production) ──► Deploy to PRODUCTION (manual, main only)
```

- `.github/workflows/ci.yml` runs on every pull request and every push to `main`.
- `.github/workflows/deploy.yml` deploys hosting (the web app), functions (the API and `setupFamily`) and Firestore
  rules/indexes with `firebase deploy`. It runs the unit and API tests again first, then smoke-tests the live site
  (`/api/v1/health`, `/api/v1/content`, and that `/version.json` carries the commit that was just deployed).
- GitHub signs in to Google Cloud with **Workload Identity Federation**: no service-account key is stored anywhere.
  Only this repository can use the login.
- Staging and production are **separate Firebase projects**, so customers' data is never touched by testing.
- `.github/dependabot.yml` opens weekly pull requests for dependency updates; CI checks each one.

Until an environment's variables are set, the automatic deploy is skipped with a notice (it doesn't fail).

## One-time setup (about 30 minutes, once per environment)

Do everything below twice: once for staging, once for production.

**1. Create the Firebase project** at console.firebase.google.com (for example `speak-telugu-staging` and
`speak-telugu-prod`) and switch it to the Blaze plan. Then add a budget alert (Billing > Budgets & alerts).

**2. Prepare the project.** In Google Cloud Shell (the `>_` icon at console.cloud.google.com), signed in as the project owner:

```bash
git clone https://github.com/harishnachiraju/speak-telugu && cd speak-telugu/infra/gcp
bash setup-project.sh <project-id>          # APIs, Firestore database, roles for the API's account
bash setup-github-deploy.sh <project-id>    # lets GitHub deploy; prints 4 values for step 4
```

(If the repo is private, use the Cloud Shell editor to upload the two scripts, or `gh auth login` first.)
Both scripts are safe to re-run. The default region is `australia-southeast1`; if you choose another, change
`REGION` in `functions/src/config.js` and `VITE_FUNCTIONS_REGION` too.

**3. Firebase console steps** (there is no command for these):
1. Authentication > Get started > Sign-in method > **Google** > Enable.
2. Project settings > Your apps > **Add app > Web** (any name). Hosting serves this app's config to the site.
3. If you will use a custom domain: Hosting > Add custom domain, then Authentication > Settings > Authorized domains.

**4. GitHub environments.** In the repo: Settings > Environments > New environment, named exactly `staging`
and `production`. In each, add these **environment variables** (the script prints the values):

| Variable | Value |
| --- | --- |
| `FIREBASE_PROJECT` | the project id |
| `SITE_URL` | `https://<project-id>.web.app` (or the custom domain) |
| `GCP_WIF_PROVIDER` | printed by `setup-github-deploy.sh` |
| `GCP_DEPLOY_SA` | printed by `setup-github-deploy.sh` |
| `ALLOWED_ORIGINS` | optional: extra browser origins allowed to call the API, comma-separated |

On `production`, tick **Required reviewers** and add yourself, so a production deploy waits for your approval.

**5. Protect `main`** (Settings > Branches > Add rule for `main`): require a pull request and the **CI / check**
status to pass before merging. Then nothing reaches staging without passing CI.

## Deploying

- **Staging:** merge to `main`. It deploys by itself once CI passes (watch Actions > Deploy).
- **Production:** Actions > Deploy > Run workflow > environment `production` (target `all`, or just `hosting`,
  `functions` or `firestore`). Approve it if you set reviewers.
- **Rolling back:** re-run the workflow after reverting the commit on `main`, or in the Firebase console use
  Hosting > Release history > Rollback for the website.

## What isn't automated yet

- The Android app (Google Play): added with the Android build (Capacitor).
- Pull-request preview sites: Firebase preview channels use new domains that Authentication doesn't
  authorize automatically, so sign-in wouldn't work on them. Staging serves that purpose for now.
