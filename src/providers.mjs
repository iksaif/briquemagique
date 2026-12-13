import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { COLOR_PALETTE } from './lego-catalog.mjs';

const execFileAsync = promisify(execFile);
const IS_WIN = process.platform === 'win32';

function getCandidatePaths(name) {
  const home = os.homedir();
  if (IS_WIN) {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return [
      path.join(localAppData, 'Programs', name, `${name}.exe`),
      path.join(localAppData, 'Microsoft', 'WinGet', 'Links', `${name}.exe`),
      path.join(home, '.local', 'bin', `${name}.exe`),
      path.join(appData, 'npm', `${name}.cmd`),
      path.join(appData, 'npm', `${name}.exe`)
    ];
  }
  return [
    `/opt/homebrew/bin/${name}`,
    `/usr/local/bin/${name}`,
    path.join(home, '.local', 'bin', name),
    path.join(home, '.npm-global', 'bin', name),
    `/usr/bin/${name}`
  ];
}

export async function findCliBinary(name) {
  const envKey = `${name.toUpperCase()}_BIN`;
  if (process.env[envKey] && fsSync.existsSync(process.env[envKey])) {
    return process.env[envKey];
  }

  try {
    const locator = IS_WIN ? 'where.exe' : 'which';
    const { stdout } = await execFileAsync(locator, [name], { timeout: 3000 });
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (IS_WIN) {
      const preferred = lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) || lines[0];
      if (preferred) return preferred;
    } else if (lines[0]) {
      return lines[0];
    }
  } catch {
    // Fallback to well-known directories below
  }

  for (const candidate of getCandidatePaths(name)) {
    if (fsSync.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export async function detectProviders() {
  const [agyPath, claudePath] = await Promise.all([
    findCliBinary('agy'),
    findCliBinary('claude')
  ]);
  return {
    agy: { available: Boolean(agyPath), path: agyPath },
    claude: { available: Boolean(claudePath), path: claudePath },
    demo: { available: true, path: 'builtin:demo' }
  };
}

function resolveWindowsCmdShim(binPath, args) {
  if (!IS_WIN || !/\.cmd$/i.test(binPath)) {
    return { command: binPath, args, shell: false };
  }
  try {
    const content = fsSync.readFileSync(binPath, 'utf8');
    const dir = path.dirname(binPath);
    const match = content.match(/"%~dp0\\([^"]+\.(?:m?js|cjs))"/i) ||
                  content.match(/%~dp0\\([^\s"]+\.(?:m?js|cjs))/i);
    if (match) {
      const scriptPath = path.resolve(dir, match[1]);
      if (fsSync.existsSync(scriptPath)) {
        return {
          command: process.execPath,
          args: [scriptPath, ...args],
          shell: false
        };
      }
    }
  } catch {
    // Fallback to cmd.exe wrapper
  }
  return { command: binPath, args, shell: true };
}

function spawnCli({ binPath, args, cwd, stdinText = null, timeoutMs = 110000, signal }) {
  return new Promise((resolve, reject) => {
    const resolved = resolveWindowsCmdShim(binPath, args);
    const child = spawn(resolved.command, resolved.args, {
      cwd,
      shell: resolved.shell,
      windowsHide: true,
      env: {
        ...process.env,
        NO_COLOR: '1',
        TERM: 'dumb'
      },
      stdio: ['pipe', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        child.kill('SIGTERM');
        reject(new Error(`Délai dépassé (${Math.round(timeoutMs / 1000)}s) lors de l'appel CLI.`));
      }
    }, timeoutMs);

    const onAbort = () => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        child.kill('SIGTERM');
        reject(new Error('Analyse annulée par une nouvelle demande.'));
      }
    };

    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      reject(err);
    });

    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve({ code: code ?? 0, stdout, stderr });
    });

    if (stdinText !== null) {
      child.stdin.write(stdinText, 'utf8');
    }
    child.stdin.end();
  });
}

function tryParseJsonSubstring(text) {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  try {
    return JSON.parse(trimmed);
  } catch {
    // Try code fence extraction
  }

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // Continue
    }
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    } catch {
      // Continue
    }
  }

  const lines = trimmed.split(/\r?\n/).reverse();
  for (const line of lines) {
    const l = line.trim();
    if (l.startsWith('{') && l.endsWith('}')) {
      try {
        return JSON.parse(l);
      } catch {
        // Try next line
      }
    }
  }

  return null;
}

