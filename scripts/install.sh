#!/usr/bin/env bash
# Zero-privilege macOS & Linux installer / uninstaller for agy-family-control (v0.9.1).
#
# Supports:
#   - Local repository install:
#       ./scripts/install.sh --force
#   - Zero-Git prebuilt GitHub Release install (SHA-256 verified):
#       ./scripts/install.sh --from-release --force
#       ./scripts/install.sh --from-release --version v0.7.0 --force
#   - Local offline archive install (.tar.gz or .zip + SHA256SUMS.txt):
#       ./scripts/install.sh --archive ./agy-family-control-win-x64.zip --checksums ./SHA256SUMS.txt --force
#   - Clean uninstall:
#       ./scripts/install.sh --uninstall [--purge-data]
#
# Requires Node.js >= 22.5.0. Zero sudo / root privileges needed.

set -euo pipefail

VERSION_LABEL="0.9.1"
REPO="Cunningham520/agy-family-control"
RELEASE_VERSION="latest"
FROM_RELEASE=0
UNINSTALL=0
PURGE_DATA=0
PURGE_CREDENTIALS=0
FORCE=0
DRY_RUN=0
CUSTOM_TARGET_DIR=0
CUSTOM_DATA_DIR=0
SOURCE_DIR=""
ARCHIVE_PATH=""
CHECKSUMS_PATH=""
SIG_PATH=""
VERIFY_ATTESTATION=0
JOIN_PACKAGE=""

OS_NAME="$(uname -s)"
TARGET_DIR="${HOME}/.gemini/config/plugins/agy-family-control"
if [ "${OS_NAME}" = "Darwin" ]; then
  DEFAULT_DATA_DIR="${HOME}/Library/Application Support/agy-family-control/state"
  DEFAULT_AUDIT_DIR="${HOME}/Library/Application Support/agy-family-control/audit"
