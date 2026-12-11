// Auto-reconnecting WebSocket client for Online Room Code play

export class RoomClient {
  constructor(onState, onError, onConnectionChange) {
    this.ws = null;
    this.onState = onState;
    this.onError = onError;
    this.onConnectionChange = onConnectionChange;

    this.roomCode = sessionStorage.getItem('duelbox_room') || null;
    this.playerToken = sessionStorage.getItem('duelbox_token') || null;
    this.playerName = localStorage.getItem('duelbox_name') || '';
    this.manualClose = false;
    this.reconnectTimer = null;
    this.pendingAction = null;
  }

  connect(initialMessage = null) {
    if (initialMessage) {
      this.pendingAction = initialMessage;
    }
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN && this.pendingAction) {
        const msg = this.pendingAction;
        this.pendingAction = null;
        this.send(msg);
      }
      return;
    }

    this.manualClose = false;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}`);
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.onConnectionChange?.('connected');
      if (this.pendingAction) {
        const msg = this.pendingAction;
        this.pendingAction = null;
        this.send(msg);
      } else if (this.roomCode && this.playerToken) {
        this.send({
          type: 'join_room',
          roomCode: this.roomCode,
          playerToken: this.playerToken,
          playerName: this.playerName,
        });
      }
    });

    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === 'joined') {
        this.roomCode = msg.roomCode;
        this.playerToken = msg.playerToken;
        sessionStorage.setItem('duelbox_room', msg.roomCode);
        sessionStorage.setItem('duelbox_token', msg.playerToken);
      } else if (msg.type === 'room_state') {
        this.onState?.(msg);
      } else if (msg.type === 'error') {
        this.onError?.(msg.message);
      }
    });

    ws.addEventListener('close', () => {
      this.ws = null;
      if (this.manualClose) {
        this.onConnectionChange?.('disconnected');
        return;
      }
      this.onConnectionChange?.('reconnecting');
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => {
        if (this.roomCode && this.playerToken) {
          this.connect();
        }
      }, 1500);
    });
  }

  send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  createRoom(playerName, settings) {
    this.clearSession();
    this.playerName = playerName;
    localStorage.setItem('duelbox_name', playerName);
    this.connect({
      type: 'create_room',
      playerName,
      settings,
    });
  }

  joinRoom(roomCode, playerName) {
    const cleanCode = String(roomCode || '').trim().toUpperCase();
    const sameRoom = this.roomCode === cleanCode;
    if (!sameRoom) {
      this.clearSession();
    }
    this.playerName = playerName;
    localStorage.setItem('duelbox_name', playerName);
    this.connect({
      type: 'join_room',
      roomCode: cleanCode,
      playerToken: sameRoom ? this.playerToken : null,
      playerName,
    });
  }

  leaveRoom() {
    this.send({ type: 'leave_room' });
    this.clearSession();
    this.manualClose = true;
    clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  clearSession() {
    this.roomCode = null;
    this.playerToken = null;
    sessionStorage.removeItem('duelbox_room');
    sessionStorage.removeItem('duelbox_token');
  }
}
