const { Deck } = require("./Deck");
const { Trick } = require("./Trick");
const { getTrumpSuit, validateBid, validateCardPlay } = require("./rules");
const { calculateScore } = require("./scoring");

const ROUND_PHASES = Object.freeze({
  DEALING: "DEALING",
  WAITING_FOR_READY: "WAITING_FOR_READY",
  BIDDING: "BIDDING",
  PLAYING: "PLAYING",
  TRICK_RESULT: "TRICK_RESULT",
  ROUND_RESULT: "ROUND_RESULT",
});

class Round {
  /**
   * @param {number} roundNumber - 1-indexed round number
   * @param {number} cardsPerPlayer - Number of cards dealt this round
   * @param {Array<Player>} players - Ordered array of players in clockwise order
   * @param {number} startingPlayerIndex - Index in players array who starts this round
   */
  constructor(roundNumber, cardsPerPlayer, players, startingPlayerIndex) {
    this.roundNumber = roundNumber;
    this.cardsPerPlayer = cardsPerPlayer;
    this.trumpSuit = getTrumpSuit(roundNumber);
    this.startingPlayerIndex = startingPlayerIndex;
    this.phase = ROUND_PHASES.DEALING;

    // Bidding order: starts at startingPlayerIndex, proceeds clockwise
    const n = players.length;
    this.biddingOrder = [];
    for (let i = 0; i < n; i++) {
      const idx = (startingPlayerIndex + i) % n;
      this.biddingOrder.push(players[idx].id);
    }

    this.currentBidderIndex = 0; // index in this.biddingOrder
    this.bids = {}; // playerId -> number
    this.readyPlayers = new Set(); // Set of playerIds who marked themselves ready

    this.currentTrick = null;
    this.completedTricks = [];
    this.roundResults = null;
  }

  /**
   * Initializes the round by dealing cards to all players and entering WAITING_FOR_READY.
   * @param {Array<Player>} players
   */
  deal(players) {
    const deck = new Deck().shuffle();
    const hands = deck.deal(players.length, this.cardsPerPlayer);

    players.forEach((player, idx) => {
      player.resetForNewRound();
      player.setHand(hands[idx]);
    });

    this.readyPlayers.clear();
    this.phase = ROUND_PHASES.WAITING_FOR_READY;
    this.currentBidderIndex = 0;
  }

  /**
   * Marks a player as ready after inspecting their dealt hand.
   * Starts bidding once all connected players are ready.
   *
   * @param {string} playerId
   * @param {Array<Player>} players
   * @returns {{ success: boolean, error?: string, allReady?: boolean, readyCount?: number, totalCount?: number }}
   */
  markPlayerReady(playerId, players) {
    if (this.phase !== ROUND_PHASES.WAITING_FOR_READY) {
      return { success: false, error: "Round is not in ready phase." };
    }

    const player = players.find((p) => p.id === playerId);
    if (!player) {
      return { success: false, error: "Player not found in game." };
    }

    if (!player.hand || player.hand.length === 0) {
      return {
        success: false,
        error: "You cannot mark ready before your cards are dealt.",
      };
    }

    if (this.readyPlayers.has(playerId)) {
      const connected = players.filter((p) => p.connected);
      return {
        success: true,
        allReady: this.readyPlayers.size >= connected.length,
        readyCount: this.readyPlayers.size,
        totalCount: connected.length,
      };
    }

    this.readyPlayers.add(playerId);

    const connectedPlayers = players.filter((p) => p.connected);
    const allReady =
      connectedPlayers.length > 0 &&
      connectedPlayers.every((p) => this.readyPlayers.has(p.id));

    if (allReady) {
      this.phase = ROUND_PHASES.BIDDING;
      this.currentBidderIndex = 0;
      return {
        success: true,
        allReady: true,
        readyCount: this.readyPlayers.size,
        totalCount: connectedPlayers.length,
      };
    }

    return {
      success: true,
      allReady: false,
      readyCount: this.readyPlayers.size,
      totalCount: connectedPlayers.length,
    };
  }

  /**
   * Gets the ID of the player whose turn it is to bid.
   * @returns {string|null}
   */
  getCurrentBidderId() {
    if (this.phase !== ROUND_PHASES.BIDDING) return null;
    return this.biddingOrder[this.currentBidderIndex] || null;
  }

  /**
   * Submits a bid for a player.
   * @param {string} playerId
   * @param {number} bid
   * @param {Array<Player>} players
   * @returns {{ success: boolean, error?: string, biddingComplete?: boolean }}
   */
  submitBid(playerId, bid, players) {
    if (this.phase !== ROUND_PHASES.BIDDING) {
      return { success: false, error: "Round is not in bidding phase." };
    }

    const expectedBidderId = this.getCurrentBidderId();
    if (playerId !== expectedBidderId) {
      return { success: false, error: "It is not your turn to bid." };
    }

    const currentBidsList = Object.values(this.bids);
    const isLastBidder =
      this.currentBidderIndex === this.biddingOrder.length - 1;

    const validation = validateBid(
      bid,
      this.cardsPerPlayer,
      currentBidsList,
      isLastBidder,
    );
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    // Accept bid
    this.bids[playerId] = bid;
    const player = players.find((p) => p.id === playerId);
    if (player) {
      player.bid = bid;
    }

    this.currentBidderIndex++;

    // Check if bidding is complete
    if (this.currentBidderIndex >= this.biddingOrder.length) {
      this.phase = ROUND_PHASES.PLAYING;
      // Start Trick 1 led strictly by the round starting player
      const roundStartPlayer = players[this.startingPlayerIndex];
      this.currentTrick = new Trick(1, this.trumpSuit, roundStartPlayer.id);
      return { success: true, biddingComplete: true };
    }

    return { success: true, biddingComplete: false };
  }