else
  case "${XDG_STATE_HOME:-}" in
    /*) DEFAULT_DATA_DIR="${XDG_STATE_HOME}/agy-family-control" ;;
    *) DEFAULT_DATA_DIR="${HOME}/.local/state/agy-family-control" ;;
  esac
  DEFAULT_AUDIT_DIR="${DEFAULT_DATA_DIR}/audit"
fi
DATA_DIR="${DEFAULT_DATA_DIR}"

usage() {
  cat <<'EOF'
agy-family-control macOS / Linux Installer & Uninstaller (v0.9.1)

Usage:
  ./scripts/install.sh [options]

Options:
  --from-release           Download prebuilt bundle + SHA256SUMS.txt from GitHub Releases
  --version <tag|latest>   Release tag when using --from-release (default: latest)
  --repo <owner/repo>      GitHub repo slug (default: Cunningham520/agy-family-control)
  --source <dir>           Install from a local repository or extracted bundle directory
  --archive <file>         Install from a local .tar.gz or .zip release archive
  --checksums <file>       Path to SHA256SUMS.txt (used with --archive)
  --sig <file>             Optional Ed25519 signature file for SHA256SUMS.txt (used with AGY_FC_RELEASE_PUBKEY_SPKI_B64)
  --verify-attestation     Verify GitHub Actions SLSA attestation via 'gh attestation verify'
  --target <dir>           Plugin install directory (default: ~/.gemini/config/plugins/agy-family-control)
  --data-dir <dir>         Canonical state directory (default: OS app state dir)
  --join <agy-join://...>  Optional join URI hint to stage (passkey stays out-of-band)
  --force                  Overwrite/upgrade an existing agy-family-control installation
  --uninstall              Remove installed plugin bundle (preserves state unless --purge-data)
  --purge-data             With --uninstall: remove canonical state & legacy plugin_data dirs
  --purge-credentials      With --uninstall: remove agy-family-control OS keyring backups
  --dry-run                Preview all actions without modifying the filesystem
  -h, --help               Show this help message
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --from-release) FROM_RELEASE=1; shift ;;
    --version) RELEASE_VERSION="${2:-}"; shift 2 ;;
    --repo) REPO="${2:-}"; shift 2 ;;
    --source) SOURCE_DIR="${2:-}"; shift 2 ;;
    --archive) ARCHIVE_PATH="${2:-}"; shift 2 ;;
    --checksums) CHECKSUMS_PATH="${2:-}"; shift 2 ;;
    --sig) SIG_PATH="${2:-}"; shift 2 ;;
    --verify-attestation) VERIFY_ATTESTATION=1; shift ;;
    --target) TARGET_DIR="${2:-}"; CUSTOM_TARGET_DIR=1; shift 2 ;;
    --data-dir) DATA_DIR="${2:-}"; CUSTOM_DATA_DIR=1; shift 2 ;;
    --join) JOIN_PACKAGE="${2:-}"; shift 2 ;;
    --force) FORCE=1; shift ;;
    --uninstall) UNINSTALL=1; shift ;;
    --purge-data) PURGE_DATA=1; shift ;;
    --purge-credentials) PURGE_CREDENTIALS=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *)
      echo "[Error] Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

# Strip trailing slashes from TARGET_DIR and DATA_DIR (preserve root '/')
while [ "${#TARGET_DIR}" -gt 1 ] && [ "${TARGET_DIR%/}" != "${TARGET_DIR}" ]; do
  TARGET_DIR="${TARGET_DIR%/}"
done
while [ "${#DATA_DIR}" -gt 1 ] && [ "${DATA_DIR%/}" != "${DATA_DIR}" ]; do
  DATA_DIR="${DATA_DIR%/}"
done

assert_safe_dir() {
  local candidate="$1"
  local label="$2"
  if [ -z "${candidate}" ] || [ "${candidate}" = "/" ] || [ "${candidate}" = "${HOME}" ] || [ "${candidate}" = "${HOME}/.gemini" ] || [ "${candidate}" = "${HOME}/.gemini/config" ] || [ "${candidate}" = "${HOME}/.gemini/config/plugins" ]; then
    echo "[Error] Refusing unsafe ${label}: '${candidate}'" >&2
    exit 1
  fi
}

NODE_BIN=""
NODE_VER=""
resolve_node_bin() {
  local candidates=()
  local path_rest="${PATH:-}:"
  local path_dir
  while [ -n "${path_rest}" ]; do
    path_dir="${path_rest%%:*}"
    path_rest="${path_rest#*:}"
    [ -n "${path_dir}" ] || continue
    candidates+=("${path_dir}/node")
  done
  [ -n "${NVM_BIN:-}" ] && candidates+=("${NVM_BIN}/node")
  candidates+=(
    "${HOME}/.volta/bin/node"
    "${HOME}/.local/bin/node"
    "/opt/homebrew/bin/node"
    "/usr/local/bin/node"
    "/usr/bin/node"
  )

  local seen="|"
  local best_bin="" best_ver="" best_score=-1
  local highest_ver="" highest_score=-1
  local cand ver major minor patch score

  for cand in "${candidates[@]}"; do
    [ -n "${cand}" ] && [ -f "${cand}" ] && [ -x "${cand}" ] || continue
    case "${seen}" in
      *"|${cand}|"*) continue ;;
    esac
    seen="${seen}${cand}|"

    ver="$("${cand}" -p 'process.versions.node' 2>/dev/null || true)"
    ver="$(printf '%s' "${ver}" | tr -d '\r\n')"
    case "${ver}" in
      [0-9]*.[0-9]*.[0-9]*) ;;
      *) continue ;;
    esac
    major="$(printf '%s' "${ver}" | cut -d. -f1)"
    minor="$(printf '%s' "${ver}" | cut -d. -f2)"
    patch="$(printf '%s' "${ver}" | cut -d. -f3 | cut -d- -f1)"
    case "${major}${minor}${patch}" in
      *[!0-9]*|'') continue ;;
    esac
    score=$((major * 1000000 + minor * 1000 + patch))
    if [ "${score}" -gt "${highest_score}" ]; then
      highest_score="${score}"
      highest_ver="${ver}"
    fi
    if [ "${major}" -gt 22 ] || { [ "${major}" -eq 22 ] && [ "${minor}" -ge 5 ]; }; then
      if [ "${score}" -gt "${best_score}" ]; then
        best_score="${score}"
        best_bin="${cand}"
        best_ver="${ver}"
      fi
    fi
  done

  if [ -n "${best_bin}" ]; then
    NODE_BIN="${best_bin}"
    NODE_VER="${best_ver}"
    return 0
  fi
  NODE_BIN=""
  NODE_VER="${highest_ver}"
  return 1
}

check_node_version() {
  if ! resolve_node_bin; then
    if [ -n "${NODE_VER}" ]; then
      echo "[Error] Node.js >= 22.5.0 required (highest found: v${NODE_VER})." >&2
    else
      echo "[Error] Node.js >= 22.5.0 is required. Install Node 22/24 LTS first (https://nodejs.org/)." >&2
    fi
    exit 1
  fi
  echo "[Install] Verified Node.js v${NODE_VER} (${NODE_BIN})"
}

compute_sha256() {
  local file_path="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "${file_path}" | awk '{print tolower($1)}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "${file_path}" | awk '{print tolower($1)}'
  else
    "${NODE_BIN:-node}" -e 'const fs=require("node:fs"),c=require("node:crypto");console.log(c.createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("hex"))' "${file_path}"
  fi
}

validate_archive_entry_line() {
  local entry="$1"
  entry="$(printf '%s' "${entry}" | tr -d '\r')"
  [ -z "${entry}" ] && return 0
  case "${entry}" in
    /*) echo "[Error] Unsafe archive entry (absolute path): ${entry}" >&2; return 1 ;;
    *\\*) echo "[Error] Unsafe archive entry (backslash path): ${entry}" >&2; return 1 ;;
    [A-Za-z]:*) echo "[Error] Unsafe archive entry (drive-letter path): ${entry}" >&2; return 1 ;;
    ..|../*|*/..|*/../*) echo "[Error] Unsafe archive entry (parent traversal): ${entry}" >&2; return 1 ;;
  esac
  return 0
}

validate_archive_entries() {
  local archive="$1"
  local listing=""
  case "${archive}" in
    *.tar.gz|*.tgz)
      if ! listing="$(tar -tzf "${archive}")"; then
        echo "[Error] Failed to inspect tar archive entries: ${archive}" >&2
        exit 1
      fi
      ;;
    *.zip)
      if command -v unzip >/dev/null 2>&1; then
        if ! listing="$(unzip -Z1 "${archive}")"; then
          echo "[Error] Failed to inspect zip archive entries: ${archive}" >&2
          exit 1
        fi
      elif command -v python3 >/dev/null 2>&1; then
        python3 -c '
import re, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as zf:
    for info in zf.infolist():
        name = info.filename
        if name.startswith("/") or "\\" in name or re.match(r"^[A-Za-z]:", name):
            raise SystemExit("Unsafe zip entry (invalid path): " + name)
        if ".." in name.split("/"):
            raise SystemExit("Unsafe zip entry (parent traversal): " + name)
' "${archive}" || {
          echo "[Error] Zip-Slip precheck rejected archive: ${archive}" >&2
          exit 1
        }
        return 0
      elif command -v bsdtar >/dev/null 2>&1; then
        if ! listing="$(bsdtar -tf "${archive}")"; then
          echo "[Error] Failed to inspect zip archive entries: ${archive}" >&2
          exit 1
        fi
      else
        echo "[Error] 'unzip' (or python3/bsdtar) command not found to inspect ${archive}." >&2
        exit 1
      fi
      ;;
    *)
      return 0
      ;;
  esac
  local line
  while IFS= read -r line; do
    if ! validate_archive_entry_line "${line}"; then
      exit 1
    fi
  done <<< "${listing}"
}

extract_archive() {
  local archive="$1"
  local dest="$2"
  validate_archive_entries "${archive}"
  mkdir -p "${dest}"
  case "${archive}" in
    *.tar.gz|*.tgz)
      tar -xzf "${archive}" -C "${dest}"
      ;;
    *.zip)
      if command -v unzip >/dev/null 2>&1; then
        unzip -oq "${archive}" -d "${dest}"
      elif command -v bsdtar >/dev/null 2>&1; then
        bsdtar -xf "${archive}" -C "${dest}"
      elif command -v python3 >/dev/null 2>&1; then
        python3 -c '
import os, re, sys, zipfile
archive_path, dest_dir = sys.argv[1], os.path.realpath(sys.argv[2])
with zipfile.ZipFile(archive_path) as zf:
    for info in zf.infolist():
        name = info.filename
        if name.startswith("/") or "\\" in name or re.match(r"^[A-Za-z]:", name) or ".." in name.split("/"):
            raise SystemExit("Unsafe zip entry (path traversal): " + name)
        target = os.path.realpath(os.path.join(dest_dir, name))
        if target != dest_dir and not target.startswith(dest_dir + os.sep):
            raise SystemExit("Unsafe zip entry (path traversal): " + name)
    zf.extractall(dest_dir)
' "${archive}" "${dest}"
      else
        echo "[Error] 'unzip' (or bsdtar/python3) command not found to extract ${archive}." >&2
        exit 1
      fi
      ;;
    *)
      echo "[Error] Unsupported archive format: ${archive} (expected .tar.gz or .zip)." >&2
      exit 1
      ;;
  esac
}

verify_checksums_signature_if_configured() {
  local sha_file="$1"
  local sig_file="$2"
  local pubkey_b64="${AGY_FC_RELEASE_PUBKEY_SPKI_B64:-}"
  if [ -z "${pubkey_b64}" ]; then
    return 0
  fi
  if [ ! -f "${sig_file}" ]; then
    echo "[Error] AGY_FC_RELEASE_PUBKEY_SPKI_B64 is set but signature file not found: ${sig_file}" >&2
    exit 1
  fi
  "${NODE_BIN:-node}" -e '
    const fs = require("node:fs");
    const crypto = require("node:crypto");
    const [shaFile, sigFile, pubB64] = process.argv.slice(1);
    const data = fs.readFileSync(shaFile);
    const sig = Buffer.from(fs.readFileSync(sigFile, "utf8").trim(), "base64");
    const pubKey = crypto.createPublicKey({ key: Buffer.from(pubB64.trim(), "base64"), format: "der", type: "spki" });
    if (!crypto.verify(null, data, pubKey, sig)) process.exit(1);
  ' "${sha_file}" "${sig_file}" "${pubkey_b64}" || {
    echo "[Error] Ed25519 signature verification FAILED for ${sha_file}!" >&2
    exit 1
  }
  echo "[Release] Ed25519 signature verified OK (${sig_file})"
}

validate_join_package() {
  local raw="$1"
  if [ -z "${raw}" ]; then
    return 0
  fi
  "${NODE_BIN:-node}" -e '
    const raw = (process.argv[1] || "").trim();
    if (!raw.startsWith("agy-join://v1/")) process.exit(1);
    const b64 = raw.slice("agy-join://v1/".length);
    if (!/^[A-Za-z0-9_-]+$/.test(b64) || b64.length > 2048) process.exit(1);
    const obj = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
    if (!obj || obj.v !== 1 || !obj.endpointUrl || !obj.familyId || !obj.enrollmentCode) process.exit(1);
  ' "${raw}" || {
    echo "[Error] Invalid --join package URI. Must be a valid agy-join://v1/... string." >&2
    exit 1
  }
}

resolve_t3_home_and_states() {
  T3_HOME_RESOLVED=""
  T3_STATES=()
  if [ -n "${T3CODE_HOME:-}" ]; then
    local raw="${T3CODE_HOME}"
    case "${raw}" in
      "~") raw="${HOME}" ;;
      "~/"*) raw="${HOME}/${raw#\~/}" ;;
    esac
    case "${raw}" in
      /*)
        T3_HOME_RESOLVED="${raw%/}"
        T3_STATES=("userdata")
        ;;
      *)
        return 1
        ;;
    esac
  else
    T3_HOME_RESOLVED="${HOME}/.t3"
    T3_STATES=("userdata" "dev")
  fi
  return 0
}

sync_t3_slot_links() {
  local plugin_root="$1"
  if [ "${CUSTOM_TARGET_DIR}" -eq 1 ] && [ -z "${T3CODE_HOME:-}" ]; then
    return 0
  fi
  if ! resolve_t3_home_and_states; then
    return 0
  fi
  if [ ! -d "${plugin_root}" ] || [ -L "${plugin_root}" ]; then
    return 0
  fi
  local linked_count=0
  local state providers_dir slot slot_name config_dir plugins_dir link_path cur_target cur_base
  for state in "${T3_STATES[@]}"; do
    providers_dir="${T3_HOME_RESOLVED}/${state}/providers/antigravity"
    [ -d "${providers_dir}" ] && [ ! -L "${providers_dir}" ] || continue
    for slot in "${providers_dir}"/*; do
      [ -d "${slot}" ] && [ ! -L "${slot}" ] || continue
      slot_name="$(basename "${slot}")"
      case "${slot_name}" in
        *[!0-9a-fA-F]*) continue ;;
      esac
      [ "${#slot_name}" -eq 64 ] || continue
      config_dir="${slot}/config"
      plugins_dir="${config_dir}/plugins"
      link_path="${plugins_dir}/agy-family-control"
      if [ -L "${config_dir}" ] || [ -L "${plugins_dir}" ]; then
        continue
      fi
      if [ -e "${link_path}" ] && [ ! -L "${link_path}" ]; then
        continue
      fi
      if [ -L "${link_path}" ]; then
        cur_target="$(readlink "${link_path}" 2>/dev/null || true)"
        if [ "${cur_target%/}" = "${plugin_root%/}" ]; then
          continue
        fi
        cur_base="$(basename "${cur_target%/}" 2>/dev/null || true)"
        if [ "${cur_base}" != "agy-family-control" ] && [ -e "${link_path}" ]; then
          continue
        fi
        rm -f "${link_path}" 2>/dev/null || continue
      else
        mkdir -p "${plugins_dir}" 2>/dev/null || continue
      fi
      if ln -s "${plugin_root}" "${link_path}" 2>/dev/null; then
        linked_count=$((linked_count + 1))
      fi
    done
  done
  if [ "${linked_count}" -gt 0 ]; then
    echo "[Install] Linked ${linked_count} T3 Code isolated provider slot(s) -> ${plugin_root}"
  fi
}

remove_t3_slot_links() {
  local plugin_root="$1"
  if [ "${CUSTOM_TARGET_DIR}" -eq 1 ] && [ -z "${T3CODE_HOME:-}" ]; then
    return 0
  fi
  if ! resolve_t3_home_and_states; then
    return 0
  fi
  local removed_count=0
  local state providers_dir slot slot_name link_path cur_target cur_base
  for state in "${T3_STATES[@]}"; do
    providers_dir="${T3_HOME_RESOLVED}/${state}/providers/antigravity"
    [ -d "${providers_dir}" ] && [ ! -L "${providers_dir}" ] || continue
    for slot in "${providers_dir}"/*; do
      [ -d "${slot}" ] && [ ! -L "${slot}" ] || continue
      slot_name="$(basename "${slot}")"
      case "${slot_name}" in
        *[!0-9a-fA-F]*) continue ;;
      esac
      [ "${#slot_name}" -eq 64 ] || continue
      link_path="${slot}/config/plugins/agy-family-control"
      [ -L "${link_path}" ] || continue
      cur_target="$(readlink "${link_path}" 2>/dev/null || true)"
      cur_base="$(basename "${cur_target%/}" 2>/dev/null || true)"
      if [ "${cur_target%/}" != "${plugin_root%/}" ] && [ "${cur_base}" != "agy-family-control" ]; then
        continue
      fi
      if [ "${DRY_RUN}" -eq 1 ]; then
        echo "[DryRun] Would remove T3 Code plugin link: ${link_path}"
      else
        if rm -f "${link_path}" 2>/dev/null; then
          removed_count=$((removed_count + 1))
        fi
      fi
    done
  done
  if [ "${removed_count}" -gt 0 ]; then
    echo "[Uninstall] Removed ${removed_count} T3 Code isolated provider slot link(s)."
  fi
}

sync_cli_bin_symlink() {
  local target_dir="$1"
  if [ "${CUSTOM_TARGET_DIR}" -eq 1 ] || [ "${DRY_RUN}" -eq 1 ]; then
    return 0
  fi
  local cli_entry="${target_dir}/dist/cli/agy-family-control.mjs"
  if [ ! -f "${cli_entry}" ]; then
    return 0
  fi
  local bin_dir="${HOME}/.local/bin"
  if [ -L "${bin_dir}" ]; then
    return 0
  fi
  mkdir -p "${bin_dir}" 2>/dev/null || return 0
  if [ -d "${bin_dir}" ] && [ ! -L "${bin_dir}" ] && [ -w "${bin_dir}" ]; then
    chmod 755 "${cli_entry}" 2>/dev/null || true
    local shim_name link_path cur_target
    for shim_name in agy-fc agy-family-control; do
      link_path="${bin_dir}/${shim_name}"
      if [ -e "${link_path}" ] && [ ! -L "${link_path}" ]; then
        continue
      fi
      if [ -L "${link_path}" ]; then
        cur_target="$(readlink "${link_path}" 2>/dev/null || true)"
        if [ "${cur_target}" != "${cli_entry}" ] && [ "$(basename "${cur_target}" 2>/dev/null || true)" != "agy-family-control.mjs" ] && [ -e "${link_path}" ]; then
          continue
        fi
      fi
      ln -sfn "${cli_entry}" "${link_path}" 2>/dev/null || true
    done
  fi
}

remove_cli_bin_symlink() {
  local target_dir="$1"
  if [ "${CUSTOM_TARGET_DIR}" -eq 1 ]; then
    return 0
  fi
  local expected_target="${target_dir}/dist/cli/agy-family-control.mjs"
  local shim_name link_path resolved
  for shim_name in agy-fc agy-family-control; do
    link_path="${HOME}/.local/bin/${shim_name}"
    if [ -L "${link_path}" ]; then
      resolved="$(readlink "${link_path}" 2>/dev/null || true)"
      if [ "${resolved}" = "${expected_target}" ]; then
        if [ "${DRY_RUN}" -eq 1 ]; then
          echo "[DryRun] Would remove CLI symlink: ${link_path}"
        else
          rm -f "${link_path}" 2>/dev/null || true
          echo "[Uninstall] Removed CLI symlink: ${link_path}"
        fi
      fi
    fi
  done
}

run_uninstall() {
  assert_safe_dir "${TARGET_DIR}" "target directory"
  echo "=================================================================="
  echo " agy-family-control · macOS/Linux Uninstaller (v${VERSION_LABEL})"
  echo "=================================================================="

  remove_t3_slot_links "${TARGET_DIR}"
  remove_cli_bin_symlink "${TARGET_DIR}"

  if [ -e "${TARGET_DIR}" ]; then
    if [ "${DRY_RUN}" -eq 1 ]; then
      echo "[DryRun] Would remove plugin directory: ${TARGET_DIR}"
    else
      rm -rf "${TARGET_DIR}"
      echo "[Uninstall] Removed plugin directory: ${TARGET_DIR}"
    fi
  else
    echo "[Uninstall] Plugin directory not present (already clean): ${TARGET_DIR}"
  fi

  if [ "${PURGE_CREDENTIALS}" -eq 1 ]; then
    if [ "${DRY_RUN}" -eq 1 ]; then
      echo "[DryRun] Would purge scoped agy-family-control OS keyring entries (preserving active gemini:antigravity)."
    elif [ "${OS_NAME}" = "Darwin" ] && [ -x /usr/bin/security ]; then
      while /usr/bin/security delete-generic-password -s "agy-family-control-account" >/dev/null 2>&1; do :; done
      while /usr/bin/security delete-generic-password -s "agy-family-control" >/dev/null 2>&1; do :; done
      echo "[Uninstall] Purged scoped macOS Keychain entries."
    elif command -v secret-tool >/dev/null 2>&1 && { [ -n "${DBUS_SESSION_BUS_ADDRESS:-}" ] || [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; }; then
      secret-tool clear service "agy-family-control-account" >/dev/null 2>&1 || true
      secret-tool clear service "agy-family-control" >/dev/null 2>&1 || true
      echo "[Uninstall] Purged scoped Linux Secret Service entries."
    else
      echo "[Uninstall] Skipped OS keyring purge (headless Linux / Remote-SSH or keyring tool unavailable)."
    fi
  fi

  if [ "${PURGE_DATA}" -eq 1 ]; then
    local dirs=("${DATA_DIR}")
    if [ "${CUSTOM_DATA_DIR}" -eq 0 ] && [ "${CUSTOM_TARGET_DIR}" -eq 0 ]; then
      dirs+=(
        "${DEFAULT_AUDIT_DIR}"
        "${HOME}/.gemini/antigravity/plugin_data/agy-family-control"
        "${HOME}/.gemini/antigravity-cli/plugin_data/agy-family-control"
        "${HOME}/.gemini/antigravity-ide/plugin_data/agy-family-control"
        "${HOME}/.gemini/antigravity-acp/plugin_data/agy-family-control"
        "${HOME}/.gemini/antigravity-remote/plugin_data/agy-family-control"
      )
    elif [ "${CUSTOM_DATA_DIR}" -eq 1 ]; then
      local custom_audit_dir
      if [ "$(basename "${DATA_DIR}")" = "state" ]; then
        custom_audit_dir="$(dirname "${DATA_DIR}")/audit"
      else
        custom_audit_dir="${DATA_DIR}/audit"
      fi
      if [ "${custom_audit_dir}" != "${DATA_DIR}" ] && [ -e "${custom_audit_dir}" ]; then
        dirs+=("${custom_audit_dir}")
      fi
    fi
    for d in "${dirs[@]}"; do
      assert_safe_dir "${d}" "data directory"
      if [ -e "${d}" ]; then
        if [ "${DRY_RUN}" -eq 1 ]; then
          echo "[DryRun] Would purge data directory: ${d}"
        else
          rm -rf "${d}"
          echo "[Uninstall] Purged data directory: ${d}"
        fi
      fi
    done
  else
    echo "[Uninstall] Preserved state directory (${DATA_DIR}). Pass --purge-data to remove."
  fi

  echo "[Uninstall] Complete."
  exit 0
}

if [ "${UNINSTALL}" -eq 1 ]; then
  run_uninstall
fi

assert_safe_dir "${TARGET_DIR}" "target directory"
assert_safe_dir "${DATA_DIR}" "data directory"
check_node_version
validate_join_package "${JOIN_PACKAGE}"

echo "=================================================================="
echo " agy-family-control · macOS/Linux Installer (v${VERSION_LABEL})"
echo "=================================================================="

TMP_STAGE=""
cleanup_tmp() {
  if [ -n "${TMP_STAGE}" ] && [ -d "${TMP_STAGE}" ]; then
    rm -rf "${TMP_STAGE}"
  fi
}
trap cleanup_tmp EXIT

if [ "${FROM_RELEASE}" -eq 1 ] || [ -n "${ARCHIVE_PATH}" ]; then
  if [ "${DRY_RUN}" -eq 1 ]; then
    if [ -n "${ARCHIVE_PATH}" ]; then
      echo "[DryRun] Would verify SHA-256 and install archive: ${ARCHIVE_PATH}"
    else
      if [ "${RELEASE_VERSION}" = "latest" ]; then
        BASE_URL="https://github.com/${REPO}/releases/latest/download"
      else
        NORM_TAG="${RELEASE_VERSION}"
        case "${NORM_TAG}" in v*) ;; *) NORM_TAG="v${NORM_TAG}" ;; esac
        BASE_URL="https://github.com/${REPO}/releases/download/${NORM_TAG}"
      fi
      echo "[DryRun] Would download SHA256SUMS.txt and release archive from: ${BASE_URL}"
    fi
    echo "[DryRun] TargetDir : ${TARGET_DIR}"
    echo "[DryRun] DataDir   : ${DATA_DIR}"
    exit 0
  fi

  TMP_STAGE="$(mktemp -d "${TMPDIR:-/tmp}/agy-fc-release.XXXXXX")"
  LOCAL_ARCHIVE=""
  LOCAL_SHA=""
  LOCAL_SIG=""
  ASSET_NAME=""

  if [ -n "${ARCHIVE_PATH}" ]; then
    if [ ! -f "${ARCHIVE_PATH}" ]; then
      echo "[Error] Archive not found: ${ARCHIVE_PATH}" >&2
      exit 1
    fi
    LOCAL_ARCHIVE="${ARCHIVE_PATH}"
    ASSET_NAME="$(basename "${ARCHIVE_PATH}")"
    LOCAL_SHA="${CHECKSUMS_PATH:-$(dirname "${ARCHIVE_PATH}")/SHA256SUMS.txt}"
    LOCAL_SIG="${SIG_PATH:-${LOCAL_SHA}.sig}"
    if [ ! -f "${LOCAL_SHA}" ]; then
      echo "[Error] SHA256SUMS.txt not found at: ${LOCAL_SHA}" >&2
      exit 1
    fi
  else
    if ! command -v curl >/dev/null 2>&1; then
      echo "[Error] 'curl' is required for --from-release downloads." >&2
      exit 1
    fi
    if [ "${RELEASE_VERSION}" = "latest" ]; then
      BASE_URL="https://github.com/${REPO}/releases/latest/download"
    else
      NORM_TAG="${RELEASE_VERSION}"
      case "${NORM_TAG}" in v*) ;; *) NORM_TAG="v${NORM_TAG}" ;; esac
      BASE_URL="https://github.com/${REPO}/releases/download/${NORM_TAG}"
    fi
    LOCAL_SHA="${TMP_STAGE}/SHA256SUMS.txt"
    LOCAL_SIG="${TMP_STAGE}/SHA256SUMS.txt.sig"
    echo "[Release] Downloading SHA256SUMS.txt from ${BASE_URL}..."
    curl -fsSL "${BASE_URL}/SHA256SUMS.txt" -o "${LOCAL_SHA}"

    if [ -n "${AGY_FC_RELEASE_PUBKEY_SPKI_B64:-}" ]; then
      echo "[Release] Downloading SHA256SUMS.txt.sig from ${BASE_URL}..."
      curl -fsSL "${BASE_URL}/SHA256SUMS.txt.sig" -o "${LOCAL_SIG}"
    fi

    # Prefer portable .tar.gz if listed in SHA256SUMS.txt, otherwise fall back to universal release zip
    if grep -q 'agy-family-control-portable\.tar\.gz' "${LOCAL_SHA}"; then
      ASSET_NAME="agy-family-control-portable.tar.gz"
    else
      ASSET_NAME="agy-family-control-win-x64.zip"
    fi
    LOCAL_ARCHIVE="${TMP_STAGE}/${ASSET_NAME}"
    echo "[Release] Downloading ${ASSET_NAME}..."
    curl -fsSL "${BASE_URL}/${ASSET_NAME}" -o "${LOCAL_ARCHIVE}"
  fi

  verify_checksums_signature_if_configured "${LOCAL_SHA}" "${LOCAL_SIG}"

  if [ "${VERIFY_ATTESTATION}" -eq 1 ]; then
    if ! command -v gh >/dev/null 2>&1; then
      echo "[Error] 'gh' CLI is required when --verify-attestation is enabled." >&2
      exit 1
    fi
    echo "[Release] Verifying SLSA build attestation via gh attestation verify..."
    gh attestation verify "${LOCAL_ARCHIVE}" --repo "${REPO}"
    echo "[Release] SLSA attestation verified OK"
  fi

  # Older mawk lacks interval expressions. Strip only the terminal CR from CRLF manifests.
  EXPECTED_HASH="$(LC_ALL=C awk -v name="${ASSET_NAME}" '
    { sub(/\r$/, "") }
    NF == 2 && length($1) == 64 && $1 ~ /^[0-9a-fA-F]+$/ {
      fname = $2;
      sub(/^\*/, "", fname);
      n = split(fname, parts, "/");
      if (fname == name || parts[n] == name) { print tolower($1); exit }
    }
  ' "${LOCAL_SHA}")"
  if [ -z "${EXPECTED_HASH}" ]; then
    echo "[Error] Could not find SHA-256 entry for '${ASSET_NAME}' in ${LOCAL_SHA}." >&2
    exit 1
  fi
  ACTUAL_HASH="$(compute_sha256 "${LOCAL_ARCHIVE}")"
  if [ "${ACTUAL_HASH}" != "${EXPECTED_HASH}" ]; then
    echo "[Error] SHA-256 mismatch for ${ASSET_NAME}!" >&2
    echo "  Expected: ${EXPECTED_HASH}" >&2
    echo "  Actual  : ${ACTUAL_HASH}" >&2
    exit 1
  fi
  echo "[Release] SHA-256 verified OK (${ACTUAL_HASH})"

  EXTRACT_DIR="${TMP_STAGE}/extracted"
  extract_archive "${LOCAL_ARCHIVE}" "${EXTRACT_DIR}"
  if [ -f "${EXTRACT_DIR}/plugin.json" ]; then
    SOURCE_DIR="${EXTRACT_DIR}"
  else
    SUB_PLUGIN="$(find "${EXTRACT_DIR}" -maxdepth 2 -name plugin.json | head -n 1 || true)"
    if [ -z "${SUB_PLUGIN}" ]; then
      echo "[Error] Extracted archive does not contain plugin.json." >&2
      exit 1
    fi
    SOURCE_DIR="$(dirname "${SUB_PLUGIN}")"
  fi
