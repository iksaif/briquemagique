import { findBasePart } from './lego-catalog.mjs';

function formatInventoryForPrompt(setInventory = []) {
  if (!Array.isArray(setInventory) || setInventory.length === 0) return '';
  const shown = setInventory.slice(0, 60);
  const lines = shown.map(
    (it) =>
      `  - part_num: "${it.part_num}" | color_key: "${it.color_key}" (${it.color_label_fr}) | qté boîte: ${it.quantity} | ${it.part_name_en}`
  );
  const base = findBasePart(setInventory);
  const baseLine = base
    ? `\nPIÈCE DE BASE (à mettre OBLIGATOIREMENT en première pièce de l'étape 1) : part_num "${base.part_num}" | color_key "${base.color_key}" | ${base.part_name_en}\nAttention : une remorque (Trailer) n'est PAS le châssis du véhicule principal.\n`
    : '';
  return `
INVENTAIRE OFFICIEL EXACT DES PIÈCES DE CETTE BOÎTE (${setInventory.length} références réelles) :
${lines.join('\n')}
${baseLine}
RÈGLES STRICTES SUR LES PIÈCES ET L'ORDRE DE CONSTRUCTION :
1. Utilise EXCLUSIVEMENT les vraies pièces de l'inventaire ci-dessus (jamais plus que la quantité de la boîte, jamais un numéro inventé) en recopiant leur \`part_num\` EXACT (ex: "24911c04", "39926pr0003", "19440", "19451", etc.) et leur \`color_key\` exact !
2. Ne remplace JAMAIS une pièce moulée spéciale (châssis à roues, carrosserie, cabine, échelle, nacelle, gyrophare, tourelle, animal, figurine) par une simple brique générique. Donne-lui son vrai nom en français simple pour un enfant (ex: "Châssis blanc à 4 roues", "Cabine rouge du camion de pompiers", "Grande échelle grise", "Nacelle jaune", "Gyrophare lumineux").
3. ORDRE PHYSIQUE RÉALISTE (DU BAS VERS LE HAUT, COMME UNE VRAIE NOTICE LEGO) :
   - Étape 1 : TOUJOURS la base posée au sol (le châssis avec roues du véhicule principal, ou la base du bâtiment/arbre). Ne commence JAMAIS par une pièce qui va tout en haut (comme une nacelle, un toit ou un gyrophare) !
   - Étapes suivantes : ce qui se fixe directement sur la base (cabine, coffre, porte, murs, tronc), puis les mécanismes intermédiaires (tourelle pivotante, toit, gyrophare), puis ce qui s'accroche au sommet ou au bout (échelle puis nacelle au bout de l'échelle, lance), et enfin les accessoires secondaires / figurines / animaux.`;
}

