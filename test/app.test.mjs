import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  ImageCacheResolver,
  OfficialSetCatalog,
  inferCanonicalPartNum,
  normalizeSetNumber
} from '../src/lego-catalog.mjs';
import {
  extractAnalysisJson,
  validateAndNormalizeAnalysis
} from '../src/providers.mjs';
import { buildLegoAnalysisPrompt } from '../src/prompt.mjs';
import { createLegoServer } from '../src/server.mjs';
import {
  renderModelSilhouetteSvg,
  renderPieceSvg,
  renderStudGridDotsHtml
} from '../public/brick-renderer.js';

test('normalizeSetNumber & inferCanonicalPartNum handle Duplo and Lego IDs', () => {
  assert.deepEqual(normalizeSetNumber('10954'), { digits: '10954', full: '10954-1' });
  assert.deepEqual(normalizeSetNumber('Set #31129-1'), { digits: '31129', full: '31129-1' });
  assert.equal(normalizeSetNumber(null), null);

  assert.equal(
    inferCanonicalPartNum({ shape: 'brick', studs_width: 2, studs_length: 4, part_num: null }, 'duplo'),
    '3011'
  );
  assert.equal(
    inferCanonicalPartNum({ shape: 'brick', studs_width: 2, studs_length: 4, part_num: null }, 'lego'),
    '3001'
  );
  assert.equal(
    inferCanonicalPartNum({ shape: 'curved', studs_width: 2, studs_length: 3, part_num: '2302' }, 'duplo'),
    '2302'
  );
});

test('extractAnalysisJson handles agy envelope, claude envelope, and fenced JSON', () => {
  const samplePayload = {
    status: 'identified',
    brick_system: 'duplo',
    observed_summary_fr: 'Brique rouge 2x4',
    voice_message_fr: 'Super construction !',
    model: {
      name_fr: 'Train Duplo',
      set_number: '10954',
      theme: 'LEGO DUPLO',
      confidence: 0.9,
      progress_percent: 50,
      final_description_fr: 'Un train coloré',
      icon_emoji: '🚂',
      silhouette_blocks: []
    },
    alternatives: [],
    next_pieces: []
  };

  // 1. agy `--output-format json` + `--json-schema` envelope
  const agyStdout = JSON.stringify({
    conversation_id: 'conv-123',
    status: 'SUCCESS',
    response: 'Done',
    structured_output: samplePayload
  });
  assert.deepEqual(extractAnalysisJson(agyStdout), samplePayload);

  // 2. claude `--output-format json` text result with markdown fence
  const claudeFenced = JSON.stringify({
    type: 'result',
    subtype: 'success',
    result: 'Voici le résultat :\n```json\n' + JSON.stringify(samplePayload) + '\n```'
  });
  assert.deepEqual(extractAnalysisJson(claudeFenced), samplePayload);

  // 3. Normalization clamps out-of-range values safely
  const normalized = validateAndNormalizeAnalysis({
    status: 'identified',
    brick_system: 'duplo',
    model: { name_fr: 'Test', progress_percent: 145 },
    next_pieces: [{ name_fr: 'Brique', color_key: 'unknown_color', quantity: 99 }]
  });
  assert.equal(normalized.model.progress_percent, 100);
  assert.equal(normalized.next_pieces[0].color_key, 'red');
  assert.equal(normalized.next_pieces[0].quantity, 12);
});

test('brick-renderer produces valid SVG for Duplo, Lego, and model silhouettes', () => {
  const duploSvg = renderPieceSvg(
    { shape: 'eye', color_key: 'yellow', studs_width: 2, studs_length: 2 },
    'duplo'
  );
  assert.ok(duploSvg.includes('<svg'));
  assert.ok(duploSvg.includes('<ellipse'));

  const dotsHtml = renderStudGridDotsHtml({ shape: 'brick', color_key: 'blue', studs_width: 2, studs_length: 4 });
  assert.ok(dotsHtml.includes('2×4'));

  const silSvg = renderModelSilhouetteSvg([
    { x: 1, y: 0, w: 4, h: 1, color_key: 'gray', shape: 'wheel', done: true },
    { x: 2, y: 1, w: 2, h: 2, color_key: 'red', shape: 'brick', done: false }
  ]);
  assert.ok(silSvg.includes('sil-block done'));
  assert.ok(silSvg.includes('sil-block todo'));
});

