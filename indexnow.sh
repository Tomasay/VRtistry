#!/bin/sh
# Tell Bing (and the other IndexNow engines) which vrtistry.app pages changed.
# Run after a deploy that changes public pages: sh indexnow.sh [url ...]
# With no arguments it submits every page in the sitemap. The key file lives at
# assets/808a5e9e07889f067611d571e0a80af8.txt and must stay deployed.
KEY=808a5e9e07889f067611d571e0a80af8
if [ $# -eq 0 ]; then
  set -- $(grep -o '<loc>[^<]*' assets/sitemap.xml | sed 's/<loc>//')
fi
LIST=$(printf '"%s",' "$@" | sed 's/,$//')
curl -s -o /dev/null -w "IndexNow: HTTP %{http_code}\n" -X POST https://api.indexnow.org/indexnow \
  -H "Content-Type: application/json; charset=utf-8" \
  -d "{\"host\":\"vrtistry.app\",\"key\":\"$KEY\",\"keyLocation\":\"https://vrtistry.app/$KEY.txt\",\"urlList\":[$LIST]}"
