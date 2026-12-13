import {
  getColorStyle,
  renderModelSilhouetteSvg,
  renderPieceSvg,
  renderStudGridDotsHtml
} from './brick-renderer.js';
import { ZeroTouchMotionDetector } from './motion-detector.js';

const COLOR_NAMES_FR = {
  red: 'Rouge',
  blue: 'Bleu',
  yellow: 'Jaune',
  green: 'Vert',
  lime: 'Vert clair',
  orange: 'Orange',
  white: 'Blanc',
  black: 'Noir',
  cyan: 'Bleu clair',
  navy: 'Bleu foncé',
  pink: 'Rose',
  purple: 'Violet',
  brown: 'Marron',
  tan: 'Beige',
  gray: 'Gris clair',
  dark_gray: 'Gris foncé',
  transparent: 'Transparent'
};

const COLOR_TEXT_INK = {
  yellow: '#18202C',
  lime: '#18202C',
  orange: '#18202C',
  white: '#18202C',
  cyan: '#18202C',
  pink: '#18202C',
  tan: '#18202C',
  gray: '#18202C',
  transparent: '#18202C'
};

const FUNNY_QUIPS = [
  { emoji: '🔍', text: 'Comptage minutieux des petits plots ronds... deux, quatre, huit, euh... attendez je recommence.' },
  { emoji: '🦶', text: 'Scan de sécurité : aucune brique traîtresse détectée sur la trajectoire de vos pieds nus.' },
  { emoji: '🛋️', text: 'Fouille préventive sous le canapé virtuel (il y a toujours une roue jaune coincée là-dessous).' },
  { emoji: '🦖', text: 'Hésitation scientifique : camion de pompiers ou diplodocus déguisé en locomotive ?' },
  { emoji: '🦷', text: 'Rappel officiel pendant le chargement : interdiction de décoller deux plaques plates avec les dents !' },
  { emoji: '🇩🇰', text: 'Appel longue distance aux Grands Maîtres Constructeurs à Billund au Danemark...' },
  { emoji: '🎨', text: 'Débat d’experts sur la couleur : Rouge Pompier, Rouge Fraise ou Rouge Ketchup ?' },
  { emoji: '📦', text: 'Feuilletage à grande vitesse de 15 687 notices officielles Lego et Duplo...' },
  { emoji: '🧹', text: 'Simulation acoustique du fameux « KRRRRCHHH » dans le bac de Lego à 7h du matin le dimanche.' },
  { emoji: '👀', text: 'Recherche de la brique avec un œil imprimé qui regarde toujours du mauvais côté...' },
  { emoji: '🚀', text: 'Élimination des pistes improbables : à 99,8 %, ce n’est pas le Faucon Millenium de 7 500 pièces.' },
  { emoji: '🧙‍♂️', text: 'L’IA plisse les yeux très fort devant la photo pour deviner l’étape suivante...' },
  { emoji: '🐕', text: 'Vérification que le chien de la famille n’a pas confondu la brique verte avec une croquette.' },
  { emoji: '📐', text: 'Calcul de résistance des matériaux : cette tour Duplo peut survivre à un tremblement de terre.' },
  { emoji: '🕵️', text: 'Localisation des prochaines pièces (spoiler : elles se cachent tout au fond du bac).' },
  { emoji: '☕', text: 'Petit café pour le parent pendant que les lutins danois trient les briques par taille...' }
];

const LOADER_STAGES_SCAN = [
  { atSec: 0, label: '1/4 • Observation de la photo et comptage des plots...' },
  { atSec: 4, label: '2/4 • Recherche parmi les 15 687 sets Lego & Duplo...' },
  { atSec: 9, label: '3/4 • Préparation du guide étape par étape (Next / Next)...' },
  { atSec: 15, label: '4/4 • Finition et récupération des vraies photos de boîtes...' }
];

const LOADER_STAGES_PLAN = [
  { atSec: 0, label: '1/3 • Ouverture de la boîte officielle sélectionnée...' },
  { atSec: 4, label: '2/3 • Découpage de la construction en étapes faciles...' },
  { atSec: 10, label: '3/3 • Préparation des pièces à chercher dans le bac...' }
];

const saved = JSON.parse(localStorage.getItem('legobuild_settings') || '{}');
const state = {
  layout: saved.layout === 'stage' ? 'stage' : 'tray',
  provider: saved.provider || 'auto',
  effort: saved.effort || 'low',
  model: saved.model || '',
  holdDurationMs: Number(saved.holdDurationMs) || 1500,
  sensitivity: saved.sensitivity || 'normal',
  mirror: saved.mirror ?? true,
  voiceEnabled: saved.voiceEnabled ?? true,
  voiceURI: saved.voiceURI || 'auto',
  // Manual/Adult-assisted mode by default so clicking Next doesn't accidentally re-trigger slow webcam scans!
  autoEnabled: saved.autoEnabled ?? false,
  cameraId: saved.cameraId || '',
  goalViewMode: 'photo',
  hasOfficialPhoto: false,
  currentAnalysis: null,
  currentStepIdx: 0,
  isCompletedStep: false,
  matchingSets: [],
  pickerSystemFilter: 'all',
  currentModelSpokenDesc: '',
  lastCapturedDataUrl: null,
  lastSpokenText: 'Scanne tes briques ou choisis directement ton set !',
  lockedModel: null,
  activeFetchAbort: null,
  // 'scan' : webcam visible ; 'build' : webcam cachée pendant la construction
  mode: 'scan',
  // Nouvelle analyse d'un autre modèle, en attente du choix Continuer / Recommencer
  pendingSwitch: null,
  wakeLock: null,
  stream: null
};

function saveSettings() {
  localStorage.setItem(
    'legobuild_settings',
    JSON.stringify({
      layout: state.layout,
      provider: state.provider,
      effort: state.effort,
      model: state.model,
      holdDurationMs: state.holdDurationMs,
      sensitivity: state.sensitivity,
      mirror: state.mirror,
      voiceEnabled: state.voiceEnabled,
      voiceURI: state.voiceURI,
      autoEnabled: state.autoEnabled,
      cameraId: state.cameraId
    })
  );
}

