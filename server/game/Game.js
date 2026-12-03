const { Round, ROUND_PHASES } = require("./Round");
const { Player } = require("./Player");
const { getMaxCardsPerPlayer } = require("./rules");

const GAME_PHASES = Object.freeze({
  LOBBY: "LOBBY",
  ROUND_ACTIVE: "ROUND_ACTIVE",
  ROUND_RESULT: "ROUND_RESULT",
  GAME_OVER: "GAME_OVER",
});

class Game {
  /**
   * @param {string} roomCode - Unique human-friendly room code
   * @param {number} [minPlayers=2]
   * @param {number} [maxPlayers=8]
   */
  constructor(roomCode, minPlayers = 2, maxPlayers = 8) {
    this.roomCode = roomCode;
    this.minPlayers = minPlayers;
    this.maxPlayers = maxPlayers;

    this.players = []; // Array of Player instances in fixed clockwise order
    this.phase = GAME_PHASES.LOBBY;

    this.roundNumber = 0;
    this.totalRounds = 0;
    this.initialStartingPlayerIndex = 0;
    this.currentRoundStartingPlayerIndex = 0;

    this.currentRound = null;
    this.roundHistory = [];
    this.winner = null;
    this.earlyEnd = null;
  }

  get playerCount() {
    return this.players.length;
  }

  get host() {
    return this.players.find((p) => p.isHost) || null;
  }

  /**
   * Adds a player to the lobby.
   * @param {string} id
   * @param {string} sessionId
   * @param {string} name
   * @param {string} socketId
   * @returns {Player}
   */
  addPlayer(id, sessionId, name, socketId) {
    if (this.phase !== GAME_PHASES.LOBBY) {
      throw new Error("Game has already started.");
    }
    if (this.players.length >= this.maxPlayers) {
      throw new Error(`Room is full (max ${this.maxPlayers} players).`);
    }
    const isFirstPlayer = this.players.length === 0;
    const player = new Player(id, sessionId, name, socketId, isFirstPlayer);
    this.players.push(player);
    return player;
  }

  /**
   * Removes a player from the lobby before game starts.
   * @param {string} playerId
   */
  removePlayer(playerId) {
    const index = this.players.findIndex((p) => p.id === playerId);
    if (index === -1) return null;

    const [removed] = this.players.splice(index, 1);
    if (removed.isHost && this.players.length > 0) {
      this.players[0].isHost = true;
    }
    return removed;
  }

  /**
   * Finds a player by id or sessionId.
   */
  getPlayerById(playerId) {
    return this.players.find((p) => p.id === playerId) || null;
  }

  getPlayerBySessionId(sessionId) {
    return this.players.find((p) => p.sessionId === sessionId) || null;
  }

  getPlayerBySocketId(socketId) {
    return this.players.find((p) => p.socketId === socketId) || null;
  }

  /**
   * Starts the game from the lobby.
   * @param {string} requestingPlayerId
   * @param {number} [requestedTotalRounds] - Optional round count chosen by host
   */
  start(requestingPlayerId, requestedTotalRounds) {
    if (this.phase !== GAME_PHASES.LOBBY) {
      throw new Error("Game is already in progress.");
    }
    const requester = this.getPlayerById(requestingPlayerId);
    if (!requester || !requester.isHost) {
      throw new Error("Only the host can start the game.");
    }
    if (this.players.length < this.minPlayers) {
      throw new Error(`Need at least ${this.minPlayers} players to start.`);
    }

    const maxPossible = getMaxCardsPerPlayer(this.players.length);
    if (
      requestedTotalRounds &&
      Number.isInteger(parseInt(requestedTotalRounds, 10))
    ) {
      this.totalRounds = Math.min(
        maxPossible,
        Math.max(1, parseInt(requestedTotalRounds, 10)),
      );
    } else {
      this.totalRounds = maxPossible;
    }
    this.roundNumber = 0;

    // Pick random starting player for Round 1
    this.initialStartingPlayerIndex = Math.floor(
      Math.random() * this.players.length,
    );
    this.currentRoundStartingPlayerIndex = this.initialStartingPlayerIndex;

    this.phase = GAME_PHASES.ROUND_ACTIVE;
    this.startNextRound();
  }

