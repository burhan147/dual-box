import {
  CUP_CAPACITY,
  createMatchState,
  applyPour,
  lockPour,
  advanceToNextRound,
} from './shared/pour-duel-rules.js';
import { RoomClient } from './net.js';
import { sound } from './sound.js';
import { PourDuelView } from './games/pour-duel.js';

const rootEl = document.getElementById('screen-root');
const toastEl = document.getElementById('toast');
const btnSound = document.getElementById('btn-sound');
const soundIcon = document.getElementById('sound-icon');
const btnRules = document.getElementById('btn-rules');
const modalRules = document.getElementById('modal-rules');
const btnCloseRules = document.getElementById('btn-close-rules');
const btnRulesOk = document.getElementById('btn-rules-ok');
const btnBrand = document.getElementById('btn-brand');

const ICONS = {
  soundOn: `<svg class="ui-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9.5 9.5 0 0 1 0 14"/></svg>`,
  soundOff: `<svg class="ui-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>`,
  phone: `<svg class="ui-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="6" y="2" width="12" height="20" rx="3" fill="#FFF"/><circle cx="12" cy="18" r="1" fill="currentColor"/></svg>`,
  globe: `<svg class="ui-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="9" fill="#FFF"/><ellipse cx="12" cy="12" rx="4" ry="9"/><line x1="3" y1="12" x2="21" y2="12"/></svg>`,
  trophy: `<svg class="ui-svg" style="width:15px;height:15px;" viewBox="0 0 24 24" fill="#FFC72C" stroke="currentColor" stroke-width="2.3"><path d="M6 4h12v5a6 6 0 0 1-12 0V4Z"/><path d="M12 15v4M8 21h8" stroke-linecap="round"/></svg>`,
  bottle: `<svg class="ui-svg" style="width:15px;height:15px;" viewBox="0 0 24 24" fill="#1A73E8" stroke="currentColor" stroke-width="2.3"><rect x="9" y="2" width="6" height="4" rx="1" fill="#FFC72C"/><rect x="7" y="8" width="10" height="13" rx="3"/></svg>`,
  dice: `<svg class="ui-svg" viewBox="0 0 24 24" fill="#FFF" stroke="currentColor" stroke-width="2.4"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.4" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>`,
  bolt: `<svg class="ui-svg" viewBox="0 0 24 24" fill="#FFC72C" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round"><polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/></svg>`,
};

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2600);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const appState = {
  screen: 'home', // 'home' | 'online_lobby' | 'playing_pass' | 'playing_online'
  modeTab: 'pass_play', // 'pass_play' | 'online'
  settings: {
    targetWins: 3,
    hideBottles: false,
  },
  passNames: [
    localStorage.getItem('duelbox_p1') || 'Red',
    localStorage.getItem('duelbox_p2') || 'Blue',
  ],
  onlineName: localStorage.getItem('duelbox_name') || '',
  joinCode: '',
  passMatch: null,
  passTurnIndex: 0,
  passCurtainOpen: false,
  roomState: null,
};

