const { Card } = require("./Card");

class Player {
  /**
   * @param {string} id - Unique persistent player ID
   * @param {string} sessionId - Reconnection session token
   * @param {string} name - Player display name
   * @param {string} socketId - Current active socket ID
   * @param {boolean} [isHost=false] - Whether player is the room host
   */
  constructor(id, sessionId, name, socketId, isHost = false) {
    this.id = id;
    this.sessionId = sessionId;
    this.name = name.trim();
    this.socketId = socketId;
    this.isHost = isHost;

    this.hand = [];
    this.bid = null;
    this.tricksWon = 0;
    this.totalScore = 0;
    this.roundScores = [];
    this.connected = true;
    this.disconnectedAt = null;
  }

  setHand(cards) {
    this.hand = [...cards];
  }

  addCard(card) {
    this.hand.push(card);
  }

  removeCard(cardOrId) {
    const cardId = typeof cardOrId === "string" ? cardOrId : cardOrId.id;
    const index = this.hand.findIndex((c) => c.id === cardId);
    if (index === -1) {
      throw new Error(`Card ${cardId} not found in player ${this.name}'s hand`);
    }
    const [removed] = this.hand.splice(index, 1);
    return removed;
  }

  hasCard(cardOrId) {
    const cardId = typeof cardOrId === "string" ? cardOrId : cardOrId.id;
    return this.hand.some((c) => c.id === cardId);
  }

  resetForNewRound() {
    this.hand = [];
    this.bid = null;
    this.tricksWon = 0;
  }

  resetForNewGame() {
    this.resetForNewRound();
    this.totalScore = 0;
    this.roundScores = [];
  }

  /**
   * Public info visible to everyone.
   */
  toPublicJSON() {
    return {
      id: this.id,
      name: this.name,
      isHost: this.isHost,
      cardCount: this.hand.length,
      bid: this.bid,
      tricksWon: this.tricksWon,
      totalScore: this.totalScore,
      roundScores: this.roundScores,
      connected: this.connected,
    };
  }

  /**
   * Private info visible only to this player.
   */
  toPrivateJSON() {
    return {
      ...this.toPublicJSON(),
      sessionId: this.sessionId,
      hand: this.hand.map((c) => c.toJSON()),
    };
  }
}

module.exports = { Player };