const el = {
  btnToggleCameraDrawer: document.getElementById('btnToggleCameraDrawer'),
  btnHideCameraBackToBuild: document.getElementById('btnHideCameraBackToBuild'),
  modelSwitchModal: document.getElementById('modelSwitchModal'),
  btnSwitchContinue: document.getElementById('btnSwitchContinue'),
  btnSwitchRestart: document.getElementById('btnSwitchRestart'),
  switchOldImg: document.getElementById('switchOldImg'),
  switchOldEmoji: document.getElementById('switchOldEmoji'),
  switchOldName: document.getElementById('switchOldName'),
  switchOldStep: document.getElementById('switchOldStep'),
  switchNewImg: document.getElementById('switchNewImg'),
  switchNewEmoji: document.getElementById('switchNewEmoji'),
  switchNewName: document.getElementById('switchNewName'),
  btnOpenSetPickerTop: document.getElementById('btnOpenSetPickerTop'),
  matchCountBadge: document.getElementById('matchCountBadge'),
  btnSwitchLayout: document.getElementById('btnSwitchLayout'),
  layoutLabel: document.getElementById('layoutLabel'),
  btnToggleVoice: document.getElementById('btnToggleVoice'),
  btnToggleAuto: document.getElementById('btnToggleAuto'),
  autoModeLabel: document.getElementById('autoModeLabel'),
  btnNewBuild: document.getElementById('btnNewBuild'),
  btnOpenSettings: document.getElementById('btnOpenSettings'),

  // Zone 1: Goal
  systemBadge: document.getElementById('systemBadge'),
  setNumBadge: document.getElementById('setNumBadge'),
  btnChangeSetInline: document.getElementById('btnChangeSetInline'),
  inlineMatchCount: document.getElementById('inlineMatchCount'),
  goalPlaceholder: document.getElementById('goalPlaceholder'),
  btnBrowseSetsStart: document.getElementById('btnBrowseSetsStart'),
  btnWelcomeDemo: document.getElementById('btnWelcomeDemo'),
  goalContent: document.getElementById('goalContent'),
  goalShowcase: document.getElementById('goalShowcase'),
  officialSetImg: document.getElementById('officialSetImg'),
  silhouetteWrap: document.getElementById('silhouetteWrap'),
  btnToggleGoalView: document.getElementById('btnToggleGoalView'),
  modelEmoji: document.getElementById('modelEmoji'),
  modelName: document.getElementById('modelName'),
  brickStarsBar: document.getElementById('brickStarsBar'),
  instructionsLink: document.getElementById('instructionsLink'),

  // Zone 2: Camera
  cameraFrame: document.getElementById('cameraFrame'),
  webcamVideo: document.getElementById('webcamVideo'),
  shutterFlash: document.getElementById('shutterFlash'),
  targetZone: document.getElementById('targetZone'),
  stabRingProgress: document.getElementById('stabRingProgress'),
  statusEmoji: document.getElementById('statusEmoji'),
  statusText: document.getElementById('statusText'),
  btnManualCapture: document.getElementById('btnManualCapture'),
  cameraErrorBox: document.getElementById('cameraErrorBox'),
  cameraErrorMsg: document.getElementById('cameraErrorMsg'),
  btnRetryCamera: document.getElementById('btnRetryCamera'),
  btnQuickDemo: document.getElementById('btnQuickDemo'),

  // Zone 3: Pieces + Next/Next Navigation
  btnReplayVoice: document.getElementById('btnReplayVoice'),
  voiceAvatar: document.getElementById('voiceAvatar'),
  voiceTranscript: document.getElementById('voiceTranscript'),
  stepNavControls: document.getElementById('stepNavControls'),
  btnPrevStep: document.getElementById('btnPrevStep'),
  stepCounterLabel: document.getElementById('stepCounterLabel'),
  stepTitleLabel: document.getElementById('stepTitleLabel'),
  btnNextStep: document.getElementById('btnNextStep'),
  nextPiecesGrid: document.getElementById('nextPiecesGrid'),

  // Modal 1: Magic Funny Progress Loader
  magicLoaderModal: document.getElementById('magicLoaderModal'),
  loaderThumbImg: document.getElementById('loaderThumbImg'),
  loaderTimerBadge: document.getElementById('loaderTimerBadge'),
  loaderStageTitle: document.getElementById('loaderStageTitle'),
  magicProgressFill: document.getElementById('magicProgressFill'),
  loaderFunnyBox: document.getElementById('loaderFunnyBox'),
  loaderFunnyEmoji: document.getElementById('loaderFunnyEmoji'),
  loaderFunnyText: document.getElementById('loaderFunnyText'),
  btnCancelAnalysis: document.getElementById('btnCancelAnalysis'),

  // Modal 2: Visual Set Picker
  setPickerModal: document.getElementById('setPickerModal'),
  btnCloseSetPicker: document.getElementById('btnCloseSetPicker'),
  inputSetSearch: document.getElementById('inputSetSearch'),
  btnClearSetSearch: document.getElementById('btnClearSetSearch'),
  setPickerGrid: document.getElementById('setPickerGrid'),
  btnKeepFreeform: document.getElementById('btnKeepFreeform'),

  // Modal 3: Settings
  settingsModal: document.getElementById('settingsModal'),
  btnCloseSettings: document.getElementById('btnCloseSettings'),
  providerBadge: document.getElementById('providerBadge'),
  selectLayout: document.getElementById('selectLayout'),
  selectProvider: document.getElementById('selectProvider'),
  cliDetectStatus: document.getElementById('cliDetectStatus'),
  selectEffort: document.getElementById('selectEffort'),
  inputModel: document.getElementById('inputModel'),
  selectVoice: document.getElementById('selectVoice'),
  btnTestVoice: document.getElementById('btnTestVoice'),
  activeVoiceHint: document.getElementById('activeVoiceHint'),
  selectCamera: document.getElementById('selectCamera'),
  checkMirror: document.getElementById('checkMirror'),
  rangeHold: document.getElementById('rangeHold'),
  holdValueLabel: document.getElementById('holdValueLabel'),
  selectSensitivity: document.getElementById('selectSensitivity'),
  motionMeterBar: document.getElementById('motionMeterBar'),
  observedSummary: document.getElementById('observedSummary'),
  inputPhotoFile: document.getElementById('inputPhotoFile'),
  btnRunDemoNow: document.getElementById('btnRunDemoNow'),
  errorLogBox: document.getElementById('errorLogBox'),
  confettiLayer: document.getElementById('confettiLayer')
};

// --- Web Audio API ---
let audioCtx = null;
function ensureAudioCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

window.addEventListener(
  'pointerdown',
  () => {
    ensureAudioCtx();
    requestScreenWakeLock();
  },
  { once: true }
);

function playTone(freq, durationSec = 0.1, type = 'triangle', gainVal = 0.14, delaySec = 0) {
  if (!state.voiceEnabled) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(gainVal, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec);
}

function playHoldTick(step) {
  playTone(step === 1 ? 523.25 : 659.25, 0.09, 'triangle', 0.12);
}

function playShutterSound() {
  playTone(880, 0.07, 'triangle', 0.16, 0);
  playTone(1174.66, 0.12, 'triangle', 0.16, 0.06);
}

function playStepClickSound() {
  playTone(587.33, 0.07, 'triangle', 0.13, 0);
  playTone(783.99, 0.1, 'triangle', 0.13, 0.06);
}

function playSuccessChime(isComplete = false) {
  playTone(523.25, 0.12, 'triangle', 0.15, 0);
  playTone(659.25, 0.12, 'triangle', 0.15, 0.1);
  playTone(783.99, 0.18, 'triangle', 0.16, 0.2);
  if (isComplete) {
    playTone(1046.5, 0.35, 'triangle', 0.2, 0.32);
  }
}

// --- French Speech Synthesis (Anti-English-Accent Engine) ---
const NOVELTY_OR_ENGLISH_VOICE_RE =
  /eddy|flo\b|reed|rocko|sandy|shelley|grandma|grandpa|albert|fred|zarvox|trinoids|whisper|bells|boing|bubbles|cellos|organ|jester|wobble|superstar|bad news|good news|bahh|kathy|ralph|junior|samantha|alex\b|daniel|karen|moira|tessa|rishi/i;

function isFrenchVoice(v) {
  if (!v) return false;
  return /^fr([-_]|$)/i.test(v.lang || '') || /fran[cç]ais|french/i.test(v.name || '');
}

function scoreFrenchVoice(v) {
  if (!isFrenchVoice(v)) return -9999;
  const name = v.name || '';
  const lang = (v.lang || '').replace('_', '-').toLowerCase();
  let score = 0;

  // Prefer Metropolitan French (fr-FR) strongly over Canadian/other regional accents by default
  if (lang === 'fr-fr' || lang === 'fr') score += 60;
  else if (lang.startsWith('fr-')) score += 20;

  // Top-tier natural / neural voices on Chrome, Windows/Edge, and macOS
  if (/google\s*fran[cç]ais/i.test(name)) score += 140;
  if (/natural|neural|online/i.test(name)) score += 135;
  if (/denise|eloise|vivienne|henri|remy/i.test(name)) score += 120;
  if (/premium|enhanced|siri/i.test(name)) score += 105;
  if (/audrey|aur[eé]lie|marie/i.test(name)) score += 95;
  if (/thomas|hortense|julie|paul/i.test(name)) score += 85;
  if (/am[eé]lie/i.test(name)) score += 35;

  // Heavily penalize Apple Eloquence / robotic novelty voices that sound weird or anglicized
  if (NOVELTY_OR_ENGLISH_VOICE_RE.test(name)) score -= 300;
  if (/compact/i.test(name)) score -= 40;

  return score;
}

function getRankedFrenchVoices() {
  if (!('speechSynthesis' in window)) return [];
  const all = window.speechSynthesis.getVoices() || [];
  return all
    .filter(isFrenchVoice)
    .map((v) => ({ voice: v, score: scoreFrenchVoice(v) }))
    .sort((a, b) => b.score - a.score);
}

