#!/usr/bin/env bash

set -Eeuo pipefail

docker compose restart backend
trap 'docker compose restart backend' EXIT

docker compose exec playwright npm run test:e2e
