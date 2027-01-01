#!/usr/bin/env bash
# One-time setup so GitHub Actions can deploy to a Firebase project without a stored key
# (Workload Identity Federation). Run it in Google Cloud Shell, signed in as the project owner,
# once per project (staging and production):
#
#   bash setup-github-deploy.sh <project-id> [github-repo]
#
# Safe to re-run: steps that already exist are skipped.
set -euo pipefail

PROJECT_ID="${1:?usage: bash setup-github-deploy.sh <project-id> [github-repo]}"
REPO="${2:-harishnachiraju/speak-telugu}"   # only this repo can use the login
POOL="github-actions-pool"
PROVIDER="github-actions-oidc"
SA_NAME="github-deployer"

gcloud config set project "$PROJECT_ID" >/dev/null
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
DEPLOY_SA="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"   # what 2nd-gen functions run as
APPSPOT_SA="${PROJECT_ID}@appspot.gserviceaccount.com"                 # firebase-tools also checks "act as" on this one

echo "== Enabling APIs"
# Enabled here, by the owner, because the deploy account may not enable APIs.
# firebase-tools checks each of these before a Hosting / 2nd-gen Functions deploy.
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com \
  cloudfunctions.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  run.googleapis.com firebasehosting.googleapis.com cloudresourcemanager.googleapis.com \
  serviceusage.googleapis.com cloudbilling.googleapis.com eventarc.googleapis.com \
  pubsub.googleapis.com storage.googleapis.com firebaseextensions.googleapis.com

echo "== Workload identity pool and GitHub provider"
gcloud iam workload-identity-pools describe "$POOL" --location=global >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers describe "$PROVIDER" --location=global --workload-identity-pool="$POOL" >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
    --location=global --workload-identity-pool="$POOL" \
    --display-name="GitHub" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository=='${REPO}'"

echo "== Deploy service account"
gcloud iam service-accounts describe "$DEPLOY_SA" >/dev/null 2>&1 || \
  gcloud iam service-accounts create "$SA_NAME" --display-name="GitHub Actions deployer"

gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" --quiet \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${REPO}" >/dev/null

# cloudfunctions.admin (not .developer): firebase deploy sets the IAM policy that makes HTTPS functions public.
echo "== Roles for deploying Hosting, 2nd-gen Functions and Firestore rules/indexes"
for ROLE in \
  roles/firebasehosting.admin \
  roles/firebase.viewer \
  roles/cloudfunctions.admin \
  roles/run.admin \
  roles/cloudbuild.builds.editor \
  roles/artifactregistry.writer \
  roles/serviceusage.serviceUsageConsumer \
  roles/serviceusage.serviceUsageViewer \
  roles/serviceusage.apiKeysViewer \
  roles/firebaserules.admin \
  roles/datastore.indexAdmin; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --quiet --condition=None \
    --member="serviceAccount:${DEPLOY_SA}" --role="$ROLE" >/dev/null
  echo "   granted $ROLE"
done

# The deployer must be allowed to "act as" the accounts functions run as.
for SA in "$RUNTIME_SA" "$APPSPOT_SA"; do
  if gcloud iam service-accounts describe "$SA" >/dev/null 2>&1; then
    gcloud iam service-accounts add-iam-policy-binding "$SA" --quiet \
      --member="serviceAccount:${DEPLOY_SA}" --role="roles/iam.serviceAccountUser" >/dev/null
    echo "   granted roles/iam.serviceAccountUser on $SA"
  else
    echo "   skipped $SA (does not exist in this project)"
  fi
done

cat <<OUT

Done. In GitHub: ${REPO} > Settings > Environments > (the environment for this project) > Environment variables,
add:

  FIREBASE_PROJECT = ${PROJECT_ID}
  SITE_URL         = https://${PROJECT_ID}.web.app
  GCP_WIF_PROVIDER = projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}/providers/${PROVIDER}
  GCP_DEPLOY_SA    = ${DEPLOY_SA}

New permissions can take a few minutes to apply before the first run works.
OUT