  /**
   * Gets the ID of the player whose turn it is to play a card.
   * @param {Array<Player>} players
   * @returns {string|null}
   */
  getCurrentPlayerId(players) {
    if (this.phase !== ROUND_PHASES.PLAYING || !this.currentTrick) {
      return null;
    }

    const trick = this.currentTrick;
    const leadPlayerIndex = players.findIndex(
      (p) => p.id === trick.leadPlayerId,
    );
    if (leadPlayerIndex === -1) return null;

    const currentTurnOffset = trick.plays.length;
    const currentPlayerIndex =
      (leadPlayerIndex + currentTurnOffset) % players.length;
    return players[currentPlayerIndex].id;
  }

  /**
   * Plays a card from a player's hand.
   * @param {string} playerId
   * @param {string} cardId
   * @param {Array<Player>} players
   * @returns {{ success: boolean, error?: string, trickComplete?: boolean, card?: Card }}
   */
  playCard(playerId, cardId, players) {
    if (this.phase !== ROUND_PHASES.PLAYING || !this.currentTrick) {
      return { success: false, error: "Game is not in playing phase." };
    }

    const expectedPlayerId = this.getCurrentPlayerId(players);
    if (playerId !== expectedPlayerId) {
      return { success: false, error: "It is not your turn to play a card." };
    }

    const player = players.find((p) => p.id === playerId);
    if (!player) {
      return { success: false, error: "Player not found." };
    }

    const validation = validateCardPlay(
      player.hand,
      cardId,
      this.currentTrick.leadSuit,
    );
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    // Play card
    const card = player.removeCard(cardId);
    this.currentTrick.addPlay(playerId, card);

    const trickComplete = this.currentTrick.isComplete(players.length);
    if (trickComplete) {
      this.phase = ROUND_PHASES.TRICK_RESULT;
    }

    return { success: true, trickComplete, card };
  }

  /**
   * Evaluates the winner of the current trick, credits tricksWon, and archives trick.
   * @param {Array<Player>} players
   * @returns {{ winnerId: string, winningCard: Card, roundComplete: boolean }}
   */
  resolveTrick(players) {
    if (!this.currentTrick) {
      throw new Error("No current trick to resolve");
    }

    const winnerInfo = this.currentTrick.evaluateWinner();
    const winnerPlayer = players.find((p) => p.id === winnerInfo.playerId);
    if (winnerPlayer) {
      winnerPlayer.tricksWon++;
    }

    this.completedTricks.push(this.currentTrick);

    const isRoundComplete = this.completedTricks.length >= this.cardsPerPlayer;
    if (isRoundComplete) {
      this.phase = ROUND_PHASES.ROUND_RESULT;
      this.calculateRoundScores(players);
    }

    return {
      winnerId: winnerInfo.playerId,
      winningCard: winnerInfo.card,
      roundComplete: isRoundComplete,
    };
  }

  /**
   * Starts the next trick with the given leader.
   * @param {string} leadPlayerId
   */
  startNextTrick(leadPlayerId) {
    const nextTrickNumber = this.completedTricks.length + 1;
    this.currentTrick = new Trick(
      nextTrickNumber,
      this.trumpSuit,
      leadPlayerId,
    );
    this.phase = ROUND_PHASES.PLAYING;
  }

  /**
   * Calculates scores for all players for this round and appends to their totals.
   * @param {Array<Player>} players
   */
  calculateRoundScores(players) {
    this.roundResults = players.map((player) => {
      const bid = player.bid !== null ? player.bid : 0;
      const won = player.tricksWon;
      const roundScore = calculateScore(bid, won);
      const isExact = bid === won;

      player.totalScore += roundScore;
      player.roundScores.push({
        roundNumber: this.roundNumber,
        cardsPerPlayer: this.cardsPerPlayer,
        bid,
        won,
        score: roundScore,
        totalScore: player.totalScore,
        isExact,
      });

      return {
        playerId: player.id,
        name: player.name,
        bid,
        won,
        score: roundScore,
        totalScore: player.totalScore,
        isExact,
      };
    });
  }

  toJSON() {
    return {
      roundNumber: this.roundNumber,
      cardsPerPlayer: this.cardsPerPlayer,
      trumpSuit: this.trumpSuit,
      startingPlayerIndex: this.startingPlayerIndex,
      phase: this.phase,
      readyPlayers: Array.from(this.readyPlayers),
      biddingOrder: this.biddingOrder,
      currentBidderId: this.getCurrentBidderId(),
      bids: { ...this.bids },
      currentTrick: this.currentTrick ? this.currentTrick.toJSON() : null,
      completedTricksCount: this.completedTricks.length,
      roundResults: this.roundResults,
    };
  }
}

module.exports = {
  Round,
  ROUND_PHASES,
};
