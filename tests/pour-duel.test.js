import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';
import {
  BOTTLE_CAPACITY,
  CUP_CAPACITY,
  createMatchState,
  applyPour,
  setCupTotal,
  lockPour,
  advanceToNextRound,
  getPublicStateForPlayer,
} from '../public/js/shared/pour-duel-rules.js';

test('pouring is strictly monotonic, capped at 200ml cup and 500ml bottle', () => {
  const state = createMatchState({ targetWins: 3, hideBottles: false });
  assert.equal(BOTTLE_CAPACITY, 500);
  assert.equal(CUP_CAPACITY, 200);

  applyPour(state, 0, 80);
  assert.equal(state.players[0].cupPoured, 80);
  assert.equal(state.players[0].bottleRemaining, 420);

  // Attempting to reduce cup total must be ignored
  setCupTotal(state, 0, 30);
  assert.equal(state.players[0].cupPoured, 80);
  assert.equal(state.players[0].bottleRemaining, 420);

  // Attempting to pour past cup capacity caps at 200ml
  applyPour(state, 0, 500);
  assert.equal(state.players[0].cupPoured, CUP_CAPACITY);
  assert.equal(state.players[0].bottleRemaining, 300);
});

test('tie replays the round and keeps poured liquid spent', () => {
  const state = createMatchState({ targetWins: 3, hideBottles: true });
  applyPour(state, 0, 125);
  applyPour(state, 1, 125);
  lockPour(state, 0);
  lockPour(state, 1);

  assert.equal(state.phase, 'reveal');
  assert.equal(state.lastResult.winnerIndex, null);
  assert.equal(state.players[0].score, 0);
  assert.equal(state.players[1].score, 0);
  assert.equal(state.players[0].bottleRemaining, 375);
  assert.equal(state.players[1].bottleRemaining, 375);

  advanceToNextRound(state);
  assert.equal(state.phase, 'pouring');
  assert.equal(state.roundNumber, 1);
  assert.equal(state.isTieReplay, true);
  assert.equal(state.players[0].cupPoured, 0);
  assert.equal(state.players[1].cupPoured, 0);
});

test('getPublicStateForPlayer hides secret pours and hidden bottles before reveal', () => {
  const state = createMatchState({ targetWins: 5, hideBottles: false });
  applyPour(state, 0, 140);
  applyPour(state, 1, 65);

  const viewForP1 = getPublicStateForPlayer(state, 1);
  assert.equal(viewForP1.players[0].cupPoured, null);
  assert.equal(viewForP1.players[0].bottleRemaining, 500);
  assert.equal(viewForP1.players[1].cupPoured, 65);
  assert.equal(viewForP1.players[1].bottleRemaining, 435);

  const hiddenState = createMatchState({ targetWins: 3, hideBottles: true });
  applyPour(hiddenState, 0, 90);
  applyPour(hiddenState, 1, 50);
  lockPour(hiddenState, 0);
  lockPour(hiddenState, 1);

  const hiddenView = getPublicStateForPlayer(hiddenState, 1);
  assert.equal(hiddenView.phase, 'reveal');
  assert.equal(hiddenView.players[0].cupPoured, 90);
  assert.equal(hiddenView.players[0].bottleRemaining, null);
  assert.equal(hiddenView.players[0].roundStartBottle, null);
});

