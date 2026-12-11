import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  createMatchState,
  setCupTotal,
  lockPour,
  advanceToNextRound,
  getPublicStateForPlayer,
} from './public/js/shared/pour-duel-rules.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

/** @type {Map<string, any>} */
const rooms = new Map();

function generateRoomCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function generateToken() {
  return crypto.randomBytes(16).toString('hex');
}

function sanitizeName(raw, fallback) {
  const cleaned = String(raw || '').trim().slice(0, 16);
  return cleaned || fallback;
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function buildRoomPayload(room, viewerIndex) {
  return {
    type: 'room_state',
    roomCode: room.code,
    gameId: room.gameId,
    status: room.status, // 'lobby' | 'playing'
    viewerIndex,
    settings: room.settings,
    nextReady: room.nextReady,
    rematchReady: room.rematchReady,
    players: room.players.map((p) =>
      p
        ? {
            name: p.name,
            connected: p.connected,
          }
        : null
    ),
    match: room.match ? getPublicStateForPlayer(room.match, viewerIndex) : null,
  };
}

function broadcastRoom(room) {
  room.lastActivity = Date.now();
  room.players.forEach((player, idx) => {
    if (player && player.ws) {
      sendJson(player.ws, buildRoomPayload(room, idx));
    }
  });
}

function detachSocket(ws) {
  if (!ws.roomCode || ws.playerIndex === undefined) return;
  const room = rooms.get(ws.roomCode);
  if (!room) return;
  const slot = room.players[ws.playerIndex];
  if (slot && slot.ws === ws) {
    slot.ws = null;
    slot.connected = false;
    broadcastRoom(room);
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return sendJson(ws, { type: 'error', message: 'Invalid message format.' });
    }

    const type = msg?.type;

    if (type === 'create_room') {
      detachSocket(ws);
      const code = generateRoomCode();
      const token = generateToken();
      const settings = {
        targetWins: Number(msg.settings?.targetWins) === 5 ? 5 : 3,
        hideBottles: Boolean(msg.settings?.hideBottles),
      };
      const room = {
        code,
        gameId: 'pour-duel',
        status: 'lobby',
        settings,
        players: [
          {
            name: sanitizeName(msg.playerName, 'Player 1'),
            token,
            connected: true,
            ws,
          },
          null,
        ],
        match: null,
        nextReady: [false, false],
        rematchReady: [false, false],
        lastActivity: Date.now(),
      };
      rooms.set(code, room);
      ws.roomCode = code;
      ws.playerIndex = 0;

      sendJson(ws, {
        type: 'joined',
        roomCode: code,
        playerIndex: 0,
        playerToken: token,
      });
      broadcastRoom(room);
      return;
    }

    if (type === 'join_room') {
      const code = String(msg.roomCode || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        return sendJson(ws, { type: 'error', message: `Room "${code}" not found.` });
      }

      // Check if reconnecting with token
      if (msg.playerToken) {
        const existingIdx = room.players.findIndex((p) => p && p.token === msg.playerToken);
        if (existingIdx !== -1) {
          detachSocket(ws);
          room.players[existingIdx].ws = ws;
          room.players[existingIdx].connected = true;
          if (msg.playerName) {
            room.players[existingIdx].name = sanitizeName(msg.playerName, `Player ${existingIdx + 1}`);
          }
          ws.roomCode = code;
          ws.playerIndex = existingIdx;
          sendJson(ws, {
            type: 'joined',
            roomCode: code,
            playerIndex: existingIdx,
            playerToken: room.players[existingIdx].token,
          });
          broadcastRoom(room);
          return;
        }
      }

      if (room.players[1] !== null) {
        // Allow taking over a disconnected slot if both exist? Only if slot is disconnected AND lobby, otherwise room full
        return sendJson(ws, { type: 'error', message: `Room "${code}" is already full.` });
      }

      detachSocket(ws);
      const token = generateToken();
      room.players[1] = {
        name: sanitizeName(msg.playerName, 'Player 2'),
        token,
        connected: true,
        ws,
      };
      ws.roomCode = code;
      ws.playerIndex = 1;

      sendJson(ws, {
        type: 'joined',
        roomCode: code,
        playerIndex: 1,
        playerToken: token,
      });
      broadcastRoom(room);
      return;
    }

    if (type === 'leave_room') {
      const code = ws.roomCode;
      const idx = ws.playerIndex;
      if (code && idx !== undefined) {
        const room = rooms.get(code);
        if (room) {
          if (room.status === 'lobby' && idx === 1) {
            room.players[1] = null;
          } else if (room.players[idx]) {
            room.players[idx].ws = null;
            room.players[idx].connected = false;
          }
          broadcastRoom(room);
        }
      }
      ws.roomCode = null;
      ws.playerIndex = undefined;
      return;
    }

    // All remaining actions require an active room seat
    const room = ws.roomCode ? rooms.get(ws.roomCode) : null;
    const playerIndex = ws.playerIndex;
    if (!room || (playerIndex !== 0 && playerIndex !== 1)) {
      return sendJson(ws, { type: 'error', message: 'You are not in an active room.' });
    }

    if (type === 'update_settings') {
      if (playerIndex !== 0 || room.status !== 'lobby') return;
      if (msg.settings) {
        room.settings = {
          targetWins: Number(msg.settings.targetWins) === 5 ? 5 : 3,
          hideBottles: Boolean(msg.settings.hideBottles),
        };
        broadcastRoom(room);
      }
      return;
    }

    if (type === 'update_name') {
      const slot = room.players[playerIndex];
      if (slot) {
        slot.name = sanitizeName(msg.playerName, `Player ${playerIndex + 1}`);
        broadcastRoom(room);
      }
      return;
    }

    if (type === 'start_game') {
      if (playerIndex !== 0) return;
      if (!room.players[0] || !room.players[1]) {
        return sendJson(ws, { type: 'error', message: 'Waiting for Player 2 to join.' });
      }
      room.status = 'playing';
      room.nextReady = [false, false];
      room.rematchReady = [false, false];
      room.match = createMatchState(room.settings);
      broadcastRoom(room);
      return;
    }

    if (type === 'pour_sync') {
      if (room.status !== 'playing' || !room.match) return;
      setCupTotal(room.match, playerIndex, msg.cupPoured);
      room.lastActivity = Date.now();
      return;
    }

    if (type === 'lock_pour') {
      if (room.status !== 'playing' || !room.match) return;
      const res = lockPour(room.match, playerIndex, msg.cupPoured);
      if (res.ok) {
        room.nextReady = [false, false];
        room.rematchReady = [false, false];
        broadcastRoom(room);
      }
      return;
    }

    if (type === 'ready_next_round') {
      if (room.status !== 'playing' || !room.match || room.match.phase !== 'reveal') return;
      room.nextReady[playerIndex] = true;
      if (room.nextReady[0] && room.nextReady[1]) {
        advanceToNextRound(room.match);
        room.nextReady = [false, false];
      }
      broadcastRoom(room);
      return;
    }

    if (type === 'ready_rematch') {
      if (room.status !== 'playing' || !room.match || room.match.phase !== 'match_over') return;
      room.rematchReady[playerIndex] = true;
      if (room.rematchReady[0] && room.rematchReady[1]) {
        room.match = createMatchState(room.settings);
        room.nextReady = [false, false];
        room.rematchReady = [false, false];
      }
      broadcastRoom(room);
      return;
    }

    if (type === 'back_to_lobby') {
      if (playerIndex !== 0) return;
      room.status = 'lobby';
      room.match = null;
      room.nextReady = [false, false];
      room.rematchReady = [false, false];
      broadcastRoom(room);
      return;
    }
  });

  ws.on('close', () => {
    detachSocket(ws);
  });
});

// Heartbeat & stale room cleanup
const interval = setInterval(() => {
  const now = Date.now();
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });

  for (const [code, room] of rooms.entries()) {
    if (now - room.lastActivity > ROOM_TTL_MS) {
      rooms.delete(code);
    }
  }
}, 30000);

wss.on('close', () => clearInterval(interval));

function getLocalLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

server.listen(PORT, () => {
  const lanIp = getLocalLanIp();
  console.log(`\n  DUEL BOX server running!`);
  console.log(`  - On this computer:  http://localhost:${PORT}`);
  if (lanIp) {
    console.log(`  - On your phone (same Wi-Fi): http://${lanIp}:${PORT}`);
  }
  console.log('');
});
