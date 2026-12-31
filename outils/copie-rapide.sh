#!/bin/sh
# Copie rapide du site : la page seule, chez GitHub Pages (gratuit, ne s'endort jamais).
#   https://anatolelevy.github.io/radar-avions/
# Elle s'affiche tout de suite et demande les avions au serveur de Render (voir « apiBase » dans public/config.js).
#
# À lancer après chaque envoi du site :  sh outils/copie-rapide.sh          (prépare et envoie)
#                                        sh outils/copie-rapide.sh essai    (prépare seulement, n'envoie rien)
# La copie contient le dossier public/ de la dernière version enregistrée, sur la branche « gh-pages ». La branche main ne change pas.
set -e
cd "$(dirname "$0")/.."
ICI='https://anatolelevy.github.io/radar-avions/'
export GIT_INDEX_FILE="$(git rev-parse --git-dir)/index-copie"
trap 'rm -f "$GIT_INDEX_FILE"' EXIT
git read-tree 'HEAD:public'
# L'aperçu du lien (image et adresse) vient de la copie : celui de Render manquerait quand il dort
page=$(git show HEAD:public/index.html | sed "/property=\"og:/s#https://radar-avions.onrender.com/#$ICI#" | git hash-object -w --stdin)
git update-index --cacheinfo "100644,$page,index.html"
# Fichier vide : GitHub envoie les fichiers tels quels, sans les transformer
git update-index --add --cacheinfo "100644,$(git hash-object -w --stdin </dev/null),.nojekyll"
arbre=$(git write-tree)
avant=$(git ls-remote origin refs/heads/gh-pages | cut -f1)
[ -z "$avant" ] || git fetch -q origin gh-pages
if [ -n "$avant" ] && [ "$(git rev-parse "$avant^{tree}")" = "$arbre" ]; then echo "La copie est déjà à jour."; exit 0; fi
copie=$(git commit-tree "$arbre" ${avant:+-p "$avant"} -m "Copie de public/ ($(git rev-parse --short HEAD))")
echo "Copie prête : $copie ($(git ls-tree -r --name-only "$copie" | wc -l | tr -d ' ') fichiers)"
[ "$1" = essai ] || git push -q origin "$copie:refs/heads/gh-pages"