const pourView = new PourDuelView(rootEl, {
  onOpenCurtain() {
    appState.passCurtainOpen = true;
    render();
  },
  onLocalPourDelta(delta) {
    if (appState.screen === 'playing_pass' && appState.passMatch) {
      applyPour(appState.passMatch, appState.passTurnIndex, delta);
      const p = appState.passMatch.players[appState.passTurnIndex];
      return { cupPoured: p.cupPoured, bottleRemaining: p.bottleRemaining };
    }
    if (appState.screen === 'playing_online' && appState.roomState?.match) {
      const idx = appState.roomState.viewerIndex;
      const p = appState.roomState.match.players[idx];
      const cupRoom = Math.max(0, CUP_CAPACITY - p.cupPoured);
      const added = Math.min(delta, p.bottleRemaining, cupRoom);
      p.cupPoured += added;
      p.bottleRemaining -= added;
      return { cupPoured: p.cupPoured, bottleRemaining: p.bottleRemaining };
    }
    return null;
  },
  onPourRelease() {
    if (appState.screen === 'playing_online' && appState.roomState?.match) {
      const idx = appState.roomState.viewerIndex;
      const p = appState.roomState.match.players[idx];
      roomClient.send({ type: 'pour_sync', cupPoured: p.cupPoured });
    }
  },
  onLock() {
    if (appState.screen === 'playing_pass' && appState.passMatch) {
      lockPour(appState.passMatch, appState.passTurnIndex);
      if (appState.passMatch.phase === 'pouring') {
        appState.passTurnIndex = appState.passTurnIndex === 0 ? 1 : 0;
        appState.passCurtainOpen = false;
      }
      render();
      return;
    }
    if (appState.screen === 'playing_online' && appState.roomState?.match) {
      const idx = appState.roomState.viewerIndex;
      const p = appState.roomState.match.players[idx];
      roomClient.send({ type: 'lock_pour', cupPoured: p.cupPoured });
    }
  },
  onNextRound() {
    if (appState.screen === 'playing_pass' && appState.passMatch) {
      advanceToNextRound(appState.passMatch);
      appState.passTurnIndex = 0;
      appState.passCurtainOpen = false;
      render();
      return;
    }
    if (appState.screen === 'playing_online') {
      roomClient.send({ type: 'ready_next_round' });
    }
  },
  onRematch() {
    if (appState.screen === 'playing_pass') {
      appState.passMatch = createMatchState(appState.settings);
      appState.passTurnIndex = 0;
      appState.passCurtainOpen = false;
      render();
      return;
    }
    if (appState.screen === 'playing_online') {
      roomClient.send({ type: 'ready_rematch' });
    }
  },
  onBackToLobby() {
    if (appState.screen === 'playing_online') {
      roomClient.send({ type: 'back_to_lobby' });
    }
  },
  onExit() {
    if (appState.screen === 'playing_online') {
      roomClient.leaveRoom();
      appState.roomState = null;
    }
    appState.passMatch = null;
    appState.screen = 'home';
    history.replaceState(null, '', '/');
    render();
  },
});

const roomClient = new RoomClient(
  (roomState) => {
    appState.roomState = roomState;
    if (roomState.status === 'playing' && roomState.match) {
      appState.screen = 'playing_online';
    } else {
      appState.screen = 'online_lobby';
    }
    if (roomState.roomCode) {
      const targetUrl = `/?room=${roomState.roomCode}`;
      if (location.search !== `?room=${roomState.roomCode}`) {
        history.replaceState(null, '', targetUrl);
      }
    }
    render();
  },
  (errorMsg) => {
    showToast(errorMsg || 'Connection error');
  },
  (connStatus) => {
    if (connStatus === 'reconnecting' && (appState.screen === 'online_lobby' || appState.screen === 'playing_online')) {
      showToast('Reconnecting…');
    }
  }
);

function renderCompactRules(isEditable) {
  return `
    <div class="rules-pills-grid">
      <div class="rule-box">
        <span class="rule-box-title">${ICONS.trophy} WIN AT</span>
        <div class="pill-pair">
          <button class="pill-btn ${appState.settings.targetWins === 3 ? 'active' : ''}" data-target="3" type="button" ${isEditable ? '' : 'disabled'}>3 WINS</button>
          <button class="pill-btn ${appState.settings.targetWins === 5 ? 'active' : ''}" data-target="5" type="button" ${isEditable ? '' : 'disabled'}>5 WINS</button>
        </div>
      </div>
      <div class="rule-box">
        <span class="rule-box-title">${ICONS.bottle} BOTTLES</span>
        <div class="pill-pair">
          <button class="pill-btn ${!appState.settings.hideBottles ? 'active' : ''}" data-hide="0" type="button" ${isEditable ? '' : 'disabled'}>SHOW</button>
          <button class="pill-btn ${appState.settings.hideBottles ? 'active' : ''}" data-hide="1" type="button" ${isEditable ? '' : 'disabled'}>HIDE</button>
        </div>
      </div>
    </div>
  `;
}

