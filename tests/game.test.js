const test = require("node:test");
const assert = require("node:assert");
const { Game } = require("../server/game/Game");
const { getMaxCardsPerPlayer, getTrumpSuit } = require("../server/game/rules");
const { SUITS } = require("../server/game/Card");

test("Game - max cards per player limits", () => {
  assert.strictEqual(getMaxCardsPerPlayer(2), 13);
  assert.strictEqual(getMaxCardsPerPlayer(3), 13);
  assert.strictEqual(getMaxCardsPerPlayer(4), 13);
  assert.strictEqual(getMaxCardsPerPlayer(5), 10);
  assert.strictEqual(getMaxCardsPerPlayer(6), 8);
  assert.strictEqual(getMaxCardsPerPlayer(7), 7);
  assert.strictEqual(getMaxCardsPerPlayer(8), 6);
});

test("Game - trump suit rotation", () => {
  assert.strictEqual(getTrumpSuit(1), SUITS.SPADES);
  assert.strictEqual(getTrumpSuit(2), SUITS.DIAMONDS);
  assert.strictEqual(getTrumpSuit(3), SUITS.CLUBS);
  assert.strictEqual(getTrumpSuit(4), SUITS.HEARTS);
  assert.strictEqual(getTrumpSuit(5), SUITS.SPADES);
  assert.strictEqual(getTrumpSuit(6), SUITS.DIAMONDS);
  assert.strictEqual(getTrumpSuit(7), SUITS.CLUBS);
  assert.strictEqual(getTrumpSuit(8), SUITS.HEARTS);
  assert.strictEqual(getTrumpSuit(9), SUITS.SPADES);
  assert.strictEqual(getTrumpSuit(10), SUITS.DIAMONDS);
  assert.strictEqual(getTrumpSuit(11), SUITS.CLUBS);
  assert.strictEqual(getTrumpSuit(12), SUITS.HEARTS);
  assert.strictEqual(getTrumpSuit(13), SUITS.SPADES);
});

test("Game - starting player clockwise rotation between rounds", () => {
  const game = new Game("TEST1", 4, 4);
  const p1 = game.addPlayer("p1", "s1", "Dishant", "sock1");
  const p2 = game.addPlayer("p2", "s2", "Rahul", "sock2");
  const p3 = game.addPlayer("p3", "s3", "Amit", "sock3");
  const p4 = game.addPlayer("p4", "s4", "Jay", "sock4");

  game.start(p1.id);
  const startIdxR1 = game.currentRoundStartingPlayerIndex;
  assert.ok(startIdxR1 >= 0 && startIdxR1 < 4);

  // Check state includes startingPlayerId and startingPlayerName
  const stateR1 = game.getSanitizedState(p1.id);
  assert.strictEqual(
    stateR1.round.startingPlayerId,
    game.players[startIdxR1].id,
  );
  assert.strictEqual(
    stateR1.round.startingPlayerName,
    game.players[startIdxR1].name,
  );

  // Advance to Round 2
  game.startNextRound();
  const startIdxR2 = game.currentRoundStartingPlayerIndex;
  assert.strictEqual(startIdxR2, (startIdxR1 + 1) % 4);

  const stateR2 = game.getSanitizedState(p2.id);
  assert.strictEqual(
    stateR2.round.startingPlayerId,
    game.players[startIdxR2].id,
  );
  assert.strictEqual(
    stateR2.round.startingPlayerName,
    game.players[startIdxR2].name,
  );

  // Advance to Round 3
  game.startNextRound();
  const startIdxR3 = game.currentRoundStartingPlayerIndex;
  assert.strictEqual(startIdxR3, (startIdxR1 + 2) % 4);
});

test("Game - hand review and ready phase transition to bidding", () => {
  const game = new Game("READY1", 3, 3);
  const p1 = game.addPlayer("p1", "s1", "Alice", "sock1");
  const p2 = game.addPlayer("p2", "s2", "Bob", "sock2");
  const p3 = game.addPlayer("p3", "s3", "Charlie", "sock3");

  game.start(p1.id);

  // When round starts, phase must be WAITING_FOR_READY
  assert.strictEqual(game.currentRound.phase, "WAITING_FOR_READY");

  // Attempt to bid before ready must fail
  const earlyBid = game.submitBid(p1.id, 0);
  assert.strictEqual(earlyBid.success, false);
  assert.match(earlyBid.error, /not in bidding phase/i);

  // Players mark ready one by one
  const r1 = game.markPlayerReady(p1.id);
  assert.strictEqual(r1.success, true);
  assert.strictEqual(r1.allReady, false);
  assert.strictEqual(game.currentRound.phase, "WAITING_FOR_READY");

  const r2 = game.markPlayerReady(p2.id);
  assert.strictEqual(r2.allReady, false);

  const r3 = game.markPlayerReady(p3.id);
  assert.strictEqual(r3.allReady, true);
  assert.strictEqual(game.currentRound.phase, "BIDDING");

  // Bidding order must start with round starting player
  const startPlayer = game.players[game.currentRoundStartingPlayerIndex];
  assert.strictEqual(game.currentRound.getCurrentBidderId(), startPlayer.id);
});

test("Game - sanitized state keeps other players cards private", () => {
  const game = new Game("PRIV1", 2, 4);
  const p1 = game.addPlayer("p1", "s1", "Alice", "sock1");
  const p2 = game.addPlayer("p2", "s2", "Bob", "sock2");

  game.start(p1.id); // Deals 1 card in Round 1

  const p1State = game.getSanitizedState(p1.id);
  const p2State = game.getSanitizedState(p2.id);

  // P1 sees own hand (length 1)
  assert.ok(p1State.yourPlayer.hand);
  assert.strictEqual(p1State.yourPlayer.hand.length, 1);

  // In the public players array, hands are never included
  for (const player of p1State.players) {
    assert.strictEqual(
      player.hand,
      undefined,
      "Public player list must not contain hand array",
    );
    assert.strictEqual(player.cardCount, 1);
  }

  // P2's state gives P2 their own card, not P1's
  assert.notDeepStrictEqual(p1State.yourPlayer.hand, p2State.yourPlayer.hand);
});
