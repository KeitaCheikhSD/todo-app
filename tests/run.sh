#!/bin/bash
# Lance les tests navigateur : serveur local sur www, puis chaque tests/*.test.cjs
cd "$(dirname "$0")/.."
(cd www && python3 -m http.server 8765 >/dev/null 2>&1) &
SRV=$!
trap "kill $SRV 2>/dev/null" EXIT
for i in $(seq 1 30); do curl -s -o /dev/null http://localhost:8765/ && break; sleep 0.2; done
status=0
for f in tests/*.test.cjs; do node "$f" || status=1; done
exit $status
