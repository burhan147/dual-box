// Synthesized tactile sound effects via Web Audio API (no external audio files needed)

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('duelbox_muted') === '1';
    this.pourTimer = null;
    this.pourRatio = 0;
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('duelbox_muted', this.muted ? '1' : '0');
    if (this.muted) this.stopPour();
    return this.muted;
  }

  playTone(freq, duration = 0.08, type = 'triangle', gainVal = 0.12, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.playTone(440, 0.05, 'triangle', 0.08);
  }

  startPour(initialRatio = 0) {
    this.pourRatio = initialRatio;
    if (this.muted || this.pourTimer) return;
    this.ensureCtx();

    const tick = () => {
      if (this.muted) return;
      const base = 240 + this.pourRatio * 340;
      const jitter = (Math.random() - 0.5) * 45;
      this.playTone(base + jitter, 0.055, 'sine', 0.065);
    };
    tick();
    this.pourTimer = setInterval(tick, 75);
  }

  updatePour(ratio) {
    this.pourRatio = Math.max(0, Math.min(1, ratio));
  }

  stopPour() {
    if (this.pourTimer) {
      clearInterval(this.pourTimer);
      this.pourTimer = null;
    }
  }

  playLock() {
    this.stopPour();
    this.playTone(220, 0.07, 'square', 0.08, 0);
    this.playTone(330, 0.09, 'triangle', 0.1, 0.04);
  }

  playWinRound() {
    this.playTone(523.25, 0.11, 'triangle', 0.11, 0);
    this.playTone(659.25, 0.11, 'triangle', 0.11, 0.08);
    this.playTone(783.99, 0.18, 'triangle', 0.12, 0.16);
  }

  playTieRound() {
    this.playTone(392, 0.1, 'triangle', 0.1, 0);
    this.playTone(392, 0.14, 'triangle', 0.1, 0.11);
  }

  playMatchWin() {
    [523.25, 659.25, 783.99, 1046.5].forEach((note, i) => {
      this.playTone(note, 0.22, 'triangle', 0.13, i * 0.09);
    });
  }
}

export const sound = new SoundEngine();