export function extractAnalysisJson(rawStdout) {
  const parsed = tryParseJsonSubstring(rawStdout);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Impossible de décoder une réponse JSON valide depuis la CLI.');
  }

  if (parsed.status && parsed.model && (Array.isArray(parsed.next_pieces) || Array.isArray(parsed.build_steps))) {
    return parsed;
  }

  if (parsed.structured_output && typeof parsed.structured_output === 'object') {
    return parsed.structured_output;
  }

  for (const key of ['response', 'result', 'output', 'content', 'message']) {
    if (typeof parsed[key] === 'string') {
      const inner = tryParseJsonSubstring(parsed[key]);
      if (inner && typeof inner === 'object') {
        if (inner.structured_output && typeof inner.structured_output === 'object') {
          return inner.structured_output;
        }
        return inner;
      }
    } else if (parsed[key] && typeof parsed[key] === 'object' && parsed[key].status) {
      return parsed[key];
    }
  }

  // Montre ce que la CLI a vraiment répondu (quota atteint, refus…) plutôt qu'un message vague
  const rawText = ['response', 'result', 'error', 'message']
    .map((key) => parsed[key])
    .find((val) => typeof val === 'string' && val.trim());
  throw new Error(
    rawText
      ? `La CLI n'a pas renvoyé de JSON Lego : ${rawText.trim().slice(0, 300)}`
      : 'La réponse JSON de la CLI ne contient pas les champs Lego attendus.'
  );
}

const VALID_COLORS = new Set(Object.keys(COLOR_PALETTE));
const VALID_SHAPES = new Set([
  'brick', 'plate', 'slope', 'curved', 'arch',
  'round', 'wheel', 'eye', 'window', 'figure', 'flower', 'special'
]);

function normalizePiece(p) {
  return {
    name_fr: String(p?.name_fr || 'Brique'),
    quantity: Math.max(1, Math.min(12, Math.round(Number(p?.quantity) || 1))),
    part_num: p?.part_num ? String(p.part_num).trim() : null,
    color_key: VALID_COLORS.has(p?.color_key) ? p.color_key : 'red',
    shape: VALID_SHAPES.has(p?.shape) ? p.shape : 'brick',
    studs_width: Math.max(1, Math.min(8, Math.round(Number(p?.studs_width) || 2))),
    studs_length: Math.max(1, Math.min(12, Math.round(Number(p?.studs_length) || 4))),
    placement_hint_fr: String(p?.placement_hint_fr || 'Ajoute cette pièce sur ta construction')
  };
}