function populateVoiceSelector() {
  if (!el.selectVoice) return;
  const ranked = getRankedFrenchVoices();
  const prevValue = state.voiceURI || 'auto';

  el.selectVoice.innerHTML = '';
  const autoOpt = document.createElement('option');
  autoOpt.value = 'auto';
  const bestName = ranked[0]?.voice ? `${ranked[0].voice.name} (${ranked[0].voice.lang})` : 'fr-FR';
  autoOpt.textContent = `Automatique — ${bestName}`;
  el.selectVoice.appendChild(autoOpt);

  for (const { voice } of ranked) {
    const opt = document.createElement('option');
    opt.value = voice.voiceURI;
    opt.textContent = `${voice.name} (${voice.lang})${voice.localService ? '' : ' • HD'}`;
    el.selectVoice.appendChild(opt);
  }

  const exists = prevValue === 'auto' || ranked.some((r) => r.voice.voiceURI === prevValue);
  state.voiceURI = exists ? prevValue : 'auto';
  el.selectVoice.value = state.voiceURI;

  const chosen = pickChosenFrenchVoice();
  if (el.activeVoiceHint) {
    el.activeVoiceHint.textContent = chosen
      ? `Voix active : ${chosen.name} (${chosen.lang})`
      : 'Aucune voix française détectée dans ce navigateur.';
  }
}

function pickChosenFrenchVoice() {
  const ranked = getRankedFrenchVoices();
  if (!ranked.length) return null;
  if (state.voiceURI && state.voiceURI !== 'auto') {
    const exact = ranked.find((r) => r.voice.voiceURI === state.voiceURI);
    if (exact) return exact.voice;
  }
  return ranked[0].voice;
}

function waitForFrenchVoices(timeoutMs = 900) {
  if (!('speechSynthesis' in window)) return Promise.resolve();
  if (getRankedFrenchVoices().length > 0) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.speechSynthesis.removeEventListener('voiceschanged', onChanged);
      resolve();
    };
    const onChanged = () => {
      if (getRankedFrenchVoices().length > 0) finish();
    };
    window.speechSynthesis.addEventListener('voiceschanged', onChanged);
    setTimeout(finish, timeoutMs);
  });
}

if ('speechSynthesis' in window) {
  // Kick Chrome's async voice loader awake immediately
  window.speechSynthesis.getVoices();
  window.speechSynthesis.addEventListener('voiceschanged', () => {
    populateVoiceSelector();
  });
}

let speakSeq = 0;
async function speakFrench(text, updateMainTranscript = false) {
  if (!text) return;
  if (updateMainTranscript) {
    state.lastSpokenText = text;
    el.voiceTranscript.textContent = text;
  }
  if (!state.voiceEnabled || !('speechSynthesis' in window)) return;

  const mySeq = ++speakSeq;
  window.speechSynthesis.cancel();

  await waitForFrenchVoices(900);
  if (mySeq !== speakSeq) return; // Superseded by a newer speech call

  const chosenVoice = pickChosenFrenchVoice();
  populateVoiceSelector();

  // Never fall back to an English voice reading French text with an American accent!
  if (!chosenVoice) return;

  const utter = new SpeechSynthesisUtterance(text);
  utter.voice = chosenVoice;
  // Match exact voice.lang tag so Chromium on macOS never rejects utter.voice!
  utter.lang = chosenVoice.lang || 'fr-FR';
  utter.rate = /google/i.test(chosenVoice.name) ? 1.0 : 0.98;
  utter.pitch = /google/i.test(chosenVoice.name) ? 1.02 : 1.0;

  utter.onstart = () => el.voiceAvatar.classList.add('speaking');
  utter.onend = () => {
    el.voiceAvatar.classList.remove('speaking');
    if (detector && !detector.busy) {
      detector.cooldownUntil = Math.max(detector.cooldownUntil, performance.now() + 2800);
    }
  };
  utter.onerror = () => el.voiceAvatar.classList.remove('speaking');

  window.speechSynthesis.speak(utter);
}

// --- Screen Wake Lock ---
async function requestScreenWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    state.wakeLock = await navigator.wakeLock.request('screen');
  } catch {
    // Ignore
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') requestScreenWakeLock();
});

// --- Confetti ---
function launchConfetti() {
  const colors = ['#E3000B', '#FFD500', '#0064DC', '#00A846', '#FF7E14', '#F472B6'];
  for (let i = 0; i < 52; i++) {
    const div = document.createElement('div');
    div.className = 'confetti-piece';
    div.style.left = `${Math.random() * 100}%`;
    div.style.background = colors[i % colors.length];
    div.style.animationDelay = `${Math.random() * 0.7}s`;
    div.style.animationDuration = `${2 + Math.random() * 1.4}s`;
    el.confettiLayer.appendChild(div);
    setTimeout(() => div.remove(), 3600);
  }
}

// --- Funny & Relevant Progress Loader ---
let loaderTimerId = null;
let loaderQuipTimerId = null;
let shuffledQuips = [];
let quipPtr = 0;

function showNextFunnyQuip() {
  if (!shuffledQuips.length || quipPtr >= shuffledQuips.length) {
    shuffledQuips = [...FUNNY_QUIPS].sort(() => Math.random() - 0.5);
    quipPtr = 0;
  }
  const q = shuffledQuips[quipPtr++];
  el.loaderFunnyEmoji.textContent = q.emoji;
  el.loaderFunnyText.textContent = q.text;
}

function startMagicLoader({ thumbUrl = null, stages = LOADER_STAGES_SCAN } = {}) {
  stopMagicLoader();
  if (thumbUrl) {
    el.loaderThumbImg.src = thumbUrl;
    el.loaderThumbImg.classList.remove('hidden');
  } else {
    el.loaderThumbImg.classList.add('hidden');
  }

  el.magicProgressFill.style.width = '8%';
  el.loaderTimerBadge.textContent = '0s';
  el.loaderStageTitle.textContent = stages[0].label;
  showNextFunnyQuip();
  el.magicLoaderModal.classList.remove('hidden');

  const startedAt = performance.now();
  loaderTimerId = window.setInterval(() => {
    const elapsedSec = (performance.now() - startedAt) / 1000;
    el.loaderTimerBadge.textContent = `${Math.floor(elapsedSec)}s`;

    // Smooth asymptotic curve reaching ~60% at 8s, ~85% at 18s, capping at 94%
    const pct = Math.min(94, Math.round(8 + 88 * (1 - Math.exp(-elapsedSec / 10.5))));
    el.magicProgressFill.style.width = `${pct}%`;

    let activeStage = stages[0].label;
    for (const st of stages) {
      if (elapsedSec >= st.atSec) activeStage = st.label;
    }
    el.loaderStageTitle.textContent = activeStage;
  }, 250);

  loaderQuipTimerId = window.setInterval(() => {
    showNextFunnyQuip();
  }, 2800);
}

function stopMagicLoader() {
  if (loaderTimerId) {
    clearInterval(loaderTimerId);
    loaderTimerId = null;
  }
  if (loaderQuipTimerId) {
    clearInterval(loaderQuipTimerId);
    loaderQuipTimerId = null;
  }
  el.magicProgressFill.style.width = '100%';
  el.magicLoaderModal.classList.add('hidden');
}

el.loaderFunnyBox.addEventListener('click', () => {
  playTone(659.25, 0.06, 'triangle', 0.08);
  showNextFunnyQuip();
});

el.btnCancelAnalysis.addEventListener('click', () => {
  if (state.activeFetchAbort) {
    state.activeFetchAbort.abort();
    state.activeFetchAbort = null;
  }
  stopMagicLoader();
  detector.setBusy(false);
});

// --- Motion Detector ---
const RING_CIRCUMFERENCE = 2 * Math.PI * 52;

const detector = new ZeroTouchMotionDetector(el.webcamVideo, {
  enabled: state.autoEnabled,
  holdDurationMs: state.holdDurationMs,
  sensitivity: state.sensitivity,
  onStateChange: ({ phase, motion, progress, remainingSec, milestoneTick }) => {
    const meterPct = Math.min(100, Math.round(motion * 5.5));
    el.motionMeterBar.style.width = `${meterPct}%`;

    if (milestoneTick) playHoldTick(milestoneTick);

    if (phase === 'stabilizing' && progress > 0.06) {
      el.targetZone.classList.add('active-hold');
      const offset = RING_CIRCUMFERENCE * (1 - progress);
      el.stabRingProgress.style.strokeDashoffset = `${offset.toFixed(1)}`;
    } else {
      el.targetZone.classList.remove('active-hold');
      el.stabRingProgress.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
    }

    updateCameraCue(phase, remainingSec);
  },
  onCapture: (dataUrl) => handleCapturedImage(dataUrl)
});