test('ImageCacheResolver caches verified set & part images locally', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'legobuild-img-'));
  const fakePng = Buffer.alloc(1024, 0x89);

  const resolver = new ImageCacheResolver(tmpDir, {
    fetchImpl: async (url) => ({
      ok: url.includes('10954-1') || url.includes('3011'),
      headers: new Map([['content-type', 'image/png']]),
      arrayBuffer: async () => fakePng
    })
  });

  const enriched = await resolver.enrichAnalysisResult({
    status: 'identified',
    brick_system: 'duplo',
    model: { name_fr: 'Train', set_number: '10954' },
    alternatives: [],
    next_pieces: [
      { name_fr: 'Brique rouge', color_key: 'red', shape: 'brick', studs_width: 2, studs_length: 4, quantity: 1 }
    ]
  });

  assert.ok(enriched.model.image_url?.startsWith('/api/cached-image/'));
  assert.equal(
    enriched.model.instructions_url,
    'https://www.lego.com/fr-fr/service/building-instructions/10954'
  );
  assert.ok(enriched.next_pieces[0].image_url?.startsWith('/api/cached-image/'));

  await fs.rm(tmpDir, { recursive: true, force: true });
});

test('HTTP server serves UI, status, analyze with session continuity, and reset', async () => {
  const tmpCache = await fs.mkdtemp(path.join(os.tmpdir(), 'legobuild-srv-'));
  let capturedPrompts = [];

  // Catalogue factice : le test ne doit pas télécharger le vrai catalogue Rebrickable
  const offlineCatalog = {
    loaded: false,
    allSets: [],
    ensureLoaded: async () => false,
    ensureInventoryLoaded: async () => false,
    searchSets: () => [],
    getBySetNumber: () => null,
    getSetInventory: async () => [],
    buildMatchingSets: () => []
  };

  const server = createLegoServer({
    cacheDir: tmpCache,
    setCatalog: offlineCatalog,
    imageResolver: new ImageCacheResolver(path.join(tmpCache, 'images'), {
      fetchImpl: async () => ({ ok: false, headers: new Map() })
    }),
    cliRunner: async ({ prompt }) => {
      capturedPrompts.push(prompt);
      return {
        providerUsed: 'agy',
        durationMs: 420,
        analysis: validateAndNormalizeAnalysis({
          status: 'identified',
          brick_system: 'duplo',
          observed_summary_fr: 'Deux briques jaunes',
          voice_message_fr: 'Super canard Duplo ! Cherche une brique orange pour le bec !',
          model: {
            name_fr: 'Petit Canard Duplo',
            set_number: null,
            theme: 'LEGO DUPLO',
            confidence: 0.88,
            progress_percent: 60,
            final_description_fr: 'Un petit canard jaune avec un bec orange.',
            icon_emoji: '🦆',
            silhouette_blocks: [
              { x: 2, y: 0, w: 3, h: 2, color_key: 'yellow', shape: 'brick', done: true },
              { x: 4, y: 2, w: 2, h: 1, color_key: 'orange', shape: 'plate', done: false }
            ]
          },
          alternatives: [],
          next_pieces: [
            {
              name_fr: 'Bec orange',
              quantity: 1,
              part_num: null,
              color_key: 'orange',
              shape: 'brick',
              studs_width: 2,
              studs_length: 2,
              placement_hint_fr: 'Devant la tête jaune'
            }
          ]
        })
      };
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Index HTML
    const htmlResp = await fetch(`${baseUrl}/`);
    assert.equal(htmlResp.status, 200);
    const html = await htmlResp.text();
    assert.ok(html.includes('BriqueMagique'));

    // 2. Status API
    const statusResp = await fetch(`${baseUrl}/api/status`);
    const statusJson = await statusResp.json();
    assert.equal(statusJson.ok, true);
    assert.equal(statusJson.hasActiveSession, false);

    // 3. First Analyze call with valid base64 JPEG payload
    const fakeJpegBase64 = Buffer.alloc(320, 0xff).toString('base64');
    const analyzeResp1 = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageDataUrl: `data:image/jpeg;base64,${fakeJpegBase64}`,
        provider: 'agy'
      })
    });
    const analyzeJson1 = await analyzeResp1.json();
    assert.equal(analyzeJson1.ok, true);
    assert.equal(analyzeJson1.analysis.model.name_fr, 'Petit Canard Duplo');

    // 4. Second Analyze call includes previous build continuity context in prompt!
    await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageDataUrl: `data:image/jpeg;base64,${fakeJpegBase64}`,
        provider: 'agy'
      })
    });
    assert.equal(capturedPrompts.length, 2);
    assert.ok(capturedPrompts[1].includes('Petit Canard Duplo'));

    // 5. Reset clears continuity
    const resetResp = await fetch(`${baseUrl}/api/reset`, { method: 'POST' });
    assert.equal((await resetResp.json()).ok, true);
  } finally {
    server.close();
    await fs.rm(tmpCache, { recursive: true, force: true });
  }
});