else
  if [ -z "${SOURCE_DIR}" ]; then
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    if [ -f "${SCRIPT_DIR}/plugin.json" ]; then
      SOURCE_DIR="${SCRIPT_DIR}"
    elif [ -f "${SCRIPT_DIR}/../plugin.json" ]; then
      SOURCE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
    else
      echo "[Error] Could not locate plugin.json. Pass --source <dir> or --from-release." >&2
      exit 1
    fi
  fi
fi

# Verify required files (or run pnpm build if installing from unbuilt source repo)
REQUIRED_STATIC=(
  "plugin.json"
  "hooks.json"
  "mcp_config.json"
  "assets/logo.svg"
  "rules/AGENTS.md"
  "sidecars/monitor/sidecar.json"
  "sidecars/monitor/main.mjs"
  "sidecars/monitor/composer-hud-bridge.mjs"
  "sidecars/monitor/composer-hud-client.js"
  "sidecars/monitor/relaunch-antigravity.cmd"
  "sidecars/monitor/win32-toast.mjs"
  "sidecars/monitor/win32-vote-popup.mjs"
  "skills/family-control/SKILL.md"
  "LICENSE"
  "PRIVACY.md"
  "README.md"
)

for rel in "${REQUIRED_STATIC[@]}"; do
  if [ ! -f "${SOURCE_DIR}/${rel}" ]; then
    echo "[Error] Missing required plugin file: ${SOURCE_DIR}/${rel}" >&2
    exit 1
  fi
