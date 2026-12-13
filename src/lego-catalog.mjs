import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

export const COLOR_PALETTE = {
  red:         { label_fr: 'Rouge',        hex: '#E3000B', top: '#FF2A32', side: '#B80008', blColor: 5,   text: '#FFFFFF' },
  blue:        { label_fr: 'Bleu',         hex: '#0055BF', top: '#2476E6', side: '#003E8F', blColor: 7,   text: '#FFFFFF' },
  yellow:      { label_fr: 'Jaune',        hex: '#FFD500', top: '#FFE347', side: '#D9AE00', blColor: 3,   text: '#1E2430' },
  green:       { label_fr: 'Vert',         hex: '#008E3C', top: '#18B255', side: '#006B2D', blColor: 6,   text: '#FFFFFF' },
  lime:        { label_fr: 'Vert clair',   hex: '#9ACA3C', top: '#B6E258', side: '#78A322', blColor: 34,  text: '#1E2430' },
  orange:      { label_fr: 'Orange',       hex: '#FF7E14', top: '#FF9B42', side: '#D66100', blColor: 4,   text: '#1E2430' },
  white:       { label_fr: 'Blanc',        hex: '#F4F6F9', top: '#FFFFFF', side: '#D5DCE6', blColor: 1,   text: '#1E2430' },
  black:       { label_fr: 'Noir',         hex: '#252A32', top: '#3B424F', side: '#15181D', blColor: 11,  text: '#FFFFFF' },
  cyan:        { label_fr: 'Bleu clair',   hex: '#36AEBF', top: '#5BCBE0', side: '#238896', blColor: 156, text: '#1E2430' },
  navy:        { label_fr: 'Bleu foncé',   hex: '#19355E', top: '#284E85', side: '#0F223E', blColor: 63,  text: '#FFFFFF' },
  pink:        { label_fr: 'Rose',         hex: '#F472B6', top: '#FF96CC', side: '#CC4E90', blColor: 104, text: '#1E2430' },
  purple:      { label_fr: 'Violet',       hex: '#8438A4', top: '#A355C4', side: '#63257D', blColor: 89,  text: '#FFFFFF' },
  brown:       { label_fr: 'Marron',       hex: '#6B3F26', top: '#8A5435', side: '#4D2B19', blColor: 88,  text: '#FFFFFF' },
  tan:         { label_fr: 'Beige',        hex: '#DEC69C', top: '#EFE0C2', side: '#BA9F72', blColor: 2,   text: '#1E2430' },
  gray:        { label_fr: 'Gris clair',   hex: '#9BA1A8', top: '#B8BEC6', side: '#7A8087', blColor: 86,  text: '#1E2430' },
  dark_gray:   { label_fr: 'Gris foncé',   hex: '#595F66', top: '#737A82', side: '#40454A', blColor: 85,  text: '#FFFFFF' },
  transparent: { label_fr: 'Transparent',  hex: '#BCE8FA', top: '#E0F6FF', side: '#8CCBE3', blColor: 12,  text: '#1E2430' }
};

const CANONICAL_PARTS = {
  duplo: {
    'brick:2x2': '3437',
    'brick:2x3': '3011',
    'brick:2x4': '3011',
    'brick:2x6': '2300',
    'brick:2x8': '4199',
    'curved:2x3': '2302',
    'curved:2x2': '98222',
    'slope:2x2': '98222',
    'slope:2x3': '2302',
    'round:2x2': '98233',
    'flower:2x2': '6510',
    'plate:2x4': '51262',
    'plate:4x4': '4672',
    'arch:2x4': '2339'
  },
  lego: {
    'brick:1x1': '3005',
    'brick:1x2': '3004',
    'brick:1x3': '3622',
    'brick:1x4': '3010',
    'brick:1x6': '3009',
    'brick:2x2': '3003',
    'brick:2x3': '3002',
    'brick:2x4': '3001',
    'brick:2x6': '2456',
    'brick:2x8': '3007',
    'plate:1x2': '3023',
    'plate:1x4': '3710',
    'plate:2x2': '3022',
    'plate:2x3': '3021',
    'plate:2x4': '3020',
    'plate:2x6': '3795',
    'slope:1x2': '85984',
    'slope:2x2': '3039',
    'slope:2x3': '3038',
    'slope:2x4': '3037',
    'round:1x1': '3062b',
    'round:2x2': '3941',
    'arch:1x4': '3659'
  }
};

const FR_TO_EN_SYNONYMS = {
  train: ['train', 'locomotive', 'steam', 'number'],
  vapeur: ['steam', 'train'],
  chiffre: ['number', 'count'],
  chiffres: ['number', 'count'],
  compter: ['count', 'number'],
  alphabet: ['alphabet', 'letter'],
  lettres: ['alphabet'],
  pompier: ['fire', 'rescue', 'truck', 'engine', 'station'],
  pompiers: ['fire', 'rescue', 'truck', 'station'],
  camion: ['truck', 'lorry'],
  voiture: ['car', 'race', 'vehicle'],
  course: ['race', 'car'],
  police: ['police', 'patrol'],
  tracteur: ['tractor', 'farm'],
  ferme: ['farm', 'barn', 'tractor', 'animal'],
  grange: ['barn', 'farm'],
  animal: ['animal', 'animals', 'pet', 'zoo', 'wild'],
  animaux: ['animals', 'animal', 'wild', 'farm', 'zoo'],
  chien: ['dog', 'puppy', 'pet'],
  chiot: ['puppy', 'dog'],
  chat: ['cat', 'kitten', 'pet'],
  cheval: ['horse', 'pony', 'stable'],
  poney: ['pony', 'horse'],
  dinosaure: ['dino', 'dinosaur', 'rex', 'jurassic', 'triceratops'],
  dino: ['dino', 'dinosaur', 'rex'],
  carotte: ['carrot', 'growing', 'garden'],
  jardin: ['garden', 'organic', 'flower', 'growing'],
  fleur: ['flower', 'garden'],
  maison: ['house', 'home', 'family'],
  famille: ['family', 'house'],
  chateau: ['castle', 'princess', 'knight'],
  princesse: ['princess', 'castle', 'frozen', 'belle', 'ariel'],
  chantier: ['construction', 'bulldozer', 'wrecking', 'crane', 'digger', 'truck'],
  pelleteuse: ['digger', 'excavator', 'construction'],
  grue: ['crane', 'construction'],
  bulldozer: ['bulldozer', 'construction'],
  avion: ['plane', 'airplane', 'airport'],
  aeroport: ['airport', 'plane'],
  helicoptere: ['helicopter', 'rescue'],
  bateau: ['boat', 'ship', 'submarine', 'bath'],
  bain: ['bath', 'floating', 'island', 'boat'],
  fusee: ['rocket', 'space', 'shuttle'],
  espace: ['space', 'shuttle', 'rocket'],
  coeur: ['heart', 'box'],
  boite: ['box', 'brick', 'deluxe', 'creative'],
  baril: ['box', 'brick', 'container'],
  camping: ['camper', 'camping', 'van', 'adventure'],
  tigre: ['tiger', 'majestic'],
  lion: ['lion'],
  elephant: ['elephant'],
  girafe: ['giraffe'],
  panda: ['panda'],
  licorne: ['unicorn'],
  dragon: ['dragon'],
  spiderman: ['spider-man', 'spider', 'miles'],
  spider: ['spider-man', 'spider'],
  batman: ['batman', 'batcave', 'batmobile'],
  mickey: ['mickey', 'minnie', 'disney'],
  minnie: ['minnie', 'mickey'],
  cars: ['mcqueen', 'mater', 'cars'],
  flash: ['mcqueen', 'cars']
};