function renderHome() {
  pourView.destroy();
  const isPass = appState.modeTab === 'pass_play';

  rootEl.innerHTML = `
    <section class="hero-banner">
      <div>
        <span class="hero-tag">500ml BOTTLE · 200ml CUP</span>
        <h1 class="hero-title">POUR DUEL!</h1>
        <p class="hero-sub">Out-pour your friend &amp; save your juice!</p>
      </div>
      <svg class="hero-mascots" viewBox="0 0 112 96" aria-hidden="true">
        <g transform="rotate(-8 32 52)">
          <rect x="21" y="8" width="18" height="9" rx="3" fill="#FFFFFF" stroke="#161A22" stroke-width="3"/>
          <rect x="13" y="17" width="34" height="62" rx="10" fill="#EF3340" stroke="#161A22" stroke-width="3.5"/>
          <circle cx="24" cy="40" r="3" fill="#161A22"/>
          <circle cx="36" cy="40" r="3" fill="#161A22"/>
          <path d="M25 48 Q30 53 35 48" fill="none" stroke="#161A22" stroke-width="2.5" stroke-linecap="round"/>
        </g>
        <g transform="rotate(8 80 52)">
          <rect x="71" y="8" width="18" height="9" rx="3" fill="#FFFFFF" stroke="#161A22" stroke-width="3"/>
          <rect x="63" y="17" width="34" height="62" rx="10" fill="#1A73E8" stroke="#161A22" stroke-width="3.5"/>
          <circle cx="74" cy="40" r="3" fill="#161A22"/>
          <circle cx="86" cy="40" r="3" fill="#161A22"/>
          <path d="M75 48 Q80 53 85 48" fill="none" stroke="#161A22" stroke-width="2.5" stroke-linecap="round"/>
        </g>
        <circle cx="56" cy="54" r="14" fill="#FFFFFF" stroke="#161A22" stroke-width="3.5"/>
        <text x="56" y="59" text-anchor="middle" font-family="Lilita One, sans-serif" font-size="13" fill="#161A22">VS</text>
      </svg>
    </section>

    <section class="card stack">
      <div class="mode-tiles" role="tablist">
        <button class="mode-tile pass ${isPass ? 'active' : ''}" data-tab="pass_play" type="button">
          <span>${ICONS.phone}</span>
          <span class="m-title">1 DEVICE</span>
        </button>
        <button class="mode-tile online ${!isPass ? 'active' : ''}" data-tab="online" type="button">
          <span>${ICONS.globe}</span>
          <span class="m-title">ONLINE CODE</span>
        </button>
      </div>

      ${
        isPass
          ? `
            <div class="name-grid">
              <div class="player-input-wrap p1">
                <span class="mini-label p1-text">PLAYER 1</span>
                <input id="inp-p1" class="clean-input" maxlength="14" value="${escapeHtml(appState.passNames[0])}" placeholder="Red" />
              </div>
              <div class="player-input-wrap p2">
                <span class="mini-label p2-text">PLAYER 2</span>
                <input id="inp-p2" class="clean-input" maxlength="14" value="${escapeHtml(appState.passNames[1])}" placeholder="Blue" />
              </div>
            </div>
            ${renderCompactRules(true)}
            <button id="btn-start-pass" class="btn btn-green full" type="button">PLAY!</button>
          `
          : `
            <div class="player-input-wrap" style="background: var(--surface-soft);">
              <span class="mini-label">YOUR NAME</span>
              <input id="inp-online-name" class="clean-input" maxlength="14" value="${escapeHtml(appState.onlineName)}" placeholder="Enter name" />
            </div>

            <div class="row">
              <input id="inp-room-code" class="clean-input code-input" maxlength="6" value="${escapeHtml(appState.joinCode)}" placeholder="CODE" />
              <button id="btn-join-room" class="btn btn-p2" type="button" style="flex-shrink:0;">JOIN</button>
            </div>

            ${renderCompactRules(true)}
            <button id="btn-create-room" class="btn btn-green full" type="button">CREATE ROOM</button>
          `
      }
    </section>

    <div class="shelf-title">MORE MINI-GAMES</div>
    <section class="arcade-grid">
      <div class="arcade-tile">
        <div class="t-badge b1">${ICONS.dice}</div>
        <div>
          <h3>Shut the Box</h3>
          <span>COMING SOON</span>
        </div>
      </div>
      <div class="arcade-tile">
        <div class="t-badge b2">${ICONS.bolt}</div>
        <div>
          <h3>Tap War</h3>
          <span>COMING SOON</span>
        </div>
      </div>
    </section>
  `;

  rootEl.querySelectorAll('.mode-tile').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playClick();
      appState.modeTab = btn.dataset.tab;
      render();
    });
  });

  rootEl.querySelectorAll('[data-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playClick();
      appState.settings.targetWins = Number(btn.dataset.target);
      render();
    });
  });

  rootEl.querySelectorAll('[data-hide]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playClick();
      appState.settings.hideBottles = btn.dataset.hide === '1';
      render();
    });
  });

  if (isPass) {
    const inp1 = rootEl.querySelector('#inp-p1');
    const inp2 = rootEl.querySelector('#inp-p2');
    inp1?.addEventListener('input', () => {
      appState.passNames[0] = inp1.value;
    });
    inp2?.addEventListener('input', () => {
      appState.passNames[1] = inp2.value;
    });

    rootEl.querySelector('#btn-start-pass')?.addEventListener('click', () => {
      sound.playClick();
      const n1 = (inp1?.value || '').trim() || 'Red';
      const n2 = (inp2?.value || '').trim() || 'Blue';
      appState.passNames = [n1, n2];
      localStorage.setItem('duelbox_p1', n1);
      localStorage.setItem('duelbox_p2', n2);
      appState.passMatch = createMatchState(appState.settings);
      appState.passTurnIndex = 0;
      appState.passCurtainOpen = false;
      appState.screen = 'playing_pass';
      render();
    });
  } else {
    const inpName = rootEl.querySelector('#inp-online-name');
    const inpCode = rootEl.querySelector('#inp-room-code');
    inpName?.addEventListener('input', () => {
      appState.onlineName = inpName.value;
    });
    inpCode?.addEventListener('input', () => {
      inpCode.value = inpCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      appState.joinCode = inpCode.value;
    });

    rootEl.querySelector('#btn-create-room')?.addEventListener('click', () => {
      sound.playClick();
      const name = (inpName?.value || '').trim() || 'Player 1';
      appState.onlineName = name;
      roomClient.createRoom(name, appState.settings);
    });

    rootEl.querySelector('#btn-join-room')?.addEventListener('click', () => {
      sound.playClick();
      const code = (inpCode?.value || '').trim().toUpperCase();
      if (code.length < 3) {
        showToast('Enter room code!');
        inpCode?.focus();
        return;
      }
      const name = (inpName?.value || '').trim() || 'Player 2';
      appState.onlineName = name;
      roomClient.joinRoom(code, name);
    });
  }
}

