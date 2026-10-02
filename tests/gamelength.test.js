/**
 * Tests for custom game length (totalRounds) feature.
 */

const test = require("node:test");
const assert = require("node:assert");
const { Game, GAME_PHASES } = require("../server/game/Game");

// ---------------------------------------------------------------------------
// Helper: simulate one round. Picks a legal card for each player.
// ---------------------------------------------------------------------------
function playFullRoundOnGame(game) {
  const round = game.currentRound;

  // Mark all players ready
  for (const p of game.players) {
    game.markPlayerReady(p.id);
  }

  const cardsPerPlayer = round.cardsPerPlayer;
  const biddingOrder = round.biddingOrder;

  // Submit bids: everyone bids 0 (safe: forbidden bid for last bidder = cardsPerPlayer, not 0)
  for (let i = 0; i < biddingOrder.length; i++) {
    const pId = biddingOrder[i];
    const res = game.submitBid(pId, 0);
    assert.strictEqual(res.success, true, `Bid 0 by player ${pId} in round ${game.roundNumber} failed: ${res.error}`);
  }

  // Helper: pick a legal card for a player given current trick lead suit
  function pickLegalCard(player) {
    const hand = player.hand;
    const trick = game.currentRound.currentTrick;
    const leadSuit = trick ? trick.leadSuit : null;
    if (leadSuit) {
      const suitMatch = hand.find((c) => c.suit === leadSuit);
      if (suitMatch) return suitMatch;
    }
    return hand[0]; // No lead suit or no matching card — play anything
  }

  // Play all tricks
  for (let t = 0; t < cardsPerPlayer; t++) {
    for (let step = 0; step < game.players.length; step++) {
      const currentPlayerId = round.getCurrentPlayerId(game.players);
      const currentPlayer = game.players.find((p) => p.id === currentPlayerId);
      assert.ok(currentPlayer, `No current player in trick ${t}, step ${step}`);
      const card = pickLegalCard(currentPlayer);
      assert.ok(card, `Player ${currentPlayer.name} has no card to play`);
      const res = game.playCard(currentPlayerId, card.id);
      assert.strictEqual(res.success, true, `playCard failed round=${game.roundNumber} trick=${t} step=${step}: ${res.error}`);

      if (res.trickComplete) {
        const trickRes = game.resolveCurrentTrick();
        if (trickRes.roundComplete) {
          return trickRes;
        }
        game.startNextTrick(trickRes.winnerId);
        break;
      }
    }
  }
  return { roundComplete: true };
}

// ---------------------------------------------------------------------------
// Test 1: 4-round game stops at Round 4, GAME_OVER, no Round 5
// ---------------------------------------------------------------------------
test("Game - 4-round game: stops after Round 4, GAME_OVER", () => {
  const game = new Game("G4", 2, 4);
  const p1 = game.addPlayer("p1", "s1", "Alice", "sock1");
  const p2 = game.addPlayer("p2", "s2", "Bob", "sock2");
  const p3 = game.addPlayer("p3", "s3", "Charlie", "sock3");
  const p4 = game.addPlayer("p4", "s4", "David", "sock4");

  game.start(p1.id, 4);

  assert.strictEqual(game.totalRounds, 4, "totalRounds must be 4");
  assert.strictEqual(game.roundNumber, 1);
  assert.strictEqual(game.phase, GAME_PHASES.ROUND_ACTIVE);

  // Rounds 1-3: play and advance
  for (let r = 1; r <= 3; r++) {
    assert.strictEqual(game.roundNumber, r);
    playFullRoundOnGame(game);
    assert.notStrictEqual(game.phase, GAME_PHASES.GAME_OVER, `Should not be GAME_OVER after Round ${r}`);
    game.startNextRound();
  }

  // Round 4 (final)
  assert.strictEqual(game.roundNumber, 4);
  playFullRoundOnGame(game);

  assert.strictEqual(game.phase, GAME_PHASES.GAME_OVER, "Phase must be GAME_OVER after Round 4");
  assert.ok(game.winner, "Winner must be set");
  assert.ok(Array.isArray(game.winner.winners) && game.winner.winners.length > 0);

  // Actions after GAME_OVER must be rejected
  const bidRej = game.submitBid("p1", 0);
  assert.strictEqual(bidRej.success, false);
  assert.match(bidRej.error, /game is over/i);

  const readyRej = game.markPlayerReady("p1");
  assert.strictEqual(readyRej.success, false);

  const cardRej = game.playCard("p1", "any-card-id");
  assert.strictEqual(cardRej.success, false);

  // Sanitized state
  const st = game.getSanitizedState(p1.id);
  assert.strictEqual(st.gamePhase, GAME_PHASES.GAME_OVER);
  assert.ok(st.winner);
  assert.strictEqual(st.totalRounds, 4);
});

