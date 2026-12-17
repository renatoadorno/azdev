#!/usr/bin/env bash
set -euo pipefail

REPO="renatoadorno/azdev"
INSTALL_DIR="${HOME}/.local/bin"
BINARY_NAME="azdev"

# Detect OS and architecture
OS="$(uname -s)"
ARCH="$(uname -m)"

if [[ "$OS" == "Darwin" && "$ARCH" == "arm64" ]]; then
  ASSET="azdev-darwin-arm64"
elif [[ "$OS" == "Linux" && "$ARCH" == "x86_64" ]]; then
  ASSET="azdev-linux-x64"
else
  echo "Unsupported platform: $OS $ARCH" >&2
  echo "Supported: Darwin arm64, Linux x86_64" >&2
  exit 1
fi

# Resolve version (latest release if not specified via AZDEV_VERSION env var)
VERSION="${AZDEV_VERSION:-}"
if [[ -z "$VERSION" ]]; then
  VERSION=$(curl -fsSL "https://api.github.com/repos/${REPO}/releases/latest" \
    | grep '"tag_name"' | sed 's/.*"tag_name": *"//;s/".*//')
fi

if [[ -z "$VERSION" ]]; then
  echo "Could not determine latest release version." >&2
  echo "Set AZDEV_VERSION=vX.Y.Z to specify a version manually." >&2
  exit 1
fi

BASE_URL="https://github.com/${REPO}/releases/download/${VERSION}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "Downloading azdev ${VERSION} for ${OS} ${ARCH}..."
curl -fsSL "${BASE_URL}/${ASSET}"   -o "${TMP_DIR}/${BINARY_NAME}"
curl -fsSL "${BASE_URL}/SHA256SUMS" -o "${TMP_DIR}/SHA256SUMS"

# Verify SHA256 (portable: sha256sum on Linux, shasum on macOS)
EXPECTED=$(grep " ${ASSET}" "${TMP_DIR}/SHA256SUMS" | awk '{print $1}')
if command -v sha256sum &>/dev/null; then
  ACTUAL=$(sha256sum "${TMP_DIR}/${BINARY_NAME}" | awk '{print $1}')
elif command -v shasum &>/dev/null; then
  ACTUAL=$(shasum -a 256 "${TMP_DIR}/${BINARY_NAME}" | awk '{print $1}')
elif [[ "${AZDEV_SKIP_VERIFY:-}" == "1" ]]; then
  echo "Warning: sha256sum / shasum not found — installing without verification (AZDEV_SKIP_VERIFY=1)" >&2
  ACTUAL="$EXPECTED"
else
  # An unverified binary is never installed silently: skipping is the user's explicit call.
  echo "Cannot verify the download: neither sha256sum nor shasum is installed." >&2
  echo "Install one (coreutils or perl), or run again with AZDEV_SKIP_VERIFY=1 to skip the check." >&2
  exit 1
fi

if [[ -z "$EXPECTED" || "$EXPECTED" != "$ACTUAL" ]]; then
  echo "SHA256 mismatch!" >&2
  echo "  Expected: ${EXPECTED:-<no entry for ${ASSET} in SHA256SUMS>}" >&2
  echo "  Got:      ${ACTUAL}" >&2
  exit 1
fi
echo "SHA256 verified."

mkdir -p "$INSTALL_DIR"
cp "${TMP_DIR}/${BINARY_NAME}" "${INSTALL_DIR}/${BINARY_NAME}"
chmod +x "${INSTALL_DIR}/${BINARY_NAME}"

# macOS kills a binary whose ad-hoc signature does not verify — exit 137, no output.
# The release is built on Linux, so re-sign locally when the check fails.
if [[ "$OS" == "Darwin" ]] && ! codesign --verify --strict "${INSTALL_DIR}/${BINARY_NAME}" 2>/dev/null; then
  echo "Signature did not verify; re-signing ad-hoc."
  codesign --force --sign - "${INSTALL_DIR}/${BINARY_NAME}"
fi

if ! "${INSTALL_DIR}/${BINARY_NAME}" --version >/dev/null 2>&1; then
  echo "Installed binary does not run: ${INSTALL_DIR}/${BINARY_NAME}" >&2
  exit 1
fi

echo "Installed: ${INSTALL_DIR}/${BINARY_NAME} ($("${INSTALL_DIR}/${BINARY_NAME}" --version))"
echo "Next: azdev config set orgUrl https://dev.azure.com/<org>, azdev config set project \"<project>\", then azdev login."

if [[ ":${PATH}:" != *":${INSTALL_DIR}:"* ]]; then
  echo ""
  echo "Note: ${INSTALL_DIR} is not in your PATH."
  echo "Add to your shell profile (~/.zshrc or ~/.bashrc):"
  echo "  export PATH=\"\$HOME/.local/bin:\$PATH\""
fi
