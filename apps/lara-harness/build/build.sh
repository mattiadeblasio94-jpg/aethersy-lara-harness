#!/usr/bin/env bash
# =============================================================================
# Lara Harness — costruzione di una distribuzione self-contained.
#
# Fa tutto in una cartella temporanea: installa l'albero del harness (MIT),
# ci mette accanto il runtime Node Ufficiale della piattaforma richiesta, il
# launcher e i default di prodotto, poi crea l'archivio (e, su Linux, il .deb).
#
# Uso:  build.sh <linux|windows|macos> [arch]
#   arch: x64 (default) | arm64
#
# Variabili:
#   LARA_VERSION   versione di Lara Harness (default 0.1.0)
#   DSH_VERSION    versione di @deepseek-ai/dsh (default 0.2.2-rc.1)
#   NODE_VERSION   runtime Node da impacchettare (default 24.11.1)
#   OUT_DIR        dove scrivere gli archivi (default <repo>/console/downloads/lara-harness)
# =============================================================================
set -euo pipefail

OS="${1:?uso: build.sh <linux|windows|macos> [x64|arm64]}"
ARCH="${2:-x64}"
LARA_VERSION="${LARA_VERSION:-0.1.0}"
DSH_VERSION="${DSH_VERSION:-0.2.2-rc.1}"
NODE_VERSION="${NODE_VERSION:-24.11.1}"

QUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP="$(cd "$QUI/.." && pwd)"
REPO="$(cd "$APP/../.." && pwd)"
OUT_DIR="${OUT_DIR:-$REPO/console/downloads/lara-harness}"

NOME="lara-harness-${LARA_VERSION}-${OS}-${ARCH}"
LAVORO="$(mktemp -d)"
STAGE="$LAVORO/$NOME"

pulisci() { rm -rf "$LAVORO"; }
trap pulisci EXIT

log() { printf '\n[lara-harness] %s\n' "$*"; }

mkdir -p "$STAGE" "$OUT_DIR"

# -----------------------------------------------------------------------------
# 1. L'albero del harness (MIT): il launcher npm installa anche i bundle dei profili.
# -----------------------------------------------------------------------------
# I moduli nativi (node-addon-require-builtin) sono compilati per UNA piattaforma:
# se installo su x64 e impacchetto per arm64, il pacchetto si avvia e poi muore
# ("No usable native binding"). npm va forzato alla piattaforma di destinazione.
case "${OS}-${ARCH}" in
  linux-x64)     NPM_OS=linux;  NPM_CPU=x64 ;;
  linux-arm64)   NPM_OS=linux;  NPM_CPU=arm64 ;;
  windows-x64)   NPM_OS=win32;  NPM_CPU=x64 ;;
  macos-arm64)   NPM_OS=darwin; NPM_CPU=arm64 ;;
  macos-x64)     NPM_OS=darwin; NPM_CPU=x64 ;;
  *) echo "Combinazione non gestita: ${OS}-${ARCH}"; exit 1 ;;
esac

log "Installo @deepseek-ai/dsh@${DSH_VERSION} per ${NPM_OS}/${NPM_CPU}…"
npm install --prefix "$STAGE" --omit=dev --no-audit --no-fund \
  --os="$NPM_OS" --cpu="$NPM_CPU" "@deepseek-ai/dsh@${DSH_VERSION}" >/dev/null

# Il manifest del profilo web viene creato al primo avvio: qui non serve.
test -f "$STAGE/node_modules/@deepseek-ai/dsh/lib/bin.js" || { echo "Harness non installato correttamente"; exit 1; }

# -----------------------------------------------------------------------------
# 2. Launcher, default di prodotto, licenze, manifest.
# -----------------------------------------------------------------------------
mkdir -p "$STAGE/bin" "$STAGE/data" "$STAGE/LICENSES"
cp "$APP/bin/lara.js" "$STAGE/bin/lara.js"
cp "$APP/bin/lara.cmd" "$STAGE/bin/lara.cmd"
cp "$APP/data/cordis.patch.yml" "$STAGE/data/cordis.patch.yml"

# Licenza del harness (MIT) e attribuzione: obbligatorie per la ridistribuzione.
cp "$STAGE/node_modules/@deepseek-ai/dsh/LICENSE" "$STAGE/LICENSES/DeepSeek-Harness-MIT.txt"
cp "$APP/LICENSES/ATTRIBUZIONE.md" "$STAGE/LICENSES/ATTRIBUZIONE.md"

cat > "$STAGE/lara-harness.json" <<JSON
{
  "nome": "Lara Harness",
  "versione": "${LARA_VERSION}",
  "harness": "${DSH_VERSION}",
  "piattaforma": "${OS}-${ARCH}",
  "node": "${NODE_VERSION}",
  "aggiornamenti": "https://platform.aethersy.online/harness"
}
JSON

# -----------------------------------------------------------------------------
# 3. Rebranding dei punti visibili (solo testo, nessuna modifica ai pacchetti).
# -----------------------------------------------------------------------------
log "Ribrandizzo i punti visibili…"
FRONTEND="$STAGE/node_modules/@deepseek-ai/dsh-web-frontend/dist"
if [ -d "$FRONTEND" ]; then
  # Titolo della pagina: sostituzione mirata, reversibile e senza rompere il bundle.
  find "$FRONTEND" -maxdepth 1 -type f -name 'index.html' -print0 2>/dev/null |
    xargs -0 -r sed -i 's#<title>DeepSeek Harness</title>#<title>Lara Harness</title>#g'
  # Se il nome compare in chiaro nei bundle client, si sostituisce l'etichetta visibile.
  find "$FRONTEND" -type f -name '*.js' -print0 2>/dev/null |
    xargs -0 -r sed -i 's#DeepSeek Harness#Lara Harness#g'
