#!/usr/bin/env bash
# One-time setup of a Firebase/Google Cloud project for Speak Telugu.
# Run it in Google Cloud Shell (console.cloud.google.com > the >_ icon), signed in as the project owner,
# once per project (staging and production):
#
#   bash setup-project.sh <project-id> [region]
#
# Safe to re-run. Then, in the Firebase console, once per project (no command exists for these):
#   1. Authentication > Get started > Sign-in method > Google > Enable
#   2. Project settings > Your apps > Add app > Web (any name); this lets Hosting serve the web config
#   3. Authentication > Settings > Authorized domains: add your custom domain, if you use one
#   4. Billing > Budgets & alerts: set a monthly budget with email alerts
set -euo pipefail

PROJECT_ID="${1:?usage: bash setup-project.sh <project-id> [region]}"
REGION="${2:-australia-southeast1}"   # must match REGION in functions/src/config.js

gcloud config set project "$PROJECT_ID" >/dev/null
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"   # what 2nd-gen functions run as

echo "== APIs"
gcloud services enable firestore.googleapis.com identitytoolkit.googleapis.com securetoken.googleapis.com \
  cloudfunctions.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com run.googleapis.com \
  firebasehosting.googleapis.com firebaserules.googleapis.com

echo "== Firestore database ($REGION, native mode)"
if gcloud firestore databases describe --database="(default)" >/dev/null 2>&1; then
  echo "   already exists"
else
  gcloud firestore databases create --database="(default)" --location="$REGION" --type=firestore-native
fi

# The API (running as the functions' account) reads and writes Firestore and sets sign-in claims.
# Granted explicitly because newer projects don't give that account the broad Editor role.
echo "== Roles for the functions' own account"
for ROLE in roles/datastore.user roles/firebaseauth.admin; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --quiet --condition=None \
    --member="serviceAccount:${RUNTIME_SA}" --role="$ROLE" >/dev/null
  echo "   granted $ROLE to $RUNTIME_SA"
done

echo
echo "Done. Next: bash setup-github-deploy.sh $PROJECT_ID, then the console steps listed at the top of this script."