export function validateAndNormalizeAnalysis(raw) {
  const status = ['identified', 'uncertain', 'completed', 'no_bricks'].includes(raw?.status)
    ? raw.status
    : 'identified';
  const brick_system = ['duplo', 'lego', 'mixed'].includes(raw?.brick_system)
    ? raw.brick_system
    : 'duplo';

  const rawModel = raw?.model || {};
  const silhouette = Array.isArray(rawModel.silhouette_blocks)
    ? rawModel.silhouette_blocks.slice(0, 14).map((b) => ({
        x: Math.max(0, Math.min(11, Number(b.x) || 0)),
        y: Math.max(0, Math.min(9, Number(b.y) || 0)),
        w: Math.max(1, Math.min(10, Number(b.w) || 2)),
        h: Math.max(1, Math.min(6, Number(b.h) || 1)),
        color_key: VALID_COLORS.has(b.color_key) ? b.color_key : 'red',
        shape: VALID_SHAPES.has(b.shape) ? b.shape : 'brick',
        done: Boolean(b.done)
      }))
    : [];

  const model = {
    name_fr: String(rawModel.name_fr || (status === 'no_bricks' ? 'En attente de briques' : 'Construction Mystère')),
    set_number: rawModel.set_number ? String(rawModel.set_number).trim() : null,
    theme: String(rawModel.theme || (brick_system === 'lego' ? 'LEGO' : 'LEGO DUPLO')),
    confidence: Math.max(0, Math.min(1, Number(rawModel.confidence) || 0.75)),
    progress_percent: Math.max(0, Math.min(100, Math.round(Number(rawModel.progress_percent) || 0))),
    final_description_fr: String(rawModel.final_description_fr || ''),
    icon_emoji: String(rawModel.icon_emoji || '🧱'),
    silhouette_blocks: silhouette
  };

  const search_keywords_en = Array.isArray(raw?.search_keywords_en)
    ? raw.search_keywords_en.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 6)
    : [];

  const alternatives = Array.isArray(raw?.alternatives)
    ? raw.alternatives.slice(0, 6).map((alt) => ({
        name_fr: String(alt?.name_fr || 'Autre set'),
        set_number: alt?.set_number ? String(alt.set_number).trim() : null,
        confidence: Math.max(0, Math.min(1, Number(alt?.confidence) || 0.5)),
        icon_emoji: String(alt?.icon_emoji || '🧩'),
        match_reason_fr: String(alt?.match_reason_fr || '')
      }))
    : [];

  const next_pieces = Array.isArray(raw?.next_pieces)
    ? raw.next_pieces.slice(0, 4).map(normalizePiece)
    : [];

  let build_steps = Array.isArray(raw?.build_steps)
    ? raw.build_steps.slice(0, 10).map((s, idx) => ({
        title_fr: String(s?.title_fr || `Étape ${idx + 1}`),
        voice_message_fr: String(s?.voice_message_fr || `Étape ${idx + 1} !`),
        pieces: Array.isArray(s?.pieces) ? s.pieces.slice(0, 4).map(normalizePiece) : []
      })).filter((s) => s.pieces.length > 0)
    : [];

  if (build_steps.length === 0 && next_pieces.length > 0) {
    build_steps = [
      {
        title_fr: 'Prochaine étape',
        voice_message_fr: String(raw?.voice_message_fr || `On continue ${model.name_fr} !`),
        pieces: next_pieces
      }
    ];
  }

  const maxStepIdx = Math.max(0, build_steps.length - 1);
  const current_step_index = Math.max(
    0,
    Math.min(maxStepIdx, Math.round(Number(raw?.current_step_index) || 0))
  );

  const activePieces =
    build_steps[current_step_index]?.pieces?.length > 0
      ? build_steps[current_step_index].pieces
      : next_pieces;

  const activeVoice =
    build_steps[current_step_index]?.voice_message_fr ||
    raw?.voice_message_fr ||
    (status === 'no_bricks'
      ? 'Montre-moi tes briques devant la caméra !'
      : `Super ! On construit ${model.name_fr} !`);

  return {
    status,
    brick_system,
    observed_summary_fr: String(raw?.observed_summary_fr || ''),
    voice_message_fr: String(activeVoice),
    search_keywords_en,
    model,
    alternatives,
    current_step_index,
    build_steps,
    next_pieces: activePieces
  };
}

