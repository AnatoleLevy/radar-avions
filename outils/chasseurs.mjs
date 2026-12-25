// =====================================================================
//  Avions de combat en 3D, sculptés d'après des plans cotés et des photos
//
//  node outils/chasseurs.mjs            refait tous les avions de ce type
//  node outils/chasseurs.mjs delta f22  seulement ceux-là
//  SORTIE=<dossier> pour écrire ailleurs que dans public/modeles (essais) ; VITE=1 pour un essai rapide, sans les ombres
//
//  sculpture.mjs : la « pâte à modeler » ; pieces.mjs : pilote, siège, train, tuyères, missiles ;
//  atelier.mjs : assemblage et écriture du fichier .glb ; chasse/ : les mesures, un fichier par avion.
//  La peinture (camouflage, cocardes, lignes de tôles) est faite dans la page, par public/chasse.js.
//  Modèles faits par ces programmes, domaine public (CC0). Aucune dépendance.
// =====================================================================
import fs from 'node:fs'; import { ecris } from './atelier.mjs';

const NOMS = fs.readdirSync(new URL('./chasse/', import.meta.url)).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4));
for (const n of process.argv.length > 2 ? process.argv.slice(2) : NOMS) {
  if (!NOMS.includes(n)) { console.error(`${n} : avion inconnu (${NOMS.join(', ')})`); process.exitCode = 1; continue; }
  const t = Date.now(), A = (await import(`./chasse/${n}.mjs`)).default();
  console.log(`  ${n} : formes en ${((Date.now() - t) / 1000).toFixed(1)} s, corps de ${A.triangles} triangles par moitié`); ecris(A);
}
