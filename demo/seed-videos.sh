#!/bin/sh
# Uploads the video files in /videos (Big Buck Bunny 4K clips, CC BY 3.0, Blender Foundation) to the
# demo's Immich, into the album "immich-video samples". Runs after immich-video's own seed, which
# makes the album; uploading the same file again is a no-op (Immich deduplicates).
set -eu

API="$IMMICH_URL/api"
TOKEN=$(curl -fs -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | jq -r .accessToken)
AUTH="Authorization: Bearer $TOKEN"

IDS=""
for f in /videos/*; do
  name=$(basename "$f")
  DATE=$(date -u -r "$f" +%Y-%m-%dT%H:%M:%S.000Z)
  ID=$(curl -fs -X POST "$API/assets" -H "$AUTH" \
    -F "assetData=@$f;filename=$name" \
    --form-string "fileCreatedAt=$DATE" --form-string "fileModifiedAt=$DATE" \
    --form-string "filename=$name" | jq -r .id)
  echo "$name  $ID"
  IDS="$IDS\"$ID\","
done

ALBUM=$(curl -fs "$API/albums" -H "$AUTH" | jq -r '.[] | select(.albumName=="immich-video samples") | .id' | head -1)
if [ -z "$ALBUM" ]; then
  ALBUM=$(curl -fs -X POST "$API/albums" -H "$AUTH" -H 'Content-Type: application/json' \
    -d '{"albumName":"immich-video samples"}' | jq -r .id)
fi
curl -fs -o /dev/null -X PUT "$API/albums/$ALBUM/assets" -H "$AUTH" -H 'Content-Type: application/json' \
  -d "{\"ids\":[${IDS%,}]}"
echo "album \"immich-video samples\": $(echo "$IDS" | tr -cd , | wc -c) videos added"