const DEMO_SCENARIO = {
  status: 'identified',
  brick_system: 'duplo',
  observed_summary_fr: 'Base à roues grise avec briques rouge et jaune Duplo.',
  voice_message_fr: 'Super début ! On est à l’étape 2 du Train des Chiffres Duplo ! Cherche le toit bleu arrondi et la cheminée orange !',
  search_keywords_en: ['number train', 'steam train', 'alphabet truck', 'animal train'],
  model: {
    name_fr: 'Le Train des Chiffres - Apprendre à compter',
    set_number: '10954',
    theme: 'LEGO DUPLO',
    confidence: 0.91,
    progress_percent: 40,
    final_description_fr: 'Une locomotive joyeuse et colorée avec sa cabine bleue, sa cheminée et ses wagons chargés de briques numérotées.',
    icon_emoji: '🚂',
    silhouette_blocks: [
      { x: 1, y: 0, w: 3, h: 1, color_key: 'yellow', shape: 'wheel', done: true },
      { x: 6, y: 0, w: 3, h: 1, color_key: 'yellow', shape: 'wheel', done: true },
      { x: 1, y: 1, w: 8, h: 1, color_key: 'gray', shape: 'plate', done: true },
      { x: 1, y: 2, w: 4, h: 2, color_key: 'red', shape: 'brick', done: true },
      { x: 5, y: 2, w: 4, h: 3, color_key: 'yellow', shape: 'window', done: true },
      { x: 5, y: 5, w: 4, h: 1, color_key: 'blue', shape: 'curved', done: false },
      { x: 2, y: 4, w: 2, h: 2, color_key: 'orange', shape: 'round', done: false },
      { x: 9, y: 2, w: 2, h: 2, color_key: 'lime', shape: 'brick', done: false }
    ]
  },
  alternatives: [
    { name_fr: 'Mon Premier Train des Chiffres', set_number: '10847', confidence: 0.82, icon_emoji: '🔢', match_reason_fr: 'Version précédente du Train des Chiffres Duplo' },
    { name_fr: 'Le Train à Vapeur Duplo', set_number: '10874', confidence: 0.71, icon_emoji: '🚆', match_reason_fr: 'Locomotive rouge et jaune sur châssis Duplo' },
    { name_fr: 'Le Camion de l’Alphabet', set_number: '10915', confidence: 0.58, icon_emoji: '🚚', match_reason_fr: 'Châssis à roues et briques colorées Duplo' },
    { name_fr: 'Le Train des Animaux', set_number: '10955', confidence: 0.49, icon_emoji: '🐘', match_reason_fr: 'Wagons à roues Duplo' }
  ],
  current_step_index: 1,
  build_steps: [
    {
      title_fr: 'La base et la cabine de la locomotive',
      voice_message_fr: 'Étape 1 ! Prends la base avec les roues, pose la brique rouge devant et la fenêtre jaune derrière !',
      pieces: [
        { name_fr: 'Base avec roues', quantity: 1, part_num: null, color_key: 'gray', shape: 'wheel', studs_width: 2, studs_length: 6, placement_hint_fr: 'Pose-la devant toi sur la table' },
        { name_fr: 'Grande brique rouge', quantity: 1, part_num: '3011', color_key: 'red', shape: 'brick', studs_width: 2, studs_length: 4, placement_hint_fr: 'À l’avant sur le châssis' },
        { name_fr: 'Cabine fenêtre jaune', quantity: 1, part_num: null, color_key: 'yellow', shape: 'window', studs_width: 2, studs_length: 4, placement_hint_fr: 'À l’arrière de la locomotive' }
      ]
    },
    {
      title_fr: 'Le toit bleu et la cheminée',
      voice_message_fr: 'Étape 2 ! Maintenant cherche le toit arrondi bleu et la cheminée ronde orange !',
      pieces: [
        { name_fr: 'Toit arrondi bleu', quantity: 1, part_num: '2302', color_key: 'blue', shape: 'curved', studs_width: 2, studs_length: 3, placement_hint_fr: 'Tout en haut sur la cabine jaune' },
        { name_fr: 'Cheminée ronde orange', quantity: 1, part_num: '98233', color_key: 'orange', shape: 'round', studs_width: 2, studs_length: 2, placement_hint_fr: 'Devant sur la brique rouge' }
      ]
    },
    {
      title_fr: 'Le premier wagon des chiffres',
      voice_message_fr: 'Étape 3 ! Accroche un wagon derrière et pose les briques chiffres un, deux et trois !',
      pieces: [
        { name_fr: 'Wagon à roues', quantity: 1, part_num: null, color_key: 'cyan', shape: 'wheel', studs_width: 2, studs_length: 6, placement_hint_fr: 'Accroché derrière la locomotive' },
        { name_fr: 'Brique vert clair (1)', quantity: 1, part_num: '3437', color_key: 'lime', shape: 'brick', studs_width: 2, studs_length: 2, placement_hint_fr: 'Sur l’avant du wagon' },
        { name_fr: 'Brique orange (2)', quantity: 1, part_num: '3437', color_key: 'orange', shape: 'brick', studs_width: 2, studs_length: 2, placement_hint_fr: 'Au milieu du wagon' }
      ]
    },
    {
      title_fr: 'Le deuxième wagon et le conducteur',
      voice_message_fr: 'Dernière étape ! Ajoute les briques bleue et verte sur le dernier wagon et installe le conducteur !',
      pieces: [
        { name_fr: 'Brique bleue', quantity: 1, part_num: '3437', color_key: 'blue', shape: 'brick', studs_width: 2, studs_length: 2, placement_hint_fr: 'Sur le wagon arrière' },
        { name_fr: 'Personnage conducteur Duplo', quantity: 1, part_num: null, color_key: 'red', shape: 'figure', studs_width: 2, studs_length: 2, placement_hint_fr: 'Dans la cabine du train' }
      ]
    }
  ],
  next_pieces: []
};