fi

# -----------------------------------------------------------------------------
# 4. Runtime Node ufficiale della piattaforma.
# -----------------------------------------------------------------------------
base="https://nodejs.org/dist/v${NODE_VERSION}"
log "Scarico il runtime Node ${NODE_VERSION} per ${OS}-${ARCH}…"
case "$OS" in
  linux)
    file="node-v${NODE_VERSION}-linux-${ARCH}.tar.gz"
    curl -fsSL "$base/$file" -o "$LAVORO/node.tgz"
    tar -xzf "$LAVORO/node.tgz" -C "$LAVORO"
    cp "$LAVORO/node-v${NODE_VERSION}-linux-${ARCH}/bin/node" "$STAGE/node"
    chmod +x "$STAGE/node"
    ;;
  macos)
    file="node-v${NODE_VERSION}-darwin-${ARCH}.tar.gz"
    curl -fsSL "$base/$file" -o "$LAVORO/node.tgz"
    tar -xzf "$LAVORO/node.tgz" -C "$LAVORO"
    cp "$LAVORO/node-v${NODE_VERSION}-darwin-${ARCH}/bin/node" "$STAGE/node"
    chmod +x "$STAGE/node"
    ;;
  windows)
    file="node-v${NODE_VERSION}-win-${ARCH}.zip"
    curl -fsSL "$base/$file" -o "$LAVORO/node.zip"
    (cd "$LAVORO" && unzip -q node.zip)
    cp "$LAVORO/node-v${NODE_VERSION}-win-${ARCH}/node.exe" "$STAGE/node.exe"
    ;;
  *)
    echo "Piattaforma sconosciuta: $OS (usa linux, windows, macos)"; exit 1 ;;
esac

# -----------------------------------------------------------------------------
# 5. Archivi.
# -----------------------------------------------------------------------------
log "Creo l'archivio…"
case "$OS" in
  windows)
    (cd "$LAVORO" && zip -qr -1 "$OUT_DIR/${NOME}.zip" "$NOME")
    ARTEFATTO="$OUT_DIR/${NOME}.zip"
    ;;
  *)
    tar -C "$LAVORO" --numeric-owner -czf "$OUT_DIR/${NOME}.tar.gz" "$NOME"
    ARTEFATTO="$OUT_DIR/${NOME}.tar.gz"
    ;;
esac

# -----------------------------------------------------------------------------
# 6. Pacchetto .deb (solo Linux): installa in /opt/lara-harness + comando `lara`.
# -----------------------------------------------------------------------------
if [ "$OS" = "linux" ]; then
  log "Costruisco il pacchetto .deb…"
  DEB="$LAVORO/deb"
  mkdir -p "$DEB/DEBIAN" "$DEB/opt" "$DEB/usr/bin" "$DEB/usr/share/applications"
  cp -a "$STAGE" "$DEB/opt/lara-harness"
  chmod +x "$DEB/opt/lara-harness/bin/lara.js" "$DEB/opt/lara-harness/node"
  # Comando di sistema: uno script vero (un symlink assoluto sarebbe morto nella
  # cartella di build e `chmod` fallirebbe).
  cat > "$DEB/usr/bin/lara" <<'LANCIA'
#!/bin/sh
exec /opt/lara-harness/node /opt/lara-harness/bin/lara.js "$@"
LANCIA
  chmod 755 "$DEB/usr/bin/lara"

  cat > "$DEB/DEBIAN/control" <<CTRL
Package: lara-harness
Version: ${LARA_VERSION}
Section: utils
Priority: optional
Architecture: $( [ "$ARCH" = "arm64" ] && echo arm64 || echo amd64 )
Maintainer: Aethersy <supporto@aethersy.online>
Description: Lara Harness - l'assistente Aethersy sul tuo computer
 Interfaccia web locale di Lara (basata su DeepSeek Harness, licenza MIT).
 Avvio: lara
CTRL

  cat > "$DEB/usr/share/applications/lara-harness.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Lara Harness
Comment= L'assistente Aethersy sul tuo computer
Exec=/opt/lara-harness/node /opt/lara-harness/bin/lara.js
Terminal=true
Categories=Development;Utility;
DESK

  # dpkg-deb vuole permessi leggibili sulla cartella di controllo (umask stretto no).
  chmod 755 "$DEB" "$DEB/DEBIAN" 2>/dev/null || true
  dpkg-deb --build --root-owner-group "$DEB" "$OUT_DIR/lara-harness_${LARA_VERSION}_$( [ "$ARCH" = "arm64" ] && echo arm64 || echo amd64 ).deb" >/dev/null
fi

# -----------------------------------------------------------------------------
# 7. Impronte e manifest per la piattaforma.
# -----------------------------------------------------------------------------
log "Calcolo le impronte…"
(cd "$OUT_DIR" && sha256sum lara-harness-* > SHA256SUMS.txt)

log "Fatto:"
ls -lh "$OUT_DIR" | sed '1d'