function renderOnlineLobby() {
  pourView.destroy();
  const rs = appState.roomState;
  if (!rs) {
    appState.screen = 'home';
    return render();
  }

  const isHost = rs.viewerIndex === 0;
  const p0 = rs.players[0];
  const p1 = rs.players[1];
  const bothReady = Boolean(p0 && p1 && p0.connected && p1.connected);
  appState.settings = { ...rs.settings };

  rootEl.innerHTML = `
    <section class="card stack">
      <div class="room-code-card">
        <span class="mini-label">ROOM CODE</span>
        <div class="room-code-huge">${escapeHtml(rs.roomCode)}</div>
        <div class="row" style="justify-content:center;">
          <button id="btn-share-link" class="btn btn-ink btn-sm" type="button">SHARE LINK</button>
          <button id="btn-copy-code" class="btn btn-sm" type="button">COPY CODE</button>
        </div>
      </div>

      <div class="seat-list">
        <div class="seat-card p1">
          <div class="seat-badge">PLAYER 1 · HOST</div>
          <div class="seat-name">
            <span class="status-dot ${p0?.connected ? 'online' : 'offline'}"></span>
            ${escapeHtml(p0?.name || 'Player 1')}
          </div>
        </div>
        <div class="seat-card ${p1 ? 'p2' : 'waiting'}">
          <div class="seat-badge">PLAYER 2</div>
          <div class="seat-name">
            ${
              p1
                ? `<span class="status-dot ${p1.connected ? 'online' : 'offline'}"></span>${escapeHtml(p1.name)}`
                : 'Waiting…'
            }
          </div>
        </div>
      </div>

      ${renderCompactRules(isHost)}

      ${
        isHost
          ? `<button id="btn-host-start" class="btn btn-green full" type="button" ${bothReady ? '' : 'disabled'}>
              ${bothReady ? 'START DUEL!' : 'WAITING FOR PLAYER 2…'}
            </button>`
          : `<div class="card-muted" style="text-align:center; font-family:var(--font-display); font-size:1.05rem;">
              WAITING FOR ${escapeHtml((p0?.name || 'HOST').toUpperCase())} TO START…
            </div>`
      }

      <button id="btn-leave-lobby" class="btn btn-ghost btn-sm" type="button">Leave Room</button>
    </section>
  `;

  rootEl.querySelector('#btn-copy-code')?.addEventListener('click', async () => {
    sound.playClick();
    try {
      await navigator.clipboard.writeText(rs.roomCode);
      showToast(`Copied ${rs.roomCode}!`);
    } catch {
      showToast(`Code: ${rs.roomCode}`);
    }
  });

  rootEl.querySelector('#btn-share-link')?.addEventListener('click', async () => {
    sound.playClick();
    const url = `${location.origin}/?room=${rs.roomCode}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join my Pour Duel!',
          text: `Play Pour Duel with me! Code: ${rs.roomCode}`,
          url,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('Invite link copied!');
    } catch {
      showToast(url);
    }
  });

  if (isHost) {
    rootEl.querySelectorAll('[data-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playClick();
        roomClient.send({
          type: 'update_settings',
          settings: {
            ...rs.settings,
            targetWins: Number(btn.dataset.target),
          },
        });
      });
    });

    rootEl.querySelectorAll('[data-hide]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playClick();
        roomClient.send({
          type: 'update_settings',
          settings: {
            ...rs.settings,
            hideBottles: btn.dataset.hide === '1',
          },
        });
      });
    });

    rootEl.querySelector('#btn-host-start')?.addEventListener('click', () => {
      sound.playClick();
      roomClient.send({ type: 'start_game' });
    });
  }

  rootEl.querySelector('#btn-leave-lobby')?.addEventListener('click', () => {
    sound.playClick();
    roomClient.leaveRoom();
    appState.roomState = null;
    appState.screen = 'home';
    history.replaceState(null, '', '/');
    render();
  });
}

function render() {
  soundIcon.innerHTML = sound.muted ? ICONS.soundOff : ICONS.soundOn;

  if (appState.screen === 'home') {
    renderHome();
  } else if (appState.screen === 'online_lobby') {
    renderOnlineLobby();
  } else if (appState.screen === 'playing_pass') {
    pourView.render({
      mode: 'pass_play',
      match: appState.passMatch,
      playerNames: appState.passNames,
      viewerIndex: appState.passTurnIndex,
      curtainOpen: appState.passCurtainOpen,
    });
  } else if (appState.screen === 'playing_online') {
    const rs = appState.roomState;
    if (!rs || !rs.match) {
      appState.screen = 'home';
      return render();
    }
    pourView.render({
      mode: 'online',
      match: rs.match,
      playerNames: [rs.players[0]?.name || 'Red', rs.players[1]?.name || 'Blue'],
      viewerIndex: rs.viewerIndex,
      nextReady: rs.nextReady,
      rematchReady: rs.rematchReady,
      opponentConnected: rs.players[rs.viewerIndex === 0 ? 1 : 0]?.connected ?? false,
      roomCode: rs.roomCode,
    });
  }
}

btnSound.addEventListener('click', () => {
  sound.toggleMute();
  if (!sound.muted) sound.playClick();
  soundIcon.innerHTML = sound.muted ? ICONS.soundOff : ICONS.soundOn;
});

btnRules.addEventListener('click', () => {
  sound.playClick();
  modalRules.classList.remove('hidden');
});

[btnCloseRules, btnRulesOk].forEach((el) => {
  el.addEventListener('click', () => {
    sound.playClick();
    modalRules.classList.add('hidden');
  });
});

modalRules.addEventListener('click', (e) => {
  if (e.target === modalRules) modalRules.classList.add('hidden');
});

btnBrand.addEventListener('click', () => {
  sound.playClick();
  if (appState.screen === 'home') return;
  if (appState.screen === 'online_lobby' || appState.screen === 'playing_online') {
    roomClient.leaveRoom();
    appState.roomState = null;
  }
  appState.passMatch = null;
  appState.screen = 'home';
  history.replaceState(null, '', '/');
  render();
});

(function boot() {
  const params = new URLSearchParams(location.search);
  const urlRoom = params.get('room');
  if (urlRoom) {
    const clean = urlRoom.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (clean) {
      appState.modeTab = 'online';
      appState.joinCode = clean;
      if (roomClient.roomCode === clean && roomClient.playerToken) {
        roomClient.connect();
      }
    }
  } else if (roomClient.roomCode && roomClient.playerToken) {
    roomClient.connect();
  }
  render();
})();