test('buildLegoAnalysisPrompt normalizes Windows backslashes in image paths', () => {
  const prompt = buildLegoAnalysisPrompt({
    imagePath: 'C:\\Users\\Enfant\\legobuild\\.cache\\captures\\capture_1.jpg'
  });
  assert.ok(prompt.includes('C:/Users/Enfant/legobuild/.cache/captures/capture_1.jpg'));
});

test('OfficialSetCatalog loads local cached Rebrickable sets and searches in French', async () => {
  const catalog = new OfficialSetCatalog(path.resolve('.cache/catalog'));
  const loaded = await catalog.ensureLoaded();
  assert.equal(loaded, true);
  assert.ok(catalog.allSets.length > 10000);

  const trainHits = catalog.searchSets({ query: 'train chiffres', brickSystem: 'duplo', limit: 5 });
  assert.ok(trainHits.some((s) => s.set_number === '10954'));

  const matching = catalog.buildMatchingSets({
    primaryModel: { name_fr: 'Train Duplo', set_number: '10954' },
    aiCandidates: [{ name_fr: 'Train à vapeur', set_number: '10874' }],
    keywords: ['fire truck'],
    brickSystem: 'duplo',
    limit: 6
  });
  assert.ok(matching.length >= 3);
  assert.equal(matching[0].set_number, '10954');
});

test('assignStepsToInventory : vraies pièces sans doublon, base du véhicule en premier (cas 10915)', async () => {
  const { assignStepsToInventory } = await import('../src/lego-catalog.mjs');
  const inv = (part_num, color_key, color_id, part_name_en, extra = {}) => ({
    part_num, color_key, color_id, part_name_en, quantity: 1, is_special_part: true,
    studs_width: 2, studs_length: 2, name_fr: part_name_en, ...extra
  });
  const inventory = [
    inv('15454pr0005', 'cyan', '1', "Duplo Car Body Truck 4 x 4 Flatbed with 'ABC' Print"),
    inv('18520c02', 'white', '2', 'Duplo Trailer Flatbed 4 x 8 Studs with Hitch Ends and 4 White Wheels'),
    inv('24911c03', 'white', '2', 'Duplo Car Base 4 x 8 with Four Black Wheels and White Hubs', { name_fr: 'Châssis avec roues blanc' }),
    inv('31110pr0133', 'orange', '3', "Duplo Brick 2 x 2 x 2 with Bright Light Orange 'N' Print"),
    inv('44524', 'white', '2', 'Duplo Plate 2 x 8', { quantity: 2, is_special_part: false, studs_length: 8 })
  ];
  const piece = (name_fr, part_num, color_key) => ({
    name_fr, part_num, color_key, quantity: 1, shape: 'special', studs_width: 2, studs_length: 2, placement_hint_fr: ''
  });
  const steps = [
    { title_fr: 'Les lettres', pieces: [piece('Brique haute lettre N', '3437pr0153', 'orange')] },
    {
      title_fr: 'Le châssis',
      pieces: [
        piece('Châssis de camion bleu clair à 4 roues', '18520c02', 'cyan'),
        piece('Remorque blanche à 2 roues', '18520c02', 'white'),
        piece('Remorque blanche (encore)', '18520c02', 'white')
      ]
    }
  ];
  assignStepsToInventory(steps, inventory);

  assert.equal(steps[0].pieces[0]._inv.part_num, '24911c03', 'la base à roues ouvre l’étape 1');
  assert.equal(steps[0].pieces[1]._inv.part_num, '31110pr0133', 'lettre N retrouvée par son impression');
  const allNums = steps.flatMap((st) => st.pieces.map((p) => p._inv?.part_num));
  assert.equal(allNums.filter((n) => n === '18520c02').length, 1, 'la remorque (1 dans la boîte) n’apparaît qu’une fois');
});
