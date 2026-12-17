#!/bin/bash
# Double-clique sur ce fichier pour lancer Radar Avions (Mac).
cd "$(dirname "$0")"

# Node.js installé dans le dossier personnel (sans mot de passe administrateur)
export PATH="$PATH:$HOME/.local/node/bin"

if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "❌ Node.js n'est pas installé sur cet ordinateur."
  echo "   1. Va sur https://nodejs.org"
  echo "   2. Télécharge la version « LTS » et installe-la"
  echo "   3. Double-clique de nouveau sur ce fichier."
  echo ""
  read -n 1 -s -r -p "Appuie sur une touche pour fermer…"
  exit 1
fi

# Le serveur ouvre lui-même le navigateur sur http://radar-avions.localhost
OPEN_BROWSER=1 node server.js