export function buildLegoAnalysisPrompt({
  imagePath,
  sessionContext = null,
  lockedModel = null,
  lockedInventory = []
}) {
  const normalizedPath = imagePath.replace(/\\/g, '/');
  const invBlock = formatInventoryForPrompt(lockedInventory);

  const continuitySection = lockedModel
    ? `
MODÈLE CHOISI PAR L'ADULTE ET L'ENFANT :
- Nom : ${lockedModel.name_fr}
- Numéro officiel : ${lockedModel.set_number || 'Création libre'}
- Système : ${lockedModel.brick_system || 'duplo'}
${invBlock}
Si la photo montre la suite de CE set (ou un début compatible avec ses pièces), garde ce set exact comme \`model\`, génère un guide complet de 5 à 7 étapes (\`build_steps\`) du bas vers le haut, et place \`current_step_index\` à l'étape correspondant à ce qui reste à faire d'après la photo.
Si la photo montre CLAIREMENT un tout autre modèle (pièces, couleurs ou forme incompatibles avec ce set), n'impose PAS ce set : identifie le nouveau modèle dans \`model\` et propose ses \`alternatives\` comme pour un premier scan (l'application demandera à l'enfant s'il veut continuer l'ancien modèle ou recommencer avec le nouveau).`
    : sessionContext && sessionContext.model && sessionContext.status !== 'no_bricks'
      ? `
CONTEXTE PRÉCÉDENT :
- Modèle en cours : "${sessionContext.model.name_fr}" (Set: ${sessionContext.model.set_number || 'libre'})
- Précédemment observé : ${sessionContext.observed_summary_fr}
Si la photo montre la suite de cette construction, garde ce modèle et mets à jour \`current_step_index\` ; si c'est un tout autre assemblage, propose les nouveaux sets correspondants.`
      : '';

  return `Tu es "BriqueMagique", un assistant expert en sets LEGO DUPLO et LEGO System qui aide un parent et son enfant à identifier leur modèle et à le construire étape par étape.

ACTION IMMÉDIATE :
1. Lis uniquement l'image webcam située à ce chemin :
   ${normalizedPath}
   (N'écris et ne modifie aucun fichier. Sois rapide et direct.)

INSTRUCTIONS CLÉS :
1. **DUPLO vs LEGO** : Identifie si ce sont des briques **DUPLO** (prioritaire : gros plots creux, bords arrondis, bases de train/camion épaisses, briques imprimées yeux/chiffres/animaux) ou **LEGO System**.
2. **LISTE DE SETS CANDIDATS (\`alternatives\` + \`search_keywords_en\`)** :
   - Propose dans \`alternatives\` **4 à 6 sets officiels LEGO ou DUPLO plausibles** qui contiennent ces pièces/couleurs/roues/imprimés, avec leur vrai \`set_number\` (ex: "10954", "10874", "10915", "10969", "10981", "10909", "10913", "31129", etc.) et \`match_reason_fr\`.
   - Remplis \`search_keywords_en\` avec **3 à 5 mots-clés ANGLAIS** pour chercher dans le catalogue officiel Rebrickable (ex: \`["fire truck", "fire station", "truck"]\` ou \`["number train", "steam train", "train"]\`).
3. **GUIDE COMPLET ÉTAPE PAR ÉTAPE (\`build_steps\` + \`current_step_index\`)** :
   - Découpe la construction complète du modèle principal (\`model\`) **du bas vers le haut** (1: châssis/base au sol -> 2: corps/cabine -> 3: toit/mécanismes -> 4: sommet/figurines) en **4 à 6 étapes chronologiques réalistes** dans \`build_steps\`.
   - Décris les vraies pièces spécifiques du set (châssis à roues, cabine imprimée, échelle, nacelle, gyrophare, figurine...) et non de simples blocs génériques.
   - Indique dans \`current_step_index\` (0-based) l'index de la PROCHAINE étape à faire maintenant d'après la photo, et copie les pièces de cette étape dans \`next_pieces\`.
4. **SCHÉMA FINAL (\`silhouette_blocks\`)** :
   - 5 à 9 blocs sur une grille vue de face (X: 0..11, Y: 0..9 du bas vers le haut) illustrant le modèle final terminé.
5. Si AUCUNE brique n'est visible sur la photo, renvoie \`status: "no_bricks"\`, \`build_steps: []\`, \`next_pieces: []\`.
${continuitySection}

Réponds UNIQUEMENT avec le JSON conforme au schéma.`;
}

export function buildSelectedSetPlanPrompt({ setInfo, setInventory = [], imagePath = null }) {
  const hasPhoto = Boolean(imagePath);
  const normalizedPath = imagePath ? imagePath.replace(/\\/g, '/') : null;
  const invBlock = formatInventoryForPrompt(setInventory);

  return `Tu es "BriqueMagique", expert en notices officielles LEGO DUPLO et LEGO System.
L'adulte et l'enfant viennent de sélectionner précisément ce set officiel :
- Numéro de set : ${setInfo.set_number || 'Création libre'}
- Nom officiel : ${setInfo.official_name || setInfo.name_fr}
- Gamme : ${setInfo.theme || (setInfo.brick_system === 'lego' ? 'LEGO' : 'LEGO DUPLO')}
- Système : ${setInfo.brick_system || 'duplo'}
${setInfo.num_parts ? `- Nombre total de pièces : ${setInfo.num_parts}` : ''}
${invBlock}

${hasPhoto ? `Lis rapidement la dernière photo webcam (${normalizedPath}) uniquement pour estimer à quelle étape (\`current_step_index\`) ils en sont déjà. S'ils n'ont pas encore posé la base de ce set ou si la photo montre un autre début, mets \`current_step_index: 0\`.` : `Ils démarrent la construction dès le début : mets \`current_step_index: 0\`.`}

Génère :
1. \`model\` correspondant exactement à ce set #${setInfo.set_number || ''} (avec un joli nom français \`name_fr\`, \`final_description_fr\`, \`icon_emoji\` et \`silhouette_blocks\` de 6 à 9 blocs illustrant ce set terminé).
2. \`build_steps\` : découpe la construction de ce set en **5 à 7 étapes chronologiques réalistes du bas vers le haut** utilisant les VRAIES pièces de l'inventaire ci-dessus avec leur \`part_num\` exact (chaque étape avec \`title_fr\`, \`voice_message_fr\` chaleureux pour un enfant de 3-8 ans, et 2 à 4 \`pieces\` précises à chercher). Essaie de couvrir toutes les pièces principales de la boîte au fil des étapes !
3. \`next_pieces\` : les pièces de \`build_steps[current_step_index]\`.
4. \`search_keywords_en\` : 2 mots-clés anglais liés à ce set, et \`alternatives: []\`.

Réponds UNIQUEMENT avec le JSON conforme au schéma.`;
}