function updateCameraCue(phase, remainingSec = 0) {
  el.cameraFrame.className = `camera-frame phase-${phase}`;
  switch (phase) {
    case 'analyzing':
      el.statusEmoji.textContent = '✨';
      el.statusText.textContent = 'Analyse en cours...';
      break;
    case 'stabilizing':
      el.statusEmoji.textContent = '📸';
      el.statusText.textContent = 'Ne bouge plus !';
      break;
    case 'moving':
      el.statusEmoji.textContent = '✋';
      el.statusText.textContent = 'Stabilise tes briques...';
      break;
    case 'cooldown':
      el.statusEmoji.textContent = '🧩';
      el.statusText.textContent = `À toi ! (${remainingSec || 1}s)`;
      break;
    case 'paused':
      el.statusEmoji.textContent = '📷';
      el.statusText.textContent = 'Place tes briques puis clique sur Scanner';
      break;
    case 'no_camera':
      el.statusEmoji.textContent = '📷';
      el.statusText.textContent = 'En attente caméra...';
      break;
    default:
      el.statusEmoji.textContent = '🤖';
      el.statusText.textContent = 'Auto : montre sans bouger 1,5s';
      break;
  }
}

// --- Webcam ---
async function populateCameraDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const devices = await navigator.mediaDevices.enumerateDevices();
  const cams = devices.filter((d) => d.kind === 'videoinput');
  el.selectCamera.innerHTML = '';
  cams.forEach((cam, idx) => {
    const opt = document.createElement('option');
    opt.value = cam.deviceId;
    opt.textContent = cam.label || `Caméra ${idx + 1}`;
    if (cam.deviceId === state.cameraId) opt.selected = true;
    el.selectCamera.appendChild(opt);
  });
}

function stopCamera() {
  detector.stop();
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  el.webcamVideo.srcObject = null;
}

let cameraStarting = null;

function startCamera(deviceId = state.cameraId) {
  // Évite deux demandes d'accès simultanées (boot + passage en mode scan)
  if (!cameraStarting) {
    cameraStarting = startCameraInternal(deviceId).finally(() => {
      cameraStarting = null;
    });
  }
  return cameraStarting;
}

async function startCameraInternal(deviceId) {
  if (!navigator.mediaDevices?.getUserMedia) {
    el.cameraErrorBox.classList.remove('hidden');
    el.cameraErrorMsg.textContent = 'Webcam non supportée ici.';
    return;
  }

  try {
    if (state.stream) {
      state.stream.getTracks().forEach((t) => t.stop());
    }
    const videoConstraints = { width: { ideal: 1280 }, height: { ideal: 720 } };
    if (deviceId) videoConstraints.deviceId = { exact: deviceId };

    const stream = await navigator.mediaDevices.getUserMedia({
      video: videoConstraints,
      audio: false
    });
    // Passé en mode construction pendant l'ouverture : on referme aussitôt
    if (state.mode === 'build') {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    state.stream = stream;
    el.webcamVideo.srcObject = stream;
    el.cameraErrorBox.classList.add('hidden');
    await populateCameraDevices();
    detector.resetBaseline();
    detector.start();
  } catch {
    if (deviceId) {
      state.cameraId = '';
      saveSettings();
      return startCameraInternal('');
    }
    el.cameraErrorBox.classList.remove('hidden');
    el.cameraErrorMsg.textContent = 'Autorise la caméra ou choisis un set !';
  }
}

// --- Escape Helper ---
function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- Mode Scan (webcam visible) / Construction (webcam cachée) ---
function setMode(mode) {
  // Sans modèle en cours, on reste forcément en mode scan
  const effective = state.currentAnalysis ? mode : 'scan';
  state.mode = effective;
  document.body.dataset.mode = effective;
  const hasModel = Boolean(state.currentAnalysis);
  el.btnToggleCameraDrawer.classList.toggle('hidden', !hasModel || effective !== 'build');
  el.btnHideCameraBackToBuild.classList.toggle('hidden', !hasModel || effective !== 'scan');

  // Webcam réellement coupée quand elle n'est pas affichée (voyant éteint)
  if (effective === 'build') stopCamera();
  else if (!state.stream) startCamera();
}

// --- Contexte de construction : URL (?set=10969&etape=3) + analyse mémorisée ---
const BUILDS_STORAGE_KEY = 'legobuild_builds';
const MAX_SAVED_BUILDS = 12;

function slugifyName(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'creation';
}

// Identifiant stable d'un modèle : numéro de set officiel, sinon nom de la création libre
function buildKeyOf(analysis) {
  const model = analysis?.model;
  if (!model) return null;
  return model.set_number ? `set-${model.set_number}` : `libre-${slugifyName(model.name_fr)}`;
}

function loadSavedBuilds() {
  try {
    const data = JSON.parse(localStorage.getItem(BUILDS_STORAGE_KEY) || '{}');
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

function saveBuildContext() {
  const analysis = state.currentAnalysis;
  const key = buildKeyOf(analysis);
  if (!key) return;

  const builds = loadSavedBuilds();
  builds[key] = { analysis, step: state.currentStepIdx, savedAt: Date.now() };
  // On ne garde que les constructions les plus récentes
  const keys = Object.keys(builds).sort((a, b) => (builds[b].savedAt || 0) - (builds[a].savedAt || 0));
  for (const old of keys.slice(MAX_SAVED_BUILDS)) delete builds[old];
  try {
    localStorage.setItem(BUILDS_STORAGE_KEY, JSON.stringify(builds));
  } catch {
    // Stockage plein : l'URL suffit pour retrouver un set officiel
  }

  const params = new URLSearchParams();
  if (analysis.model.set_number) params.set('set', analysis.model.set_number);
  else params.set('libre', key.slice('libre-'.length));
  params.set('etape', String(state.currentStepIdx + 1));
  const newUrl = `${location.pathname}?${params.toString()}`;
  if (newUrl !== `${location.pathname}${location.search}`) {
    history.replaceState(null, '', newUrl);
  }
}

function clearUrlContext() {
  if (location.search) history.replaceState(null, '', location.pathname);
}

function syncServerSession(analysis) {
  return fetch('/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ analysis })
  }).catch(() => {});
}

function lockedModelFromAnalysis(analysis) {
  const model = analysis?.model;
  if (!model?.set_number) return null;
  return {
    name_fr: model.name_fr,
    set_number: model.set_number,
    brick_system: analysis.brick_system || 'duplo'
  };
}

// Reprise au chargement de la page depuis l'URL
async function restoreContextFromUrl() {
  const params = new URLSearchParams(location.search);
  const setNum = (params.get('set') || '').replace(/[^0-9a-zA-Z-]/g, '');
  const libre = params.get('libre');
  if (!setNum && !libre) return false;
  const stepIdx = Math.max(0, (Number(params.get('etape')) || 1) - 1);

  const key = setNum ? `set-${setNum}` : `libre-${slugifyName(libre)}`;
  const saved = loadSavedBuilds()[key];
  if (saved?.analysis?.model) {
    state.lockedModel = lockedModelFromAnalysis(saved.analysis);
    applyNewAnalysis(saved.analysis, null, 0, { startStep: stepIdx, speakNow: false });
    syncServerSession(saved.analysis);
    return true;
  }

  if (!setNum) {
    clearUrlContext();
    return false;
  }

  // Set officiel jamais préparé sur ce poste : on le prépare puis on saute à l'étape
  let setObj = { set_number: setNum, name: `Set ${setNum}` };
  try {
    const resp = await fetch(`/api/sets/search?q=${encodeURIComponent(setNum)}&limit=1`);
    const data = await resp.json();
    const hit = data?.results?.find((r) => r.set_number === setNum);
    if (hit) setObj = hit;
  } catch {
    // Catalogue indisponible : on tente quand même avec le numéro seul
  }
  await selectAndPlanOfficialSet(setObj, { startStep: stepIdx });
  return true;
}

// --- Un autre modèle a été scanné : Continuer l'ancien ou Recommencer avec le nouveau ? ---
function isDifferentModel(prev, next) {
  if (!prev?.model || !next?.model || next.status === 'no_bricks') return false;
  const a = prev.model.set_number;
  const b = next.model.set_number;
  if (a && b) return a !== b;
  return slugifyName(prev.model.name_fr) !== slugifyName(next.model.name_fr);
}

function fillSwitchVisual(imgEl, emojiEl, analysis) {
  const url = analysis.model.image_url;
  imgEl.classList.toggle('hidden', !url);
  emojiEl.classList.toggle('hidden', Boolean(url));
  if (url) imgEl.src = url;
  emojiEl.textContent = analysis.model.icon_emoji || '🧱';
}

function openModelSwitchModal(nextAnalysis, providerUsed, durationMs) {
  const prev = state.currentAnalysis;
  state.pendingSwitch = { analysis: nextAnalysis, providerUsed, durationMs };

  fillSwitchVisual(el.switchOldImg, el.switchOldEmoji, prev);
  el.switchOldName.textContent = prev.model.name_fr;
  const total = prev.build_steps?.length || 0;
  el.switchOldStep.textContent = state.isCompletedStep
    ? 'Terminé 🏆'
    : `Étape ${state.currentStepIdx + 1} / ${total}`;

  fillSwitchVisual(el.switchNewImg, el.switchNewEmoji, nextAnalysis);
  el.switchNewName.textContent = nextAnalysis.model.name_fr;

  el.modelSwitchModal.classList.remove('hidden');
  playSuccessChime(false);
  speakFrench(
    `Oh, c’est un autre modèle ! Tu veux continuer ${prev.model.name_fr}, ou recommencer avec ${nextAnalysis.model.name_fr} ?`,
    true
  );
}

function resolveModelSwitch(choice) {
  const pending = state.pendingSwitch;
  state.pendingSwitch = null;
  el.modelSwitchModal.classList.add('hidden');
  if (!pending) return;
  ensureAudioCtx();

  if (choice === 'continue') {
    // Le serveur a mémorisé le nouveau scan : on lui rend le modèle en cours
    syncServerSession(state.currentAnalysis);
    setMode('build');
    playStepClickSound();
    speakFrench(`On continue ${state.currentAnalysis.model.name_fr} !`, false);
    return;
  }

  state.lockedModel = lockedModelFromAnalysis(pending.analysis);
  applyNewAnalysis(pending.analysis, pending.providerUsed, pending.durationMs, {
    openPickerIfCandidates: true
  });
}

// --- Capture & Scan Flow ---
function triggerShutterFlash() {
  el.shutterFlash.classList.add('flash');
  setTimeout(() => el.shutterFlash.classList.remove('flash'), 120);
  playShutterSound();
}

async function handleCapturedImage(dataUrl, forceProvider = null) {
  if (dataUrl) {
    state.lastCapturedDataUrl = dataUrl;
  }

  triggerShutterFlash();
  detector.setBusy(true);
  el.errorLogBox.classList.add('hidden');

  if (state.activeFetchAbort) state.activeFetchAbort.abort();
  const abortCtrl = new AbortController();
  state.activeFetchAbort = abortCtrl;

  startMagicLoader({
    thumbUrl: dataUrl || state.lastCapturedDataUrl,
    stages: LOADER_STAGES_SCAN
  });

  try {
    const resp = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: abortCtrl.signal,
      body: JSON.stringify({
        imageDataUrl: dataUrl || state.lastCapturedDataUrl,
        provider: forceProvider || state.provider,
        effort: state.effort,
        model: state.model,
        lockedModel: state.lockedModel
      })
    });
    const payload = await resp.json();
    if (!resp.ok || !payload.ok) {
      if (payload?.cancelled) return;
      throw new Error(payload?.error || `Erreur (${resp.status})`);
    }

    stopMagicLoader();
    if (isDifferentModel(state.currentAnalysis, payload.analysis)) {
      openModelSwitchModal(payload.analysis, payload.providerUsed, payload.durationMs);
      return;
    }
    applyNewAnalysis(payload.analysis, payload.providerUsed, payload.durationMs, {
      openPickerIfCandidates: !state.lockedModel
    });
  } catch (err) {
    if (err?.name === 'AbortError') return;
    stopMagicLoader();
    const msg = err?.message || 'Erreur pendant l’analyse';
    el.errorLogBox.textContent = `⚠️ ${msg}`;
    el.errorLogBox.classList.remove('hidden');
    el.voiceTranscript.textContent = `Oups : ${msg}`;
  } finally {
    if (state.activeFetchAbort === abortCtrl) state.activeFetchAbort = null;
    detector.setBusy(false);
  }
}

