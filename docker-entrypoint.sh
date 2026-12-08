#!/bin/sh
set -e

mkdir -p /data /data/uploads
if [ -n "$UPLOAD_DIR" ]; then
  mkdir -p "$UPLOAD_DIR"
fi

cd /app/backend
npx --no-install prisma migrate deploy
exec node dist/main.js
