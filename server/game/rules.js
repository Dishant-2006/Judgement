const { SUITS, Card } = require("./Card");

const TRUMP_ROTATION = Object.freeze([
  SUITS.SPADES,
  SUITS.DIAMONDS,
  SUITS.CLUBS,
  SUITS.HEARTS,
]);

/**
 * Returns the trump suit for a given 1-indexed round number.
 *
 * Round 1 -> SPADES
 * Round 2 -> DIAMONDS
 * Round 3 -> CLUBS
 * Round 4 -> HEARTS
 * Round 5 -> SPADES...
 *
 * @param {number} roundNumber - 1-indexed round number
 * @returns {string} One of SUITS
 */
function getTrumpSuit(roundNumber) {
  if (roundNumber < 1) {
    throw new Error("Round number must be >= 1");
  }
  const index = (roundNumber - 1) % TRUMP_ROTATION.length;
  return TRUMP_ROTATION[index];
}

/**
 * Computes maximum cards per player according to game rules.
 * maxCards = min(13, floor(52 / playerCount))
 *
 * @param {number} playerCount
 * @returns {number}
 */
function getMaxCardsPerPlayer(playerCount) {
  if (playerCount < 2) {
    throw new Error("Player count must be at least 2");
  }
  return Math.min(13, Math.floor(52 / playerCount));
}

/**
 * Validates a submitted bid.
 *
 * @param {number} bid - Submitted bid
 * @param {number} cardsPerPlayer - Total cards in current round
 * @param {Array<number>} currentBids - Array of already accepted bids in this round
 * @param {boolean} isLastBidder - Whether this is the last player to bid
 * @returns {{ valid: boolean, error?: string, forbiddenBid?: number | null }}
 */
function validateBid(bid, cardsPerPlayer, currentBids, isLastBidder) {
  if (typeof bid !== "number" || !Number.isInteger(bid)) {
    return { valid: false, error: "Bid must be an integer." };
  }

  if (bid < 0 || bid > cardsPerPlayer) {
    return {
      valid: false,
      error: `Bid must be between 0 and ${cardsPerPlayer}.`,
    };
  }

  const currentSum = currentBids.reduce((sum, b) => sum + b, 0);
  const forbiddenBid = cardsPerPlayer - currentSum;

  if (isLastBidder) {
    if (currentSum + bid === cardsPerPlayer) {
      return {
        valid: false,
        error: `Invalid bid. Total bids cannot equal ${cardsPerPlayer}. You cannot bid ${bid}.`,
        forbiddenBid,
      };
    }
  }

  return {
    valid: true,
    forbiddenBid:
      isLastBidder && forbiddenBid >= 0 && forbiddenBid <= cardsPerPlayer
        ? forbiddenBid
        : null,
  };
}

/**
 * Validates whether a card can be legally played.
 *
 * @param {Array<Card>} playerHand - The player's current hand
 * @param {Card|string} cardOrId - The Card instance or card ID to play
 * @param {string|null} leadSuit - The lead suit of the current trick, or null if leading
 * @returns {{ valid: boolean, error?: string, card?: Card }}
 */
function validateCardPlay(playerHand, cardOrId, leadSuit) {
  if (!playerHand || playerHand.length === 0) {
    return { valid: false, error: "Player hand is empty." };
  }

  const cardId = typeof cardOrId === "string" ? cardOrId : cardOrId.id;
  const cardInHand = playerHand.find((c) => c.id === cardId);

  if (!cardInHand) {
    return { valid: false, error: "You do not own this card." };
  }

  // If this is the first card in the trick, any card in hand is valid
  if (!leadSuit) {
    return { valid: true, card: cardInHand };
  }

  // Check if player has any cards of the lead suit
  const hasLeadSuit = playerHand.some((c) => c.suit === leadSuit);

  if (hasLeadSuit && cardInHand.suit !== leadSuit) {
    return {
      valid: false,
      error: `You must follow suit (${leadSuit}).`,
    };
  }

  return { valid: true, card: cardInHand };
}

/**
 * Determines the winner of a completed trick.
 *
 * Priority:
 * 1. Highest rank trump card.
 * 2. If no trump played, highest rank card of lead suit.
 *
 * @param {Array<{ playerId: string, card: Card }>} plays - Ordered list of plays
 * @param {string} trumpSuit - Trump suit for the round
 * @param {string} leadSuit - Lead suit for this trick
 * @returns {{ playerId: string, card: Card, index: number }}
 */
function determineTrickWinner(plays, trumpSuit, leadSuit) {
  if (!plays || plays.length === 0) {
    throw new Error("Cannot determine winner of empty trick");
  }

  const trumpPlays = plays.filter((p) => p.card.suit === trumpSuit);

  if (trumpPlays.length > 0) {
    // Highest rank trump wins
    let bestPlay = trumpPlays[0];
    for (let i = 1; i < trumpPlays.length; i++) {
      if (trumpPlays[i].card.value > bestPlay.card.value) {
        bestPlay = trumpPlays[i];
      }
    }
    const index = plays.indexOf(bestPlay);
    return { ...bestPlay, index };
  }

  // No trump played -> Highest rank of lead suit wins
  const leadPlays = plays.filter((p) => p.card.suit === leadSuit);
  if (leadPlays.length === 0) {
    // Fallback: first card played
    return { ...plays[0], index: 0 };
  }

  let bestLead = leadPlays[0];
  for (let i = 1; i < leadPlays.length; i++) {
    if (leadPlays[i].card.value > bestLead.card.value) {
      bestLead = leadPlays[i];
    }
  }
  const index = plays.indexOf(bestLead);
  return { ...bestLead, index };
}

module.exports = {
  TRUMP_ROTATION,
  getTrumpSuit,
  getMaxCardsPerPlayer,
  validateBid,
  validateCardPlay,
  determineTrickWinner,
};
