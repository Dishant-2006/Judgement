const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { Server } = require("socket.io");
const { io: ioClient } = require("socket.io-client");
const { Game, GAME_PHASES } = require("../server/game/Game");
const { registerSocketHandlers } = require("../server/socket/handlers");

test("Early end is host-authorized, preserves scores and does not declare a winner", () => {
  const game = new Game("EARLY1");
  const host = game.addPlayer("host", "s1", "Host", "sock1");
  game.addPlayer("guest", "s2", "Guest", "sock2");
  game.start(host.id, 4);
  host.totalScore = 20;

  assert.throws(() => game.endEarly("guest"), /Only the host/);
  assert.equal(game.phase, GAME_PHASES.ROUND_ACTIVE);

  const result = game.endEarly(host.id);
  assert.equal(game.phase, GAME_PHASES.GAME_OVER);
  assert.equal(game.winner, null);
  assert.equal(result.completedRounds, 0);
  assert.equal(result.totalRounds, 4);
  assert.deepEqual(result.endedBy, { id: "host", name: "Host" });
  assert.equal(game.getSanitizedState(host.id).earlyEnd.completedRounds, 0);
  assert.equal(game.getSanitizedState(host.id).players[0].totalScore, 20);
  assert.equal(game.submitBid(host.id, 0).success, false);
  assert.equal(game.playCard(host.id, "anything").success, false);
  assert.equal(game.markPlayerReady(host.id).success, false);
  assert.throws(() => game.endEarly(host.id), /active game/);

  game.rematch(host.id);
  assert.equal(game.earlyEnd, null);
  assert.equal(game.phase, GAME_PHASES.LOBBY);
});

test("Socket early end rejects non-host and broadcasts the same ended result to the room", async (t) => {
  const server = http.createServer();
  const io = new Server(server, { cors: { origin: "*" } });
  registerSocketHandlers(io);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const host = ioClient(url, { forceNew: true, reconnection: false });
  const guest = ioClient(url, { forceNew: true, reconnection: false });
  let restoredGuest;
  t.after(async () => {
    host.close();
    guest.close();
    if (restoredGuest) restoredGuest.close();
    await new Promise((resolve) => io.close(resolve));
  });
  await Promise.all([
    new Promise((resolve) => host.once("connect", resolve)),
    new Promise((resolve) => guest.once("connect", resolve)),
  ]);

  const created = await new Promise((resolve) =>
    host.emit("createGame", { name: "Host" }, resolve),
  );
  const roomCode = created.roomCode;
  const joined = await new Promise((resolve) =>
    guest.emit("joinGame", { roomCode, name: "Guest" }, resolve),
  );
  assert.equal(joined.success, true);
  await new Promise((resolve) => host.emit("startGame", { roomCode, totalRounds: 3 }, resolve));

  const rejected = await new Promise((resolve) =>
    guest.emit("endGameEarly", { roomCode }, resolve),
  );
  assert.equal(rejected.success, false);
  assert.match(rejected.error, /Only the host/);

  const hostState = new Promise((resolve) => host.once("gameState", resolve));
  const guestState = new Promise((resolve) => guest.once("gameState", resolve));
  const endedBroadcast = new Promise((resolve) => guest.once("gameEndedEarly", resolve));
  const ended = await new Promise((resolve) => host.emit("endGameEarly", { roomCode }, resolve));
  assert.equal(ended.success, true);
  const [hostView, guestView, endedPayload] = await Promise.all([hostState, guestState, endedBroadcast]);
  assert.equal(hostView.gamePhase, GAME_PHASES.GAME_OVER);
  assert.equal(guestView.gamePhase, GAME_PHASES.GAME_OVER);
  assert.equal(hostView.earlyEnd.endedBy.id, created.playerId);
  assert.deepEqual(guestView.earlyEnd, hostView.earlyEnd);
  assert.equal(hostView.winner, null);
  assert.equal(guestView.winner, null);
  assert.deepEqual(endedPayload, hostView.earlyEnd);

  const bid = await new Promise((resolve) => guest.emit("submitBid", { roomCode, bid: 0 }, resolve));
  const card = await new Promise((resolve) => guest.emit("playCard", { roomCode, cardId: "invalid" }, resolve));
  assert.equal(bid.success, false);
  assert.equal(card.success, false);

  guest.close();
  restoredGuest = ioClient(url, { forceNew: true, reconnection: false });
  await new Promise((resolve) => restoredGuest.once("connect", resolve));
  const restored = await new Promise((resolve) =>
    restoredGuest.emit("reconnectSession", { roomCode, sessionId: joined.sessionId }, resolve),
  );
  assert.equal(restored.success, true);
  assert.equal(restored.state.gamePhase, GAME_PHASES.GAME_OVER);
  assert.deepEqual(restored.state.earlyEnd, hostView.earlyEnd);
});