test('first to 3 wins and out-of-liquid draw handling with 500ml/200ml', () => {
  const state = createMatchState({ targetWins: 3, hideBottles: false });
  for (let i = 0; i < 3; i++) {
    applyPour(state, 0, 100);
    applyPour(state, 1, 50);
    lockPour(state, 0);
    lockPour(state, 1);
    if (i < 2) advanceToNextRound(state);
  }
  assert.equal(state.phase, 'match_over');
  assert.equal(state.lastResult.matchWinnerIndex, 0);

  // Drain both 500ml bottles over 3 rounds (200 + 200 + 100 = 500) with tied 1-1-tie => draw
  const emptyTie = createMatchState({ targetWins: 5, hideBottles: false });
  // R1: P0 wins (200 vs 150) -> P0: 300 left, P1: 350 left
  applyPour(emptyTie, 0, 200);
  applyPour(emptyTie, 1, 150);
  lockPour(emptyTie, 0);
  lockPour(emptyTie, 1);
  advanceToNextRound(emptyTie);

  // R2: P1 wins (150 vs 200) -> P0: 150 left, P1: 150 left
  applyPour(emptyTie, 0, 150);
  applyPour(emptyTie, 1, 200);
  lockPour(emptyTie, 0);
  lockPour(emptyTie, 1);
  advanceToNextRound(emptyTie);

  // R3: Tie (150 vs 150) -> both 0 left, score 1-1 => draw
  applyPour(emptyTie, 0, 150);
  applyPour(emptyTie, 1, 150);
  lockPour(emptyTie, 0);
  lockPour(emptyTie, 1);

  assert.equal(emptyTie.phase, 'match_over');
  assert.equal(emptyTie.lastResult.reason, 'out_of_liquid');
  assert.equal(emptyTie.lastResult.matchWinnerIndex, 'draw');
});

function nextMessage(ws, predicate) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for WS message')), 4000);
    const onMsg = (raw) => {
      const msg = JSON.parse(String(raw));
      if (!predicate || predicate(msg)) {
        clearTimeout(timer);
        ws.off('message', onMsg);
        resolve(msg);
      }
    };
    ws.on('message', onMsg);
  });
}

test('online WebSocket room flow: create, join, settings, pour, reveal', async () => {
  const port = 3457;
  const proc = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server failed to start')), 5000);
    proc.stdout.on('data', (chunk) => {
      if (String(chunk).includes('DUEL BOX server running')) {
        clearTimeout(timer);
        resolve();
      }
    });
    proc.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
    });
  });

  const ws1 = new WebSocket(`ws://127.0.0.1:${port}`);
  const ws2 = new WebSocket(`ws://127.0.0.1:${port}`);

  try {
    await Promise.all([
      new Promise((r) => ws1.once('open', r)),
      new Promise((r) => ws2.once('open', r)),
    ]);

    ws1.send(
      JSON.stringify({
        type: 'create_room',
        playerName: 'Alice',
        settings: { targetWins: 5, hideBottles: true },
      })
    );
    const joined1 = await nextMessage(ws1, (m) => m.type === 'joined');
    const code = joined1.roomCode;
    assert.equal(code.length, 4);

    ws2.send(
      JSON.stringify({
        type: 'join_room',
        roomCode: code,
        playerName: 'Bob',
      })
    );
    await nextMessage(ws2, (m) => m.type === 'room_state' && m.players[1]?.name === 'Bob');

    ws1.send(JSON.stringify({ type: 'start_game' }));
    const start1 = await nextMessage(ws1, (m) => m.status === 'playing');
    assert.equal(start1.match.targetWins, 5);
    assert.equal(start1.match.hideBottles, true);

    ws1.send(JSON.stringify({ type: 'pour_sync', cupPoured: 130 }));
    ws1.send(JSON.stringify({ type: 'lock_pour', cupPoured: 165 }));
    const lockedStateForP2 = await nextMessage(
      ws2,
      (m) => m.type === 'room_state' && m.match?.players[0]?.locked === true
    );
    assert.equal(lockedStateForP2.match.players[0].cupPoured, null);

    ws2.send(JSON.stringify({ type: 'lock_pour', cupPoured: 110 }));
    const reveal2 = await nextMessage(
      ws2,
      (m) => m.type === 'room_state' && m.match?.phase === 'reveal'
    );
    assert.equal(reveal2.match.lastResult.winnerIndex, 0);
    assert.equal(reveal2.match.players[0].cupPoured, 165);
    assert.equal(reveal2.match.players[1].cupPoured, 110);
  } finally {
    ws1.close();
    ws2.close();
    proc.kill();
  }
});