done

REQUIRED_DIST=(
  "integrity-manifest.json"
  "dist/hooks/hook-runner.mjs"
  "dist/hooks/sync-detached.mjs"
  "dist/mcp-app/server.mjs"
  "dist/mcp-app/app.html"
  "dist/cli/agy-family-control.mjs"
)

MISSING_DIST=0
for rel in "${REQUIRED_DIST[@]}"; do
  if [ ! -f "${SOURCE_DIR}/${rel}" ]; then
    MISSING_DIST=1
  fi
done

if [ "${MISSING_DIST}" -eq 1 ]; then
  if [ "${DRY_RUN}" -eq 1 ]; then
    echo "[DryRun] dist/ artifacts missing; would run 'pnpm build' in ${SOURCE_DIR}"
  elif [ -f "${SOURCE_DIR}/package.json" ] && command -v pnpm >/dev/null 2>&1; then
    echo "[Install] Building runtime dist/ artifacts via 'pnpm build'..."
    (cd "${SOURCE_DIR}" && pnpm build)
  else
    echo "[Error] Missing dist/ artifacts in ${SOURCE_DIR} and pnpm is unavailable to build them." >&2
    exit 1
  fi
fi

if [ -d "${TARGET_DIR}" ] && [ -n "$(ls -A "${TARGET_DIR}" 2>/dev/null || true)" ]; then
  if [ "${FORCE}" -ne 1 ]; then
    if [ "${DRY_RUN}" -eq 1 ]; then
      echo "[DryRun] Target directory exists (pass --force to upgrade): ${TARGET_DIR}"
    else
      echo "[Error] Target directory already exists: ${TARGET_DIR}. Re-run with --force to upgrade." >&2
      exit 1
    fi
  else
    if [ ! -f "${TARGET_DIR}/plugin.json" ] || ! grep -q '"name"[[:space:]]*:[[:space:]]*"agy-family-control"' "${TARGET_DIR}/plugin.json"; then
      echo "[Error] Refusing to overwrite non-plugin directory: ${TARGET_DIR}" >&2
      exit 1
    fi
  fi
