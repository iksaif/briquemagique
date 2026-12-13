#!/usr/bin/env bash
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.npm-global/bin:$PATH"

if ! command -v node >/dev/null 2>&1; then
  echo "❌ Node.js (v20+) est requis. Installez-le via https://nodejs.org ou 'brew install node'."
  read -r -p "Appuyez sur Entrée pour quitter..."
  exit 1
fi

echo "🧱 Démarrage de BriqueMagique..."
node src/server.mjs --open
