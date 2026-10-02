const { Card, SUITS, RANKS } = require("./Card");

class Deck {
  constructor() {
    this.cards = [];
    this.reset();
  }

  /**
   * Resets the deck to a standard 52-card unshuffled set.
   */
  reset() {
    this.cards = [];
    for (const suit of Object.values(SUITS)) {
      for (const rank of RANKS) {
        this.cards.push(new Card(suit, rank));
      }
    }
  }

  /**
   * Fisher-Yates shuffle algorithm.
   */
  shuffle() {
    for (let i = this.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
    }
    return this;
  }

  /**
   * Draws a card from the deck.
   * @returns {Card}
   */
  draw() {
    if (this.cards.length === 0) {
      throw new Error("Deck is empty");
    }
    return this.cards.pop();
  }

  /**
   * Deals cardsPerPlayer to each player in the given array.
   * @param {number} playerCount
   * @param {number} cardsPerPlayer
   * @returns {Array<Array<Card>>} Array of hands
   */
  deal(playerCount, cardsPerPlayer) {
    const totalRequired = playerCount * cardsPerPlayer;
    if (totalRequired > this.cards.length) {
      throw new Error(
        `Cannot deal ${totalRequired} cards from a deck with ${this.cards.length} cards`,
      );
    }

    const hands = Array.from({ length: playerCount }, () => []);
    for (let c = 0; c < cardsPerPlayer; c++) {
      for (let p = 0; p < playerCount; p++) {
        hands[p].push(this.draw());
      }
    }

    return hands;
  }

  get remaining() {
    return this.cards.length;
  }
}

module.exports = { Deck };