// Map French piece words to English Rebrickable part descriptions for semantic matching
const PIECE_WORD_TO_EN = [
  [/nacelle|panier|corbeille/i, /\bbasket\b/i],
  [/[eé]chelle/i, /\bladder\b/i],
  [/sir[eè]ne|gyrophare|lumineu/i, /\bsiren\b|\blight\b/i],
  [/lance|tuyau|treuil/i, /\bwinch\b|\bnozzle\b|\bhose\b/i],
  [/tourelle|pivot/i, /\bturntable\b/i],
  [/remorque/i, /\btrailer\b|\bflatbed\b/i],
  [/ch[aâ]ssis|roues|base.*roue|wagon/i, /\bcar base\b|\bwheels\b|\btrain base\b|\btrailer\b/i],
  [/cabine|carrosserie|avant.*camion/i, /\btruck body\b|\bcab\b/i],
  [/porte|porti[eè]re/i, /\bdoor\b/i],
  [/coffre|compartiment|conteneur/i, /\bcontainer\b/i],
  [/chat|chaton/i, /\bcat\b|\bkitten\b/i],
  [/chien|chiot/i, /\bdog\b|\bpuppy\b/i],
  [/pompier|personnage|conducteur|figurine|enfant|gar[cç]on|fille/i, /\bfigure\b/i],
  [/fleur|feuille|plante/i, /\bflower\b|\bplant\b|\bleaf\b/i],
  [/fen[eê]tre/i, /\bwindow\b/i],
  [/toit|arrondi|courb/i, /\bcurved\b|\broof\b|\bslope\b/i],
  [/rond|cylindr|chemin[eé]e|tronc/i, /\bround\b|\bcylinder\b/i]
];

export function mapRebrickableColorToKey(colorNameEn = '', rgbHex = '', isTrans = false) {
  const n = colorNameEn.toLowerCase();
  if (isTrans && /clear|white/i.test(n)) return { key: 'transparent', label_fr: 'Transparent' };
  if (/yellow/i.test(n)) return { key: 'yellow', label_fr: 'Jaune' };
  if (/orange|coral/i.test(n)) return { key: 'orange', label_fr: 'Orange' };
  if (/lime|chartreuse|bright green|spring/i.test(n)) return { key: 'lime', label_fr: 'Vert clair' };
  if (/green|olive/i.test(n)) return { key: 'green', label_fr: 'Vert' };
  if (/azure|medium blue|light.*blue|aqua|turquoise|teal|cyan/i.test(n)) return { key: 'cyan', label_fr: 'Bleu clair' };
  if (/dark blue|navy/i.test(n)) return { key: 'navy', label_fr: isTrans ? 'Bleu transparent' : 'Bleu foncé' };
  if (/blue/i.test(n)) return { key: 'blue', label_fr: isTrans ? 'Bleu transparent' : 'Bleu' };
  if (/pink|magenta|lavender|rose/i.test(n)) return { key: 'pink', label_fr: 'Rose' };
  if (/purple|violet|lilac/i.test(n)) return { key: 'purple', label_fr: 'Violet' };
  if (/nougat|brown|reddish brown|umber|sienna/i.test(n)) return { key: 'brown', label_fr: 'Marron' };
  if (/tan|beige|flesh|sand/i.test(n)) return { key: 'tan', label_fr: 'Beige' };
  if (/red|crimson|maroon|burgundy/i.test(n)) return { key: 'red', label_fr: 'Rouge' };
  if (/white|milky/i.test(n)) return { key: 'white', label_fr: 'Blanc' };
  if (/black/i.test(n)) return { key: 'black', label_fr: 'Noir' };
  if (/dark.*gray|dark.*grey|titanium|gunmetal/i.test(n)) return { key: 'dark_gray', label_fr: 'Gris foncé' };
  if (/gray|grey|silver|chrome/i.test(n)) return { key: 'gray', label_fr: 'Gris clair' };
  return { key: 'red', label_fr: colorNameEn || 'Coloré' };
}

/**
 * Generates a simple child-friendly French name from an official English Rebrickable part name
 * when constructing the full box inventory checklist.
 */
