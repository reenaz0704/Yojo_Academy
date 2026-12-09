#!/bin/sh
# One-time setup on KVM 4, run as root from a checkout of the repository: builds the lab images and
# prepares the route folder. Rebuild the images after changing anything under mission-api/lab*.
set -eu
cd "$(dirname "$0")/../../mission-api"
mkdir -p /srv/yojo/lab-routes && chown 10001:10001 /srv/yojo/lab-routes && chmod 755 /srv/yojo/lab-routes
docker pull traefik:v3.6
for n in "" 2 3 4 5 6 7 8 9; do
  m=${n:-1}
  docker build -t "yojo-academy/mission${m}-lab:1" "lab${n}"
done
echo "Lab images ready. Now: cd deploy/kvm4 && docker compose up -d"