// --- Plan a Specific Set Chosen from the Picker ---
async function selectAndPlanOfficialSet(setObj, { startStep = null } = {}) {
  el.setPickerModal.classList.add('hidden');

  // If the adult clicked the set that is ALREADY loaded, zero wait!
  if (
    state.currentAnalysis &&
    setObj.set_number &&
    state.currentAnalysis.model?.set_number === String(setObj.set_number)
  ) {
    state.lockedModel = {
      name_fr: setObj.name,
      set_number: setObj.set_number,
      brick_system: setObj.brick_system
    };
    setMode('build');
    speakFrench(state.lastSpokenText, false);
    return;
  }

  state.lockedModel = {
    name_fr: setObj.name,
    official_name: setObj.official_name || setObj.name,
    set_number: setObj.set_number,
    theme: setObj.theme,
    brick_system: setObj.brick_system || 'duplo',
    num_parts: setObj.num_parts
  };

  if (state.activeFetchAbort) state.activeFetchAbort.abort();
  const abortCtrl = new AbortController();
  state.activeFetchAbort = abortCtrl;

  detector.setBusy(true);
  startMagicLoader({
    thumbUrl: setObj.image_url || setObj.img_url || null,
    stages: LOADER_STAGES_PLAN
  });

  try {
    const resp = await fetch('/api/plan-set', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: abortCtrl.signal,
      body: JSON.stringify({
        setInfo: state.lockedModel,
        provider: state.provider,
        effort: state.effort,
        model: state.model,
        useLastCapture: Boolean(state.lastCapturedDataUrl)
      })
    });
    const payload = await resp.json();
    if (!resp.ok || !payload.ok) {
      if (payload?.cancelled) return;
      throw new Error(payload?.error || `Erreur (${resp.status})`);
    }

    stopMagicLoader();
    applyNewAnalysis(payload.analysis, payload.providerUsed, payload.durationMs, {
      openPickerIfCandidates: false,
      startStep
    });
  } catch (err) {
    if (err?.name === 'AbortError') return;
    stopMagicLoader();
    el.voiceTranscript.textContent = `Oups : ${err?.message || 'Erreur'}`;
  } finally {
    if (state.activeFetchAbort === abortCtrl) state.activeFetchAbort = null;
    detector.setBusy(false);
  }
}

// --- Rendering Analysis & Instant Step-by-Step Navigation (Next / Next) ---
function syncGoalVisualMode() {
  if (!state.hasOfficialPhoto) {
    el.officialSetImg.classList.add('hidden');
    el.silhouetteWrap.classList.remove('hidden');
    el.btnToggleGoalView.classList.add('hidden');
    return;
  }
  el.btnToggleGoalView.classList.remove('hidden');
  if (state.goalViewMode === 'photo') {
    el.officialSetImg.classList.remove('hidden');
    el.silhouetteWrap.classList.add('hidden');
    el.btnToggleGoalView.textContent = '🧱 Plan';
  } else {
    el.officialSetImg.classList.add('hidden');
    el.silhouetteWrap.classList.remove('hidden');
    el.btnToggleGoalView.textContent = '📷 Photo';
  }
}

function renderBrickStars(litRatio) {
  const total = 5;
  const litCount = Math.max(1, Math.min(total, Math.round(litRatio * total)));
  el.brickStarsBar.innerHTML = Array.from({ length: total })
    .map((_, i) => `<div class="step-brick ${i < litCount ? 'lit' : ''}"></div>`)
    .join('');
}

function updateMatchingSetsBadges() {
  const count = state.matchingSets.length;
  if (count > 0) {
    el.matchCountBadge.textContent = String(count);
    el.matchCountBadge.classList.remove('hidden');
    el.inlineMatchCount.textContent = String(count);
    el.btnChangeSetInline.classList.remove('hidden');
  } else {
    el.matchCountBadge.classList.add('hidden');
    el.btnChangeSetInline.classList.add('hidden');
  }
}

