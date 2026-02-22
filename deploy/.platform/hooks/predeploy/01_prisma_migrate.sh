#!/bin/bash
APP_DIR=$(/opt/elasticbeanstalk/bin/get-config container -k app_staging_dir 2>/dev/null) || APP_DIR="/var/app/staging"
cd "$APP_DIR" 2>/dev/null || cd /var/app/ondeck 2>/dev/null || cd "$(dirname "$0")/../../.." || true
if [ -f package.json ] && [ -d node_modules ] && [ -d prisma ]; then
  npx prisma db push --accept-data-loss || true
  npx prisma db seed || true
fi
