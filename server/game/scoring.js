/**
 * Scoring Module for Judgement Card Game.
 * Isolates scoring calculations to ensure easy configuration.
 */

const SCORING_MODES = Object.freeze({
  EXACT_BID: "exactBid",
  PENALTY: "penalty",
  SIMPLE: "simple",
});

const GAME_CONFIG = {
  scoringMode: process.env.SCORING_MODE || SCORING_MODES.EXACT_BID,
};

/**
 * Calculates the score earned by a player in a round.
 *
 * @param {number} bid - The number of tricks bid
 * @param {number} tricksWon - The number of tricks actually won
 * @param {string} [mode] - Optional scoring mode override
 * @returns {number} The points scored in the round
 */
function calculateScore(bid, tricksWon, mode = GAME_CONFIG.scoringMode) {
  const isExact = bid === tricksWon;

  switch (mode) {
    case SCORING_MODES.PENALTY:
      // Exact bid earns 10 + bid. Off bid loses 10 per trick difference.
      return isExact ? 10 + bid : -Math.abs(tricksWon - bid) * 10;

    case SCORING_MODES.SIMPLE:
      // Exact bid earns 10 + bid. Off bid earns only the tricks won (or 0).
      return isExact ? 10 + bid : tricksWon;

    case SCORING_MODES.EXACT_BID:
    default:
      // Standard Judgement rule: Exact bid earns 10 + bid; failed bid earns 0.
      return isExact ? 10 + bid : 0;
  }
}

module.exports = {
  calculateScore,
  SCORING_MODES,
  GAME_CONFIG,
};
