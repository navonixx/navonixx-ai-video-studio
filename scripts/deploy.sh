#!/usr/bin/env bash
# Puts the Video Studio on Google Cloud. Safe to run again: it creates only what is missing, then deploys.
#   PROJECT_ID=my-project DOMAIN=video.example.com bash scripts/deploy.sh
set -euo pipefail
: "${PROJECT_ID:?Set PROJECT_ID}"
: "${DOMAIN:?Set DOMAIN}"
REGION="${REGION:-asia-southeast1}"
NAME=video-studio
JOB=video-render
DB=video-studio
BUCKET="${BUCKET:-$PROJECT_ID-video-studio}"
WEB="$NAME-web@$PROJECT_ID.iam.gserviceaccount.com"
WORKER="$NAME-worker@$PROJECT_ID.iam.gserviceaccount.com"
REPO="$REGION-docker.pkg.dev/$PROJECT_ID/$NAME"
BUILT="${TAG:-}" # TAG=<earlier build> puts that build live again without building
TAG="${TAG:-$(date -u +%Y%m%d-%H%M%S)}"
cd "$(dirname "$0")/.."
say() { printf '\n== %s\n' "$*"; }
gc() { "${GCLOUD:-gcloud}" --project "$PROJECT_ID" --quiet "$@"; }
mkdir -p .data

say "1/6 Services and service accounts"
gc services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com storage.googleapis.com \
  secretmanager.googleapis.com iamcredentials.googleapis.com aiplatform.googleapis.com texttospeech.googleapis.com
for kind in web worker; do
  gc iam service-accounts describe "$NAME-$kind@$PROJECT_ID.iam.gserviceaccount.com" >/dev/null 2>&1 || { gc iam service-accounts create "$NAME-$kind" --display-name="Video Studio $kind"; sleep 10; }
done

say "2/6 Database, storage and image store"
gc firestore databases describe --database="$DB" >/dev/null 2>&1 || gc firestore databases create --database="$DB" --location="$REGION" --type=firestore-native
gc storage buckets describe "gs://$BUCKET" >/dev/null 2>&1 || gc storage buckets create "gs://$BUCKET" --location="$REGION" --uniform-bucket-level-access --public-access-prevention
gc artifacts repositories describe "$NAME" --location="$REGION" >/dev/null 2>&1 || gc artifacts repositories create "$NAME" --location="$REGION" --repository-format=docker
echo '[{"name":"newest","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":3}},{"name":"old","action":{"type":"Delete"},"condition":{"olderThan":"7d"}}]' > .data/cleanup.json
gc artifacts repositories set-cleanup-policies "$NAME" --location="$REGION" --policy=.data/cleanup.json >/dev/null

say "3/6 Rights: only this database, this bucket, and what each part needs"
for who in "$WEB" "$WORKER"; do
  gc projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$who" --role=roles/datastore.user \
    --condition="title=video-studio-database-only,expression=resource.name=='projects/$PROJECT_ID/databases/$DB'" >/dev/null
  gc storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$who" --role=roles/storage.objectAdmin >/dev/null
done
gc projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$WORKER" --role=roles/aiplatform.user --condition=None >/dev/null
gc iam service-accounts add-iam-policy-binding "$WEB" --member="serviceAccount:$WEB" --role=roles/iam.serviceAccountTokenCreator >/dev/null

say "4/6 Secrets"
store() { # secret name, name in .env.local
  gc secrets describe "$1" >/dev/null 2>&1 || {
    local value; value="$(sed -n "s/^$2=//p" .env.local | tr -d '\r\n')"
    [ "${#value}" -ge 12 ] || { echo "Put $2 (12+ characters) in .env.local first"; exit 1; }
    printf %s "$value" | gc secrets create "$1" --replication-policy=automatic --data-file=- >/dev/null
  }
  gc secrets add-iam-policy-binding "$1" --member="serviceAccount:$WEB" --role=roles/secretmanager.secretAccessor >/dev/null
}
store video-studio-admin-password STUDIO_ADMIN_PASSWORD
store video-studio-session-key STUDIO_SESSION_KEY
store video-studio-signing-key SITE_SIGNING_KEY

say "5/6 Building and deploying (several minutes)"
[ -n "$BUILT" ] || gc builds submit . --config=cloudbuild.yaml --substitutions="_REPO=$REPO,_TAG=$TAG" --suppress-logs
SHARED="FIRESTORE_DATABASE=$DB,MEDIA_BUCKET=$BUCKET,GOOGLE_CLOUD_PROJECT=$PROJECT_ID,VIDEOS_PER_DAY=${VIDEOS_PER_DAY:-20},VIDEOS_PER_MONTH=${VIDEOS_PER_MONTH:-300},AI_DAILY_USD=${AI_DAILY_USD:-1},AI_STOP=${AI_STOP:-0}"
gc run jobs deploy "$JOB" --image="$REPO/worker:$TAG" --region="$REGION" --service-account="$WORKER" --cpu=4 --memory=8Gi \
  --task-timeout=15m --max-retries=0 --tasks=1 --set-env-vars="$SHARED,RENDER_WORKERS=${RENDER_WORKERS:-3}"
gc run jobs add-iam-policy-binding "$JOB" --region="$REGION" --member="serviceAccount:$WEB" --role=roles/run.jobsExecutorWithOverrides >/dev/null
gc run deploy "$NAME" --image="$REPO/web:$TAG" --region="$REGION" --service-account="$WEB" --allow-unauthenticated \
  --cpu=1 --memory=512Mi --concurrency=40 --min-instances=0 --max-instances=2 --timeout=60 \
  --set-env-vars="$SHARED,RENDER_JOB=projects/$PROJECT_ID/locations/$REGION/jobs/$JOB,APP_URL=https://$DOMAIN" \
  --set-secrets="STUDIO_ADMIN_PASSWORD=video-studio-admin-password:latest,STUDIO_SESSION_KEY=video-studio-session-key:latest,SITE_SIGNING_KEY=video-studio-signing-key:latest"

say "6/6 Domain"
curl -sS -o .data/domain.json -w 'domain mapping: %{http_code} (409 = already there)\n' -X POST -H "Authorization: Bearer $(gc auth print-access-token)" -H 'Content-Type: application/json' \
  "https://$REGION-run.googleapis.com/apis/domains.cloudrun.com/v1/namespaces/$PROJECT_ID/domainmappings" \
  -d "{\"apiVersion\":\"domains.cloudrun.com/v1\",\"kind\":\"DomainMapping\",\"metadata\":{\"name\":\"$DOMAIN\",\"namespace\":\"$PROJECT_ID\"},\"spec\":{\"routeName\":\"$NAME\"}}"
URL="$(gc run services describe "$NAME" --region="$REGION" --format='value(status.url)')"
curl -fsS "$URL/api/health" && printf '\nRunning at %s\nDNS record: %s  CNAME  ghs.googlehosted.com.\n' "$URL" "${DOMAIN%%.*}"
