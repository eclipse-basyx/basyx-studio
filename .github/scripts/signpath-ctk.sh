#!/usr/bin/env bash

# SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
#
# SPDX-License-Identifier: MIT

set -euo pipefail

# Starts and stops the SignPath CryptoTokenKit on a macOS runner. While it
# runs, the certificate of a SignPath signing policy is a signing identity
# that codesign finds by its name, and SignPath signs each hash codesign
# sends (https://docs.signpath.io/crypto-providers/macos). The steps follow
# `csi-codesign macos sign` of eclipse-csi/codesign-tools.
#
#   signpath-ctk.sh start  needs SIGNPATH_API_TOKEN, SIGNPATH_ORGANIZATION_ID,
#                          SIGNPATH_PROJECT_SLUG, SIGNPATH_SIGNING_POLICY_SLUG
#                          and SIGNING_IDENTITY, the certificate's name
#   signpath-ctk.sh logs   prints the token's state and the CryptoTokenKit's logs
#   signpath-ctk.sh stop   stops it and removes its files
#
# When SignPath refuses a hash, the CryptoTokenKit logs the reason but
# codesign keeps waiting; the job's timeout ends it, and `logs` shows why.

CTK_URL="https://download.signpath.io/cryptoproviders/macos-cryptotokenkit/2-latest/SignPathCryptoTokenKit.dmg"
# Signed with the Developer ID of SignPath GmbH.
CTK_REQUIREMENT='anchor apple generic and certificate leaf[subject.OU] = "PDP2N2TC2T"'
WORK_DIR="${RUNNER_TEMP:?}/signpath-ctk"
MOUNT_POINT="${WORK_DIR}/mount"
APP="${MOUNT_POINT}/SignPathCryptoTokenKit.app"
CONFIG_FILE="${WORK_DIR}/config.json"

shopt -s nullglob

start() {
  : "${SIGNPATH_API_TOKEN:?}" "${SIGNPATH_ORGANIZATION_ID:?}" "${SIGNPATH_PROJECT_SLUG:?}"
  : "${SIGNPATH_SIGNING_POLICY_SLUG:?}" "${SIGNING_IDENTITY:?}"
  mkdir -p "${MOUNT_POINT}"
  chmod 700 "${WORK_DIR}"

  curl --fail --silent --show-error --location --retry 3 \
    --output "${WORK_DIR}/SignPathCryptoTokenKit.dmg" "${CTK_URL}"
  codesign --verify --strict -R="${CTK_REQUIREMENT}" "${WORK_DIR}/SignPathCryptoTokenKit.dmg"
  hdiutil attach -readonly -nobrowse -noautoopen -mountpoint "${MOUNT_POINT}" \
    "${WORK_DIR}/SignPathCryptoTokenKit.dmg" > /dev/null
  codesign --verify --strict -R="${CTK_REQUIREMENT}" "${APP}"

  # The token extension of an app on a disk image is not registered by
  # itself.
  for extension in "${APP}"/Contents/PlugIns/*.appex; do
    pluginkit -a "${extension}"
  done

  # The API token goes in a file that only this user can read, not on a
  # command line.
  (
    umask 077
    node -e 'process.stdout.write(JSON.stringify({
      OrganizationId: process.env.SIGNPATH_ORGANIZATION_ID,
      ApiToken: process.env.SIGNPATH_API_TOKEN,
      ProjectSlug: process.env.SIGNPATH_PROJECT_SLUG,
      SigningPolicySlug: process.env.SIGNPATH_SIGNING_POLICY_SLUG,
    }))' > "${CONFIG_FILE}"
  )
  open -n -g "${APP}" --args --config "${CONFIG_FILE}" \
    --organization-id "${SIGNPATH_ORGANIZATION_ID}" \
    --project-slug "${SIGNPATH_PROJECT_SLUG}" \
    --signing-policy-slug "${SIGNPATH_SIGNING_POLICY_SLUG}"

  # Loading the certificate takes up to 20 seconds. `security find-identity`
  # does not list identities of a token; these two commands do.
  for _ in $(seq 1 60); do
    if { security export-smartcard -t identities; system_profiler SPSmartCardsDataType; } 2> /dev/null \
      | grep -qF "${SIGNING_IDENTITY}"; then
      echo "The SignPath CryptoTokenKit provides ${SIGNING_IDENTITY}."
      return 0
    fi
    sleep 1
  done
  echo "::error::The SignPath CryptoTokenKit did not provide ${SIGNING_IDENTITY} within 60 seconds."
  logs
  return 1
}

logs() {
  echo "::group::SignPath CryptoTokenKit"
  security export-smartcard -t identities || true
  system_profiler SPSmartCardsDataType || true
  pluginkit -m -v -p com.apple.ctk-tokens || true
  # The token extension is sandboxed and logs in its container.
  for log in "${HOME}"/Library/Logs/SignPathCryptoTokenKit/* "${HOME}"/Library/Containers/io.signpath.*/Data/Library/Logs/*/*; do
    echo "--- ${log}"
    tail -n 100 "${log}" || true
  done
  echo "::endgroup::"
}

stop() {
  pkill -f "${APP}" || true
  rm -f "${CONFIG_FILE}"
  for extension in "${APP}"/Contents/PlugIns/*.appex; do
    pluginkit -r "${extension}" || true
  done
  if [[ -d "${APP}" ]]; then
    hdiutil detach "${MOUNT_POINT}" > /dev/null || hdiutil detach -force "${MOUNT_POINT}" > /dev/null || true
  fi
}

case "${1:-}" in
  start | logs | stop) "$1" ;;
  *)
    echo "Usage: $0 start|logs|stop" >&2
    exit 2
    ;;
esac