// ---------------------------------------------------------------------------
// Test 2: 6-round game stops after Round 6, no Round 7
// ---------------------------------------------------------------------------
test("Game - 6-round game: stops after Round 6, no Round 7", () => {
  const game = new Game("G6", 2, 4);
  const p1 = game.addPlayer("p1", "s1", "Alice", "sock1");
  const p2 = game.addPlayer("p2", "s2", "Bob", "sock2");
  const p3 = game.addPlayer("p3", "s3", "Charlie", "sock3");
  const p4 = game.addPlayer("p4", "s4", "David", "sock4");

  game.start(p1.id, 6);
  assert.strictEqual(game.totalRounds, 6);

  for (let r = 1; r <= 6; r++) {
    if (r > 1) {
      assert.notStrictEqual(game.phase, GAME_PHASES.GAME_OVER, `Not GAME_OVER before Round ${r}`);
      game.startNextRound();
    }
    assert.strictEqual(game.roundNumber, r);
    playFullRoundOnGame(game);
  }

  assert.strictEqual(game.phase, GAME_PHASES.GAME_OVER, "GAME_OVER after Round 6");
  assert.ok(game.winner);
  assert.strictEqual(game.roundNumber, 6);
});

// ---------------------------------------------------------------------------
// Test 3: Server clamps totalRounds to max allowed by player count
// ---------------------------------------------------------------------------
test("Game - server clamps totalRounds to max possible", () => {
  const game = new Game("CLAMP", 2, 4);
  game.addPlayer("p1", "s1", "Alice", "sock1");
  game.addPlayer("p2", "s2", "Bob", "sock2");
  game.addPlayer("p3", "s3", "Charlie", "sock3");
  game.addPlayer("p4", "s4", "David", "sock4");

  // max for 4 players = min(13, floor(52/4)) = 13
  game.start("p1", 999);
  assert.strictEqual(game.totalRounds, 13, "Should clamp 999 to 13 for 4 players");
});

// ---------------------------------------------------------------------------
// Test 4: Rematch resets game state including totalRounds
// ---------------------------------------------------------------------------
test("Game - rematch resets totalRounds to 0 for fresh selection", () => {
  const game = new Game("REMATCH1", 2, 2);
  const p1 = game.addPlayer("p1", "s1", "Alice", "sock1");
  const p2 = game.addPlayer("p2", "s2", "Bob", "sock2");

  game.start(p1.id, 3);
  assert.strictEqual(game.totalRounds, 3);

  // Fast-forward to GAME_OVER
  game.phase = GAME_PHASES.GAME_OVER;
  game.winner = { score: 10, winners: [{ id: p1.id, name: p1.name }], isTie: false };

  game.rematch(p1.id);

  assert.strictEqual(game.phase, GAME_PHASES.LOBBY);
  assert.strictEqual(game.totalRounds, 0, "totalRounds must reset to 0");
  assert.strictEqual(game.roundNumber, 0);
  assert.strictEqual(game.winner, null);

  // Can start fresh game with different round count
  game.start(p1.id, 5);
  assert.strictEqual(game.totalRounds, 5);
});
