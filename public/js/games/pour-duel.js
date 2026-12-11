import { BOTTLE_CAPACITY, CUP_CAPACITY } from '../shared/pour-duel-rules.js';
import { sound } from '../sound.js';

const POUR_RATE_PER_SEC = 68; // ml per second (~2.9s to fill a 200ml cup)

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderFace(mood, x, y) {
  if (mood === 'pouring') {
    return `
      <g transform="translate(${x}, ${y})">
        <path d="M-11 -3 L-5 0 L-11 3" fill="none" stroke="#161A22" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M11 -3 L5 0 L11 3" fill="none" stroke="#161A22" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="0" cy="7" r="3.8" fill="#161A22"/>
      </g>
    `;
  }
  if (mood === 'happy') {
    return `
      <g transform="translate(${x}, ${y})">
        <path d="M-11 0 Q-8 -5 -5 0" fill="none" stroke="#161A22" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M5 0 Q8 -5 11 0" fill="none" stroke="#161A22" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M-6 5 Q0 12 6 5 Z" fill="#161A22"/>
      </g>
    `;
  }
  if (mood === 'shocked') {
    return `
      <g transform="translate(${x}, ${y})">
        <circle cx="-8.5" cy="-1" r="4" fill="#FFFFFF" stroke="#161A22" stroke-width="2"/>
        <circle cx="-8.5" cy="-1" r="1.7" fill="#161A22"/>
        <circle cx="8.5" cy="-1" r="4" fill="#FFFFFF" stroke="#161A22" stroke-width="2"/>
        <circle cx="8.5" cy="-1" r="1.7" fill="#161A22"/>
        <ellipse cx="0" cy="8" rx="3.8" ry="4.8" fill="#161A22"/>
      </g>
    `;
  }
  return `
    <g transform="translate(${x}, ${y})">
      <circle cx="-8.5" cy="-1" r="3.4" fill="#161A22"/>
      <circle cx="-9.5" cy="-2.1" r="1.1" fill="#FFFFFF"/>
      <circle cx="8.5" cy="-1" r="3.4" fill="#161A22"/>
      <circle cx="7.5" cy="-2.1" r="1.1" fill="#FFFFFF"/>
      <path d="M-4 6 Q0 10 4 6" fill="none" stroke="#161A22" stroke-width="2.6" stroke-linecap="round"/>
    </g>
  `;
}

/**
 * Unified 280x205 SVG scene containing both bottle and cup so pouring stream
 * falls strictly from the tilted spout (198, 49) into the center of the cup (198, 86..184).
 */