fi

if [ "${DRY_RUN}" -eq 1 ]; then
  echo "[DryRun] SourceDir : ${SOURCE_DIR}"
  echo "[DryRun] TargetDir : ${TARGET_DIR}"
  echo "[DryRun] DataDir   : ${DATA_DIR}"
  if [ -n "${JOIN_PACKAGE}" ]; then
    echo "[DryRun] Would stage validated join URI hint into ${DATA_DIR}/pending-join.json"
  fi
  echo "[DryRun] Would copy clean runtime bundle (excluding assets/preview-*.png and *.map), initialize state dir, and validate with 'agy plugin validate --strict' when available."
  exit 0
fi

cleanup_stale_empty_stage_dirs() {
  local exclude_a="${1:-}"
  local exclude_b="${2:-}"
  shift 2 || true
  local root cand
  for root in "$@"; do
    [ -n "${root}" ] && [ -d "${root}" ] || continue
    for cand in "${root}"/.agy-stage-* "${root}"/.agy-previous-* "${root}"/.agy-prev-*; do
      [ -d "${cand}" ] && [ ! -L "${cand}" ] || continue
      if [ "${cand}" = "${exclude_a}" ] || [ "${cand}" = "${exclude_b}" ]; then
        continue
      fi
      # Never touch directories containing symlinks
      if [ -n "$(find "${cand}" -type l 2>/dev/null | head -n 1 || true)" ]; then
        continue
      fi
      # Remove immediately if zero files remain inside
      if [ -z "$(find "${cand}" -type f 2>/dev/null | head -n 1 || true)" ]; then
        rm -rf "${cand}" 2>/dev/null || true
        continue
      fi
      # Remove stale (>15 min) non-empty upgrade remnants only if they look like plugin bundles
      if [ -e "${cand}/plugin.json" ] || [ -e "${cand}/integrity-manifest.json" ] || [ -d "${cand}/dist" ] || [ -d "${cand}/sidecars" ]; then
        if "${NODE_BIN:-node}" -e 'const fs=require("node:fs");const st=fs.lstatSync(process.argv[1]);process.exit(Date.now()-st.mtimeMs>=15*60*1000?0:1)' "${cand}" 2>/dev/null; then
          rm -rf "${cand}" 2>/dev/null || true
        fi
      fi
    done
  done
}

