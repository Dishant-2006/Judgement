const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const { Server } = require("socket.io");
const { io: ioClient } = require("socket.io-client");
const { registerSocketHandlers } = require("../server/socket/handlers");

test("E2E Multiplayer Integration - 4 players full Round 1 and Round 2 flow", async () => {
  // Ephemeral test server
  const server = http.createServer();
  const io = new Server(server, { cors: { origin: "*" } });
  registerSocketHandlers(io);

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const SERVER_URL = `http://127.0.0.1:${port}`;

  // 1. Connect 4 socket clients
  const c1 = ioClient(SERVER_URL, { forceNew: true, reconnection: false });
  const c2 = ioClient(SERVER_URL, { forceNew: true, reconnection: false });
  const c3 = ioClient(SERVER_URL, { forceNew: true, reconnection: false });
  const c4 = ioClient(SERVER_URL, { forceNew: true, reconnection: false });

  await Promise.all([
    new Promise((res) => c1.on("connect", res)),
    new Promise((res) => c2.on("connect", res)),
    new Promise((res) => c3.on("connect", res)),
    new Promise((res) => c4.on("connect", res)),
  ]);

  // 2. Client 1 (Host) creates game room
  const createRes = await new Promise((resolve) => {
    c1.emit(
      "createGame",
      { name: "Alice (Host)", minPlayers: 4, maxPlayers: 4 },
      resolve,
    );
  });
  assert.strictEqual(createRes.success, true);
  const roomCode = createRes.roomCode;
  const p1Id = createRes.playerId;

  // 3. Clients 2, 3, 4 join room
  const join2 = await new Promise((resolve) => {
    c2.emit("joinGame", { roomCode, name: "Bob" }, resolve);
  });
  const p2Id = join2.playerId;

  const join3 = await new Promise((resolve) => {
    c3.emit("joinGame", { roomCode, name: "Charlie" }, resolve);
  });
  const p3Id = join3.playerId;

  const join4 = await new Promise((resolve) => {
    c4.emit("joinGame", { roomCode, name: "David" }, resolve);
  });
  const p4Id = join4.playerId;

  const clientMap = {
    [p1Id]: c1,
    [p2Id]: c2,
    [p3Id]: c3,
    [p4Id]: c4,
  };

  const clientStates = {};
  c1.on("gameState", (s) => {
    clientStates[p1Id] = s;
  });
  c2.on("gameState", (s) => {
    clientStates[p2Id] = s;
  });
  c3.on("gameState", (s) => {
    clientStates[p3Id] = s;
  });
  c4.on("gameState", (s) => {
    clientStates[p4Id] = s;
  });

  // 4. Host starts the game
  const startRes = await new Promise((resolve) => {
    c1.emit("startGame", { roomCode }, resolve);
  });
  assert.strictEqual(startRes.success, true);

  await new Promise((r) => setTimeout(r, 100));

  // --- ROUND 1 VERIFICATION ---
  for (const pId of [p1Id, p2Id, p3Id, p4Id]) {
    const st = clientStates[pId];
    assert.strictEqual(
      st.round.roundNumber,
      1,
      "Round number must be 1 for all",
    );
    assert.strictEqual(
      st.round.cardsPerPlayer,
      1,
      "Cards per player must be 1",
    );
    assert.strictEqual(
      st.round.trumpSuit,
      "SPADES",
      "Round 1 trump must be SPADES",
    );
    assert.strictEqual(
      st.round.roundPhase,
      "WAITING_FOR_READY",
      "Must wait for players to review cards",
    );
    assert.strictEqual(
      st.yourPlayer.hand.length,
      1,
      "Each player receives exactly 1 card",
    );
  }

  const r1StarterId = clientStates[p1Id].round.startingPlayerId;
  const r1StarterName = clientStates[p1Id].round.startingPlayerName;
  assert.ok(r1StarterId, "Starting player ID must exist");

  // Verify all 4 clients agree on Round 1 starting player
  assert.strictEqual(clientStates[p2Id].round.startingPlayerId, r1StarterId);
  assert.strictEqual(clientStates[p3Id].round.startingPlayerId, r1StarterId);
  assert.strictEqual(clientStates[p4Id].round.startingPlayerId, r1StarterId);

  // Early bid attempt must be rejected by server
  const earlyBid = await new Promise((resolve) => {
    clientMap[r1StarterId].emit("submitBid", { roomCode, bid: 0 }, resolve);
  });
  assert.strictEqual(earlyBid.success, false);

  // Players mark ready after reviewing cards
  await new Promise((resolve) => c1.emit("playerReady", { roomCode }, resolve));
  await new Promise((resolve) => c2.emit("playerReady", { roomCode }, resolve));
  await new Promise((resolve) => c3.emit("playerReady", { roomCode }, resolve));
  const rReady4 = await new Promise((resolve) =>
    c4.emit("playerReady", { roomCode }, resolve),
  );
  assert.strictEqual(rReady4.allReady, true);

  await new Promise((r) => setTimeout(r, 100));

  // Now all clients should see roundPhase: BIDDING
  assert.strictEqual(clientStates[p1Id].round.roundPhase, "BIDDING");
  assert.strictEqual(clientStates[p2Id].round.roundPhase, "BIDDING");

  // Sequential Clockwise Bidding
  const r1BiddingOrder = clientStates[p1Id].round.biddingOrder;
  assert.strictEqual(
    r1BiddingOrder[0],
    r1StarterId,
    "First bidder must be Round 1 starting player",
  );

  // Player 1 in bidding order bids 0
  const b1 = await new Promise((resolve) => {
    clientMap[r1BiddingOrder[0]].emit(
      "submitBid",
      { roomCode, bid: 0 },
      resolve,
    );
  });
  assert.strictEqual(b1.success, true);

  // Player 2 in bidding order bids 0
  const b2 = await new Promise((resolve) => {
    clientMap[r1BiddingOrder[1]].emit(
      "submitBid",
      { roomCode, bid: 0 },
      resolve,
    );
  });
  assert.strictEqual(b2.success, true);

  // Player 3 in bidding order bids 0
  const b3 = await new Promise((resolve) => {
    clientMap[r1BiddingOrder[2]].emit(
      "submitBid",
      { roomCode, bid: 0 },
      resolve,
    );
  });
  assert.strictEqual(b3.success, true);

  // Player 4 (Last bidder) tries 1 -> sum = 1 (equal to round cards 1) -> MUST FAIL!
  const b4Invalid = await new Promise((resolve) => {
    clientMap[r1BiddingOrder[3]].emit(
      "submitBid",
      { roomCode, bid: 1 },
      resolve,
    );
  });
  assert.strictEqual(b4Invalid.success, false);

  // Player 4 bids 0 -> valid
  const b4Valid = await new Promise((resolve) => {
    clientMap[r1BiddingOrder[3]].emit(
      "submitBid",
      { roomCode, bid: 0 },
      resolve,
    );
  });
  assert.strictEqual(b4Valid.success, true);

  await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(clientStates[p1Id].round.roundPhase, "PLAYING");

  // Play Trick 1
  for (let i = 0; i < 4; i++) {
    const currentTurnPlayerId = clientStates[p1Id].round.currentPlayerId;
    const card = clientStates[currentTurnPlayerId].yourPlayer.hand[0];
    const playRes = await new Promise((resolve) => {
      clientMap[currentTurnPlayerId].emit(
        "playCard",
        { roomCode, cardId: card.id },
        resolve,
      );
    });
    assert.strictEqual(playRes.success, true);
    await new Promise((r) => setTimeout(r, 50));
  }

  // Wait for trick and round resolution
  await new Promise((r) => setTimeout(r, 3500));
  assert.strictEqual(clientStates[p1Id].gamePhase, "ROUND_RESULT");
  assert.strictEqual(clientStates[p2Id].gamePhase, "ROUND_RESULT");

  // --- START ROUND 2 ---
  const r2Res = await new Promise((resolve) => {
    c1.emit("nextRound", { roomCode }, resolve);
  });
  assert.strictEqual(r2Res.success, true);

  await new Promise((r) => setTimeout(r, 100));

  // Determine expected Round 2 starting player
  const playerIds = [p1Id, p2Id, p3Id, p4Id];
  const r1StarterIdx = playerIds.indexOf(r1StarterId);
  const expectedR2StarterIdx = (r1StarterIdx + 1) % 4;
  const expectedR2StarterId = playerIds[expectedR2StarterIdx];

  // Verify Round 2 state for ALL 4 clients (Host AND Non-hosts!)
  for (const pId of [p1Id, p2Id, p3Id, p4Id]) {
    const st = clientStates[pId];
    assert.strictEqual(
      st.round.roundNumber,
      2,
      `Round number must be 2 for ${pId}`,
    );
    assert.strictEqual(
      st.round.cardsPerPlayer,
      2,
      `Cards per player must be 2 for ${pId}`,
    );
    assert.strictEqual(
      st.round.trumpSuit,
      "DIAMONDS",
      `Round 2 trump must be DIAMONDS for ${pId}`,
    );
    assert.strictEqual(
      st.round.roundPhase,
      "WAITING_FOR_READY",
      `Must be in WAITING_FOR_READY for ${pId}`,
    );
    assert.strictEqual(
      st.round.startingPlayerId,
      expectedR2StarterId,
      `Round 2 starting player must be strictly rotated for ${pId}`,
    );
    assert.strictEqual(
      st.yourPlayer.hand.length,
      2,
      `Player ${pId} must receive 2 cards in Round 2`,
    );
  }

  // Ready all players for Round 2
  await new Promise((resolve) => c1.emit("playerReady", { roomCode }, resolve));
  await new Promise((resolve) => c2.emit("playerReady", { roomCode }, resolve));
  await new Promise((resolve) => c3.emit("playerReady", { roomCode }, resolve));
  await new Promise((resolve) => c4.emit("playerReady", { roomCode }, resolve));

  await new Promise((r) => setTimeout(r, 100));

  // Verify Round 2 bidding starts with Round 2 starting player
  assert.strictEqual(clientStates[p1Id].round.roundPhase, "BIDDING");
  assert.strictEqual(
    clientStates[p1Id].round.currentBidderId,
    expectedR2StarterId,
  );
  assert.strictEqual(
    clientStates[p2Id].round.currentBidderId,
    expectedR2StarterId,
  );
  assert.strictEqual(
    clientStates[p3Id].round.currentBidderId,
    expectedR2StarterId,
  );
  assert.strictEqual(
    clientStates[p4Id].round.currentBidderId,
    expectedR2StarterId,
  );

  // Clean up
  c1.disconnect();
  c2.disconnect();
  c3.disconnect();
  c4.disconnect();
  io.close();
  await new Promise((resolve) => server.close(resolve));
});