function renderUnifiedPourScene(playerIdx, bottleRemaining, cupPoured, isLocked) {
  const fillColor = playerIdx === 0 ? '#EF3340' : '#1A73E8';
  const tintColor = playerIdx === 0 ? '#FFE6E8' : '#E2EEFF';

  const bRatio = Math.max(0, Math.min(1, bottleRemaining / BOTTLE_CAPACITY));
  const bMaxH = 118;
  const bLiqH = Math.round(bRatio * bMaxH * 10) / 10;
  const bLiqY = 180 - bLiqH;

  const cRatio = Math.max(0, Math.min(1, cupPoured / CUP_CAPACITY));
  const cMaxH = 98;
  const cLiqH = Math.round(cRatio * cMaxH * 10) / 10;
  const cLiqY = 184 - cLiqH;

  const streamEnd = Math.max(88, cLiqY + 6);
  const streamH = Math.max(10, streamEnd - 48);
  const isFull = cupPoured >= CUP_CAPACITY;

  return `
    <svg class="pour-scene-svg" id="pour-scene-svg" viewBox="0 0 280 205" aria-hidden="true">
      <defs>
        <clipPath id="scene-bclip-${playerIdx}">
          <rect x="44" y="62" width="64" height="118" rx="14"/>
        </clipPath>
        <clipPath id="scene-cclip-${playerIdx}">
          <path d="M154 86 L242 86 L231 184 L165 184 Z"/>
        </clipPath>
      </defs>

      <!-- Ground shadow ellipses -->
      <ellipse cx="76" cy="190" rx="34" ry="6" fill="#161A22" opacity="0.14"/>
      <ellipse cx="198" cy="190" rx="40" ry="6" fill="#161A22" opacity="0.14"/>

      <!-- CUP BACK & LIQUID -->
      <g class="cup-group ${isFull ? 'full-bounce' : ''}" id="solo-cup-group">
        <!-- Back rim interior -->
        <ellipse cx="198" cy="79" rx="47" ry="7" fill="#DCE4F0" stroke="#161A22" stroke-width="3.5"/>
        <!-- Cup body back -->
        <path d="M151 82 L245 82 L233 187 L163 187 Z" fill="#FFFFFF" stroke="#161A22" stroke-width="4" stroke-linejoin="round"/>
        <!-- Cup liquid -->
        <g clip-path="url(#scene-cclip-${playerIdx})">
          <rect id="solo-cup-fill" x="150" y="${cLiqY}" width="96" height="${cLiqH}" fill="${fillColor}"/>
          <rect id="solo-cup-foam" x="150" y="${cLiqY}" width="96" height="${cLiqH > 4 ? 6 : 0}" fill="#FFFFFF" opacity="0.45"/>
          <circle cx="180" cy="168" r="3.5" fill="#FFFFFF" opacity="0.32"/>
          <circle cx="214" cy="152" r="3" fill="#FFFFFF" opacity="0.32"/>
          <circle cx="196" cy="136" r="3.5" fill="#FFFFFF" opacity="0.28"/>
        </g>
      </g>

      <!-- POUR STREAM (aligned at x=198 directly into center of cup!) -->
      <rect
        id="solo-stream-rect"
        class="pour-stream-rect"
        x="192"
        y="48"
        width="12"
        height="${streamH}"
        rx="6"
        fill="${fillColor}"
        stroke="#161A22"
        stroke-width="2.5"
      />

      <!-- CUP FRONT DETAILS (rim highlight, ticks, face) -->
      <g class="cup-group ${isFull ? 'full-bounce' : ''}" id="solo-cup-front">
        <path d="M162 92 L169 178" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" opacity="0.45"/>
        <line x1="162" y1="135" x2="173" y2="135" stroke="#161A22" stroke-width="2.5" stroke-linecap="round" opacity="0.45"/>
        <!-- Front Rim Arc -->
        <path d="M148 79 Q198 89 248 79" fill="none" stroke="#161A22" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M150 77 Q198 86 246 77" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
        ${renderFace(isFull ? 'happy' : 'idle', 198, 134)}
      </g>

      <!-- BOTTLE (invisible 0..280x205 rect ensures transform-origin 76px 80px is exact everywhere) -->
      <g class="bottle-group" id="solo-bottle-group">
        <rect x="0" y="0" width="280" height="205" fill="none" pointer-events="none"/>
        <!-- Spout / Nozzle (no cap, ready to pour!) -->
        <rect x="64" y="24" width="24" height="14" rx="5" fill="#FFC72C" stroke="#161A22" stroke-width="3.5"/>
        <path d="M64 38 L88 38 L104 60 L48 60 Z" fill="#FFFFFF" stroke="#161A22" stroke-width="3.5" stroke-linejoin="round"/>
        <!-- Body -->
        <rect x="40" y="58" width="72" height="128" rx="18" fill="${tintColor}" stroke="#161A22" stroke-width="4"/>
        <g clip-path="url(#scene-bclip-${playerIdx})">
          <rect id="solo-bottle-fill" x="44" y="${bLiqY}" width="64" height="${bLiqH}" fill="${fillColor}"/>
          <rect id="solo-bottle-foam" x="44" y="${bLiqY}" width="64" height="${bLiqH > 4 ? 6 : 0}" fill="#FFFFFF" opacity="0.4"/>
        </g>
        <!-- Gloss Strip -->
        <rect x="49" y="68" width="7" height="106" rx="3.5" fill="#FFFFFF" opacity="0.38"/>
        <!-- Measurement ticks -->
        <line x1="94" y1="91" x2="106" y2="91" stroke="#161A22" stroke-width="2.5" stroke-linecap="round" opacity="0.5"/>
        <line x1="91" y1="121" x2="106" y2="121" stroke="#161A22" stroke-width="2.5" stroke-linecap="round" opacity="0.6"/>
        <line x1="94" y1="151" x2="106" y2="151" stroke="#161A22" stroke-width="2.5" stroke-linecap="round" opacity="0.5"/>
        <!-- Character Face Badge -->
        <rect x="53" y="105" width="46" height="32" rx="10" fill="#FFFFFF" stroke="#161A22" stroke-width="3"/>
        <g id="bottle-face-idle" class="${isLocked ? 'hidden' : ''}">
          ${renderFace('idle', 76, 120)}
        </g>
        <g id="bottle-face-pouring" class="hidden">
          ${renderFace('pouring', 76, 120)}
        </g>
        <g id="bottle-face-happy" class="${isLocked ? '' : 'hidden'}">
          ${renderFace('happy', 76, 120)}
        </g>
      </g>

      <!-- Splash droplets spawned dynamically at (198, liqY) -->
      <g id="svg-splash-group"></g>
    </svg>
  `;
}