function applyNewAnalysis(
  analysis,
  providerUsed,
  durationMs,
  { openPickerIfCandidates = false, startStep: forcedStep = null, speakNow = true } = {}
) {
  if (providerUsed) {
    const sec = durationMs ? ` en ${(durationMs / 1000).toFixed(1)}s` : '';
    el.providerBadge.textContent = `Dernière analyse : ${providerUsed.toUpperCase()}${sec}`;
  }

  if (analysis.status === 'no_bricks') {
    speakFrench(analysis.voice_message_fr, true);
    return;
  }

  state.currentAnalysis = analysis;
  state.matchingSets = Array.isArray(analysis.matching_sets) ? analysis.matching_sets : [];
  updateMatchingSetsBadges();

  // Zone 1: Final Model metadata
  el.goalPlaceholder.classList.add('hidden');
  el.goalContent.classList.remove('hidden');

  const isLego = analysis.brick_system === 'lego';
  el.systemBadge.textContent =
    analysis.brick_system === 'mixed' ? 'DUPLO+LEGO' : isLego ? 'LEGO' : 'DUPLO';
  el.systemBadge.className = `sys-chip ${isLego ? 'lego' : 'duplo'}`;
  el.systemBadge.classList.remove('hidden');

  if (analysis.model.set_number) {
    el.setNumBadge.textContent = `#${analysis.model.set_number}`;
    el.setNumBadge.classList.remove('hidden');
  } else {
    el.setNumBadge.classList.add('hidden');
  }

  if (analysis.model.instructions_url) {
    el.instructionsLink.href = analysis.model.instructions_url;
    el.instructionsLink.classList.remove('hidden');
  } else {
    el.instructionsLink.classList.add('hidden');
  }

  el.modelEmoji.textContent = analysis.model.icon_emoji || '🧱';
  el.modelName.textContent = analysis.model.name_fr;
  state.currentModelSpokenDesc = `${analysis.model.name_fr}. ${analysis.model.final_description_fr || ''}`;

  state.hasOfficialPhoto = Boolean(analysis.model.image_url);
  if (state.hasOfficialPhoto) {
    el.officialSetImg.src = analysis.model.image_url;
    state.goalViewMode = 'photo';
  } else {
    state.goalViewMode = 'plan';
  }
  syncGoalVisualMode();

  el.observedSummary.textContent = analysis.observed_summary_fr
    ? `Vu sur la photo : ${analysis.observed_summary_fr}`
    : '';

  // Jump to current_step_index (ou à l'étape demandée par l'URL lors d'une reprise)
  const startStep = forcedStep !== null
    ? forcedStep
    : analysis.status === 'completed'
      ? (analysis.build_steps?.length || 0)
      : (analysis.current_step_index || 0);

  // If multiple candidate sets matched on an unlocked scan, pop open the visual Set Picker
  // so the adult can confirm or switch in 1 click!
  const shouldPopPicker = openPickerIfCandidates && state.matchingSets.length > 1;
  setMode('build');
  goToStep(startStep, { speakNow: speakNow && !shouldPopPicker });

  if (shouldPopPicker) {
    playSuccessChime(false);
    openSetPickerModal({ showMatchesFirst: true });
  }
}

/**
 * Instant (0ms!) step navigation when clicking Précédent / Suivant ➡️
 */
function goToStep(stepIdx, { speakNow = true } = {}) {
  const analysis = state.currentAnalysis;
  if (!analysis) return;

  const steps = analysis.build_steps || [];
  const totalSteps = steps.length;

  // Step index === totalSteps represents the final "Bravo, terminé !" celebration state
  const clamped = Math.max(0, Math.min(totalSteps, stepIdx));
  state.currentStepIdx = clamped;
  const isFinished = totalSteps === 0 || clamped >= totalSteps;
  state.isCompletedStep = isFinished;
  saveBuildContext();

  // Update silhouette blueprint dynamically so lower blocks turn solid as steps advance!
  const baseBlocks = analysis.model.silhouette_blocks || [];
  if (baseBlocks.length > 0) {
    const ratioDone = isFinished ? 1 : (clamped + 0.45) / Math.max(1, totalSteps);
    const sortedByHeight = [...baseBlocks]
      .map((b, idx) => ({ b, idx }))
      .sort((a, b) => a.b.y - b.b.y);
    const doneCutoff = Math.round(ratioDone * sortedByHeight.length);
    const dynamicBlocks = baseBlocks.map((b) => ({ ...b }));
    sortedByHeight.forEach(({ idx }, rank) => {
      dynamicBlocks[idx].done = rank < doneCutoff;
    });
    el.silhouetteWrap.innerHTML = renderModelSilhouetteSvg(dynamicBlocks, analysis.brick_system);
  }

  // Update 5 green progress bricks
  const progressRatio = isFinished ? 1 : (clamped + 1) / (totalSteps + 1);
  renderBrickStars(progressRatio);

  // Update Step Navigation Controls
  if (totalSteps > 0) {
    el.stepNavControls.classList.remove('hidden');
    el.btnPrevStep.disabled = clamped <= 0;
    if (isFinished) {
      el.stepCounterLabel.textContent = `Terminé ! 🎉`;
      el.stepTitleLabel.textContent = `${totalSteps} étapes réussies`;
      el.btnNextStep.disabled = true;
      el.btnNextStep.innerHTML = `<span>Bravo !</span> 🏆`;
    } else {
      const stepObj = steps[clamped];
      el.stepCounterLabel.textContent = `Étape ${clamped + 1} / ${totalSteps}`;
      el.stepTitleLabel.textContent = stepObj.title_fr || '';
      el.btnNextStep.disabled = false;
      el.btnNextStep.innerHTML =
        clamped === totalSteps - 1
          ? `<span>Terminer</span> 🎉`
          : `<span>Suivant</span> ➡️`;
    }
  } else {
    el.stepNavControls.classList.add('hidden');
  }

  // Render Cards for Current Step
  el.nextPiecesGrid.innerHTML = '';

  if (isFinished) {
    if (speakNow) {
      playSuccessChime(true);
      launchConfetti();
    }
    const finishVoice = `Bravo ! Tu as terminé ${analysis.model.name_fr} ! C’est magnifique !`;
    if (speakNow) speakFrench(finishVoice, true);
    else {
      state.lastSpokenText = finishVoice;
      el.voiceTranscript.textContent = finishVoice;
    }

    el.nextPiecesGrid.innerHTML = `
      <div class="completed-celebration">
        <div class="trophy">🏆🎉</div>
        <h4>Bravo ! ${escapeHtml(analysis.model.name_fr)} est terminé !</h4>
        <button id="btnRestartSteps" class="toy-btn toy-btn-blue" type="button">⏪ Revoir depuis l’étape 1</button>
      </div>
    `;
    document.getElementById('btnRestartSteps')?.addEventListener('click', () => {
      goToStep(0, { speakNow: true });
    });
    return;
  }

  const activeStep = steps[clamped];
  const pieces = activeStep?.pieces || analysis.next_pieces || [];
  const stepVoice = activeStep?.voice_message_fr || analysis.voice_message_fr;

  if (speakNow) {
    playStepClickSound();
    speakFrench(stepVoice, true);
  } else {
    state.lastSpokenText = stepVoice;
    el.voiceTranscript.textContent = stepVoice;
  }

  for (const piece of pieces) {
    const cStyle = getColorStyle(piece.color_key);
    const colorName = piece.color_label_fr || COLOR_NAMES_FR[piece.color_key] || 'Coloré';
    const textInk = COLOR_TEXT_INK[piece.color_key] || '#FFFFFF';
    const qty = Math.max(1, Number(piece.quantity) || 1);
    const qtyDotsHtml = Array.from({ length: Math.min(6, qty) })
      .map(() => '<span class="qty-dot"></span>')
      .join('');

    // La vraie photo de la pièce suffit : le dessin SVG n'est qu'un secours
    // (pas de photo, ou photo qui ne charge pas)
    const svgHtml = renderPieceSvg(piece, analysis.brick_system);
    const stageHtml = piece.image_url
      ? `<img class="real-part-photo" src="${escapeHtml(piece.image_url)}" alt="" />
         <div class="piece-svg-fallback hidden">${svgHtml}</div>`
      : svgHtml;
    // Grille de plots seulement pour les briques et plaques simples : fausse pour une pièce moulée
    const studGridHtml = piece.is_special_part ? '' : renderStudGridDotsHtml(piece);

    const card = document.createElement('div');
    card.className = 'piece-card';
    card.title = 'Cliquer pour écouter';
    card.innerHTML = `
      <div class="piece-color-banner" style="background:${cStyle.main};color:${textInk}">
        <span>${escapeHtml(colorName.toUpperCase())}</span>
        <div class="qty-pill">
          <span>×${qty}</span>
          <span class="qty-dots">${qtyDotsHtml}</span>
        </div>
      </div>

      <div class="piece-stage">
        ${stageHtml}
      </div>

      <div class="piece-bottom">
        <div class="piece-cue-text">
          <div class="piece-title">${escapeHtml(piece.name_fr)}</div>
          <div class="piece-where">👉 ${escapeHtml(piece.placement_hint_fr)}</div>
        </div>
        ${studGridHtml}
      </div>
    `;

    const photo = card.querySelector('.real-part-photo');
    photo?.addEventListener('error', () => {
      photo.remove();
      card.querySelector('.piece-svg-fallback')?.classList.remove('hidden');
    });

    card.addEventListener('click', () => {
      ensureAudioCtx();
      playTone(659.25, 0.08, 'triangle', 0.12);
      const qtyWord = qty > 1 ? `${qty} fois : ` : '';
      speakFrench(`${qtyWord}${piece.name_fr}, couleur ${colorName}. ${piece.placement_hint_fr}.`, false);
    });

    el.nextPiecesGrid.appendChild(card);
  }
}