export function translatePartNameSimpleFr(partNameEn = '', colorLabelFr = '') {
  const n = partNameEn;
  const col = colorLabelFr ? ` ${colorLabelFr.toLowerCase()}` : '';
  if (/crane basket|basket/i.test(n)) return `Nacelle${col}`;
  if (/\bladder\b/i.test(n)) return `Échelle${col}`;
  if (/\bsiren\b/i.test(n)) return `Gyrophare lumineux`;
  if (/winch|nozzle|hose/i.test(n)) return `Enrouleur et lance${col}`;
  if (/turntable/i.test(n)) return `Base pivotante${col}`;
  if (/truck body/i.test(n)) return `Cabine avant du camion${col}`;
  if (/trailer flatbed|trailer/i.test(n)) return `Châssis remorque à roues${col}`;
  if (/car base|train base|wheels/i.test(n)) return `Châssis avec roues${col}`;
  if (/container.*door|\bdoor\b/i.test(n)) return `Porte basculante${col}`;
  if (/container box/i.test(n)) return `Coffre de camion${col}`;
  if (/animal cat|kitten/i.test(n)) return `Petit chat${col}`;
  if (/animal dog|puppy/i.test(n)) return `Petit chien${col}`;
  if (/\bfigure\b/i.test(n)) {
    if (/firefighter/i.test(n)) return `Figurine Pompier`;
    return `Personnage Duplo`;
  }
  if (/cat eating fish|print/i.test(n) && /brick/i.test(n)) {
    const dim = n.match(/(\d+)\s*x\s*(\d+)/i);
    return `Brique décorée${dim ? ` ${dim[1]}×${dim[2]}` : ''}${col}`;
  }
  if (/plate round/i.test(n)) {
    const dim = n.match(/(\d+)\s*x\s*(\d+)/i);
    return `Plaque arrondie${dim ? ` ${dim[1]}×${dim[2]}` : ''}${col}`;
  }
  if (/brick round/i.test(n)) return `Brique ronde${col}`;
  if (/curved/i.test(n)) {
    const dim = n.match(/(\d+)\s*x\s*(\d+)/i);
    return `Brique courbée${dim ? ` ${dim[1]}×${dim[2]}` : ''}${col}`;
  }
  if (/\bplate\b/i.test(n)) {
    const dim = n.match(/(\d+)\s*x\s*(\d+)/i);
    return `Plaque${dim ? ` ${dim[1]}×${dim[2]}` : ''}${col}`;
  }
  if (/\bbrick\b/i.test(n)) {
    const dim = n.match(/(\d+)\s*x\s*(\d+)/i);
    return `Brique${dim ? ` ${dim[1]}×${dim[2]}` : ''}${col}`;
  }
  return `Pièce${col}`;
}

export function normalizeSetNumber(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(/(\d{4,6})(?:-(\d+))?/);
  if (!match) return null;
  const digits = match[1];
  const variant = match[2] || '1';
  return {
    digits,
    full: `${digits}-${variant}`
  };
}

export function inferCanonicalPartNum(piece, brickSystem = 'duplo') {
  if (piece.part_num && /^[a-z0-9]{3,16}$/i.test(piece.part_num.trim())) {
    return piece.part_num.trim().toLowerCase();
  }
  const sys = brickSystem === 'lego' ? 'lego' : 'duplo';
  const w = Math.min(piece.studs_width || 2, piece.studs_length || 2);
  const l = Math.max(piece.studs_width || 2, piece.studs_length || 2);
  const table = CANONICAL_PARTS[sys] || CANONICAL_PARTS.duplo;
  return table[`${piece.shape}:${w}x${l}`] || null;
}

export function getSetCandidateUrls(setNumber, directImgUrl = null) {
  const urls = [];
  if (directImgUrl && /^https?:\/\//i.test(directImgUrl)) {
    urls.push(directImgUrl);
  }
  const norm = normalizeSetNumber(setNumber);
  if (!norm) return urls;
  urls.push(
    `https://cdn.rebrickable.com/media/sets/${norm.full}.jpg`,
    `https://images.brickset.com/sets/large/${norm.full}.jpg`,
    `https://images.brickset.com/sets/images/${norm.full}.jpg`,
    `https://img.bricklink.com/ItemImage/SN/0/${norm.full}.png`
  );
  return [...new Set(urls)];
}

export function getPartCandidateUrls(partNum, colorKey, directElementImgUrl = null) {
  const urls = [];
  if (directElementImgUrl && /^https?:\/\//i.test(directElementImgUrl)) {
    urls.push(directElementImgUrl);
  }
  if (partNum) {
    const palette = COLOR_PALETTE[colorKey] || COLOR_PALETTE.red;
    urls.push(
      `https://img.bricklink.com/ItemImage/PN/${palette.blColor}/${partNum}.png`,
      `https://cdn.rebrickable.com/media/parts/ldraw/${palette.blColor}/${partNum}.png`
    );
  }
  return [...new Set(urls)];
}

