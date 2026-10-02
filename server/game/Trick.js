const { determineTrickWinner } = require("./rules");

class Trick {
  /**
   * @param {number} trickNumber - 1-indexed trick number
   * @param {string} trumpSuit - The round's trump suit
   * @param {string} leadPlayerId - The ID of the player leading this trick
   */
  constructor(trickNumber, trumpSuit, leadPlayerId) {
    this.trickNumber = trickNumber;
    this.trumpSuit = trumpSuit;
    this.leadPlayerId = leadPlayerId;
    this.leadSuit = null;
    this.plays = []; // Array of { playerId: string, card: Card }
    this.winner = null; // { playerId: string, card: Card }
  }

  /**
   * Records a played card in this trick.
   * @param {string} playerId
   * @param {Card} card
   */
  addPlay(playerId, card) {
    if (this.plays.length === 0) {
      this.leadSuit = card.suit;
    }
    this.plays.push({ playerId, card });
  }

  /**
   * Checks if all players have played a card in this trick.
   * @param {number} playerCount
   * @returns {boolean}
   */
  isComplete(playerCount) {
    return this.plays.length >= playerCount;
  }

  /**
   * Evaluates the winner of the trick.
   * @returns {{ playerId: string, card: Card, index: number }}
   */
  evaluateWinner() {
    if (this.plays.length === 0) {
      throw new Error("Cannot evaluate empty trick");
    }
    this.winner = determineTrickWinner(
      this.plays,
      this.trumpSuit,
      this.leadSuit,
    );
    return this.winner;
  }

  toJSON() {
    return {
      trickNumber: this.trickNumber,
      trumpSuit: this.trumpSuit,
      leadPlayerId: this.leadPlayerId,
      leadSuit: this.leadSuit,
      plays: this.plays.map((p) => ({
        playerId: p.playerId,
        card: p.card.toJSON(),
      })),
      winner: this.winner
        ? {
            playerId: this.winner.playerId,
            card: this.winner.card.toJSON(),
          }
        : null,
    };
  }
}

module.exports = { Trick };