export async function runCliAnalysis({
  provider = 'auto',
  prompt,
  schemaPath,
  capturesDir,
  workspaceDir,
  effort = 'low',
  model = '',
  timeoutMs = 110000,
  signal
}) {
  const detected = await detectProviders();

  // Mode Auto : si agy échoue (quota, réponse invalide…), on réessaie avec claude
  if (provider === 'auto' && detected.agy.available && detected.claude.available) {
    const common = { prompt, schemaPath, capturesDir, workspaceDir, effort, model, timeoutMs, signal };
    try {
      return await runCliAnalysis({ ...common, provider: 'agy' });
    } catch (err) {
      if (signal?.aborted || /annulée/i.test(err?.message || '')) throw err;
      console.warn(`⚠️  agy a échoué, nouvel essai avec claude : ${err?.message || err}`);
      // Le modèle choisi dans les réglages est propre à agy : claude garde son modèle par défaut
      return runCliAnalysis({ ...common, model: '', provider: 'claude' });
    }
  }

  let chosen = provider;
  if (chosen === 'auto') {
    if (detected.agy.available) chosen = 'agy';
    else if (detected.claude.available) chosen = 'claude';
    else throw new Error("Aucune CLI locale trouvée ('agy' ou 'claude'). Installez agy ou claude, ou activez le mode Démo dans les réglages.");
  }

  if (chosen === 'demo') {
    await new Promise((r) => setTimeout(r, 2400));
    return {
      providerUsed: 'demo',
      durationMs: 2400,
      analysis: validateAndNormalizeAnalysis(DEMO_SCENARIO)
    };
  }

  const info = detected[chosen];
  if (!info || !info.available) {
    throw new Error(`La CLI '${chosen}' est introuvable sur cet ordinateur.`);
  }

  const startMs = Date.now();

  if (chosen === 'agy') {
    const args = [
      '-p',
      prompt,
      '--output-format',
      'json',
      '--json-schema',
      schemaPath,
      '--dangerously-skip-permissions',
      '--disable-slash-commands',
      '--effort',
      effort || 'low',
      '--add-dir',
      capturesDir
    ];
    if (model && model.trim()) {
      args.push('--model', model.trim());
    }

    const { code, stdout, stderr } = await spawnCli({
      binPath: info.path,
      args,
      cwd: workspaceDir,
      timeoutMs,
      signal
    });

    if (code !== 0 && !stdout.trim()) {
      throw new Error(`Erreur agy (code ${code}) : ${(stderr || 'aucune sortie').slice(0, 400)}`);
    }

    const rawObj = extractAnalysisJson(stdout);
    return {
      providerUsed: 'agy',
      durationMs: Date.now() - startMs,
      analysis: validateAndNormalizeAnalysis(rawObj)
    };
  }

  if (chosen === 'claude') {
    const schemaText = JSON.stringify(JSON.parse(await fs.readFile(schemaPath, 'utf8')));
    const baseArgs = [
      '-p',
      '--output-format',
      'json',
      '--dangerously-skip-permissions',
      '--add-dir',
      capturesDir
    ];
    if (model && model.trim()) {
      baseArgs.push('--model', model.trim());
    }

    let result = await spawnCli({
      binPath: info.path,
      args: [...baseArgs, '--json-schema', schemaText],
      cwd: workspaceDir,
      stdinText: prompt,
      timeoutMs,
      signal
    });

    if (result.code !== 0 && /json-schema|unknown option/i.test(result.stderr)) {
      const fallbackPrompt = `${prompt}\n\nIMPORTANT: Réponds uniquement avec un objet JSON brut conforme à ce schéma :\n${schemaText}`;
      result = await spawnCli({
        binPath: info.path,
        args: baseArgs,
        cwd: workspaceDir,
        stdinText: fallbackPrompt,
        timeoutMs,
        signal
      });
    }

    if (result.code !== 0 && !result.stdout.trim()) {
      throw new Error(`Erreur claude (code ${result.code}) : ${(result.stderr || 'aucune sortie').slice(0, 400)}`);
    }

    const rawObj = extractAnalysisJson(result.stdout);
    return {
      providerUsed: 'claude',
      durationMs: Date.now() - startMs,
      analysis: validateAndNormalizeAnalysis(rawObj)
    };
  }

  throw new Error(`Provider inconnu : ${chosen}`);
}