function renderCurtainBottleSvg(playerIdx, remaining) {
  const fillColor = playerIdx === 0 ? '#EF3340' : '#1A73E8';
  const tintColor = playerIdx === 0 ? '#FFE6E8' : '#E2EEFF';
  const ratio = Math.max(0, Math.min(1, remaining / BOTTLE_CAPACITY));
  const liqH = Math.round(ratio * 100 * 10) / 10;
  const liqY = 148 - liqH;
  return `
    <svg class="curtain-mascot" viewBox="0 0 100 165" aria-hidden="true">
      <rect x="36" y="8" width="28" height="14" rx="5" fill="#FFC72C" stroke="#161A22" stroke-width="3.5"/>
      <path d="M36 22 L64 22 L76 42 L24 42 Z" fill="#FFFFFF" stroke="#161A22" stroke-width="3.5" stroke-linejoin="round"/>
      <rect x="18" y="40" width="64" height="112" rx="16" fill="${tintColor}" stroke="#161A22" stroke-width="4"/>
      <rect x="22" y="${liqY}" width="56" height="${liqH}" rx="10" fill="${fillColor}"/>
      <rect x="28" y="84" width="44" height="30" rx="9" fill="#FFFFFF" stroke="#161A22" stroke-width="3"/>
      ${renderFace('happy', 50, 98)}
    </svg>
  `;
}

function renderShowdownCupSvg(playerIdx, poured, mood) {
  const fillColor = playerIdx === 0 ? '#EF3340' : '#1A73E8';
  const ratio = Math.max(0, Math.min(1, poured / CUP_CAPACITY));
  const maxH = 68;
  const liqH = Math.round(ratio * maxH * 10) / 10;
  const liqY = 84 - liqH;
  const clipId = `showdown-clip-${playerIdx}`;

  return `
    <svg class="showdown-cup-svg" viewBox="0 0 80 100" aria-hidden="true">
      <defs>
        <clipPath id="${clipId}">
          <path d="M13 16 L67 16 L60 84 L20 84 Z"/>
        </clipPath>
      </defs>
      <path d="M10 14 L70 14 L62 87 L18 87 Z" fill="#FFFFFF" stroke="#161A22" stroke-width="3.5" stroke-linejoin="round"/>
      <g clip-path="url(#${clipId})">
        <rect x="10" y="${liqY}" width="60" height="${liqH}" fill="${fillColor}"/>
        <rect x="10" y="${liqY}" width="60" height="${liqH > 3 ? 5 : 0}" fill="#FFFFFF" opacity="0.45"/>
      </g>
      <rect x="7" y="8" width="66" height="8" rx="4" fill="#FFFFFF" stroke="#161A22" stroke-width="3.5"/>
      ${renderFace(mood, 40, 52)}
    </svg>
  `;
}

function renderPips(score, targetWins, playerIdx) {
  let html = '';
  for (let i = 0; i < targetWins; i++) {
    const filled = i < score ? `filled p${playerIdx + 1}` : '';
    html += `<span class="pip ${filled}"></span>`;
  }
  return html;
}

function renderConfetti(winnerIndex) {
  const palette =
    winnerIndex === 0
      ? ['#EF3340', '#FFC72C', '#FFFFFF', '#27B85B']
      : winnerIndex === 1
        ? ['#1A73E8', '#FFC72C', '#FFFFFF', '#27B85B']
        : ['#FFC72C', '#EF3340', '#1A73E8', '#27B85B'];

  let pieces = '';
  for (let i = 0; i < 18; i++) {
    const left = Math.round((i / 18) * 94 + (i % 3) * 2);
    const delay = ((i * 7) % 10) * 0.05;
    const color = palette[i % palette.length];
    pieces += `<span class="confetti-piece" style="left:${left}%; background:${color}; animation-delay:${delay}s;"></span>`;
  }
  return `<div class="confetti-layer">${pieces}</div>`;
}

export class PourDuelView {
  constructor(rootEl, callbacks) {
    this.rootEl = rootEl;
    this.callbacks = callbacks;
    this.pouringActive = false;
    this.rafId = null;
    this.lastFrameTs = 0;
    this.fractionBuffer = 0;
    this.splashAccum = 0;
    this.activeCtx = null;
    this.lastSoundPhase = null;

    this._onWindowBlur = () => this.stopPouring(true);
    window.addEventListener('blur', this._onWindowBlur);
  }

  destroy() {
    this.stopPouring(false);
    window.removeEventListener('blur', this._onWindowBlur);
  }

