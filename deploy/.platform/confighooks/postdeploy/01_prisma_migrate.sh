#!/bin/bash
cd /var/app/current
if [ -f package.json ] && [ -d node_modules ] && [ -d prisma ]; then
  npx prisma db push --accept-data-loss || true
  npx prisma db seed || true
fi
