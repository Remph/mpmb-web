#!/usr/bin/env bash
# Does the web space's FTP server answer this machine? Prints "yes" or "no".
# Run by .github/workflows/deploy.yml before the upload; by hand: DEPLOY_HOST=... scripts/ftp-answers.sh
#
# GitHub hands out machines in more than one cloud, and the server may leave a whole cloud's addresses without any
# answer. lftp can't tell that from a slow server and gives up after minutes with "max-retries exceeded". Here only
# the greeting counts ("220 ..."): a connection that opens and then stays silent is a "no" too. No login is sent.
set -euo pipefail
: "${DEPLOY_HOST:?DEPLOY_HOST is not set (missing GitHub secret?)}"

# Asked twice, so that one lost packet or a restart of the server doesn't count as a "no".
for pause in 0 "${ANSWER_PAUSE:-5}"; do
  sleep "$pause"
  # shellcheck disable=SC2016 # $0 and $1 belong to the inner bash, which `timeout` can stop
  if timeout "${ANSWER_TIMEOUT:-15}" bash -c \
    'exec 3<>"/dev/tcp/$0/$1" && IFS= read -r greeting <&3 && [[ $greeting == 220* ]]' \
    "$DEPLOY_HOST" "${DEPLOY_PORT:-21}" 2>/dev/null; then
    echo yes
    exit 0
  fi
done
echo no
