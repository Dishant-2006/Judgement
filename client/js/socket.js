/**
 * Socket.IO client manager with automatic session reconnection.
 */

window.JUDGEMENT_BACKEND_URL =
  window.JUDGEMENT_BACKEND_URL ||
  window.JudgementDeployment.selectBackendUrl(window.location);

class SocketClient {
  constructor() {
    this.socket = null;
    this.connected = false;
    this.stateListeners = [];
    this.eventListeners = new Map();
  }

  init() {
    // Local Express and deployed Render endpoints are selected once above.
    this.socket = io(window.JUDGEMENT_BACKEND_URL, {
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      transports: ["websocket", "polling"],
    });

    this.socket.on("connect", () => {
      this.connected = true;
      this.updateConnectionPill(true);
      console.log("[SOCKET] Connected:", this.socket.id);

      // Attempt session restoration if session stored
      this.attemptAutoReconnect();
    });

    this.socket.on("disconnect", (reason) => {
      this.connected = false;
      this.updateConnectionPill(false);
      console.warn("[SOCKET] Disconnected:", reason);
    });

    this.socket.on("connect_error", (error) => {
      this.connected = false;
      this.updateConnectionPill(false);
      console.error("[SOCKET] Connection error:", error.message);
    });

    // Authoritative game state update
    this.socket.on("gameState", (state) => {
      this.notifyStateListeners(state);
    });

    // Pass through all specific server events to registered handlers
    const forwardEvents = [
      "playerJoined",
      "playerLeft",
      "playerDisconnected",
      "playerReady",
      "biddingStarted",
      "gameStarted",
      "bidAccepted",
      "cardPlayed",
      "trickCompleted",
      "roundStarted",
      "roundCompleted",
      "gameReset",
      "gameEndedEarly",
    ];

    forwardEvents.forEach((evt) => {
      this.socket.on(evt, (data) => {
        this.emitLocalEvent(evt, data);
      });
    });
  }

  updateConnectionPill(online) {
    const pill = document.getElementById("connection-status-pill");
    const dot = document.getElementById("connection-status-dot");
    const text = document.getElementById("connection-status-text");

    if (pill && dot && text) {
      if (online) {
        dot.className = "status-dot";
        text.innerText = "Online";
      } else {
        dot.className = "status-dot disconnected";
        text.innerText = "Reconnecting...";
      }
    }
  }

  attemptAutoReconnect() {
    const sessionId = localStorage.getItem("judgement_session_id");
    const roomCode = localStorage.getItem("judgement_room_code");

    if (sessionId && roomCode) {
      console.log("[SOCKET] Attempting session restore for room:", roomCode);
      this.socket.emit("reconnectSession", { sessionId, roomCode }, (res) => {
        if (res && res.success) {
          console.log("[SOCKET] Session restored successfully!");
          this.notifyStateListeners(res.state);
        } else {
          console.log("[SOCKET] Reconnection skipped or expired.");
          localStorage.removeItem("judgement_session_id");
          localStorage.removeItem("judgement_room_code");
        }
      });
    }
  }

  onState(callback) {
    this.stateListeners.push(callback);
  }

  notifyStateListeners(state) {
    for (const cb of this.stateListeners) {
      try {
        cb(state);
      } catch (err) {
        console.error("State listener error:", err);
      }
    }
  }

  on(event, callback) {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, []);
    }
    this.eventListeners.get(event).push(callback);
  }

  emitLocalEvent(event, data) {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach((cb) => cb(data));
    }
  }

  /* API Methods */

  createGame(name, minPlayers, maxPlayers) {
    return new Promise((resolve) => {
      this.socket.emit(
        "createGame",
        { name, minPlayers, maxPlayers },
        (res) => {
          if (res.success) {
            localStorage.setItem("judgement_session_id", res.sessionId);
            localStorage.setItem("judgement_room_code", res.roomCode);
          }
          resolve(res);
        },
      );
    });
  }

  joinGame(roomCode, name) {
    const sessionId = localStorage.getItem("judgement_session_id");
    return new Promise((resolve) => {
      this.socket.emit("joinGame", { roomCode, name, sessionId }, (res) => {
        if (res.success) {
          localStorage.setItem("judgement_session_id", res.sessionId);
          localStorage.setItem("judgement_room_code", res.roomCode);
        }
        resolve(res);
      });
    });
  }

  startGame(roomCode, totalRounds) {
    return new Promise((resolve) => {
      this.socket.emit("startGame", { roomCode, totalRounds }, resolve);
    });
  }

  playerReady(roomCode) {
    return new Promise((resolve) => {
      this.socket.emit("playerReady", { roomCode }, resolve);
    });
  }

  submitBid(roomCode, bid) {
    return new Promise((resolve) => {
      this.socket.emit("submitBid", { roomCode, bid }, resolve);
    });
  }

  playCard(roomCode, cardId) {
    return new Promise((resolve) => {
      this.socket.emit("playCard", { roomCode, cardId }, resolve);
    });
  }

  nextRound(roomCode) {
    return new Promise((resolve) => {
      this.socket.emit("nextRound", { roomCode }, resolve);
    });
  }

  requestRematch(roomCode) {
    return new Promise((resolve) => {
      this.socket.emit("requestRematch", { roomCode }, resolve);
    });
  }

  endGameEarly(roomCode) {
    return new Promise((resolve) => {
      this.socket.emit("endGameEarly", { roomCode }, resolve);
    });
  }

  leaveGame(roomCode) {
    return new Promise((resolve) => {
      this.socket.emit("leaveGame", { roomCode }, (res) => {
        localStorage.removeItem("judgement_session_id");
        localStorage.removeItem("judgement_room_code");
        resolve(res);
      });
    });
  }
}

window.socketClient = new SocketClient();
