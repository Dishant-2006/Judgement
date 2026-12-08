const crypto = require("crypto");
const { Game, GAME_PHASES } = require("../game/Game");
const { ROUND_PHASES } = require("../game/Round");
const { ChatStore } = require("../chat-store");

// In-memory store for active game rooms: roomCode -> Game
const rooms = new Map();
const chatStore = new ChatStore();
const MAX_CHAT_LENGTH = 300;
const CHAT_RATE_WINDOW_MS = 5000;
const CHAT_RATE_LIMIT = 5;

function sendChatHistory(socket, roomCode) {
  socket.emit("chat:history", chatStore.get(roomCode));
}

function destroyRoom(roomCode) {
  rooms.delete(roomCode);
  chatStore.deleteRoom(roomCode);
}

// Helper to generate a clean, human-friendly 5-character room code
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Excluded 0, O, 1, I for clarity
function generateRoomCode() {
  let code = "";
  for (let i = 0; i < 5; i++) {
    code += CHARS[Math.floor(Math.random() * CHARS.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

/**
 * Broadcasts personalized sanitized state to each connected player in a room.
 * @param {Server} io
 * @param {Game} game
 */
function broadcastGameState(io, game) {
  for (const player of game.players) {
    if (player.connected && player.socketId) {
      const sanitized = game.getSanitizedState(player.id);
      io.to(player.socketId).emit("gameState", sanitized);
    }
  }
}

/**
 * Attaches Socket.IO event handlers.
 * @param {Server} io
 */
function registerSocketHandlers(io) {
  io.on("connection", (socket) => {
    let currentRoomCode = null;
    let currentPlayerId = null;
    const chatSendTimes = [];

    socket.on("chat:send", (payload, callback) => {
      const reject = (code, error) => {
        const response = { success: false, code, error };
        socket.emit("chat:error", response);
        if (typeof callback === "function") callback(response);
      };

      const roomCode = currentRoomCode;
      const game = roomCode && rooms.get(roomCode);
      const player = game && game.getPlayerById(currentPlayerId);
      if (
        !roomCode ||
        !game ||
        (game.phase !== GAME_PHASES.ROUND_ACTIVE &&
          game.phase !== GAME_PHASES.ROUND_RESULT) ||
        !player ||
        !player.connected ||
        player.socketId !== socket.id ||
        !socket.rooms.has(roomCode)
      ) {
        return reject("NOT_IN_ROOM", "Join an active game room to send messages.");
      }

      if (!payload || typeof payload.message !== "string") {
        return reject("INVALID_MESSAGE", "Enter a text message to send.");
      }

      const text = payload.message.trim();
      if (!text) {
        return reject("EMPTY_MESSAGE", "Message cannot be empty.");
      }
      if (text.length > MAX_CHAT_LENGTH) {
        return reject("MESSAGE_TOO_LONG", `Messages are limited to ${MAX_CHAT_LENGTH} characters.`);
      }

      const now = Date.now();
      while (chatSendTimes.length && chatSendTimes[0] <= now - CHAT_RATE_WINDOW_MS) {
        chatSendTimes.shift();
      }
      if (chatSendTimes.length >= CHAT_RATE_LIMIT) {
        return reject("RATE_LIMITED", "Slow down a moment before sending another message.");
      }
      chatSendTimes.push(now);

      const message = chatStore.add(roomCode, {
        id: crypto.randomUUID(),
        senderId: player.id,
        senderName: player.name,
        text,
        timestamp: now,
      });
      io.to(roomCode).emit("chat:message", message);
      if (typeof callback === "function") callback({ success: true, id: message.id });
    });

    /**
     * CREATE GAME
     */
    socket.on(
      "createGame",
      ({ name, minPlayers = 2, maxPlayers = 8 }, callback) => {
        try {
          const cleanName = (name || "").trim();
          if (!cleanName) {
            return (
              callback &&
              callback({ success: false, error: "Please enter your name." })
            );
          }

          const roomCode = generateRoomCode();
          const playerId = crypto.randomUUID();
          const sessionId = crypto.randomUUID();

          const game = new Game(
            roomCode,
            Math.max(2, minPlayers),
            Math.min(8, maxPlayers),
          );
          const player = game.addPlayer(
            playerId,
            sessionId,
            cleanName,
            socket.id,
          );

          rooms.set(roomCode, game);
          currentRoomCode = roomCode;
          currentPlayerId = playerId;

          socket.join(roomCode);

          console.log(
            `[ROOM ${roomCode}] Created by host: ${cleanName} (${playerId})`,
          );

          const state = game.getSanitizedState(playerId);
          if (callback) {
            callback({
              success: true,
              roomCode,
              playerId,
              sessionId,
              state,
            });
          }

          sendChatHistory(socket, roomCode);
          broadcastGameState(io, game);
        } catch (err) {
          console.error("createGame error:", err);
          if (callback) callback({ success: false, error: err.message });
        }
      },
    );

    /**
     * JOIN GAME
     */
    socket.on("joinGame", ({ roomCode, name, sessionId }, callback) => {
      try {
        const cleanCode = (roomCode || "").trim().toUpperCase();
        const cleanName = (name || "").trim();

        if (!rooms.has(cleanCode)) {
          return (
            callback &&
            callback({
              success: false,
              error: "Room not found. Check the code.",
            })
          );
        }

        const game = rooms.get(cleanCode);

        // Check if this is a reconnect with existing session
        if (sessionId) {
          const existingPlayer = game.getPlayerBySessionId(sessionId);
          if (existingPlayer) {
            existingPlayer.connected = true;
            existingPlayer.socketId = socket.id;
            currentRoomCode = cleanCode;
            currentPlayerId = existingPlayer.id;
            socket.join(cleanCode);

            console.log(
              `[ROOM ${cleanCode}] Player reconnected: ${existingPlayer.name}`,
            );
            const state = game.getSanitizedState(existingPlayer.id);
            if (callback) {
              callback({
                success: true,
                roomCode: cleanCode,
                playerId: existingPlayer.id,
                sessionId: existingPlayer.sessionId,
                state,
              });
            }
            sendChatHistory(socket, cleanCode);
            broadcastGameState(io, game);
            return;
          }
        }

        // New player join
        if (!cleanName) {
          return (
            callback &&
            callback({ success: false, error: "Please enter your name." })
          );
        }

        if (game.phase !== GAME_PHASES.LOBBY) {
          return (
            callback &&
            callback({ success: false, error: "Game is already in progress." })
          );
        }

        if (game.players.length >= game.maxPlayers) {
          return (
            callback && callback({ success: false, error: "Room is full." })
          );
        }

        const playerId = crypto.randomUUID();
        const newSessionId = crypto.randomUUID();
        const player = game.addPlayer(
          playerId,
          newSessionId,
          cleanName,
          socket.id,
        );

        currentRoomCode = cleanCode;
        currentPlayerId = playerId;
        socket.join(cleanCode);

        console.log(
          `[ROOM ${cleanCode}] Player joined: ${cleanName} (Total: ${game.players.length})`,
        );

        const state = game.getSanitizedState(playerId);
        if (callback) {
          callback({
            success: true,
            roomCode: cleanCode,
            playerId,
            sessionId: newSessionId,
            state,
          });
        }

        sendChatHistory(socket, cleanCode);
        socket
          .to(cleanCode)
          .emit("playerJoined", { name: cleanName, playerId });
        broadcastGameState(io, game);
      } catch (err) {
        console.error("joinGame error:", err);
        if (callback) callback({ success: false, error: err.message });
      }
    });

    /**
     * RECONNECT SESSION (e.g. on page refresh)
     */
    socket.on("reconnectSession", ({ sessionId, roomCode }, callback) => {
      try {
        if (!sessionId) {
          return (
            callback &&
            callback({ success: false, error: "No session provided." })
          );
        }

        let targetGame = null;
        let targetRoomCode = roomCode ? roomCode.trim().toUpperCase() : null;

        if (targetRoomCode && rooms.has(targetRoomCode)) {
          targetGame = rooms.get(targetRoomCode);
        } else {
          // Search all active rooms
          for (const [code, game] of rooms.entries()) {
            if (game.getPlayerBySessionId(sessionId)) {
              targetGame = game;
              targetRoomCode = code;
              break;
            }
          }
        }

        if (!targetGame) {
          return (
            callback &&
            callback({ success: false, error: "Session not found or expired." })
          );
        }

        const player = targetGame.reconnectPlayer(sessionId, socket.id);
        if (!player) {
          return (
            callback &&
            callback({ success: false, error: "Player session not found." })
          );
        }

        currentRoomCode = targetRoomCode;
        currentPlayerId = player.id;
        socket.join(targetRoomCode);

        console.log(
          `[ROOM ${targetRoomCode}] Session restored for ${player.name}`,
        );

        const state = targetGame.getSanitizedState(player.id);
        if (callback) {
          callback({
            success: true,
            roomCode: targetRoomCode,
            playerId: player.id,
            sessionId: player.sessionId,
            state,
          });
        }

        sendChatHistory(socket, targetRoomCode);
        broadcastGameState(io, targetGame);
      } catch (err) {
        console.error("reconnectSession error:", err);
        if (callback) callback({ success: false, error: err.message });
      }
    });

    /**
     * START GAME (Host only)
     */
    socket.on("startGame", ({ roomCode, totalRounds }, callback) => {
      try {
        const game = rooms.get(roomCode);
        if (!game) {
          return (
            callback && callback({ success: false, error: "Game not found." })
          );
        }

        game.start(currentPlayerId, totalRounds);
        const startingPlayer =
          game.players[game.currentRound.startingPlayerIndex];
        console.log(
          `[ROOM ${roomCode}] Game started! Round 1/${game.totalRounds}, Starting Player: ${startingPlayer ? startingPlayer.name : ""}, Trump: ${game.currentRound.trumpSuit}`,
        );

        io.to(roomCode).emit("gameStarted", {
          totalRounds: game.totalRounds,
          roundNumber: 1,
          trumpSuit: game.currentRound.trumpSuit,
          startingPlayerId: startingPlayer ? startingPlayer.id : null,
          startingPlayerName: startingPlayer ? startingPlayer.name : null,
        });

        broadcastGameState(io, game);
        if (callback) callback({ success: true });
      } catch (err) {
        console.error("startGame error:", err);
        if (callback) callback({ success: false, error: err.message });
      }
    });

    /**
     * PLAYER READY (After reviewing dealt hand)
     */
    socket.on("playerReady", ({ roomCode } = {}, callback) => {
      try {
        const targetRoomCode = (roomCode || currentRoomCode || "")
          .trim()
          .toUpperCase();
        const game = rooms.get(targetRoomCode);

        if (!game || !game.currentRound) {
          console.warn(
            `[READY] Failed: Active round not found for room "${targetRoomCode}"`,
          );
          return (
            callback &&
            callback({ success: false, error: "Active round not found." })
          );
        }

        const player = game.getPlayerById(currentPlayerId);
        if (!player) {
          console.warn(`[READY] Failed: Player not found (${currentPlayerId})`);
          return (
            callback &&
            callback({ success: false, error: "Player not found in game." })
          );
        }

        const result = game.markPlayerReady(currentPlayerId);
        if (!result.success) {
          console.warn(
            `[READY] Validation failed for ${player.name}: ${result.error}`,
          );
          return callback && callback({ success: false, error: result.error });
        }

        console.log(
          `[READY] ${player.name} marked ready in room ${targetRoomCode} (${result.readyCount}/${result.totalCount})`,
        );

        io.to(targetRoomCode).emit("playerReady", {
          playerId: currentPlayerId,
          playerName: player.name,
          allReady: result.allReady,
          readyCount: result.readyCount,
          totalCount: result.totalCount,
        });

        io.to(targetRoomCode).emit("readyStateUpdated", {
          readyPlayers: Array.from(game.currentRound.readyPlayers),
          readyCount: result.readyCount,
          totalCount: result.totalCount,
          allReady: result.allReady,
        });

        if (result.allReady) {
          const firstBidder = game.getPlayerById(
            game.currentRound.getCurrentBidderId(),
          );
          console.log(
            `[BIDDING] All players ready! Bidding begins with: ${firstBidder ? firstBidder.name : ""}`,
          );
          io.to(targetRoomCode).emit("biddingStarted", {
            startingPlayerId:
              game.players[game.currentRound.startingPlayerIndex]?.id,
            firstBidderId: game.currentRound.getCurrentBidderId(),
            firstBidderName: firstBidder ? firstBidder.name : "",
            roundNumber: game.roundNumber,
          });
        }

        broadcastGameState(io, game);
        if (callback) callback({ success: true, allReady: result.allReady });
      } catch (err) {
        console.error("[READY] Unexpected error:", err);
        if (callback) callback({ success: false, error: err.message });
      }
    });

    /**
     * SUBMIT BID
     */
    socket.on("submitBid", ({ roomCode, bid }, callback) => {
      try {
        const game = rooms.get(roomCode);
        if (!game || !game.currentRound) {
          return (
            callback &&
            callback({ success: false, error: "Active round not found." })
          );
        }

        const result = game.submitBid(currentPlayerId, parseInt(bid, 10));
        if (!result.success) {
          return callback && callback({ success: false, error: result.error });
        }

        const player = game.getPlayerById(currentPlayerId);
        console.log(
          `[ROOM ${roomCode}] ${player ? player.name : currentPlayerId} bid: ${bid}`,
        );

        io.to(roomCode).emit("bidAccepted", {
          playerId: currentPlayerId,
          bid: parseInt(bid, 10),
          playerName: player ? player.name : "",
        });

        broadcastGameState(io, game);
        if (callback) callback({ success: true });
      } catch (err) {
        console.error("submitBid error:", err);
        if (callback) callback({ success: false, error: err.message });
      }
    });

    /**
     * PLAY CARD
     */
    socket.on("playCard", ({ roomCode, cardId }, callback) => {
      try {
        const game = rooms.get(roomCode);
        if (!game || !game.currentRound) {
          return (
            callback &&
            callback({ success: false, error: "Active round not found." })
          );
        }

        const result = game.playCard(currentPlayerId, cardId);
        if (!result.success) {
          return callback && callback({ success: false, error: result.error });
        }

        const player = game.getPlayerById(currentPlayerId);
        console.log(
          `[ROOM ${roomCode}] ${player ? player.name : currentPlayerId} played ${cardId}`,
        );

        io.to(roomCode).emit("cardPlayed", {
          playerId: currentPlayerId,
          playerName: player ? player.name : "",
          card: result.card.toJSON(),
        });

        broadcastGameState(io, game);
        if (callback) callback({ success: true });

        // If trick completed, resolve it with a timed delay
        if (result.trickComplete) {
          setTimeout(() => {
            if (!rooms.has(roomCode) || game.earlyEnd) return;

            const trickResolution = game.resolveCurrentTrick();
            const winnerPlayer = game.getPlayerById(trickResolution.winnerId);

            console.log(
              `[ROOM ${roomCode}] Trick won by ${winnerPlayer ? winnerPlayer.name : trickResolution.winnerId}`,
            );

            io.to(roomCode).emit("trickCompleted", {
              winnerId: trickResolution.winnerId,
              winnerName: winnerPlayer ? winnerPlayer.name : "",
              winningCard: trickResolution.winningCard.toJSON(),
              roundComplete: trickResolution.roundComplete,
            });

            broadcastGameState(io, game);

            if (trickResolution.roundComplete) {
              // Round complete
              setTimeout(() => {
                if (!rooms.has(roomCode) || game.earlyEnd) return;

                console.log(
                  `[ROOM ${roomCode}] Round ${game.roundNumber} finished.`,
                );
                io.to(roomCode).emit("roundCompleted", {
                  roundNumber: game.roundNumber,
                  roundResults: game.currentRound.roundResults,
                  gameOver: game.phase === GAME_PHASES.GAME_OVER,
                  winner: game.winner,
                });

                broadcastGameState(io, game);
              }, 2000);
            } else {
              // Start next trick with winner
              setTimeout(() => {
                if (!rooms.has(roomCode) || game.phase === GAME_PHASES.GAME_OVER) return;
                game.startNextTrick(trickResolution.winnerId);
                broadcastGameState(io, game);
              }, 1800);
            }
          }, 1200);
        }
      } catch (err) {
        console.error("playCard error:", err);
        if (callback) callback({ success: false, error: err.message });
      }
    });

    /** END GAME EARLY (Host only) */
    socket.on("endGameEarly", ({ roomCode }, callback) => {
      try {
        const targetRoomCode = (roomCode || currentRoomCode || "")
          .trim()
          .toUpperCase();
        const game = rooms.get(targetRoomCode);
        if (!game) {
          return callback && callback({ success: false, error: "Game not found." });
        }

        const ended = game.endEarly(currentPlayerId);
        io.to(targetRoomCode).emit("gameEndedEarly", ended);
        broadcastGameState(io, game);
        if (callback) callback({ success: true, ended });
      } catch (err) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    /**
     * NEXT ROUND (Triggered by host or auto-ready)
     */
    socket.on("nextRound", ({ roomCode }, callback) => {
      try {
        const game = rooms.get(roomCode);
        if (!game) {
          return (
            callback && callback({ success: false, error: "Game not found." })
          );
        }

        const requester = game.getPlayerById(currentPlayerId);
        if (!requester || !requester.isHost) {
          return (
            callback &&
            callback({
              success: false,
              error: "Only the host can start the next round.",
            })
          );
        }

        if (game.phase === GAME_PHASES.GAME_OVER) {
          return (
            callback && callback({ success: false, error: "Game is over." })
          );
        }

        game.startNextRound();
        const startPlayer = game.players[game.currentRound.startingPlayerIndex];
        console.log(
          `[ROOM ${roomCode}] Started Round ${game.roundNumber}/${game.totalRounds}, Starting Player: ${startPlayer ? startPlayer.name : ""}, Trump: ${game.currentRound.trumpSuit}`,
        );

        io.to(roomCode).emit("roundStarted", {
          roundNumber: game.roundNumber,
          cardsPerPlayer: game.roundNumber,
          trumpSuit: game.currentRound.trumpSuit,
          startingPlayerId: startPlayer ? startPlayer.id : null,
          startingPlayerName: startPlayer ? startPlayer.name : null,
        });

        broadcastGameState(io, game);
        if (callback) callback({ success: true });
      } catch (err) {
        console.error("nextRound error:", err);
        if (callback) callback({ success: false, error: err.message });
      }
    });

    /**
     * REMATCH
     */
    socket.on("requestRematch", ({ roomCode }, callback) => {
      try {
        const game = rooms.get(roomCode);
        if (!game) {
          return (
            callback && callback({ success: false, error: "Game not found." })
          );
        }

        game.rematch(currentPlayerId);
        console.log(`[ROOM ${roomCode}] Rematch initiated.`);

        io.to(roomCode).emit("gameReset");
        broadcastGameState(io, game);
        if (callback) callback({ success: true });
      } catch (err) {
        console.error("requestRematch error:", err);
        if (callback) callback({ success: false, error: err.message });
      }
    });

    /**
     * LEAVE GAME
     */
    socket.on("leaveGame", ({ roomCode }, callback) => {
      if (!roomCode || !rooms.has(roomCode)) return;
      const game = rooms.get(roomCode);

      if (game.phase === GAME_PHASES.LOBBY) {
        game.removePlayer(currentPlayerId);
        if (game.players.length === 0) {
          destroyRoom(roomCode);
          console.log(`[ROOM ${roomCode}] Closed (empty lobby).`);
        } else {
          broadcastGameState(io, game);
        }
      }

      socket.leave(roomCode);
      currentRoomCode = null;
      currentPlayerId = null;
      if (callback) callback({ success: true });
    });

    /**
     * DISCONNECT
     */
    socket.on("disconnect", () => {
      if (!currentRoomCode || !rooms.has(currentRoomCode)) return;
      const game = rooms.get(currentRoomCode);

      const disconnectedPlayer = game.handleDisconnect(socket.id);
      if (disconnectedPlayer) {
        console.log(
          `[ROOM ${currentRoomCode}] ${disconnectedPlayer.name} disconnected`,
        );

        io.to(currentRoomCode).emit("playerDisconnected", {
          playerId: disconnectedPlayer.id,
          name: disconnectedPlayer.name,
        });

        if (game.phase === GAME_PHASES.LOBBY) {
          const anyConnected = game.players.some((p) => p.connected);
          if (!anyConnected) {
            destroyRoom(currentRoomCode);
            console.log(
              `[ROOM ${currentRoomCode}] Destroyed (no connected players).`,
            );
          } else {
            broadcastGameState(io, game);
          }
        } else {
          broadcastGameState(io, game);
        }
      }
    });
  });
}

module.exports = {
  registerSocketHandlers,
  rooms,
  chatStore,
  MAX_CHAT_LENGTH,
  CHAT_RATE_LIMIT,
  CHAT_RATE_WINDOW_MS,
};