// --- Visual Set Picker Modal & Live 15k Catalog Search ---
let searchDebounceId = null;

function renderSetPickerCards(setsList, emptyMsg = 'Aucun set trouvé. Essayez un autre mot (ex: train, pompier, ferme, 10954).') {
  el.setPickerGrid.innerHTML = '';
  const filtered =
    state.pickerSystemFilter === 'all'
      ? setsList
      : setsList.filter((s) => s.brick_system === state.pickerSystemFilter);

  if (!filtered.length) {
    el.setPickerGrid.innerHTML = `<div class="picker-empty">${escapeHtml(emptyMsg)}</div>`;
    return;
  }

  const currentSetNum = state.currentAnalysis?.model?.set_number || null;

  for (const item of filtered) {
    const isCurrent = Boolean(currentSetNum && item.set_number === currentSetNum);
    const isLego = item.brick_system === 'lego';
    const imgSrc = item.image_url || item.img_url || '';
    const piecesMeta = item.num_parts ? `${item.num_parts} pièces` : '';
    const yearMeta = item.year ? `${item.year}` : '';
    const metaLine = [piecesMeta, yearMeta, item.match_reason_fr].filter(Boolean).join(' • ');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `set-option-card ${isCurrent ? 'is-current' : ''}`;
    btn.innerHTML = `
      <div>
        <div class="set-opt-img-wrap">
          ${imgSrc ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.name)}" loading="lazy" />` : '<span style="font-size:2.5rem">🧱</span>'}
        </div>
        <div class="set-opt-badges" style="margin-top:7px">
          <span class="sys-chip ${isLego ? 'lego' : 'duplo'}">${isLego ? 'LEGO' : 'DUPLO'}</span>
          <span style="color:#475569">#${escapeHtml(item.set_number)}</span>
        </div>
        <div class="set-opt-title" style="margin-top:5px">${escapeHtml(item.name)}</div>
        ${metaLine ? `<div class="set-opt-meta" style="margin-top:3px">${escapeHtml(metaLine)}</div>` : ''}
      </div>
      <div class="set-opt-cta">
        ${isCurrent ? '✅ Modèle actif (Continuer)' : 'Choisir ce modèle ➜'}
      </div>
    `;
    btn.addEventListener('click', () => {
      ensureAudioCtx();
      selectAndPlanOfficialSet(item);
    });
    el.setPickerGrid.appendChild(btn);
  }
}

async function runLiveCatalogSearch(query) {
  const q = query.trim();
  el.btnClearSetSearch.classList.toggle('hidden', !q);

  if (!q) {
    if (state.matchingSets.length > 0) {
      renderSetPickerCards(state.matchingSets);
    } else {
      // Load popular starter Duplo sets so picker is welcoming even before any scan!
      const resp = await fetch(`/api/sets/search?q=train&system=${state.pickerSystemFilter === 'lego' ? 'lego' : 'duplo'}&limit=8`);
      const data = await resp.json();
      renderSetPickerCards(data.results || []);
    }
    return;
  }

  try {
    const resp = await fetch(
      `/api/sets/search?q=${encodeURIComponent(q)}&system=${encodeURIComponent(state.pickerSystemFilter)}&limit=12`
    );
    const data = await resp.json();
    if (data.ok) {
      renderSetPickerCards(data.results || []);
    }
  } catch {
    // Ignore transient search error
  }
}

function openSetPickerModal({ showMatchesFirst = true } = {}) {
  el.setPickerModal.classList.remove('hidden');
  if (showMatchesFirst && state.matchingSets.length > 0) {
    el.inputSetSearch.value = '';
    el.btnClearSetSearch.classList.add('hidden');
    renderSetPickerCards(state.matchingSets);
  } else {
    runLiveCatalogSearch(el.inputSetSearch.value);
    setTimeout(() => el.inputSetSearch.focus(), 60);
  }
}

el.inputSetSearch.addEventListener('input', () => {
  if (searchDebounceId) clearTimeout(searchDebounceId);
  searchDebounceId = setTimeout(() => {
    runLiveCatalogSearch(el.inputSetSearch.value);
  }, 160);
});

el.btnClearSetSearch.addEventListener('click', () => {
  el.inputSetSearch.value = '';
  runLiveCatalogSearch('');
  el.inputSetSearch.focus();
});

document.querySelectorAll('.filter-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.filter-pill').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    state.pickerSystemFilter = pill.dataset.sys || 'all';
    runLiveCatalogSearch(el.inputSetSearch.value);
  });
});

el.btnOpenSetPickerTop.addEventListener('click', () => openSetPickerModal({ showMatchesFirst: true }));
el.btnChangeSetInline.addEventListener('click', () => openSetPickerModal({ showMatchesFirst: true }));
el.btnBrowseSetsStart.addEventListener('click', () => openSetPickerModal({ showMatchesFirst: false }));

el.btnCloseSetPicker.addEventListener('click', () => {
  el.setPickerModal.classList.add('hidden');
  if (state.currentAnalysis) {
    speakFrench(state.lastSpokenText, false);
  }
});

el.btnKeepFreeform.addEventListener('click', () => {
  el.setPickerModal.classList.add('hidden');
  if (state.currentAnalysis) {
    speakFrench(state.lastSpokenText, false);
  }
});

el.setPickerModal.addEventListener('click', (e) => {
  if (e.target === el.setPickerModal) el.btnCloseSetPicker.click();
});

// --- Server Status & General Controls ---
async function loadServerStatus() {
  try {
    const resp = await fetch('/api/status');
    const data = await resp.json();
    if (!data.ok) return;

    const agyOk = data.providers.agy?.available;
    const claudeOk = data.providers.claude?.available;
    const catInfo = data.catalogCount ? ` • Catalogue : ${data.catalogCount} sets` : '';
    el.cliDetectStatus.textContent = `agy : ${agyOk ? '✅ prêt' : '❌ absent'}  •  claude : ${claudeOk ? '✅ prêt' : '❌ absent'}${catInfo}`;

    const activeLabel =
      state.provider === 'auto'
        ? `Auto (${data.defaultProvider.toUpperCase()})`
        : state.provider.toUpperCase();
    el.providerBadge.textContent = `CLI locale active : ${activeLabel}`;
  } catch {
    el.providerBadge.textContent = 'Serveur local hors-ligne';
  }
}

function applyLayout() {
  document.body.dataset.layout = state.layout;
  el.selectLayout.value = state.layout;
  el.layoutLabel.textContent = state.layout === 'tray' ? 'Tapis en bas' : 'Grand Atelier';
}

function syncControlsFromState() {
  applyLayout();
  el.selectProvider.value = state.provider;
  el.selectEffort.value = state.effort;
  el.inputModel.value = state.model;
  el.rangeHold.value = String(state.holdDurationMs);
  el.holdValueLabel.textContent = `${(state.holdDurationMs / 1000).toFixed(1)} s`;
  el.selectSensitivity.value = state.sensitivity;
  el.checkMirror.checked = state.mirror;
  el.webcamVideo.classList.toggle('mirrored', state.mirror);
  el.btnToggleVoice.textContent = state.voiceEnabled ? '🔊' : '🔇';
  el.btnToggleVoice.className = `hud-btn ${state.voiceEnabled ? 'hud-btn-yellow' : ''}`;
  // Pastille posée sur la caméra : garder sa classe (position en bas à gauche de l'image)
  el.btnToggleAuto.className = `cam-auto-pill ${state.autoEnabled ? 'active-auto' : ''}`;
  el.btnToggleAuto.innerHTML = `${state.autoEnabled ? '🤖' : '🖐️'} <span id="autoModeLabel">${state.autoEnabled ? 'Auto 0-touch' : 'Manuel'}</span>`;
  detector.enabled = state.autoEnabled;
}

// Step buttons + Keyboard shortcuts (ArrowRight = Next, ArrowLeft = Prev, Space = Scan)
el.btnPrevStep.addEventListener('click', () => {
  ensureAudioCtx();
  goToStep(state.currentStepIdx - 1, { speakNow: true });
});

el.btnNextStep.addEventListener('click', () => {
  ensureAudioCtx();
  goToStep(state.currentStepIdx + 1, { speakNow: true });
});

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (!el.modelSwitchModal.classList.contains('hidden')) return;
  if (!el.setPickerModal.classList.contains('hidden') || !el.magicLoaderModal.classList.contains('hidden')) {
    if (e.key === 'Escape') {
      el.setPickerModal.classList.add('hidden');
    }
    return;
  }
  if (e.key === 'ArrowRight' && state.currentAnalysis) {
    e.preventDefault();
    goToStep(state.currentStepIdx + 1, { speakNow: true });
  } else if (e.key === 'ArrowLeft' && state.currentAnalysis) {
    e.preventDefault();
    goToStep(state.currentStepIdx - 1, { speakNow: true });
  } else if (e.code === 'Space') {
    e.preventDefault();
    // En construction, Espace ressort d'abord la caméra
    if (state.mode === 'build') setMode('scan');
    else el.btnManualCapture.click();
  }
});

el.btnSwitchLayout.addEventListener('click', () => {
  state.layout = state.layout === 'tray' ? 'stage' : 'tray';
  applyLayout();
  saveSettings();
});

el.selectLayout.addEventListener('change', () => {
  state.layout = el.selectLayout.value === 'stage' ? 'stage' : 'tray';
  applyLayout();
  saveSettings();
});

el.btnToggleGoalView.addEventListener('click', (e) => {
  e.stopPropagation();
  state.goalViewMode = state.goalViewMode === 'photo' ? 'plan' : 'photo';
  syncGoalVisualMode();
});

el.goalShowcase.addEventListener('click', () => {
  if (state.currentModelSpokenDesc) {
    ensureAudioCtx();
    speakFrench(state.currentModelSpokenDesc, false);
  }
});

el.btnManualCapture.addEventListener('click', () => {
  ensureAudioCtx();
  const captured = detector.triggerManualCapture();
  if (!captured) {
    handleCapturedImage(null, 'demo');
  }
});

el.btnReplayVoice.addEventListener('click', () => {
  ensureAudioCtx();
  speakFrench(state.lastSpokenText, false);
});

el.btnToggleVoice.addEventListener('click', () => {
  state.voiceEnabled = !state.voiceEnabled;
  if (!state.voiceEnabled && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  saveSettings();
  syncControlsFromState();
});

el.btnToggleAuto.addEventListener('click', () => {
  state.autoEnabled = !state.autoEnabled;
  detector.enabled = state.autoEnabled;
  saveSettings();
  syncControlsFromState();
});

el.btnNewBuild.addEventListener('click', async () => {
  state.lockedModel = null;
  state.currentAnalysis = null;
  state.matchingSets = [];
  updateMatchingSetsBadges();
  setMode('scan');
  clearUrlContext();
  detector.resetBaseline();
  await fetch('/api/reset', { method: 'POST' }).catch(() => {});
  el.goalContent.classList.add('hidden');
  el.goalPlaceholder.classList.remove('hidden');
  el.systemBadge.classList.add('hidden');
  el.setNumBadge.classList.add('hidden');
  el.stepNavControls.classList.add('hidden');
  el.nextPiecesGrid.innerHTML = `
    <div class="ghost-slot"><div class="ghost-brick">?</div></div>
    <div class="ghost-slot"><div class="ghost-brick">?</div></div>
    <div class="ghost-slot"><div class="ghost-brick">?</div></div>
  `;
  playTone(659.25, 0.12, 'triangle', 0.14);
  speakFrench('Nouvelle construction ! Scanne tes briques ou choisis un set !', true);
});

el.btnOpenSettings.addEventListener('click', () => {
  loadServerStatus();
  populateVoiceSelector();
  el.settingsModal.classList.remove('hidden');
});

el.selectVoice.addEventListener('change', () => {
  state.voiceURI = el.selectVoice.value;
  saveSettings();
  populateVoiceSelector();
  speakFrench('Bonjour ! On construit des Lego et des Duplo ensemble !', false);
});

el.btnTestVoice.addEventListener('click', () => {
  ensureAudioCtx();
  state.voiceEnabled = true;
  syncControlsFromState();
  speakFrench('Super ! Cherche une grande brique rouge et un toit bleu !', false);
});

el.btnCloseSettings.addEventListener('click', () => {
  el.settingsModal.classList.add('hidden');
});

el.settingsModal.addEventListener('click', (e) => {
  if (e.target === el.settingsModal) el.settingsModal.classList.add('hidden');
});

el.selectProvider.addEventListener('change', () => {
  state.provider = el.selectProvider.value;
  saveSettings();
  loadServerStatus();
});

el.selectEffort.addEventListener('change', () => {
  state.effort = el.selectEffort.value;
  saveSettings();
});

el.inputModel.addEventListener('change', () => {
  state.model = el.inputModel.value.trim();
  saveSettings();
});

el.selectCamera.addEventListener('change', () => {
  state.cameraId = el.selectCamera.value;
  saveSettings();
  startCamera(state.cameraId);
});

el.checkMirror.addEventListener('change', () => {
  state.mirror = el.checkMirror.checked;
  el.webcamVideo.classList.toggle('mirrored', state.mirror);
  saveSettings();
});

el.rangeHold.addEventListener('input', () => {
  state.holdDurationMs = Number(el.rangeHold.value);
  detector.holdDurationMs = state.holdDurationMs;
  el.holdValueLabel.textContent = `${(state.holdDurationMs / 1000).toFixed(1)} s`;
  saveSettings();
});

el.selectSensitivity.addEventListener('change', () => {
  state.sensitivity = el.selectSensitivity.value;
  detector.sensitivity = state.sensitivity;
  saveSettings();
});

el.btnRetryCamera.addEventListener('click', () => startCamera());
el.btnQuickDemo.addEventListener('click', () => handleCapturedImage(null, 'demo'));
el.btnWelcomeDemo.addEventListener('click', () => handleCapturedImage(null, 'demo'));
el.btnRunDemoNow.addEventListener('click', () => {
  el.settingsModal.classList.add('hidden');
  handleCapturedImage(null, 'demo');
});

el.inputPhotoFile.addEventListener('change', () => {
  const file = el.inputPhotoFile.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    el.settingsModal.classList.add('hidden');
    handleCapturedImage(String(reader.result));
  };
  reader.readAsDataURL(file);
  el.inputPhotoFile.value = '';
});

el.btnToggleCameraDrawer.addEventListener('click', () => {
  ensureAudioCtx();
  setMode('scan');
});
el.btnHideCameraBackToBuild.addEventListener('click', () => setMode('build'));
el.btnSwitchContinue.addEventListener('click', () => resolveModelSwitch('continue'));
el.btnSwitchRestart.addEventListener('click', () => resolveModelSwitch('restart'));

// Boot
syncControlsFromState();
loadServerStatus();
requestScreenWakeLock();
// Reprise depuis l'URL : on arrive directement en construction, sans ouvrir la webcam
if (!new URLSearchParams(location.search).has('set') && !new URLSearchParams(location.search).has('libre')) {
  setMode('scan');
}
restoreContextFromUrl().finally(() => {
  // Rien de repris (ou préparation du set en échec) : retour à la caméra
  if (!state.currentAnalysis) setMode('scan');
});
