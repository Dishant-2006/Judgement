/**
 * Card representation for the Judgement Card Game.
 */

const SUITS = Object.freeze({
  SPADES: "SPADES",
  DIAMONDS: "DIAMONDS",
  CLUBS: "CLUBS",
  HEARTS: "HEARTS",
});

const SUIT_SYMBOLS = Object.freeze({
  SPADES: "♠",
  DIAMONDS: "♦",
  CLUBS: "♣",
  HEARTS: "♥",
});

const SUIT_COLORS = Object.freeze({
  SPADES: "black",
  DIAMONDS: "red",
  CLUBS: "black",
  HEARTS: "red",
});

const RANKS = Object.freeze([
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
  "A",
]);

const RANK_VALUES = Object.freeze({
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  6: 6,
  7: 7,
  8: 8,
  9: 9,
  10: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
});

class Card {
  /**
   * @param {string} suit - One of SUITS
   * @param {string} rank - One of RANKS
   */
  constructor(suit, rank) {
    if (!SUITS[suit]) {
      throw new Error(`Invalid suit: ${suit}`);
    }
    if (!RANK_VALUES[rank]) {
      throw new Error(`Invalid rank: ${rank}`);
    }

    this.suit = suit;
    this.rank = rank;
    this.value = RANK_VALUES[rank];
    this.id = `${suit}_${rank}`;
  }

  get symbol() {
    return SUIT_SYMBOLS[this.suit];
  }

  get color() {
    return SUIT_COLORS[this.suit];
  }

  toString() {
    return `${this.symbol}${this.rank}`;
  }

  toJSON() {
    return {
      id: this.id,
      suit: this.suit,
      rank: this.rank,
      value: this.value,
      symbol: this.symbol,
      color: this.color,
    };
  }

  static fromJSON(data) {
    if (!data || !data.suit || !data.rank) {
      throw new Error("Invalid card data");
    }
    return new Card(data.suit, data.rank);
  }

  equals(otherCard) {
    if (!otherCard) return false;
    return this.id === otherCard.id;
  }
}

module.exports = {
  Card,
  SUITS,
  SUIT_SYMBOLS,
  SUIT_COLORS,
  RANKS,
  RANK_VALUES,
};
