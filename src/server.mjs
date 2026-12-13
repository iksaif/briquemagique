import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import {
  COLOR_PALETTE,
  ImageCacheResolver,
  OfficialSetCatalog,
  getSetCandidateUrls
} from './lego-catalog.mjs';
import { buildLegoAnalysisPrompt, buildSelectedSetPlanPrompt } from './prompt.mjs';
import { detectProviders, runCliAnalysis } from './providers.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Image trop volumineuse (max 8 Mo).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Corps JSON invalide.'));
      }
    });
    req.on('error', reject);
  });
}

async function pruneOldCaptures(capturesDir, keepCount = 6) {
  try {
    const entries = await fs.readdir(capturesDir);
    const captureFiles = entries
      .filter((f) => /^capture_\d+\.(jpg|png|webp)$/i.test(f))
      .sort();
    const toDelete = captureFiles.slice(0, Math.max(0, captureFiles.length - keepCount));
    await Promise.allSettled(toDelete.map((f) => fs.unlink(path.join(capturesDir, f))));
  } catch {
    // Ignore cleanup errors
  }
}

async function saveDataUrlImage(dataUrl, capturesDir) {
  await fs.mkdir(capturesDir, { recursive: true });
  const match = String(dataUrl || '').match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
  if (!match) {
    throw new Error('Format image webcam invalide (attendu data:image/jpeg;base64,...).');
  }
  const subtype = match[1].toLowerCase();
  const ext = subtype === 'png' ? 'png' : subtype === 'webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length < 200) {
    throw new Error('Image capturée vide ou corrompue.');
  }
  const filePath = path.join(capturesDir, `capture_${Date.now()}.${ext}`);
  await fs.writeFile(filePath, buffer);
  pruneOldCaptures(capturesDir).catch(() => {});
  return filePath;
}