# Stage outside `.../plugins/` when possible so live plugin watchers never scan `.agy-stage-*`
PARENT_DIR="$(dirname "${TARGET_DIR}")"
mkdir -p "${PARENT_DIR}"
STAGE_PARENT_DIR="${PARENT_DIR}"
if [ "$(basename "${PARENT_DIR}")" = "plugins" ]; then
  GRAND_PARENT_DIR="$(dirname "${PARENT_DIR}")"
  if [ -n "${GRAND_PARENT_DIR}" ] && [ -d "${GRAND_PARENT_DIR}" ] && [ -w "${GRAND_PARENT_DIR}" ]; then
    STAGE_PARENT_DIR="${GRAND_PARENT_DIR}"
  fi
fi
STAGE_DIR="$(mktemp -d "${STAGE_PARENT_DIR}/.agy-stage-XXXXXX")"
BACKUP_DIR=""
cleanup_all() {
  cleanup_tmp
  if [ -n "${STAGE_DIR:-}" ] && [ -d "${STAGE_DIR}" ]; then
    rm -rf "${STAGE_DIR}" 2>/dev/null || true
  fi
  if [ -n "${BACKUP_DIR:-}" ] && [ -d "${BACKUP_DIR}" ]; then
    rm -rf "${BACKUP_DIR}" 2>/dev/null || true
  fi
  cleanup_stale_empty_stage_dirs "${TARGET_DIR}" "" "${PARENT_DIR}" "${STAGE_PARENT_DIR}"
}
trap cleanup_all EXIT