  render(ctx) {
    this.stopPouring(false);
    this.activeCtx = ctx;

    const { match, playerNames, mode, viewerIndex, curtainOpen } = ctx;
    const p0 = match.players[0];
    const p1 = match.players[1];

    const phaseKey = `${match.roundNumber}-${match.history.length}-${match.phase}`;
    if (this.lastSoundPhase !== phaseKey) {
      this.lastSoundPhase = phaseKey;
      if (match.phase === 'reveal' && match.lastResult) {
        if (match.lastResult.winnerIndex === null) sound.playTieRound();
        else sound.playWinRound();
      } else if (match.phase === 'match_over') {
        sound.playMatchWin();
      }
    }

    const roundLabel = match.isTieReplay ? 'TIE REPLAY!' : `ROUND ${match.roundNumber}`;
    const roundSub = `FIRST TO ${match.targetWins}`;

    // Strict hideBottles enforcement across BOTH Pass & Play and Online!
    // When hideBottles is true and match is not over, never reveal opponent's remaining ml anywhere.
    const hideOtherBottles = match.hideBottles && match.phase !== 'match_over';

    const getHudBottleBadge = (idx) => {
      const p = match.players[idx];
      const isSelf = idx === viewerIndex;
      if (hideOtherBottles) {
        // In Pass & Play reveal, neither player's remaining bottle should leak!
        if (mode === 'pass_play' && match.phase === 'reveal') return '?ml';
        if (!isSelf) return '?ml';
      }
      if (match.phase === 'pouring' && !isSelf) {
        return `${p.roundStartBottle ?? '?'}ml`;
      }
      return `${p.bottleRemaining ?? '?'}ml`;
    };

    const showHudBadge0 = !hideOtherBottles || (match.phase === 'pouring' && viewerIndex === 0) || match.phase === 'match_over';
    const showHudBadge1 = !hideOtherBottles || (match.phase === 'pouring' && viewerIndex === 1) || match.phase === 'match_over';

    let html = `
      <section class="hud-bar">
        <div class="hud-player">
          <div class="hud-name-row">
            <span class="hud-name p1-text">${escapeHtml(playerNames[0])}</span>
            ${showHudBadge0 ? `<span class="hud-bottle-pill" id="hud-b-0">${getHudBottleBadge(0)}</span>` : `<span class="hud-bottle-pill">?</span>`}
          </div>
          <div class="pips">${renderPips(p0.score, match.targetWins, 0)}</div>
        </div>

        <div class="round-pill ${match.isTieReplay ? 'tie' : ''}">
          <span class="r-main">${roundLabel}</span>
          <span class="r-sub">${roundSub}</span>
        </div>

        <div class="hud-player right">
          <div class="hud-name-row">
            <span class="hud-name p2-text">${escapeHtml(playerNames[1])}</span>
            ${showHudBadge1 ? `<span class="hud-bottle-pill" id="hud-b-1">${getHudBottleBadge(1)}</span>` : `<span class="hud-bottle-pill">?</span>`}
          </div>
          <div class="pips">${renderPips(p1.score, match.targetWins, 1)}</div>
        </div>
      </section>
    `;

    if (mode === 'online' && ctx.opponentConnected === false) {
      html += `
        <div class="card-muted row-between" style="padding:9px 12px; background: var(--danger-tint);">
          <span style="font-size:0.86rem; font-weight:900;">Opponent disconnected — waiting…</span>
          <span class="num">${escapeHtml(ctx.roomCode || '')}</span>
        </div>
      `;
    }

    // Pass & Play Privacy Curtain
    if (mode === 'pass_play' && match.phase === 'pouring' && !curtainOpen) {
      const turnName = playerNames[viewerIndex];
      const otherName = playerNames[viewerIndex === 0 ? 1 : 0];
      html += `
        <div class="curtain-card">
          ${renderCurtainBottleSvg(viewerIndex, match.players[viewerIndex].bottleRemaining)}
          <h2 style="font-size:1.75rem;">${escapeHtml(turnName)}'s TURN!</h2>
          <p class="muted" style="margin:0; max-width:270px; font-weight:800;">
            Hand the device to <strong>${escapeHtml(turnName)}</strong>. No peeking, ${escapeHtml(otherName)}!
          </p>
          <button id="btn-curtain-ready" class="btn ${viewerIndex === 0 ? 'btn-p1' : 'btn-p2'} full" type="button">
            READY TO POUR!
          </button>
          <button id="btn-quit-match" class="btn btn-ghost btn-sm" type="button">Exit Match</button>
        </div>
      `;
      this.rootEl.innerHTML = html;
      this.rootEl.querySelector('#btn-curtain-ready')?.addEventListener('click', () => {
        sound.playClick();
        this.callbacks.onOpenCurtain?.();
      });
      this.rootEl.querySelector('#btn-quit-match')?.addEventListener('click', () => {
        sound.playClick();
        this.callbacks.onExit?.();
      });
      return;
    }

    html += `<div class="arena-stage">`;

    if (match.phase === 'pouring') {
      const me = match.players[viewerIndex];
      const myName = playerNames[viewerIndex];
      const pTagClass = viewerIndex === 0 ? 'p1' : 'p2';
      const cupFull = me.cupPoured >= CUP_CAPACITY;
      const bottleEmpty = me.bottleRemaining <= 0;
      const pourDisabled = me.locked || cupFull || bottleEmpty;

      html += `
        <section class="solo-stage ${pTagClass}">
          <div class="solo-header">
            <span class="player-badge ${pTagClass}">${escapeHtml(myName)}</span>
            <span class="bottle-meter-pill" id="solo-bottle-meter">Bottle: ${me.bottleRemaining} / ${BOTTLE_CAPACITY} ml</span>
          </div>

          ${renderUnifiedPourScene(viewerIndex, me.bottleRemaining, me.cupPoured, me.locked)}

          <div class="cup-counter-bar">
            <span class="cup-counter-big" id="solo-cup-num">${me.cupPoured} ml</span>
            <span class="cup-counter-cap">/ ${CUP_CAPACITY} ml</span>
            <span class="cup-max-tag ${cupFull ? '' : 'hidden'}" id="cup-max-tag">FULL!</span>
          </div>
        </section>
      `;

      html += `<div class="controls-dock">`;
      if (me.locked) {
        const oppName = playerNames[viewerIndex === 0 ? 1 : 0];
        html += `
          <div style="text-align:center; padding:10px 4px;">
            <h2 style="font-size:1.35rem;">LOCKED IN: ${me.cupPoured} ml!</h2>
            <p class="muted" style="margin:4px 0 0; font-size:0.9rem;">
              Waiting for ${escapeHtml(oppName)} to lock in…
            </p>
          </div>
        `;
      } else {
        const holdTitle = cupFull
          ? 'CUP FULL! (200 ml MAX)'
          : bottleEmpty
            ? 'BOTTLE EMPTY! (0 ml)'
            : 'HOLD TO POUR';
        const btnTheme = viewerIndex === 0 ? '' : 'p2-theme';
        const lockBtnClass = viewerIndex === 0 ? 'btn-p1' : 'btn-p2';

        html += `
          <button id="btn-hold-pour" class="pour-hold-btn ${btnTheme}" type="button" ${pourDisabled ? 'disabled' : ''}>
            <span id="hold-title-text">${holdTitle}</span>
            <span class="pour-sub" id="hold-pour-sub">Hold to fill · No take-backs!</span>
          </button>
          <div class="lock-row">
            <button id="btn-lock-pour" class="btn ${lockBtnClass} full" type="button">
              LOCK IN (<span id="lock-amount-label">${me.cupPoured} ml</span>)
            </button>
            <button id="btn-quit-match" class="btn btn-ghost btn-sm" type="button">Exit</button>
          </div>
        `;
      }
      html += `</div>`;
    } else {
      // REVEAL OR MATCH OVER SHOWDOWN
      const r = match.lastResult;
      const isMatchOver = match.phase === 'match_over';
      let bannerClass = 'tie';
      let title = '';
      let sub = '';
      let confettiWinner = null;

      if (isMatchOver && r) {
        const mw = r.matchWinnerIndex;
        bannerClass = mw === 'draw' ? 'tie' : mw === 0 ? 'p1' : 'p2';
        confettiWinner = mw === 'draw' ? 'tie' : mw;
        title = mw === 'draw' ? 'MATCH DRAW!' : `${escapeHtml(playerNames[mw])} WINS THE MATCH!`;
        sub =
          r.reason === 'out_of_liquid'
            ? `Both bottles empty! Final score ${p0.score}–${p1.score}`
            : `First to ${match.targetWins} wins (${p0.score}–${p1.score})`;
      } else if (r) {
        if (r.winnerIndex === null) {
          bannerClass = 'tie';
          title = `EXACT TIE! (${r.p0Pour} ml)`;
          sub = `Replay Round ${match.roundNumber} — liquid stays spent!`;
        } else {
          bannerClass = r.winnerIndex === 0 ? 'p1' : 'p2';
          confettiWinner = r.winnerIndex;
          title = `${escapeHtml(playerNames[r.winnerIndex])} WINS ROUND!`;
          sub = `${r.p0Pour} ml vs ${r.p1Pour} ml`;
        }
      }

      const p0Mood = r?.winnerIndex === 0 ? 'happy' : r?.winnerIndex === 1 ? 'shocked' : 'idle';
      const p1Mood = r?.winnerIndex === 1 ? 'happy' : r?.winnerIndex === 0 ? 'shocked' : 'idle';

      // Strictly hide remaining bottle on reveal when hideBottles is enabled!
      const formatShowdownLeft = (idx) => {
        if (hideOtherBottles) {
          if (mode === 'pass_play') return 'Bottle: Hidden';
          if (idx !== viewerIndex) return 'Bottle: Hidden';
        }
        return `Left: ${match.players[idx].bottleRemaining} ml`;
      };

      html += `
        <section class="showdown-card">
          ${confettiWinner !== null ? renderConfetti(confettiWinner) : ''}
          <div class="reveal-banner ${bannerClass}">
            <div class="reveal-title">${title}</div>
            <div class="reveal-sub">${sub}</div>
          </div>

          <div class="showdown-grid">
            <div class="showdown-side ${r?.winnerIndex === 0 ? 'winner p1' : ''}">
              <span class="hud-name p1-text">${escapeHtml(playerNames[0])}</span>
              ${renderShowdownCupSvg(0, p0.cupPoured, p0Mood)}
              <span class="showdown-pour-num p1-text">${p0.cupPoured} ml</span>
              <span class="showdown-left-num">${formatShowdownLeft(0)}</span>
            </div>

            <div class="vs-badge">VS</div>

            <div class="showdown-side ${r?.winnerIndex === 1 ? 'winner p2' : ''}">
              <span class="hud-name p2-text">${escapeHtml(playerNames[1])}</span>
              ${renderShowdownCupSvg(1, p1.cupPoured, p1Mood)}
              <span class="showdown-pour-num p2-text">${p1.cupPoured} ml</span>
              <span class="showdown-left-num">${formatShowdownLeft(1)}</span>
            </div>
          </div>
      `;

      if (match.history.length > 0) {
        html += `<div class="history-strip">`;
        match.history.forEach((h, i) => {
          const cls = h.winnerIndex === null ? 'tie' : h.winnerIndex === 0 ? 'p1' : 'p2';
          html += `<span class="hist-chip ${cls}">#${i + 1}: ${h.p0Pour}–${h.p1Pour}</span>`;
        });
        html += `</div>`;
      }
      html += `</section>`;

      html += `<div class="controls-dock">`;
      if (match.phase === 'reveal') {
        if (mode === 'pass_play') {
          html += `
            <div class="row">
              <button id="btn-next-round" class="btn btn-green full" type="button">
                ${r?.winnerIndex === null ? 'REPLAY ROUND!' : 'NEXT ROUND!'}
              </button>
              <button id="btn-quit-match" class="btn btn-ghost btn-sm" type="button">Exit</button>
            </div>
          `;
        } else {
          const myReady = ctx.nextReady?.[viewerIndex];
          const oppReady = ctx.nextReady?.[viewerIndex === 0 ? 1 : 0];
          const label = myReady
            ? `WAITING FOR ${escapeHtml(playerNames[viewerIndex === 0 ? 1 : 0].toUpperCase())}…`
            : r?.winnerIndex === null
              ? `REPLAY ROUND (${oppReady ? '1/2' : '0/2'})`
              : `NEXT ROUND (${oppReady ? '1/2' : '0/2'})`;
          html += `
            <div class="row">
              <button id="btn-next-round" class="btn btn-green full" type="button" ${myReady ? 'disabled' : ''}>
                ${label}
              </button>
              <button id="btn-quit-match" class="btn btn-ghost btn-sm" type="button">Leave</button>
            </div>
          `;
        }
      } else {
        if (mode === 'pass_play') {
          html += `
            <div class="row">
              <button id="btn-rematch" class="btn btn-green full" type="button">PLAY AGAIN!</button>
              <button id="btn-quit-match" class="btn btn-ghost" type="button">Menu</button>
            </div>
          `;
        } else {
          const myReady = ctx.rematchReady?.[viewerIndex];
          const oppReady = ctx.rematchReady?.[viewerIndex === 0 ? 1 : 0];
          html += `
            <div class="row">
              <button id="btn-rematch" class="btn btn-green full" type="button" ${myReady ? 'disabled' : ''}>
                ${myReady ? 'WAITING…' : `PLAY AGAIN! (${oppReady ? '1/2' : '0/2'})`}
              </button>
              ${
                viewerIndex === 0
                  ? `<button id="btn-change-rules" class="btn btn-gold btn-sm" type="button">Rules</button>`
                  : ''
              }
              <button id="btn-quit-match" class="btn btn-ghost btn-sm" type="button">Leave</button>
            </div>
          `;
        }
      }
      html += `</div>`;
    }

    html += `</div>`;

    this.rootEl.innerHTML = html;
    this.bindControls(viewerIndex);
  }

