export class ZeroTouchMotionDetector {
  constructor(videoEl, options = {}) {
    this.videoEl = videoEl;
    this.sampleW = 64;
    this.sampleH = 48;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.sampleW;
    this.canvas.height = this.sampleH;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });

    this.captureCanvas = document.createElement('canvas');
    this.captureCtx = this.captureCanvas.getContext('2d');

    // Configurable parameters
    this.enabled = options.enabled ?? true;
    this.holdDurationMs = options.holdDurationMs ?? 1500;
    this.cooldownMs = options.cooldownMs ?? 6500;
    this.sensitivity = options.sensitivity ?? 'normal'; // 'low' | 'normal' | 'high'

    // Callbacks
    this.onStateChange = options.onStateChange || (() => {});
    this.onCapture = options.onCapture || (() => {});

    // Internal state
    this.prevFrame = null;
    this.baselineFrame = null;
    this.hadActiveMotion = false;
    this.heldMs = 0;
    this.lastTickAt = 0;
    this.busy = false;
    this.cooldownUntil = 0;
    this.intervalId = null;
    this.lastTickMilestone = 0;
  }

  getThresholds() {
    if (this.sensitivity === 'high') {
      return { motionTrigger: 4.5, stillMax: 2.8, baselineDiff: 5.0 };
    }
    if (this.sensitivity === 'low') {
      return { motionTrigger: 9.5, stillMax: 4.6, baselineDiff: 9.5 };
    }
    return { motionTrigger: 6.5, stillMax: 3.6, baselineDiff: 7.0 };
  }

  start() {
    if (this.intervalId) return;
    this.lastTickAt = performance.now();
    this.intervalId = window.setInterval(() => this.tick(), 100);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  setBusy(isBusy) {
    this.busy = isBusy;
    this.heldMs = 0;
    this.hadActiveMotion = false;
    if (!isBusy) {
      this.cooldownUntil = performance.now() + this.cooldownMs;
    }
  }

  resetBaseline() {
    this.baselineFrame = null;
    this.hadActiveMotion = false;
    this.heldMs = 0;
  }

  sampleCentralRegion() {
    const v = this.videoEl;
    if (!v || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return null;
    this.ctx.drawImage(v, 0, 0, this.sampleW, this.sampleH);
    const { data } = this.ctx.getImageData(0, 0, this.sampleW, this.sampleH);

    // Extract central 72% region (x: 14%..86%, y: 12%..88%)
    const x0 = Math.floor(this.sampleW * 0.14);
    const x1 = Math.ceil(this.sampleW * 0.86);
    const y0 = Math.floor(this.sampleH * 0.12);
    const y1 = Math.ceil(this.sampleH * 0.88);

    const out = new Uint8Array((x1 - x0) * (y1 - y0) * 3);
    let ptr = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (y * this.sampleW + x) * 4;
        out[ptr++] = data[idx];
        out[ptr++] = data[idx + 1];
        out[ptr++] = data[idx + 2];
      }
    }
    return out;
  }

  computeDiffPercent(bufA, bufB) {
    if (!bufA || !bufB || bufA.length !== bufB.length) return 100;
    let sum = 0;
    for (let i = 0; i < bufA.length; i++) {
      sum += Math.abs(bufA[i] - bufB[i]);
    }
    // Scale average channel diff (0..255) to 0..100
    return (sum / (bufA.length * 255)) * 100;
  }

  captureHighResDataUrl(maxWidth = 960) {
    const v = this.videoEl;
    if (!v || !v.videoWidth || !v.videoHeight) return null;
    const scale = Math.min(1, maxWidth / v.videoWidth);
    const w = Math.round(v.videoWidth * scale);
    const h = Math.round(v.videoHeight * scale);
    this.captureCanvas.width = w;
    this.captureCanvas.height = h;
    this.captureCtx.drawImage(v, 0, 0, w, h);
    return this.captureCanvas.toDataURL('image/jpeg', 0.86);
  }

  triggerManualCapture() {
    const sample = this.sampleCentralRegion();
    const dataUrl = this.captureHighResDataUrl();
    if (!dataUrl) return null;
    if (sample) {
      this.baselineFrame = sample;
    }
    this.heldMs = 0;
    this.hadActiveMotion = false;
    this.onCapture(dataUrl, { manual: true });
    return dataUrl;
  }

  tick() {
    const now = performance.now();
    const dt = Math.min(250, Math.max(40, now - this.lastTickAt));
    this.lastTickAt = now;

    const current = this.sampleCentralRegion();
    if (!current) {
      this.onStateChange({ phase: 'no_camera', motion: 0, progress: 0 });
      return;
    }

    const motion = this.prevFrame ? this.computeDiffPercent(current, this.prevFrame) : 0;
    this.prevFrame = current;

    if (this.busy) {
      this.onStateChange({ phase: 'analyzing', motion, progress: 0 });
      return;
    }

    if (!this.enabled) {
      this.onStateChange({ phase: 'paused', motion, progress: 0 });
      return;
    }

    if (now < this.cooldownUntil) {
      const remaining = Math.ceil((this.cooldownUntil - now) / 1000);
      this.onStateChange({ phase: 'cooldown', motion, progress: 0, remainingSec: remaining });
      return;
    }

    const { motionTrigger, stillMax, baselineDiff } = this.getThresholds();
    const diffFromBaseline = this.baselineFrame
      ? this.computeDiffPercent(current, this.baselineFrame)
      : 100;

    // Detect entry motion when someone brings or updates bricks in front of the camera
    if (motion >= motionTrigger) {
      this.hadActiveMotion = true;
    }

    if (!this.hadActiveMotion) {
      this.heldMs = 0;
      this.lastTickMilestone = 0;
      this.onStateChange({ phase: 'idle', motion, progress: 0, diffFromBaseline });
      return;
    }

    // Ensure the scene actually differs from the last captured frame
    if (this.baselineFrame && diffFromBaseline < baselineDiff && motion < stillMax) {
      this.hadActiveMotion = false;
      this.heldMs = 0;
      this.lastTickMilestone = 0;
      this.onStateChange({ phase: 'idle', motion, progress: 0, diffFromBaseline });
      return;
    }

    if (motion <= stillMax) {
      this.heldMs += dt;
    } else if (motion <= stillMax * 1.75) {
      // Gentle forgiveness for small child hand micro-tremors
      this.heldMs = Math.max(0, this.heldMs - dt * 0.6);
    } else {
      // Active hand movement: wait until they stop moving
      this.heldMs = 0;
      this.lastTickMilestone = 0;
      this.onStateChange({ phase: 'moving', motion, progress: 0, diffFromBaseline });
      return;
    }

    const progress = Math.min(1, this.heldMs / this.holdDurationMs);
    const milestone = Math.floor(progress * 3); // 0, 1, 2, 3 for subtle musical feedback
    const hitNewMilestone = milestone > this.lastTickMilestone && milestone < 3;
    if (hitNewMilestone) {
      this.lastTickMilestone = milestone;
    }

    this.onStateChange({
      phase: 'stabilizing',
      motion,
      progress,
      diffFromBaseline,
      milestoneTick: hitNewMilestone ? milestone : 0
    });

    if (this.heldMs >= this.holdDurationMs) {
      this.baselineFrame = current;
      this.heldMs = 0;
      this.hadActiveMotion = false;
      this.lastTickMilestone = 0;
      const dataUrl = this.captureHighResDataUrl();
      if (dataUrl) {
        this.onCapture(dataUrl, { manual: false });
      }
    }
  }
}