function parseCsvLine(line) {
  const fields = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function stripAccents(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function expandSearchTokens(rawQuery) {
  const cleaned = stripAccents(rawQuery).replace(/[^a-z0-9\s-]/g, ' ');
  const rawTokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);
  const groups = [];
  for (const tok of rawTokens) {
    if (['duplo', 'lego', 'set', 'le', 'la', 'les', 'de', 'des'].includes(tok)) {
      continue;
    }
    const synonyms = FR_TO_EN_SYNONYMS[tok] ? [tok, ...FR_TO_EN_SYNONYMS[tok]] : [tok];
    groups.push([...new Set(synonyms)]);
  }
  return groups;
}

/**
 * In-memory catalog of all ~15,700 official retail LEGO and DUPLO sets + exact per-set part inventories!
 */
export class OfficialSetCatalog {
  constructor(catalogDir, options = {}) {
    this.catalogDir = catalogDir;
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.loaded = false;
    this.loadingPromise = null;
    this.setsByDigits = new Map();
    this.setsByFull = new Map();
    this.allSets = [];

    // Inventory tables (loaded on demand when a set's exact parts are needed)
    this.invLoaded = false;
    this.invLoadingPromise = null;
    this.colorsById = new Map();
    this.partsByNum = new Map();
    this.inventoriesBySetFull = new Map();
    this.invPartsBuffer = null;
    this.setInventoryCache = new Map();
  }

  async ensureLoaded() {
    if (this.loaded) return true;
    if (this.loadingPromise) return this.loadingPromise;
    this.loadingPromise = this._loadInternal().finally(() => {
      this.loadingPromise = null;
    });
    return this.loadingPromise;
  }

  async ensureInventoryLoaded() {
    await this.ensureLoaded();
    if (this.invLoaded) return true;
    if (this.invLoadingPromise) return this.invLoadingPromise;
    this.invLoadingPromise = this._loadInventoryTables().finally(() => {
      this.invLoadingPromise = null;
    });
    return this.invLoadingPromise;
  }

  async _ensureCsvFile(fileName, remoteUrl, timeoutMs = 15000) {
    await fs.mkdir(this.catalogDir, { recursive: true });
    const fullPath = path.join(this.catalogDir, fileName);
    if (fsSync.existsSync(fullPath)) {
      const stat = await fs.stat(fullPath);
      if (stat.size > 1000) return fullPath;
    }
    if (!this.fetchImpl) return null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const resp = await this.fetchImpl(remoteUrl, { signal: controller.signal });
      clearTimeout(timer);
      if (!resp.ok) return null;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length > 1000) {
        await fs.writeFile(fullPath, buf);
        return fullPath;
      }
    } catch {
      // Offline or blocked
    }
    return null;
  }

  async _loadInternal() {
    const [themesPath, setsPath] = await Promise.all([
      this._ensureCsvFile('themes.csv.gz', 'https://cdn.rebrickable.com/media/downloads/themes.csv.gz'),
      this._ensureCsvFile('sets.csv.gz', 'https://cdn.rebrickable.com/media/downloads/sets.csv.gz')
    ]);
    if (!themesPath || !setsPath) return false;

    try {
      const themesText = zlib.gunzipSync(await fs.readFile(themesPath)).toString('utf8');
      const themeMap = new Map();
      for (const line of themesText.split(/\r?\n/).slice(1)) {
        if (!line) continue;
        const [id, name, parentId] = parseCsvLine(line);
        themeMap.set(id, { id, name, parentId });
      }

      const isDuploTheme = (themeId) => {
        let cur = themeMap.get(themeId);
        let guard = 0;
        while (cur && guard++ < 8) {
          if (/duplo|primo|quatro/i.test(cur.name)) return true;
          cur = cur.parentId ? themeMap.get(cur.parentId) : null;
        }
        return false;
      };

      const setsText = zlib.gunzipSync(await fs.readFile(setsPath)).toString('utf8');
      const all = [];
      for (const line of setsText.split(/\r?\n/).slice(1)) {
        if (!line) continue;
        const [setNumFull, name, yearStr, themeId, numPartsStr, imgUrl] = parseCsvLine(line);
        const match = setNumFull.match(/^(\d{4,6})-(\d+)$/);
        if (!match) continue;
        const digits = match[1];
        const variant = match[2];
        const year = Number(yearStr) || 0;
        const numParts = Number(numPartsStr) || 0;
        if (numParts < 2) continue;

        const themeObj = themeMap.get(themeId);
        const duplo = isDuploTheme(themeId);
        const record = {
          set_number: digits,
          full_set_num: setNumFull,
          name,
          name_norm: stripAccents(name),
          year,
          num_parts: numParts,
          theme: duplo ? `LEGO DUPLO${themeObj && themeObj.name !== 'Duplo' ? ` • ${themeObj.name}` : ''}` : `LEGO ${themeObj?.name || ''}`.trim(),
          brick_system: duplo ? 'duplo' : 'lego',
          img_url: imgUrl || `https://cdn.rebrickable.com/media/sets/${setNumFull}.jpg`,
          instructions_url: `https://www.lego.com/fr-fr/service/building-instructions/${digits}`
        };

        all.push(record);
        this.setsByFull.set(setNumFull, record);
        if (variant === '1' || !this.setsByDigits.has(digits)) {
          this.setsByDigits.set(digits, record);
        }
      }

      this.allSets = all;
      this.loaded = true;
      return true;
    } catch {
      return false;
    }
  }

  async _loadInventoryTables() {
    const [colorsPath, invsPath, partsPath, invPartsPath] = await Promise.all([
      this._ensureCsvFile('colors.csv.gz', 'https://cdn.rebrickable.com/media/downloads/colors.csv.gz'),
      this._ensureCsvFile('inventories.csv.gz', 'https://cdn.rebrickable.com/media/downloads/inventories.csv.gz'),
      this._ensureCsvFile('parts.csv.gz', 'https://cdn.rebrickable.com/media/downloads/parts.csv.gz'),
      this._ensureCsvFile('inventory_parts.csv.gz', 'https://cdn.rebrickable.com/media/downloads/inventory_parts.csv.gz', 25000)
    ]);
    if (!colorsPath || !invsPath || !partsPath || !invPartsPath) return false;

    try {
      const colorsText = zlib.gunzipSync(await fs.readFile(colorsPath)).toString('utf8');
      for (const line of colorsText.split(/\r?\n/).slice(1)) {
        if (!line) continue;
        const [id, name, rgb, isTrans] = parseCsvLine(line);
        const mapped = mapRebrickableColorToKey(name, rgb, isTrans === 'True');
        this.colorsById.set(id, {
          id,
          name_en: name,
          hex: `#${rgb || 'E3000B'}`,
          is_trans: isTrans === 'True',
          color_key: mapped.key,
          label_fr: mapped.label_fr
        });
      }

      const invsText = zlib.gunzipSync(await fs.readFile(invsPath)).toString('utf8');
      for (const line of invsText.split(/\r?\n/).slice(1)) {
        if (!line) continue;
        const [id, versionStr, setNumFull] = line.split(',');
        if (!setNumFull) continue;
        const list = this.inventoriesBySetFull.get(setNumFull) || [];
        list.push({ id, version: Number(versionStr) || 1 });
        this.inventoriesBySetFull.set(setNumFull, list);
      }
      for (const list of this.inventoriesBySetFull.values()) {
        list.sort((a, b) => b.version - a.version);
      }

      const partsText = zlib.gunzipSync(await fs.readFile(partsPath)).toString('utf8');
      for (const line of partsText.split(/\r?\n/).slice(1)) {
        if (!line) continue;
        const [partNum, name] = parseCsvLine(line);
        if (partNum) this.partsByNum.set(partNum, name || partNum);
      }

      this.invPartsBuffer = zlib.gunzipSync(await fs.readFile(invPartsPath));
      this.invLoaded = true;
      return true;
    } catch {
      return false;
    }
  }

  getBySetNumber(rawSetNum) {
    const norm = normalizeSetNumber(rawSetNum);
    if (!norm) return null;
    return this.setsByFull.get(norm.full) || this.setsByDigits.get(norm.digits) || null;
  }

  /**
   * Returns the exact official inventory of parts for a given set number (with Rebrickable element photos!).
   */
  async getSetInventory(rawSetNum) {
    const ok = await this.ensureInventoryLoaded();
    if (!ok || !this.invPartsBuffer) return [];

    const setRec = this.getBySetNumber(rawSetNum);
    const fullSetNum = setRec?.full_set_num || normalizeSetNumber(rawSetNum)?.full;
    if (!fullSetNum) return [];

    if (this.setInventoryCache.has(fullSetNum)) {
      return this.setInventoryCache.get(fullSetNum);
    }

    const candidates = this.inventoriesBySetFull.get(fullSetNum) || [];
    let rawLines = [];
    for (const { id } of candidates) {
      const needle = Buffer.from(`\n${id},`);
      let pos = 0;
      const found = [];
      while ((pos = this.invPartsBuffer.indexOf(needle, pos)) !== -1) {
        const start = pos + 1;
        const end = this.invPartsBuffer.indexOf(10, start);
        const rowStr = this.invPartsBuffer
          .subarray(start, end === -1 ? this.invPartsBuffer.length : end)
          .toString('utf8')
          .trim();
        if (rowStr) found.push(rowStr);
        pos = end === -1 ? this.invPartsBuffer.length : end;
      }
      if (found.length > 0) {
        rawLines = found;
        break;
      }
    }

    const byKey = new Map();
    for (const line of rawLines) {
      const [ , partNum, colorId, qtyStr, isSpare, imgUrl] = parseCsvLine(line);
      if (isSpare === 'True') continue;
      const quantity = Math.max(1, Number(qtyStr) || 1);
      const colorInfo = this.colorsById.get(colorId) || {
        name_en: 'Red',
        hex: '#E3000B',
        color_key: 'red',
        label_fr: 'Rouge'
      };
      const partNameEn = this.partsByNum.get(partNum) || partNum;
      const mergeKey = `${partNum}::${colorId}`;

      if (byKey.has(mergeKey)) {
        byKey.get(mergeKey).quantity += quantity;
        continue;
      }

      // Extract stud dimensions ONLY if it's genuinely a standard Brick or Plate
      const isSimpleBrickOrPlate =
        /\b(brick|plate)\s+\d+\s*x\s*\d+$/i.test(partNameEn.trim());
      const dimMatch = isSimpleBrickOrPlate ? partNameEn.match(/(\d+)\s*x\s*(\d+)/i) : null;

      byKey.set(mergeKey, {
        part_num: partNum,
        color_id: colorId,
        color_key: colorInfo.color_key,
        color_name_en: colorInfo.name_en,
        color_label_fr: colorInfo.label_fr,
        color_hex: colorInfo.hex,
        quantity,
        part_name_en: partNameEn,
        name_fr: translatePartNameSimpleFr(partNameEn, colorInfo.label_fr),
        element_img_url: imgUrl || null,
        is_special_part: !isSimpleBrickOrPlate,
        studs_width: dimMatch ? Number(dimMatch[1]) : 2,
        studs_length: dimMatch ? Number(dimMatch[2]) : 2
      });
    }

    const items = [...byKey.values()];
    this.setInventoryCache.set(fullSetNum, items);
    return items;
  }

  searchSets({ query = '', brickSystem = 'all', limit = 10 } = {}) {
    if (!this.loaded) return [];
    const qTrim = String(query || '').trim();
    if (!qTrim) return [];

    const sysFilter = brickSystem === 'duplo' || brickSystem === 'lego' ? brickSystem : 'all';
    const digitQuery = qTrim.match(/^\#?(\d{3,6})$/)?.[1];
    const tokenGroups = expandSearchTokens(qTrim);

    const scored = [];
    for (const rec of this.allSets) {
      if (sysFilter !== 'all' && rec.brick_system !== sysFilter) continue;

      let score = 0;
      if (digitQuery) {
        if (rec.set_number === digitQuery) score += 200;
        else if (rec.set_number.startsWith(digitQuery)) score += 90;
        else continue;
      } else {
        if (!tokenGroups.length) continue;
        let matchedGroups = 0;
        for (const group of tokenGroups) {
          let bestGroupScore = 0;
          group.forEach((syn, idx) => {
            if (rec.set_number === syn) {
              bestGroupScore = Math.max(bestGroupScore, 90);
            } else if (rec.name_norm.includes(syn)) {
              const base = idx <= 1 ? 55 : 22;
              const boundary = new RegExp(`\\b${syn}\\b`).test(rec.name_norm) ? 20 : 0;
              bestGroupScore = Math.max(bestGroupScore, base + boundary);
            }
          });
          if (bestGroupScore > 0) {
            matchedGroups += 1;
            score += bestGroupScore;
          }
        }
        if (matchedGroups === 0) continue;
        if (tokenGroups.length >= 2 && matchedGroups < Math.ceil(tokenGroups.length * 0.65)) {
          continue;
        }
      }

      if (rec.year >= 2019) score += 22;
      else if (rec.year >= 2013) score += 13;
      else if (rec.year >= 2005) score += 5;

      if (rec.num_parts >= 6 && rec.num_parts <= 150 && rec.brick_system === 'duplo') {
        score += 8;
      }

      scored.push({ score, rec });
    }

    scored.sort((a, b) => b.score - a.score || b.rec.year - a.rec.year);

    const seenDigits = new Set();
    const results = [];
    for (const { rec } of scored) {
      if (seenDigits.has(rec.set_number)) continue;
      seenDigits.add(rec.set_number);
      results.push(rec);
      if (results.length >= limit) break;
    }
    return results;
  }

  buildMatchingSets({ primaryModel, aiCandidates = [], keywords = [], brickSystem = 'duplo', limit = 8 }) {
    const out = [];
    const seen = new Set();

    const addCandidate = (rec, meta = {}) => {
      if (!rec || !rec.set_number || seen.has(rec.set_number)) return;
      seen.add(rec.set_number);
      out.push({
        set_number: rec.set_number,
        name: meta.name_fr || rec.name,
        official_name: rec.name,
        year: rec.year || null,
        num_parts: rec.num_parts || null,
        theme: rec.theme || (rec.brick_system === 'lego' ? 'LEGO' : 'LEGO DUPLO'),
        brick_system: rec.brick_system || brickSystem,
        match_reason_fr: meta.match_reason_fr || '',
        confidence: meta.confidence ?? 0.65,
        img_url: rec.img_url || null,
        instructions_url: `https://www.lego.com/fr-fr/service/building-instructions/${rec.set_number}`
      });
    };

    if (primaryModel?.set_number) {
      const catRec = this.loaded ? this.getBySetNumber(primaryModel.set_number) : null;
      if (catRec) {
        addCandidate(catRec, {
          name_fr: primaryModel.name_fr,
          match_reason_fr: 'Meilleure correspondance IA',
          confidence: primaryModel.confidence ?? 0.88
        });
      } else if (!this.loaded) {
        const norm = normalizeSetNumber(primaryModel.set_number);
        if (norm) {
          addCandidate(
            { set_number: norm.digits, name: primaryModel.name_fr, brick_system: brickSystem },
            { name_fr: primaryModel.name_fr, confidence: primaryModel.confidence ?? 0.8 }
          );
        }
      }
    }

    for (const cand of aiCandidates) {
      if (cand?.set_number) {
        const catRec = this.loaded ? this.getBySetNumber(cand.set_number) : null;
        if (catRec) {
          addCandidate(catRec, {
            name_fr: cand.name_fr ? `${cand.name_fr}` : catRec.name,
            match_reason_fr: cand.match_reason_fr || '',
            confidence: cand.confidence ?? 0.6
          });
        } else if (!this.loaded) {
          const norm = normalizeSetNumber(cand.set_number);
          if (norm) {
            addCandidate(
              { set_number: norm.digits, name: cand.name_fr || `Set ${norm.digits}`, brick_system: brickSystem },
              cand
            );
          }
        }
      }
      if (this.loaded && cand?.name_fr && out.length < limit) {
        const byName = this.searchSets({
          query: cand.name_fr,
          brickSystem: brickSystem === 'mixed' ? 'all' : brickSystem,
          limit: 2
        });
        for (const r of byName) {
          addCandidate(r, { match_reason_fr: cand.match_reason_fr || '', confidence: 0.55 });
        }
      }
    }

    if (this.loaded && out.length < limit) {
      const sys = brickSystem === 'mixed' ? 'all' : brickSystem;
      for (const kw of keywords) {
        if (out.length >= limit) break;
        const hits = this.searchSets({ query: kw, brickSystem: sys, limit: 4 });
        for (const h of hits) {
          if (out.length >= limit) break;
          addCandidate(h, { match_reason_fr: `Catalogue officiel (${kw})`, confidence: 0.5 });
        }
      }
    }

    return out.slice(0, limit);
  }
}