  bindControls(playerIndex) {
    const holdBtn = this.rootEl.querySelector('#btn-hold-pour');
    const lockBtn = this.rootEl.querySelector('#btn-lock-pour');
    const nextBtn = this.rootEl.querySelector('#btn-next-round');
    const rematchBtn = this.rootEl.querySelector('#btn-rematch');
    const rulesBtn = this.rootEl.querySelector('#btn-change-rules');
    const quitBtn = this.rootEl.querySelector('#btn-quit-match');

    if (holdBtn) {
      const start = (e) => {
        e.preventDefault();
        if (holdBtn.disabled) return;
        try {
          holdBtn.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        this.startPouring(playerIndex);
      };
      const end = (e) => {
        if (!this.pouringActive) return;
        e.preventDefault();
        this.stopPouring(true);
      };

      holdBtn.addEventListener('pointerdown', start);
      holdBtn.addEventListener('pointerup', end);
      holdBtn.addEventListener('pointercancel', end);
      holdBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    lockBtn?.addEventListener('click', () => {
      this.stopPouring(false);
      sound.playLock();
      this.callbacks.onLock?.();
    });

    nextBtn?.addEventListener('click', () => {
      sound.playClick();
      this.callbacks.onNextRound?.();
    });

    rematchBtn?.addEventListener('click', () => {
      sound.playClick();
      this.callbacks.onRematch?.();
    });

    rulesBtn?.addEventListener('click', () => {
      sound.playClick();
      this.callbacks.onBackToLobby?.();
    });

    quitBtn?.addEventListener('click', () => {
      sound.playClick();
      this.callbacks.onExit?.();
    });
  }

  spawnSvgSplash(playerIndex, liqY) {
    const group = this.rootEl.querySelector('#svg-splash-group');
    if (!group) return;
    const ns = 'http://www.w3.org/2000/svg';
    const dot = document.createElementNS(ns, 'circle');
    const spawnY = Math.max(88, liqY);
    dot.setAttribute('cx', String(198 + (Math.random() - 0.5) * 14));
    dot.setAttribute('cy', String(spawnY));
    dot.setAttribute('r', '4');
    dot.setAttribute('fill', playerIndex === 0 ? '#EF3340' : '#1A73E8');
    dot.setAttribute('stroke', '#161A22');
    dot.setAttribute('stroke-width', '2');
    dot.setAttribute('class', 'svg-splash-dot');
    dot.style.setProperty('--dx', `${(Math.random() - 0.5) * 34}px`);
    dot.style.setProperty('--dy', `${-12 - Math.random() * 18}px`);
    group.appendChild(dot);
    setTimeout(() => dot.remove(), 430);
  }

  startPouring(playerIndex) {
    if (this.pouringActive || !this.activeCtx) return;
    const player = this.activeCtx.match.players[playerIndex];
    if (!player || player.locked || player.bottleRemaining <= 0 || player.cupPoured >= CUP_CAPACITY) {
      return;
    }

    this.pouringActive = true;
    this.fractionBuffer = 0;
    this.splashAccum = 0;
    this.lastFrameTs = performance.now();

    this.rootEl.querySelector('#btn-hold-pour')?.classList.add('pouring');
    this.rootEl.querySelector('#solo-bottle-group')?.classList.add('tilted');
    this.rootEl.querySelector('#solo-stream-rect')?.classList.add('flowing');
    this.rootEl.querySelector('#bottle-face-idle')?.classList.add('hidden');
    this.rootEl.querySelector('#bottle-face-pouring')?.classList.remove('hidden');

    sound.startPour(player.cupPoured / CUP_CAPACITY);

    const step = (now) => {
      if (!this.pouringActive) return;
      const dt = Math.min(0.1, (now - this.lastFrameTs) / 1000);
      this.lastFrameTs = now;

      this.fractionBuffer += dt * POUR_RATE_PER_SEC;
      this.splashAccum += dt;

      const whole = Math.floor(this.fractionBuffer);
      if (whole >= 1) {
        this.fractionBuffer -= whole;
        const updated = this.callbacks.onLocalPourDelta?.(whole);
        if (updated) {
          const cLiqY = this.updateLivePourVisuals(playerIndex, updated.cupPoured, updated.bottleRemaining);
          if (this.splashAccum >= 0.13) {
            this.splashAccum = 0;
            this.spawnSvgSplash(playerIndex, cLiqY);
          }
          sound.updatePour(updated.cupPoured / CUP_CAPACITY);
          if (navigator.vibrate) {
            navigator.vibrate(5);
          }
          if (updated.bottleRemaining <= 0 || updated.cupPoured >= CUP_CAPACITY) {
            this.stopPouring(true);
            return;
          }
        }
      }

      this.rafId = requestAnimationFrame(step);
    };

    this.rafId = requestAnimationFrame(step);
  }

  stopPouring(notifySync) {
    if (!this.pouringActive) return;
    this.pouringActive = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    sound.stopPour();

    this.rootEl.querySelector('#btn-hold-pour')?.classList.remove('pouring');
    this.rootEl.querySelector('#solo-bottle-group')?.classList.remove('tilted');
    this.rootEl.querySelector('#solo-stream-rect')?.classList.remove('flowing');
    this.rootEl.querySelector('#bottle-face-pouring')?.classList.add('hidden');
    this.rootEl.querySelector('#bottle-face-idle')?.classList.remove('hidden');

    if (notifySync) {
      this.callbacks.onPourRelease?.();
    }
  }

  updateLivePourVisuals(playerIndex, cupPoured, bottleRemaining) {
    const bRatio = Math.max(0, Math.min(1, bottleRemaining / BOTTLE_CAPACITY));
    const bH = Math.round(bRatio * 118 * 10) / 10;
    const bY = 180 - bH;
    const bFill = this.rootEl.querySelector('#solo-bottle-fill');
    const bFoam = this.rootEl.querySelector('#solo-bottle-foam');
    if (bFill) {
      bFill.setAttribute('y', String(bY));
      bFill.setAttribute('height', String(bH));
    }
    if (bFoam) {
      bFoam.setAttribute('y', String(bY));
      bFoam.setAttribute('height', String(bH > 4 ? 6 : 0));
    }

    const cRatio = Math.max(0, Math.min(1, cupPoured / CUP_CAPACITY));
    const cH = Math.round(cRatio * 98 * 10) / 10;
    const cY = 184 - cH;
    const cFill = this.rootEl.querySelector('#solo-cup-fill');
    const cFoam = this.rootEl.querySelector('#solo-cup-foam');
    const streamRect = this.rootEl.querySelector('#solo-stream-rect');
    if (cFill) {
      cFill.setAttribute('y', String(cY));
      cFill.setAttribute('height', String(cH));
    }
    if (cFoam) {
      cFoam.setAttribute('y', String(cY));
      cFoam.setAttribute('height', String(cH > 4 ? 6 : 0));
    }
    if (streamRect) {
      const streamEnd = Math.max(88, cY + 6);
      streamRect.setAttribute('height', String(Math.max(10, streamEnd - 48)));
    }

    const meter = this.rootEl.querySelector('#solo-bottle-meter');
    const hudBottle = this.rootEl.querySelector(`#hud-b-${playerIndex}`);
    const cupNum = this.rootEl.querySelector('#solo-cup-num');
    const lockLabel = this.rootEl.querySelector('#lock-amount-label');
    const maxTag = this.rootEl.querySelector('#cup-max-tag');
    const holdBtn = this.rootEl.querySelector('#btn-hold-pour');
    const holdTitle = this.rootEl.querySelector('#hold-title-text');
    const cupGroup = this.rootEl.querySelector('#solo-cup-group');
    const cupFront = this.rootEl.querySelector('#solo-cup-front');

    if (meter) meter.textContent = `Bottle: ${bottleRemaining} / ${BOTTLE_CAPACITY} ml`;
    if (hudBottle) hudBottle.textContent = `${bottleRemaining}ml`;
    if (cupNum) cupNum.textContent = `${cupPoured} ml`;
    if (lockLabel) lockLabel.textContent = `${cupPoured} ml`;

    if (cupPoured >= CUP_CAPACITY) {
      maxTag?.classList.remove('hidden');
      cupGroup?.classList.add('full-bounce');
      cupFront?.classList.add('full-bounce');
      if (holdBtn) holdBtn.disabled = true;
      if (holdTitle) holdTitle.textContent = `CUP FULL! (${CUP_CAPACITY} ml MAX)`;
    } else if (bottleRemaining <= 0) {
      if (holdBtn) holdBtn.disabled = true;
      if (holdTitle) holdTitle.textContent = 'BOTTLE EMPTY! (0 ml)';
    }

    return cY;
  }
}
