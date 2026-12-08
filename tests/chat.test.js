const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const vm = require("node:vm");
const { Server } = require("socket.io");
const { io: ioClient } = require("socket.io-client");
const { registerSocketHandlers, rooms, chatStore } = require("../server/socket/handlers");
const { ChatStore, MAX_CHAT_HISTORY } = require("../server/chat-store");

function eventOnce(socket, event, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, listener);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);
    const listener = (value) => {
      clearTimeout(timer);
      resolve(value);
    };
    socket.once(event, listener);
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} acknowledgement timed out`)), 2000);
    socket.emit(event, payload, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

async function setupServer(t) {
  const server = http.createServer();
  const io = new Server(server, { cors: { origin: "*" } });
  registerSocketHandlers(io);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const clients = [];
  t.after(async () => {
    clients.forEach((client) => client.disconnect());
    await new Promise((resolve) => io.close(resolve));
  });

  async function connect() {
    const client = ioClient(url, {
      forceNew: true,
      reconnection: false,
      transports: ["websocket"],
    });
    clients.push(client);
    await new Promise((resolve, reject) => {
      client.once("connect", resolve);
      client.once("connect_error", reject);
    });
    return client;
  }

  return { connect, clients };
}

async function createRoom(host, members = []) {
  const created = await emitAck(host, "createGame", {
    name: "Host Name",
    minPlayers: Math.max(2, members.length + 1),
    maxPlayers: 8,
  });
  assert.equal(created.success, true);
  const joined = [];
  for (let index = 0; index < members.length; index += 1) {
    const result = await emitAck(members[index], "joinGame", {
      roomCode: created.roomCode,
      name: `Player ${index + 2}`,
    });
    assert.equal(result.success, true);
    joined.push(result);
  }
  return { ...created, joined };
}

async function startGame(host, roomCode) {
  const result = await emitAck(host, "startGame", { roomCode, totalRounds: 1 });
  assert.equal(result.success, true);
}

test("room chat delivers trusted sender identity only to that room's two and four players", async (t) => {
  const { connect } = await setupServer(t);
  const players = await Promise.all([connect(), connect(), connect(), connect(), connect(), connect()]);
  const roomA = await createRoom(players[0], players.slice(1, 4));
  const roomB = await createRoom(players[4], [players[5]]);
  await startGame(players[0], roomA.roomCode);
  await startGame(players[4], roomB.roomCode);

  const roomAReceives = players.slice(0, 4).map((client) => eventOnce(client, "chat:message"));
  let roomBReceived = false;
  players[4].on("chat:message", () => { roomBReceived = true; });
  players[5].on("chat:message", () => { roomBReceived = true; });
  const response = await emitAck(players[0], "chat:send", {
    message: "Hello table",
    roomCode: roomB.roomCode,
    senderId: "forged-id",
    senderName: "Impersonated Player",
    timestamp: 0,
  });
  assert.equal(response.success, true);
  const delivered = await Promise.all(roomAReceives);
  assert.ok(delivered.every((message) => message.id === delivered[0].id));
  assert.equal(delivered[0].senderId, roomA.playerId);
  assert.equal(delivered[0].senderName, "Host Name");
  assert.equal(delivered[0].text, "Hello table");
  assert.equal(typeof delivered[0].timestamp, "number");
  assert.notEqual(delivered[0].timestamp, 0);
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(roomBReceived, false);

  const twoPlayerReceives = [eventOnce(players[4], "chat:message"), eventOnce(players[5], "chat:message")];
  await emitAck(players[4], "chat:send", { message: "Two-player room" });
  const twoPlayerMessages = await Promise.all(twoPlayerReceives);
  assert.ok(twoPlayerMessages.every((message) => message.senderId === roomB.playerId));
  assert.equal(twoPlayerMessages[0].text, "Two-player room");
});

test("chat validates membership, empty and long messages, and limits sends to five per five seconds", async (t) => {
  const { connect } = await setupServer(t);
  const host = await connect();
  const guest = await connect();
  const stranger = await connect();
  const room = await createRoom(host, [guest]);
  await startGame(host, room.roomCode);

  const invalidMembership = await emitAck(stranger, "chat:send", { message: "hello" });
  assert.equal(invalidMembership.code, "NOT_IN_ROOM");
  const empty = await emitAck(guest, "chat:send", { message: "  \n " });
  assert.equal(empty.code, "EMPTY_MESSAGE");
  const tooLong = await emitAck(guest, "chat:send", { message: "x".repeat(301) });
  assert.equal(tooLong.code, "MESSAGE_TOO_LONG");
  const maxLength = await emitAck(guest, "chat:send", { message: "x".repeat(300) });
  assert.equal(maxLength.success, true);

  for (let i = 0; i < 4; i += 1) {
    const sent = await emitAck(guest, "chat:send", { message: `message ${i}` });
    assert.equal(sent.success, true);
  }
  const rateError = eventOnce(guest, "chat:error");
  const limited = await emitAck(guest, "chat:send", { message: "one too many" });
  assert.equal(limited.code, "RATE_LIMITED");
  assert.equal((await rateError).code, "RATE_LIMITED");
});

test("recent room history restores on reconnect without mixing rooms or duplicating entries", async (t) => {
  const { connect } = await setupServer(t);
  const host = await connect();
  const player = await connect();
  const otherHost = await connect();
  const otherPlayer = await connect();
  const room = await createRoom(host, [player]);
  const otherRoom = await createRoom(otherHost, [otherPlayer]);
  await startGame(host, room.roomCode);
  await startGame(otherHost, otherRoom.roomCode);

  const received = eventOnce(player, "chat:message");
  await emitAck(host, "chat:send", { message: "Saved in room one" });
  await received;
  const secondReceived = eventOnce(player, "chat:message");
  await emitAck(host, "chat:send", { message: "Second in order" });
  await secondReceived;
  player.disconnect();
  await new Promise((resolve) => setTimeout(resolve, 25));

  const restored = await connect();
  const historyEvent = eventOnce(restored, "chat:history");
  const result = await emitAck(restored, "reconnectSession", {
    roomCode: room.roomCode,
    sessionId: room.joined[0].sessionId,
  });
  assert.equal(result.success, true);
  const history = await historyEvent;
  assert.equal(history.length, 2);
  assert.equal(history[0].text, "Saved in room one");
  assert.equal(history[1].text, "Second in order");
  assert.equal(chatStore.get(otherRoom.roomCode).length, 0);

  const nextMessage = eventOnce(restored, "chat:message");
  await emitAck(host, "chat:send", { message: "After reconnect" });
  assert.equal((await nextMessage).text, "After reconnect");
  assert.equal(chatStore.get(room.roomCode).length, 3);
});

test("chat history is capped at 100 messages and removed when its room is destroyed", () => {
  const store = new ChatStore();
  for (let index = 0; index < MAX_CHAT_HISTORY + 7; index += 1) {
    store.add("ROOM1", { text: String(index) });
  }
  assert.equal(store.get("ROOM1").length, MAX_CHAT_HISTORY);
  assert.equal(store.get("ROOM1")[0].text, "7");
  store.deleteRoom("ROOM1");
  assert.deepEqual(store.get("ROOM1"), []);
});

test("destroying an empty room clears its retained chat history", async (t) => {
  const { connect } = await setupServer(t);
  const host = await connect();
  const guest = await connect();
  const room = await createRoom(host, [guest]);
  await startGame(host, room.roomCode);
  await emitAck(host, "chat:send", { message: "This room will close" });
  assert.equal(chatStore.get(room.roomCode).length, 1);

  const rematch = await emitAck(host, "requestRematch", { roomCode: room.roomCode });
  assert.equal(rematch.success, true);
  await emitAck(host, "leaveGame", { roomCode: room.roomCode });
  await emitAck(guest, "leaveGame", { roomCode: room.roomCode });
  assert.equal(rooms.has(room.roomCode), false);
  assert.deepEqual(chatStore.get(room.roomCode), []);
});

test("chat message DOM rendering treats markup as plain text", () => {
  class FakeElement {
    constructor(tagName) {
      this.tagName = tagName;
      this.children = [];
      this.dataset = {};
      this.classNames = new Set();
      this.classList = { add: (name) => this.classNames.add(name) };
    }
    append(...nodes) { this.children.push(...nodes); }
  }

  const window = {};
  const source = fs.readFileSync(path.join(__dirname, "../client/js/chat.js"), "utf8");
  vm.runInNewContext(source, {
    window,
    document: { createElement: (tagName) => new FakeElement(tagName) },
  });
  const controller = window.chatController;
  controller.playerId = "player-1";
  controller.messageList = new FakeElement("ol");
  const payload = "<img src=x onerror=alert(1)>";
  controller.appendMessage({
    id: "m1",
    senderId: "player-2",
    senderName: "<b>Guest</b>",
    text: payload,
    timestamp: 1760000000000,
  }, null, false);

  const [meta, body] = controller.messageList.children[0].children;
  assert.equal(meta.children[0].textContent, "<b>Guest</b>");
  assert.equal(body.textContent, payload);
  assert.equal(body.innerHTML, undefined);
  assert.equal(body.children.length, 0);
});