/**
 * Matches an AI-described piece to the closest REAL piece in the official set inventory
 * so it receives the real part_num, real color hex, and real Rebrickable element photograph!
 */
export function matchPieceToSetInventory(piece, setInventory = []) {
  if (!setInventory.length || !piece) return null;
  const rawPartNum = (piece.part_num || '').trim().toLowerCase();

  // 1. Exact part_num + color_key match
  if (rawPartNum) {
    const exactBoth = setInventory.find(
      (it) => it.part_num.toLowerCase() === rawPartNum && it.color_key === piece.color_key
    );
    if (exactBoth) return exactBoth;

    // Prefix / base mold match (e.g. '39926' matching '39926pr0003')
    const exactNum = setInventory.find(
      (it) =>
        it.part_num.toLowerCase() === rawPartNum ||
        it.part_num.toLowerCase().startsWith(rawPartNum)
    );
    if (exactNum) return exactNum;
  }

  // 2. Semantic match using French piece title + shape + color
  const nameFr = piece.name_fr || '';
  let best = null;
  let bestScore = 0;

  for (const it of setInventory) {
    let score = 0;
    if (it.color_key === piece.color_key) score += 35;

    for (const [frRe, enRe] of PIECE_WORD_TO_EN) {
      if (frRe.test(nameFr) && enRe.test(it.part_name_en)) {
        score += 65;
      }
    }

    // Shape match bonus
    if (piece.shape === 'figure' && /\bfigure\b/i.test(it.part_name_en)) score += 55;
    if (piece.shape === 'wheel' && /\bwheels\b|\bcar base\b|\btrailer\b/i.test(it.part_name_en)) score += 50;
    if (piece.shape === 'flower' && /\bflower\b|\bplant\b/i.test(it.part_name_en)) score += 50;
    if (piece.shape === 'curved' && /\bcurved\b/i.test(it.part_name_en)) score += 30;
    if (piece.shape === 'round' && /\bround\b/i.test(it.part_name_en)) score += 30;
    if (
      (piece.shape === 'brick' || piece.shape === 'plate') &&
      !it.is_special_part &&
      it.studs_width === Math.min(piece.studs_width, piece.studs_length) &&
      it.studs_length === Math.max(piece.studs_width, piece.studs_length)
    ) {
      score += 40;
    }

    if (score > bestScore) {
      bestScore = score;
      best = it;
    }
  }

  return bestScore >= 55 ? best : null;
}