for f in plugin.json hooks.json mcp_config.json integrity-manifest.json LICENSE PRIVACY.md README.md README.zh-CN.md CHANGELOG.md SECURITY.md THIRD_PARTY_NOTICES.md; do
  if [ -f "${SOURCE_DIR}/${f}" ]; then
    cp "${SOURCE_DIR}/${f}" "${STAGE_DIR}/${f}"
  fi
done

for d in assets dist rules sidecars skills; do
  if [ -d "${SOURCE_DIR}/${d}" ]; then
    cp -R "${SOURCE_DIR}/${d}" "${STAGE_DIR}/${d}"
  fi
done

if [ -f "${SOURCE_DIR}/install.sh" ]; then
  cp "${SOURCE_DIR}/install.sh" "${STAGE_DIR}/install.sh"
elif [ -f "${SOURCE_DIR}/scripts/install.sh" ]; then
  cp "${SOURCE_DIR}/scripts/install.sh" "${STAGE_DIR}/install.sh"
elif [ -f "${BASH_SOURCE[0]}" ]; then
  cp "${BASH_SOURCE[0]}" "${STAGE_DIR}/install.sh"
fi

# Exclude README preview screenshots, source maps, and OS junk; normalize POSIX read permissions
find "${STAGE_DIR}/assets" -maxdepth 1 -type f -name 'preview-*.png' -delete 2>/dev/null || true
find "${STAGE_DIR}" -type f \( -name '*.map' -o -name '.DS_Store' -o -name 'Thumbs.db' \) -delete 2>/dev/null || true
chmod -R u+rwX,go-w "${STAGE_DIR}" 2>/dev/null || true
[ -f "${STAGE_DIR}/install.sh" ] && chmod 755 "${STAGE_DIR}/install.sh" 2>/dev/null || true

