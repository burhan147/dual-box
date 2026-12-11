export const BOTTLE_CAPACITY = 500;
export const CUP_CAPACITY = 200;
export const TARGET_WINS_OPTIONS = [3, 5];

/**
 * Create a fresh Pour Duel match state.
 * @param {{ targetWins?: number, hideBottles?: boolean }} [options]
 */
export function createMatchState(options = {}) {
  const targetWins = Number(options.targetWins) === 5 ? 5 : 3;
  const hideBottles = Boolean(options.hideBottles);

  return {
    gameId: 'pour-duel',
    targetWins,
    hideBottles,
    roundNumber: 1,
    isTieReplay: false,
    phase: 'pouring', // 'pouring' | 'reveal' | 'match_over'
    players: [
      createPlayerState(),
      createPlayerState(),
    ],
    lastResult: null,
    history: [],
  };
}

function createPlayerState() {
  return {
    bottleRemaining: BOTTLE_CAPACITY,
    roundStartBottle: BOTTLE_CAPACITY,
    cupPoured: 0,
    locked: false,
    score: 0,
  };
}

/**
 * Pour additional liquid from a player's bottle into their cup.
 * Strictly monotonic: liquid cannot be removed or returned to the bottle.
 * Capped by both remaining bottle liquid and CUP_CAPACITY (200 ml).
 * @param {ReturnType<typeof createMatchState>} state
 * @param {0 | 1} playerIndex
 * @param {number} delta
 */
export function applyPour(state, playerIndex, delta) {
  if (state.phase !== 'pouring') return { ok: false, error: 'Not in pouring phase' };
  const player = state.players[playerIndex];
  if (!player) return { ok: false, error: 'Invalid player' };
  if (player.locked) return { ok: false, error: 'Already locked in' };

  const cleanDelta = Math.floor(Number(delta) || 0);
  if (cleanDelta <= 0) return { ok: true, added: 0 };

  const cupRoom = Math.max(0, CUP_CAPACITY - player.cupPoured);
  const maxAddable = Math.min(player.bottleRemaining, cupRoom);
  const added = Math.min(cleanDelta, maxAddable);
  if (added <= 0) return { ok: true, added: 0 };

  player.cupPoured += added;
  player.bottleRemaining -= added;
  return { ok: true, added };
}

/**
 * Set a player's cup amount (only allowed to increase, never decrease).
 */
export function setCupTotal(state, playerIndex, targetCupTotal) {
  if (state.phase !== 'pouring') return { ok: false, error: 'Not in pouring phase' };
  const player = state.players[playerIndex];
  if (!player) return { ok: false, error: 'Invalid player' };
  if (player.locked) return { ok: false, error: 'Already locked in' };

  const desired = Math.min(CUP_CAPACITY, Math.floor(Number(targetCupTotal) || 0));
  const delta = desired - player.cupPoured;
  if (delta <= 0) {
    return { ok: true, added: 0 };
  }
  return applyPour(state, playerIndex, delta);
}

/**
 * Lock in a player's current pour for the round.
 * Resolves the round automatically when both players have locked in.
 */
export function lockPour(state, playerIndex, finalCupTotal) {
  if (state.phase !== 'pouring') return { ok: false, error: 'Not in pouring phase' };
  const player = state.players[playerIndex];
  if (!player) return { ok: false, error: 'Invalid player' };
  if (player.locked) return { ok: false, error: 'Already locked in' };

  if (finalCupTotal !== undefined && finalCupTotal !== null) {
    setCupTotal(state, playerIndex, finalCupTotal);
  }

  player.locked = true;

  if (state.players[0].locked && state.players[1].locked) {
    resolveRound(state);
  }

  return { ok: true };
}

function resolveRound(state) {
  const p0 = state.players[0];
  const p1 = state.players[1];

  let winnerIndex = null;
  if (p0.cupPoured > p1.cupPoured) {
    winnerIndex = 0;
    p0.score += 1;
  } else if (p1.cupPoured > p0.cupPoured) {
    winnerIndex = 1;
    p1.score += 1;
  }

  let matchWinnerIndex = null;
  let reason = winnerIndex === null ? 'tie' : 'higher_pour';

  if (p0.score >= state.targetWins) {
    matchWinnerIndex = 0;
  } else if (p1.score >= state.targetWins) {
    matchWinnerIndex = 1;
  } else if (p0.bottleRemaining === 0 && p1.bottleRemaining === 0) {
    reason = 'out_of_liquid';
    if (p0.score > p1.score) matchWinnerIndex = 0;
    else if (p1.score > p0.score) matchWinnerIndex = 1;
    else matchWinnerIndex = 'draw';
  }

  const result = {
    roundNumber: state.roundNumber,
    isTieReplay: state.isTieReplay,
    p0Pour: p0.cupPoured,
    p1Pour: p1.cupPoured,
    winnerIndex,
    reason,
    matchWinnerIndex,
  };

  state.lastResult = result;
  state.history.push(result);
  state.phase = matchWinnerIndex !== null ? 'match_over' : 'reveal';
}

/**
 * Advance from 'reveal' phase to the next 'pouring' phase.
 * On a tie, roundNumber stays the same (replay the round!).
 */
export function advanceToNextRound(state) {
  if (state.phase !== 'reveal') return { ok: false, error: 'Not in reveal phase' };

  const wasTie = state.lastResult?.winnerIndex === null;
  if (!wasTie) {
    state.roundNumber += 1;
  }
  state.isTieReplay = wasTie;

  for (const player of state.players) {
    player.cupPoured = 0;
    player.locked = false;
    player.roundStartBottle = player.bottleRemaining;
  }

  state.phase = 'pouring';
  return { ok: true };
}

/**
 * Sanitize state for a specific online player so secret pours and hidden bottles
 * are never leaked before the reveal phase.
 * @param {ReturnType<typeof createMatchState>} state
 * @param {0 | 1} viewerIndex
 */
export function getPublicStateForPlayer(state, viewerIndex) {
  const isRevealed = state.phase === 'reveal' || state.phase === 'match_over';

  return {
    gameId: state.gameId,
    targetWins: state.targetWins,
    hideBottles: state.hideBottles,
    roundNumber: state.roundNumber,
    isTieReplay: state.isTieReplay,
    phase: state.phase,
    lastResult: state.lastResult,
    history: state.history,
    players: state.players.map((p, idx) => {
      const isSelf = idx === viewerIndex;
      if (isSelf) {
        return {
          bottleRemaining: p.bottleRemaining,
          roundStartBottle: p.roundStartBottle,
          cupPoured: p.cupPoured,
          locked: p.locked,
          score: p.score,
        };
      }
      const hideThisBottle = state.hideBottles && state.phase !== 'match_over';
      return {
        bottleRemaining: hideThisBottle
          ? null
          : isRevealed
            ? p.bottleRemaining
            : p.roundStartBottle,
        roundStartBottle: hideThisBottle ? null : p.roundStartBottle,
        cupPoured: isRevealed ? p.cupPoured : null,
        locked: p.locked,
        score: p.score,
      };
    }),
  };
}