/**
 * Pièce de base d'un set : ce qui se pose en premier au sol (châssis à roues, base de train,
 * plaque de sol…). Choix déterministe depuis l'inventaire : l'IA se trompe trop souvent.
 */
export function findBasePart(setInventory = []) {
  let best = null;
  let bestScore = 0;
  for (const it of setInventory) {
    const n = it.part_name_en || '';
    let score = 0;
    if (/\bcar base\b|\btrain base\b|\btruck base\b|\bvehicle base\b|\bchassis\b/i.test(n)) score = 100;
    else if (/\bbaseplate\b|\bbase plate\b|\bbuilding plate\b/i.test(n)) score = 80;
    else if (/\btrailer\b|\bwheels\b/i.test(n)) score = 60;
    else if (!it.is_special_part && /\bplate\b/i.test(n)) {
      score = 30 + (it.studs_width * it.studs_length) / 4;
    }
    if (score > bestScore) {
      bestScore = score;
      best = it;
    }
  }
  return best;
}

function inventoryKey(it) {
  return `${it.part_num}::${it.color_id}`;
}

// Lettre ou chiffre imprimé demandé par l'IA (« Brique lettre N », « chiffre 3 »)
function printedGlyphOf(nameFr = '') {
  return nameFr.match(/\b(?:lettre|chiffre|num[ée]ro)\s+['«"]?([A-Z0-9])\b/i)?.[1]?.toUpperCase() || null;
}

/**
 * Associe chaque pièce des étapes à une VRAIE pièce de la boîte, en respectant les quantités :
 *  1. numéro + couleur exacts ;
 *  2. sinon numéro seul (si la couleur n'est pas contradictoire), lettre imprimée, puis sens du nom ;
 *  3. une pièce déjà entièrement utilisée n'est pas réattribuée (doublon supprimé).
 * Enfin, la pièce de base est placée en tête de l'étape 1.
 * Marque chaque pièce associée avec `_inv` (retiré ensuite par enrichPieceList).
 */
export function assignStepsToInventory(steps, setInventory = []) {
  if (!Array.isArray(steps) || !steps.length || !setInventory.length) return;

  const used = new Map();
  const remaining = (it) => it.quantity - (used.get(inventoryKey(it)) || 0);
  const take = (piece, it) => {
    piece._inv = it;
    const want = Math.max(1, Math.min(Number(piece.quantity) || 1, remaining(it)));
    piece.quantity = want;
    used.set(inventoryKey(it), (used.get(inventoryKey(it)) || 0) + want);
  };

  const all = steps.flatMap((step) => step.pieces || []);

  // Passe 1 : numéro + couleur exacts
  for (const piece of all) {
    const num = String(piece.part_num || '').trim().toLowerCase();
    if (!num) continue;
    const it = setInventory.find(
      (c) => c.part_num.toLowerCase() === num && c.color_key === piece.color_key && remaining(c) > 0
    );
    if (it) take(piece, it);
  }

  // Passe 2 : le reste
  for (const piece of all) {
    if (piece._inv) continue;
    const available = setInventory.filter((c) => remaining(c) > 0);
    const num = String(piece.part_num || '').trim().toLowerCase();
    const sameNum = (c) => num && (c.part_num.toLowerCase() === num || c.part_num.toLowerCase().startsWith(num));

    let it = null;
    // Numéro connu mais couleur différente : accepté seulement si la boîte n'a pas d'autre
    // pièce qui colle mieux au nom (sinon « châssis bleu clair » prendrait la remorque blanche)
    const byNum = available.find(sameNum);
    const glyph = printedGlyphOf(piece.name_fr);
    if (glyph) {
      it = available.find((c) => new RegExp(`'${glyph}' Print`, 'i').test(c.part_name_en));
    }
    if (!it) {
      const semantic = matchPieceToSetInventory({ ...piece, part_num: null }, available);
      it = semantic && (!byNum || semantic.color_key === piece.color_key) ? semantic : byNum || semantic;
    }

    if (it) {
      take(piece, it);
    } else if (setInventory.some(sameNum)) {
      // Pièce de la boîte déjà entièrement utilisée : c'est un doublon
      piece._drop = true;
    }
  }

  for (const step of steps) {
    step.pieces = (step.pieces || []).filter((p) => !p._drop);
  }

  // La base d'abord : jamais une nacelle ou un toit en premier
  const base = findBasePart(setInventory);
  if (!base) return;
  const isBase = (p) => p._inv && inventoryKey(p._inv) === inventoryKey(base);
  if (steps[0].pieces.some(isBase)) {
    steps[0].pieces.sort((a, b) => Number(isBase(b)) - Number(isBase(a)));
    return;
  }

  let basePiece = null;
  for (const step of steps) {
    const idx = step.pieces.findIndex(isBase);
    if (idx !== -1) {
      [basePiece] = step.pieces.splice(idx, 1);
      break;
    }
  }
  if (!basePiece) {
    basePiece = {
      name_fr: translatePartNameSimpleFr(base.part_name_en, base.color_label_fr),
      quantity: 1,
      part_num: base.part_num,
      color_key: base.color_key,
      shape: /wheels|base|trailer|chassis/i.test(base.part_name_en) ? 'wheel' : 'plate',
      studs_width: base.studs_width,
      studs_length: base.studs_length,
      placement_hint_fr: 'Pose-la en premier, bien à plat : c’est la base !',
      _inv: base
    };
  }
  steps[0].pieces.unshift(basePiece);
  // Pas plus de 4 pièces par étape : la dernière glisse à l'étape suivante
  if (steps[0].pieces.length > 4 && steps.length > 1) {
    steps[1].pieces.unshift(steps[0].pieces.pop());
  }
  for (const step of steps) {
    // Une étape vidée (sa seule pièce était la base) disparaît
    if (step !== steps[0] && step.pieces.length === 0) step._empty = true;
  }
}

export class ImageCacheResolver {
  constructor(cacheDir, options = {}) {
    this.cacheDir = cacheDir;
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? 3200;
    this.negativeCache = new Map();
  }

  async ensureDir() {
    await fs.mkdir(this.cacheDir, { recursive: true });
  }

  cacheKey(prefix, id) {
    const safe = `${prefix}_${id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
    const hash = crypto.createHash('sha1').update(`${prefix}:${id}`).digest('hex').slice(0, 8);
    return `${safe}_${hash}`;
  }

  async getCachedFile(key) {
    for (const ext of ['.jpg', '.png', '.webp']) {
      const fullPath = path.join(this.cacheDir, `${key}${ext}`);
      try {
        const stat = await fs.stat(fullPath);
        if (stat.size > 400) {
          return {
            path: fullPath,
            mime: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg',
            url: `/api/cached-image/${key}${ext}`
          };
        }
      } catch {
        // Not cached with this extension
      }
    }
    return null;
  }

  async resolveFirstValidUrl(key, candidateUrls) {
    if (!candidateUrls.length || !this.fetchImpl) return null;
    await this.ensureDir();

    const existing = await this.getCachedFile(key);
    if (existing) return existing.url;

    const negUntil = this.negativeCache.get(key);
    if (negUntil && Date.now() < negUntil) return null;

    for (const url of candidateUrls) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const resp = await this.fetchImpl(url, {
          method: 'GET',
          signal: controller.signal,
          headers: {
            'User-Agent': 'LegoBuild-Local-Kid-Assistant/1.0',
            'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
          }
        });
        if (!resp.ok) continue;
        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        if (!contentType.startsWith('image/')) continue;

        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length < 700) continue;

        const ext = contentType.includes('png')
          ? '.png'
          : contentType.includes('webp')
            ? '.webp'
            : '.jpg';

        const outPath = path.join(this.cacheDir, `${key}${ext}`);
        await fs.writeFile(outPath, buf);
        return `/api/cached-image/${key}${ext}`;
      } catch {
        // Try next CDN candidate
      } finally {
        clearTimeout(timer);
      }
    }

    this.negativeCache.set(key, Date.now() + 5 * 60 * 1000);
    return null;
  }

  async enrichPieceList(pieces, brickSystem, setInventory, tasks) {
    if (!Array.isArray(pieces)) return;
    for (const piece of pieces) {
      const matchedInv = '_inv' in piece || piece._checked
        ? piece._inv
        : matchPieceToSetInventory(piece, setInventory);
      delete piece._inv;
      delete piece._checked;

      if (matchedInv) {
        // L'IA a décrit une autre couleur : on reprend le nom de la vraie pièce
        if (piece.color_key && piece.color_key !== matchedInv.color_key) {
          piece.name_fr = matchedInv.name_fr;
        }
        piece.part_num = matchedInv.part_num;
        piece.resolved_part_num = matchedInv.part_num;
        piece.color_key = matchedInv.color_key;
        piece.color_label_fr = matchedInv.color_label_fr;
        piece.color_hex = matchedInv.color_hex;
        piece.is_special_part = matchedInv.is_special_part;
        piece.official_part_name = matchedInv.part_name_en;

        tasks.push(
          this.resolveFirstValidUrl(
            this.cacheKey('elem', `${matchedInv.part_num}_${matchedInv.color_id}`),
            getPartCandidateUrls(matchedInv.part_num, matchedInv.color_key, matchedInv.element_img_url)
          ).then((localUrl) => {
            piece.image_url = localUrl || matchedInv.element_img_url || null;
          })
        );
      } else {
        const palette = COLOR_PALETTE[piece.color_key] || COLOR_PALETTE.red;
        piece.color_label_fr = palette.label_fr;
        piece.color_hex = palette.hex;
        const partNum = inferCanonicalPartNum(piece, brickSystem);
        piece.resolved_part_num = partNum;
        piece.is_special_part = !['brick', 'plate'].includes(piece.shape);

        if (partNum) {
          tasks.push(
            this.resolveFirstValidUrl(
              this.cacheKey('part', `${partNum}_${piece.color_key}`),
              getPartCandidateUrls(partNum, piece.color_key)
            ).then((localUrl) => {
              piece.image_url = localUrl;
            })
          );
        } else {
          piece.image_url = null;
        }
      }
    }
  }

  async enrichAnalysisResult(analysis, catalog = null) {
    if (!analysis || typeof analysis !== 'object') return analysis;
    const enriched = structuredClone(analysis);
    const brickSystem = enriched.brick_system || 'duplo';

    if (catalog) {
      await catalog.ensureLoaded();
    }

    const matchingSets = catalog
      ? catalog.buildMatchingSets({
          primaryModel: enriched.model,
          aiCandidates: enriched.alternatives || [],
          keywords: enriched.search_keywords_en || [],
          brickSystem,
          limit: 8
        })
      : [];

    if (catalog?.loaded && enriched.model?.set_number) {
      const verifiedPrimary = catalog.getBySetNumber(enriched.model.set_number);
      if (!verifiedPrimary) {
        enriched.model.set_number = null;
      }
    }

    enriched.matching_sets = matchingSets;

    // Fetch exact official inventory of the active set (if official set_number exists!)
    const setInventory =
      catalog && enriched.model?.set_number
        ? await catalog.getSetInventory(enriched.model.set_number)
        : [];

    const tasks = [];

    // Also resolve cached photos for the full official box inventory (`set_inventory`)
    const enrichedInventory = setInventory.map((it) => ({ ...it }));
    for (const invItem of enrichedInventory) {
      if (invItem.element_img_url) {
        tasks.push(
          this.resolveFirstValidUrl(
            this.cacheKey('elem', `${invItem.part_num}_${invItem.color_id}`),
            [invItem.element_img_url]
          ).then((localUrl) => {
            invItem.image_url = localUrl || invItem.element_img_url;
          })
        );
      }
    }
    enriched.set_inventory = enrichedInventory;

    if (enriched.model) {
      const norm = normalizeSetNumber(enriched.model.set_number);
      const catRec = catalog?.loaded && norm ? catalog.getBySetNumber(norm.digits) : null;
      if (norm) {
        enriched.model.set_number = norm.digits;
        enriched.model.instructions_url = `https://www.lego.com/fr-fr/service/building-instructions/${norm.digits}`;
        if (catRec?.num_parts) enriched.model.num_parts = catRec.num_parts;
        if (catRec?.year) enriched.model.year = catRec.year;
        tasks.push(
          this.resolveFirstValidUrl(
            this.cacheKey('set', norm.full),
            getSetCandidateUrls(norm.full, catRec?.img_url)
          ).then((localUrl) => {
            enriched.model.image_url = localUrl || catRec?.img_url || null;
          })
        );
      } else {
        enriched.model.image_url = null;
        enriched.model.instructions_url = null;
      }
    }

    for (const mSet of enriched.matching_sets) {
      const norm = normalizeSetNumber(mSet.set_number);
      if (norm) {
        tasks.push(
          this.resolveFirstValidUrl(
            this.cacheKey('set', norm.full),
            getSetCandidateUrls(norm.full, mSet.img_url)
          ).then((localUrl) => {
            mSet.image_url = localUrl || mSet.img_url || null;
          })
        );
      }
    }

    if (Array.isArray(enriched.build_steps) && enriched.build_steps.length && setInventory.length) {
      // Vraies pièces de la boîte, sans doublon, base en premier
      assignStepsToInventory(enriched.build_steps, setInventory);
      enriched.build_steps = enriched.build_steps.filter((st) => !st._empty);
      for (const step of enriched.build_steps) {
        for (const piece of step.pieces) piece._checked = true;
        await this.enrichPieceList(step.pieces, brickSystem, setInventory, tasks);
      }
      const maxIdx = enriched.build_steps.length - 1;
      enriched.current_step_index = Math.max(0, Math.min(enriched.current_step_index || 0, maxIdx));
      // Les pièces affichées sont celles de l'étape en cours (copiées après résolution des photos)
      enriched._syncNextPieces = true;
    } else {
      await this.enrichPieceList(enriched.next_pieces, brickSystem, setInventory, tasks);
      if (Array.isArray(enriched.build_steps)) {
        for (const step of enriched.build_steps) {
          await this.enrichPieceList(step.pieces, brickSystem, setInventory, tasks);
        }
      }
    }

    await Promise.allSettled(tasks);
    if (enriched._syncNextPieces) {
      delete enriched._syncNextPieces;
      const current = enriched.build_steps[enriched.current_step_index];
      if (current) enriched.next_pieces = structuredClone(current.pieces);
    }
    return enriched;
  }
}