export function createLegoServer(options = {}) {
  const publicDir = options.publicDir || path.join(ROOT_DIR, 'public');
  const schemaPath = options.schemaPath || path.join(ROOT_DIR, 'schema', 'analysis-schema.json');
  const cacheBaseDir = options.cacheDir || path.join(ROOT_DIR, '.cache');
  const capturesDir = path.join(cacheBaseDir, 'captures');
  const imagesCacheDir = path.join(cacheBaseDir, 'images');
  const catalogDir = path.join(cacheBaseDir, 'catalog');

  const imageResolver = options.imageResolver || new ImageCacheResolver(imagesCacheDir);
  const setCatalog = options.setCatalog || new OfficialSetCatalog(catalogDir);
  const cliRunner = options.cliRunner || runCliAnalysis;

  // Pre-warm official 15.7k set catalog + exact inventories asynchronously
  setCatalog.ensureInventoryLoaded().catch(() => {});

  let sessionContext = null;
  let lastSavedImagePath = null;
  let activeAbortController = null;

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', 'http://localhost');
      const pathname = decodeURIComponent(urlObj.pathname);

      if (req.method === 'GET' && pathname === '/api/status') {
        const [providers] = await Promise.all([
          detectProviders(),
          setCatalog.ensureLoaded()
        ]);
        const defaultProvider = providers.agy.available
          ? 'agy'
          : providers.claude.available
            ? 'claude'
            : 'demo';
        return sendJson(res, 200, {
          ok: true,
          platform: process.platform,
          providers,
          defaultProvider,
          catalogCount: setCatalog.allSets.length,
          hasActiveSession: Boolean(sessionContext),
          sessionModel: sessionContext?.model?.name_fr || null,
          palette: COLOR_PALETTE
        });
      }

      if (req.method === 'GET' && pathname === '/api/sets/search') {
        await setCatalog.ensureLoaded();
        const q = urlObj.searchParams.get('q') || '';
        const system = urlObj.searchParams.get('system') || 'all';
        const limit = Math.min(20, Math.max(1, Number(urlObj.searchParams.get('limit')) || 10));
        const rawHits = setCatalog.searchSets({ query: q, brickSystem: system, limit });

        const results = await Promise.all(
          rawHits.map(async (hit) => {
            const cachedUrl = await imageResolver.resolveFirstValidUrl(
              imageResolver.cacheKey('set', hit.full_set_num),
              getSetCandidateUrls(hit.full_set_num, hit.img_url)
            );
            return {
              set_number: hit.set_number,
              name: hit.name,
              official_name: hit.name,
              year: hit.year,
              num_parts: hit.num_parts,
              theme: hit.theme,
              brick_system: hit.brick_system,
              image_url: cachedUrl || hit.img_url,
              instructions_url: hit.instructions_url
            };
          })
        );

        return sendJson(res, 200, { ok: true, results });
      }

      if (req.method === 'POST' && pathname === '/api/reset') {
        sessionContext = null;
        lastSavedImagePath = null;
        if (activeAbortController) {
          activeAbortController.abort();
          activeAbortController = null;
        }
        return sendJson(res, 200, { ok: true });
      }

      // Restaure le contexte d'une construction reprise (URL / localStorage) ou conservée
      // après un scan d'un autre modèle (« Continuer »).
      if (req.method === 'POST' && pathname === '/api/session') {
        const body = await readJsonBody(req);
        const analysis = body.analysis;
        if (!analysis || typeof analysis !== 'object' || !analysis.model) {
          return sendJson(res, 400, { ok: false, error: 'Analyse manquante.' });
        }
        sessionContext = analysis;
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'POST' && pathname === '/api/plan-set') {
        const body = await readJsonBody(req);
        const setInfo = body.setInfo;
        if (!setInfo || (!setInfo.set_number && !setInfo.name && !setInfo.name_fr)) {
          return sendJson(res, 400, { ok: false, error: 'Informations du set manquantes.' });
        }

        const provider = body.provider || 'auto';
        const effort = body.effort || 'low';
        const model = body.model || '';
        const previousMatches = sessionContext?.matching_sets || [];

        if (activeAbortController) {
          activeAbortController.abort();
        }
        const abortController = new AbortController();
        activeAbortController = abortController;

        try {
          await fs.mkdir(capturesDir, { recursive: true });
          const exactInventory = setInfo.set_number
            ? await setCatalog.getSetInventory(setInfo.set_number)
            : [];

          const prompt = buildSelectedSetPlanPrompt({
            setInfo: {
              set_number: setInfo.set_number,
              official_name: setInfo.official_name || setInfo.name || setInfo.name_fr,
              name_fr: setInfo.name || setInfo.name_fr,
              theme: setInfo.theme,
              brick_system: setInfo.brick_system || 'duplo',
              num_parts: setInfo.num_parts
            },
            setInventory: exactInventory,
            imagePath: body.useLastCapture ? lastSavedImagePath : null
          });

          const cliResult = await cliRunner({
            provider,
            prompt,
            schemaPath,
            capturesDir,
            workspaceDir: ROOT_DIR,
            effort,
            model,
            signal: abortController.signal
          });

          // Ensure exact chosen set metadata is preserved
          if (setInfo.set_number) {
            cliResult.analysis.model.set_number = String(setInfo.set_number);
          }
          if (setInfo.brick_system) {
            cliResult.analysis.brick_system = setInfo.brick_system;
          }

          const enriched = await imageResolver.enrichAnalysisResult(cliResult.analysis, setCatalog);
          // Keep the previously discovered matching sets list accessible so the user can still switch if needed!
          if (previousMatches.length > 0) {
            const seen = new Set(enriched.matching_sets.map((s) => s.set_number));
            for (const prev of previousMatches) {
              if (!seen.has(prev.set_number)) {
                enriched.matching_sets.push(prev);
              }
            }
          }

          sessionContext = enriched;

          return sendJson(res, 200, {
            ok: true,
            providerUsed: cliResult.providerUsed,
            durationMs: cliResult.durationMs || 0,
            analysis: enriched
          });
        } finally {
          if (activeAbortController === abortController) {
            activeAbortController = null;
          }
        }
      }

      if (req.method === 'POST' && pathname === '/api/analyze') {
        const body = await readJsonBody(req);
        const provider = body.provider || 'auto';
        const effort = body.effort || 'low';
        const model = body.model || '';
        const lockedModel = body.lockedModel || null;

        let imagePath = null;
        if (provider !== 'demo' || body.imageDataUrl) {
          if (body.imageDataUrl) {
            imagePath = await saveDataUrlImage(body.imageDataUrl, capturesDir);
            lastSavedImagePath = imagePath;
          } else if (provider !== 'demo') {
            return sendJson(res, 400, { ok: false, error: 'Image webcam manquante.' });
          }
        }

        if (activeAbortController) {
          activeAbortController.abort();
        }
        const abortController = new AbortController();
        activeAbortController = abortController;

        try {
          const lockedInventory = lockedModel?.set_number
            ? await setCatalog.getSetInventory(lockedModel.set_number)
            : [];

          const prompt = buildLegoAnalysisPrompt({
            imagePath: imagePath || path.join(capturesDir, 'demo.jpg'),
            sessionContext,
            lockedModel,
            lockedInventory
          });

          const cliResult = await cliRunner({
            provider,
            prompt,
            schemaPath,
            capturesDir,
            workspaceDir: ROOT_DIR,
            effort,
            model,
            signal: abortController.signal
          });

          const enriched = await imageResolver.enrichAnalysisResult(cliResult.analysis, setCatalog);

          if (enriched.status !== 'no_bricks') {
            sessionContext = enriched;
          }

          return sendJson(res, 200, {
            ok: true,
            providerUsed: cliResult.providerUsed,
            durationMs: cliResult.durationMs || 0,
            analysis: enriched
          });
        } finally {
          if (activeAbortController === abortController) {
            activeAbortController = null;
          }
        }
      }

      if (req.method === 'GET' && pathname.startsWith('/api/cached-image/')) {
        const fileName = path.basename(pathname.slice('/api/cached-image/'.length));
        if (!/^[a-zA-Z0-9_.-]+\.(jpg|png|webp)$/.test(fileName)) {
          res.writeHead(404);
          return res.end('Not found');
        }
        const filePath = path.join(imagesCacheDir, fileName);
        try {
          const data = await fs.readFile(filePath);
          const ext = path.extname(fileName).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'image/jpeg',
            'Cache-Control': 'public, max-age=86400'
          });
          return res.end(data);
        } catch {
          res.writeHead(404);
          return res.end('Not found');
        }
      }

      if (req.method === 'GET' || req.method === 'HEAD') {
        const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const safePath = path.resolve(publicDir, rel);
        if (!safePath.startsWith(path.resolve(publicDir))) {
          res.writeHead(403);
          return res.end('Forbidden');
        }
        try {
          const stat = await fs.stat(safePath);
          const finalPath = stat.isDirectory() ? path.join(safePath, 'index.html') : safePath;
          const data = await fs.readFile(finalPath);
          const ext = path.extname(finalPath).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': 'no-cache'
          });
          return res.end(req.method === 'HEAD' ? undefined : data);
        } catch {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('Fichier introuvable');
        }
      }

      res.writeHead(405);
      res.end('Method Not Allowed');
    } catch (err) {
      const message = err?.message || 'Erreur interne du serveur';
      if (message.includes('Analyse annulée')) {
        return sendJson(res, 409, { ok: false, cancelled: true, error: message });
      }
      return sendJson(res, 500, { ok: false, error: message });
    }
  });

  return server;
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    exec(`cmd /c start "" "${url}"`);
  } else if (process.platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const port = Number(process.env.PORT) || 3210;
  const shouldOpen = process.argv.includes('--open');
  const server = createLegoServer();
  server.listen(port, '127.0.0.1', async () => {
    const url = `http://localhost:${port}`;
    const providers = await detectProviders();
    console.log('');
    console.log('🧱 ================================================');
    console.log(`🧱  BriqueMagique (Lego & Duplo) démarré !`);
    console.log(`🌐  Ouvrir dans le navigateur : ${url}`);
    console.log(`🤖  agy CLI    : ${providers.agy.available ? `Détecté (${providers.agy.path})` : 'Non trouvé'}`);
    console.log(`🤖  claude CLI : ${providers.claude.available ? `Détecté (${providers.claude.path})` : 'Non trouvé'}`);
    console.log('🧱 ================================================');
    console.log('');
    if (shouldOpen) {
      openBrowser(url);
    }
  });
}