if command -v agy >/dev/null 2>&1; then
  echo "[Install] Validating staged bundle with 'agy plugin validate --strict'..."
  VAL_OUT="$(agy plugin validate "${STAGE_DIR}" --strict 2>&1)" || {
    echo "${VAL_OUT}" >&2
    echo "[Error] agy plugin validate --strict failed." >&2
    exit 1
  }
  if [ -n "${VAL_OUT}" ]; then
    echo "${VAL_OUT}"
  fi
  if printf '%s' "${VAL_OUT}" | grep -q '⚠'; then
    echo "[Error] agy plugin validate --strict emitted warnings." >&2
    exit 1
  fi
fi

if [ -d "${TARGET_DIR}" ]; then
  BACKUP_DIR="$(mktemp -d "${STAGE_PARENT_DIR}/.agy-prev-XXXXXX")"
  rm -rf "${BACKUP_DIR}"
  # Shield the critical two-rename swap window from SIGHUP/SIGTERM/SIGINT if the host reloads MCP
  trap '' HUP TERM INT
  if mv "${TARGET_DIR}" "${BACKUP_DIR}"; then
    if mv "${STAGE_DIR}" "${TARGET_DIR}"; then
      STAGE_DIR=""
      rm -rf "${BACKUP_DIR}" 2>/dev/null || true
      BACKUP_DIR=""
    else
      mv "${BACKUP_DIR}" "${TARGET_DIR}" 2>/dev/null || true
      BACKUP_DIR=""
      trap - HUP TERM INT
      echo "[Error] Failed to swap upgraded plugin directory; restored previous version." >&2
      exit 1
    fi
  else
    BACKUP_DIR=""
    trap - HUP TERM INT
    echo "[Error] Failed to move existing plugin directory for upgrade." >&2
    exit 1
  fi
  trap - HUP TERM INT
else
  mv "${STAGE_DIR}" "${TARGET_DIR}"
  STAGE_DIR=""
fi

mkdir -p "${DATA_DIR}"
chmod 700 "${DATA_DIR}" 2>/dev/null || true

sync_t3_slot_links "${TARGET_DIR}"
sync_cli_bin_symlink "${TARGET_DIR}"

if [ -n "${JOIN_PACKAGE}" ]; then
  "${NODE_BIN:-node}" -e '
    const fs = require("node:fs");
    const path = require("node:path");
    const raw = process.argv[1].trim();
    const parsed = JSON.parse(Buffer.from(raw.slice("agy-join://v1/".length), "base64url").toString("utf8"));
    const out = {
      version: 1,
      joinUri: raw,
      endpointUrl: parsed.endpointUrl,
      familyId: parsed.familyId,
      ...(parsed.dashboardUrl ? { dashboardUrl: parsed.dashboardUrl } : {}),
      stagedAtIso: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(process.argv[2], "pending-join.json"), JSON.stringify(out, null, 2) + "\n", { mode: 0o600 });
  ' "${JOIN_PACKAGE}" "${DATA_DIR}"
fi

echo ""
echo "[Install] Successfully installed agy-family-control v${VERSION_LABEL} to '${TARGET_DIR}'."
if [ "${OS_NAME}" = "Linux" ] && [ -z "${DISPLAY:-}" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then
  echo "[Install] Headless Linux / Remote-SSH detected: hooks, MCP App, and CLI sync work natively without GUI/D-Bus; Composer HUD and OS keyring switching stay safely disabled."
fi
echo "[Next]    1. Open Antigravity -> Plugins Manager -> verify 'agy-family-control' is enabled."
echo "[Next]    2. Offline local-only mode works immediately! To connect a Family Hub, open MCP App"
echo "             'Family Quota Control' ('家庭配额控制') -> 'Sync & Safety' ('绑定与安全') tab,"
echo "             or run: agy-fc enroll (or node \"${TARGET_DIR}/dist/cli/agy-family-control.mjs\" enroll)"
echo "[Next]    3. To uninstall later, run: \"${TARGET_DIR}/install.sh\" --uninstall"
exit 0