  /**
   * Advances and starts the next round.
   */
  startNextRound() {
    this.roundNumber++;

    // Deterministic starting player rotation: Round 1 -> initial, Round 2 -> initial + 1, etc.
    const startingPlayerIndex =
      (this.initialStartingPlayerIndex + (this.roundNumber - 1)) %
      this.players.length;
    this.currentRoundStartingPlayerIndex = startingPlayerIndex;

    const cardsInThisRound = this.roundNumber;
    this.currentRound = new Round(
      this.roundNumber,
      cardsInThisRound,
      this.players,
      this.currentRoundStartingPlayerIndex,
    );

    this.phase = GAME_PHASES.ROUND_ACTIVE;
    this.currentRound.deal(this.players);
  }

  /**
   * Marks player as ready to begin bidding after reviewing cards.
   */
  markPlayerReady(playerId) {
    if (this.phase === GAME_PHASES.GAME_OVER) {
      return { success: false, error: "Game is over." };
    }
    if (!this.currentRound) {
      throw new Error("No active round.");
    }
    return this.currentRound.markPlayerReady(playerId, this.players);
  }

  /**
   * Submits a bid in the current round.
   */
  submitBid(playerId, bid) {
    if (this.phase === GAME_PHASES.GAME_OVER) {
      return { success: false, error: "Game is over." };
    }
    if (!this.currentRound) {
      throw new Error("No active round.");
    }
    return this.currentRound.submitBid(playerId, bid, this.players);
  }

  /**
   * Plays a card in the current round.
   */
  playCard(playerId, cardId) {
    if (this.phase === GAME_PHASES.GAME_OVER) {
      return { success: false, error: "Game is over." };
    }
    if (!this.currentRound) {
      throw new Error("No active round.");
    }
    return this.currentRound.playCard(playerId, cardId, this.players);
  }

  /**
   * Resolves the current completed trick.
   */
  resolveCurrentTrick() {
    if (!this.currentRound) {
      throw new Error("No active round.");
    }
    const result = this.currentRound.resolveTrick(this.players);
    if (result.roundComplete) {
      this.phase = GAME_PHASES.ROUND_RESULT;
      this.roundHistory.push(this.currentRound.toJSON());

      if (this.roundNumber >= this.totalRounds) {
        this.phase = GAME_PHASES.GAME_OVER;
        this.calculateWinner();
      }
    }
    return result;
  }

  /**
   * Proceeds to the next trick after delay.
   */
  startNextTrick(leadPlayerId) {
    if (!this.currentRound) return;
    this.currentRound.startNextTrick(leadPlayerId);
  }

  /**
   * Evaluates overall game winner(s).
   */
  calculateWinner() {
    let highestScore = -Infinity;
    let winners = [];

    for (const player of this.players) {
      if (player.totalScore > highestScore) {
        highestScore = player.totalScore;
        winners = [player];
      } else if (player.totalScore === highestScore) {
        winners.push(player);
      }
    }

    this.winner = {
      score: highestScore,
      winners: winners.map((p) => ({ id: p.id, name: p.name })),
      isTie: winners.length > 1,
    };
  }

  /** Ends an active game early at the request of its current host. */
  endEarly(requestingPlayerId) {
    const requester = this.getPlayerById(requestingPlayerId);
    if (!requester || !requester.isHost) {
      throw new Error("Only the host can end the game early.");
    }
    if (this.phase !== GAME_PHASES.ROUND_ACTIVE && this.phase !== GAME_PHASES.ROUND_RESULT) {
      throw new Error("Only an active game can be ended early.");
    }

    this.earlyEnd = {
      endedBy: { id: requester.id, name: requester.name },
      completedRounds: this.roundHistory.length,
      totalRounds: this.totalRounds,
    };
    this.winner = null;
    this.phase = GAME_PHASES.GAME_OVER;
    return this.earlyEnd;
  }

  /**
   * Resets the game for a rematch with the same connected players.
   * @param {string} requestingPlayerId
   */
  rematch(requestingPlayerId) {
    const requester = this.getPlayerById(requestingPlayerId);
    if (!requester || !requester.isHost) {
      throw new Error("Only the host can initiate a rematch.");
    }

    this.players.forEach((p) => p.resetForNewGame());
    this.roundHistory = [];
    this.currentRound = null;
    this.winner = null;
    this.earlyEnd = null;
    this.totalRounds = 0;
    this.roundNumber = 0;
    this.phase = GAME_PHASES.LOBBY;
  }

  /**
   * Handles player disconnection.
   */
  handleDisconnect(socketId) {
    const player = this.getPlayerBySocketId(socketId);
    if (!player) return null;

    player.connected = false;
    player.disconnectedAt = Date.now();

    // If still in lobby, check host reassignment or leave
    if (this.phase === GAME_PHASES.LOBBY) {
      // In lobby, immediately remove or keep temporarily
    } else {
      // If host disconnected during game, nominate next connected player as host
      if (player.isHost) {
        const nextConnected = this.players.find(
          (p) => p.connected && p.id !== player.id,
        );
        if (nextConnected) {
          player.isHost = false;
          nextConnected.isHost = true;
        }
      }

      // Check if disconnected player was blocking ready state
      if (
        this.currentRound &&
        this.currentRound.phase === ROUND_PHASES.WAITING_FOR_READY
      ) {
        const connectedPlayers = this.players.filter((p) => p.connected);
        if (
          connectedPlayers.length > 0 &&
          connectedPlayers.every((p) =>
            this.currentRound.readyPlayers.has(p.id),
          )
        ) {
          this.currentRound.phase = ROUND_PHASES.BIDDING;
          this.currentRound.currentBidderIndex = 0;
        }
      }
    }

    return player;
  }

  /**
   * Reconnects a player by session ID.
   */
  reconnectPlayer(sessionId, newSocketId) {
    const player = this.getPlayerBySessionId(sessionId);
    if (!player) return null;

    player.connected = true;
    player.disconnectedAt = null;
    player.socketId = newSocketId;
    return player;
  }

  /**
   * Returns sanitized game state specifically tailored for a player.
   * NEVER sends other players' private cards!
   *
   * @param {string} playerId
   */
  getSanitizedState(playerId) {
    const requestingPlayer = this.getPlayerById(playerId);

    const publicPlayers = this.players.map((p) => p.toPublicJSON());

    let roundData = null;
    if (this.currentRound) {
      const isMyBiddingTurn =
        this.currentRound.phase === ROUND_PHASES.BIDDING &&
        this.currentRound.getCurrentBidderId() === playerId;
      let forbiddenBid = null;

      if (isMyBiddingTurn) {
        const isLastBidder =
          this.currentRound.currentBidderIndex ===
          this.currentRound.biddingOrder.length - 1;
        const currentSum = Object.values(this.currentRound.bids).reduce(
          (s, b) => s + b,
          0,
        );
        const forbidden = this.currentRound.cardsPerPlayer - currentSum;
        if (
          isLastBidder &&
          forbidden >= 0 &&
          forbidden <= this.currentRound.cardsPerPlayer
        ) {
          forbiddenBid = forbidden;
        }
      }

      const startingPlayer =
        this.players[this.currentRound.startingPlayerIndex];

      roundData = {
        roundNumber: this.currentRound.roundNumber,
        cardsPerPlayer: this.currentRound.cardsPerPlayer,
        trumpSuit: this.currentRound.trumpSuit,
        startingPlayerIndex: this.currentRound.startingPlayerIndex,
        startingPlayerId: startingPlayer ? startingPlayer.id : null,
        startingPlayerName: startingPlayer ? startingPlayer.name : null,
        roundPhase: this.currentRound.phase,
        readyPlayers: Array.from(this.currentRound.readyPlayers),
        isReady: this.currentRound.readyPlayers.has(playerId),
        biddingOrder: this.currentRound.biddingOrder,
        currentBidderId: this.currentRound.getCurrentBidderId(),
        currentPlayerId: this.currentRound.getCurrentPlayerId(this.players),
        bids: { ...this.currentRound.bids },
        forbiddenBid,
        currentTrick: this.currentRound.currentTrick
          ? this.currentRound.currentTrick.toJSON()
          : null,
        completedTricksCount: this.currentRound.completedTricks.length,
        roundResults: this.currentRound.roundResults,
      };
    }

    return {
      roomCode: this.roomCode,
      gamePhase: this.phase,
      totalRounds: this.totalRounds,
      players: publicPlayers,
      round: roundData,
      winner: this.winner,
      earlyEnd: this.earlyEnd,
      yourPlayer: requestingPlayer ? requestingPlayer.toPrivateJSON() : null,
    };
  }
}

module.exports = {
  Game,
  GAME_PHASES,
};
