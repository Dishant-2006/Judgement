const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

test("Client HTML Structure - Bidding UI and Hand Dock Layout", () => {
  const htmlPath = path.join(__dirname, "../client/index.html");
  const html = fs.readFileSync(htmlPath, "utf8");

  // 1. Verify modal-bidding is NOT a full-screen modal overlay
  assert.ok(
    !html.includes('<div id="modal-bidding" class="modal-overlay">'),
    "modal-bidding must not be a blocking full-screen modal overlay"
  );

  // 2. Verify integrated bidding panel exists inside table-felt
  assert.ok(
    html.includes('id="bidding-panel-container"'),
    "bidding-panel-container must exist in index.html"
  );
  assert.ok(
    html.includes('id="bid-buttons-grid"'),
    "bid-buttons-grid must exist for direct bid chip buttons"
  );
  assert.ok(
    html.includes('id="btn-confirm-bid"'),
    "btn-confirm-bid must exist for submitting bids"
  );

  // 3. Verify Ready button prompt
  assert.ok(
    html.includes('id="btn-player-ready"'),
    "btn-player-ready must exist"
  );
  assert.ok(
    html.includes("👍 I'M READY"),
    "Ready button must have label '👍 I'M READY'"
  );

  // 4. Verify player hand dock is separate from table-felt
  assert.ok(
    html.includes('class="player-hand-dock"'),
    "player-hand-dock must exist"
  );
  assert.ok(
    html.includes('id="hand-cards-row"'),
    "hand-cards-row must exist inside player hand dock"
  );

  // 5. Verify Audio and Settings controls
  assert.ok(
    html.includes('id="toggle-music"'),
    "toggle-music must exist in settings"
  );
  assert.ok(
    html.includes('id="slider-music-volume"'),
    "slider-music-volume must exist in settings"
  );
  assert.ok(
    html.includes('id="toggle-sound"'),
    "toggle-sound must exist in settings"
  );
  assert.ok(
    html.includes('id="slider-sfx-volume"'),
    "slider-sfx-volume must exist in settings"
  );
  assert.ok(
    html.includes('id="toggle-animations"'),
    "toggle-animations must exist in settings"
  );
  assert.ok(
    html.includes('id="audio-unlock-pill"'),
    "audio-unlock-pill must exist in HUD"
  );
});

test("Client JavaScript - Card Utilities (CardUtils)", () => {
  // Load CardUtils
  const cardsJs = fs.readFileSync(
    path.join(__dirname, "../client/js/cards.js"),
    "utf8"
  );

  // Run in a lightweight sandbox
  const sandbox = {
    window: {},
    document: {
      createElement: (tag) => {
        const el = {
          tagName: tag,
          className: "",
          classList: {
            add(c) {
              el.className = (el.className + " " + c).trim();
            },
            contains(c) {
              return el.className.split(" ").includes(c);
            },
          },
          dataset: {},
          style: {
            setProperty() {},
          },
          addEventListener() {},
          innerHTML: "",
        };
        return el;
      },
    },
  };

  const fn = new Function("window", "document", cardsJs);
  fn(sandbox.window, sandbox.document);

  const { createCardElement, sortHand } = sandbox.window.CardUtils;
  assert.strictEqual(typeof createCardElement, "function");
  assert.strictEqual(typeof sortHand, "function");

  // Test createCardElement
  const cardObj = {
    id: "CLUBS_A",
    suit: "CLUBS",
    rank: "A",
    symbol: "♣",
    color: "black",
    value: 14,
  };

  const el = createCardElement(cardObj, {
    isPlayable: true,
    isSelected: true,
    dealIndex: 2,
  });

  assert.ok(el.className.includes("playable"));
  assert.ok(el.className.includes("selected"));
  assert.ok(el.className.includes("deal-animate"));

  // Test sortHand
  const unsorted = [
    { id: "HEARTS_10", suit: "HEARTS", value: 10 },
    { id: "SPADES_A", suit: "SPADES", value: 14 },
    { id: "DIAMONDS_5", suit: "DIAMONDS", value: 5 },
    { id: "SPADES_2", suit: "SPADES", value: 2 },
  ];
  const sorted = sortHand(unsorted);

  // Spades first, then Diamonds, then Hearts; within suit by value ascending
  assert.strictEqual(sorted[0].id, "SPADES_2");
  assert.strictEqual(sorted[1].id, "SPADES_A");
  assert.strictEqual(sorted[2].id, "DIAMONDS_5");
  assert.strictEqual(sorted[3].id, "HEARTS_10");
});

test("Client JavaScript - Audio Settings and SoundManager", () => {
  const audioJs = fs.readFileSync(
    path.join(__dirname, "../client/js/audio.js"),
    "utf8"
  );

  const storageMock = {};
  const sandbox = {
    window: {
      addEventListener() {},
    },
    document: {
      body: {
        classList: {
          toggle() {},
        },
      },
      getElementById() {
        return null;
      },
    },
    localStorage: {
      getItem(key) {
        return storageMock[key] || null;
      },
      setItem(key, val) {
        storageMock[key] = String(val);
      },
    },
  };

  const fn = new Function("window", "document", "localStorage", audioJs);
  fn(sandbox.window, sandbox.document, sandbox.localStorage);

  const sm = sandbox.window.soundManager;
  assert.ok(sm, "soundManager must be instantiated on window");

  // Test settings persistence
  sm.setMusicVolume(0.5);
  sm.setSfxVolume(0.8);
  sm.setMusicEnabled(false);
  sm.setSfxEnabled(true);
  sm.setAnimationsEnabled(false);

  const saved = JSON.parse(storageMock["judgement_audio_settings"]);
  assert.strictEqual(saved.musicVolume, 0.5);
  assert.strictEqual(saved.sfxVolume, 0.8);
  assert.strictEqual(saved.musicEnabled, false);
  assert.strictEqual(saved.sfxEnabled, true);
  assert.strictEqual(saved.animationsEnabled, false);

  // Test duplicate sound filter state transitions
  let yourTurnCalls = 0;
  sm.playYourTurn = () => {
    yourTurnCalls++;
  };

  const state1 = {
    yourPlayer: { id: "p1" },
    round: {
      roundPhase: "BIDDING",
      currentBidderId: "p2",
    },
  };
  sm.handleStateTransitions(state1);
  assert.strictEqual(yourTurnCalls, 0, "No your-turn sound when someone else is bidding");

  const state2 = {
    yourPlayer: { id: "p1" },
    round: {
      roundPhase: "BIDDING",
      currentBidderId: "p1", // Transition to p1!
    },
  };
  sm.handleStateTransitions(state2);
  assert.strictEqual(yourTurnCalls, 1, "your-turn sound triggers on transition to p1");

  // Repeated state update with same currentBidderId should NOT re-trigger sound
  sm.handleStateTransitions(state2);
  assert.strictEqual(yourTurnCalls, 1, "Duplicate state does NOT re-trigger your-turn sound");
});

test("CRITICAL ACCEPTANCE TEST - Player Cards Remain Visible During Ready and Bidding", () => {
  // Build a lightweight DOM environment with all necessary elements
  const elements = new Map();

  function makeEl(id, tagName = "div") {
    const el = {
      id,
      tagName,
      className: "",
      classList: {
        add(c) {
          el.className = (el.className + " " + c).trim();
        },
        remove(c) {
          el.className = el.className
            .split(" ")
            .filter((x) => x !== c)
            .join(" ");
        },
        contains(c) {
          return el.className.split(" ").includes(c);
        },
        toggle(c, force) {
          if (force) this.add(c);
          else this.remove(c);
        },
      },
      style: {
        setProperty(k, v) {
          this[k] = v;
        },
      },
      children: [],
      innerText: "",
      _innerHTML: "",
      set innerHTML(val) {
        this._innerHTML = val;
        if (val === "") {
          this.children = [];
        }
      },
      get innerHTML() {
        return this._innerHTML;
      },
      dataset: {},
      disabled: false,
      title: "",
      appendChild(child) {
        this.children.push(child);
      },
      addEventListener(evt, fn) {
        this[`_on_${evt}`] = fn;
      },
      closest() {
        return null;
      },
    };
    elements.set(id, el);
    return el;
  }

  // Create required DOM elements
  const tableFelt = makeEl("table-felt");
  const readyPromptContainer = makeEl("ready-prompt-container");
  const readyRoundInfo = makeEl("ready-round-info");
  const btnPlayerReady = makeEl("btn-player-ready", "button");
  const readyStatusText = makeEl("ready-status-text");

  const biddingPanelContainer = makeEl("bidding-panel-container");
  const biddingRoundTitle = makeEl("bidding-round-title");
  const biddingStarterInfo = makeEl("bidding-starting-player-info");
  const biddingTableBody = makeEl("bidding-table-body");
  const biddingCurrentTotal = makeEl("bidding-current-total");
  const biddingTurnPrompt = makeEl("bidding-turn-prompt");
  const biddingTurnText = makeEl("bidding-turn-text");
  const biddingWaitingName = makeEl("bidding-waiting-name");
  const biddingActiveControls = makeEl("bidding-active-controls");
  const bidButtonsGrid = makeEl("bid-buttons-grid");
  const forbiddenBidAlert = makeEl("forbidden-bid-alert");
  const btnConfirmBid = makeEl("btn-confirm-bid", "button");
  const biddingSubmittedBadge = makeEl("bidding-submitted-badge");
  const biddingSubmittedVal = makeEl("bidding-submitted-val");

  const handCardsRow = makeEl("hand-cards-row");
  const yourPlayerStats = makeEl("your-player-stats");
  const btnPlayCard = makeEl("btn-play-card", "button");
  const turnBanner = makeEl("turn-banner");
  const opponentsLayer = makeEl("opponents-layer");
  const trickPlaysContainer = makeEl("trick-plays-container");
  const trickCenter = makeEl("trick-center");
  const liveScorecard = makeEl("live-scorecard");
  const liveScorecardRows = makeEl("live-scorecard-rows");

  const doc = {
    getElementById(id) {
      return elements.get(id) || null;
    },
    querySelectorAll() {
      return [];
    },
    createElement(tag) {
      return makeEl("temp_" + Math.random(), tag);
    },
    body: makeEl("body"),
  };

  const win = {
    addEventListener() {},
  };

  // Load Cards, Audio, UI, Game
  const cardsJs = fs.readFileSync(path.join(__dirname, "../client/js/cards.js"), "utf8");
  const audioJs = fs.readFileSync(path.join(__dirname, "../client/js/audio.js"), "utf8");
  const uiJs = fs.readFileSync(path.join(__dirname, "../client/js/ui.js"), "utf8");
  const gameJs = fs.readFileSync(path.join(__dirname, "../client/js/game.js"), "utf8");

  new Function("window", "document", cardsJs)(win, doc);
  new Function("window", "document", "localStorage", audioJs)(win, doc, {
    getItem() { return null; },
    setItem() {},
  });
  new Function("window", "document", uiJs)(win, doc);
  new Function("window", "document", gameJs)(win, doc);

  const gc = win.gameController;
  const uc = win.uiController;
  assert.ok(gc && uc, "Controllers must be instantiated");

  // Initial Game State: Round 1 (1 card: A♣ held by local player 'Dhsh')
  const cardAceClubs = {
    id: "CLUBS_A",
    suit: "CLUBS",
    rank: "A",
    symbol: "♣",
    color: "black",
    value: 14,
  };

  const gameState = {
    roomCode: "TEST1",
    gamePhase: "ROUND_ACTIVE",
    totalRounds: 13,
    players: [
      { id: "p1", name: "Dhsh", totalScore: 0, connected: true },
      { id: "p2", name: "asdfg", totalScore: 0, connected: true },
    ],
    yourPlayer: {
      id: "p1",
      name: "Dhsh",
      totalScore: 0,
      hand: [cardAceClubs],
      bid: null,
      tricksWon: 0,
    },
    round: {
      roundNumber: 1,
      cardsPerPlayer: 1,
      trumpSuit: "SPADES",
      startingPlayerId: "p1",
      startingPlayerName: "Dhsh",
      roundPhase: "WAITING_FOR_READY",
      readyPlayers: [],
      isReady: false,
      bids: {},
      biddingOrder: ["p1", "p2"],
      currentBidderId: "p1",
      forbiddenBid: null,
    },
  };

  // 1. Render WAITING_FOR_READY phase
  gc.renderGame(gameState);

  // Assert ready prompt is visible and hand contains A♣
  assert.strictEqual(readyPromptContainer.style.display, "block", "Ready prompt must be shown");
  assert.strictEqual(biddingPanelContainer.style.display, "none", "Bidding panel must be hidden during ready");
  assert.strictEqual(handCardsRow.children.length, 1, "Player hand MUST contain 1 card");
  assert.strictEqual(handCardsRow.children[0].dataset.cardId, "CLUBS_A", "Hand contains A♣");
  assert.ok(handCardsRow.children[0].innerHTML.includes("A"), "Card rank A is rendered");
  assert.ok(handCardsRow.children[0].innerHTML.includes("♣"), "Card suit ♣ is rendered");

  // 2. Player marks ready
  gameState.round.readyPlayers = ["p1"];
  gameState.round.isReady = true;
  gc.renderGame(gameState);

  assert.strictEqual(btnPlayerReady.disabled, true, "Ready button disabled after click");
  assert.strictEqual(btnPlayerReady.innerText, "✓ READY", "Button shows '✓ READY'");
  // Hand MUST STILL be visible!
  assert.strictEqual(handCardsRow.children.length, 1, "Hand cards MUST still be visible after clicking ready");
  assert.strictEqual(handCardsRow.children[0].dataset.cardId, "CLUBS_A", "A♣ is still in hand");

  // 3. All players ready -> Server transitions to BIDDING phase!
  gameState.round.roundPhase = "BIDDING";
  gameState.round.readyPlayers = ["p1", "p2"];
  gc.renderGame(gameState);

  // Assert:
  // - Ready prompt container is hidden
  assert.strictEqual(readyPromptContainer.style.display, "none", "Ready prompt hidden during bidding");
  // - Bidding panel container is DISPLAYED in the table
  assert.strictEqual(biddingPanelContainer.style.display, "block", "Bidding panel must be visible");
  // - CRITICAL: PLAYER CARDS ARE STILL CLEARLY VISIBLE!
  assert.strictEqual(handCardsRow.children.length, 1, "PLAYER CARDS MUST REMAIN VISIBLE DURING BIDDING");
  assert.strictEqual(handCardsRow.children[0].dataset.cardId, "CLUBS_A", "Player still clearly sees A♣");

  // Assert Bidding UI information
  assert.ok(biddingRoundTitle.innerText.includes("Round 1"), "Shows Round 1");
  assert.ok(biddingRoundTitle.innerText.includes("1 Card"), "Shows 1 Card");
  assert.ok(biddingRoundTitle.innerText.includes("SPADES"), "Shows Trump SPADES");
  assert.ok(biddingStarterInfo.innerText.includes("Dhsh"), "Shows Starter Dhsh");

  // Assert turn banner shows "YOUR TURN TO BID"
  assert.strictEqual(biddingTurnPrompt.style.display, "inline-flex", "Your turn prompt shown");
  assert.strictEqual(biddingTurnText.innerText, "🎯 YOUR TURN TO BID");

  // Assert bid buttons [ 0 ] [ 1 ] are generated (for 1 card round)
  assert.strictEqual(bidButtonsGrid.children.length, 2, "Must generate exactly 2 bid buttons: [0] and [1]");
  assert.strictEqual(String(bidButtonsGrid.children[0].innerText), "0");
  assert.strictEqual(String(bidButtonsGrid.children[1].innerText), "1");

  // Select bid 1
  bidButtonsGrid.children[1]._on_click();
  assert.strictEqual(uc.selectedBid, 1, "Selected bid is 1");
  assert.ok(btnConfirmBid.innerText.includes("Submit Bid (1)"), "Submit button updated with selected bid");
  assert.strictEqual(btnConfirmBid.disabled, false, "Submit button enabled");

  // Cards MUST STILL be visible while selecting bids
  assert.strictEqual(handCardsRow.children.length, 1, "Hand cards still visible while selecting bid");

  // 4. Submit bid 1
  gameState.round.bids["p1"] = 1;
  gameState.yourPlayer.bid = 1;
  gameState.round.currentBidderId = "p2"; // Moves to p2 clockwise
  gc.renderGame(gameState);

  // Assert submitted badge shows submitted bid
  assert.strictEqual(biddingSubmittedBadge.style.display, "block", "Submitted badge shown");
  assert.strictEqual(biddingSubmittedVal.innerText, 1, "Submitted bid value is 1");
  // Hand MUST STILL be visible!
  assert.strictEqual(handCardsRow.children.length, 1, "Hand cards STILL visible after submitting bid");
  assert.strictEqual(handCardsRow.children[0].dataset.cardId, "CLUBS_A", "A♣ is still in hand");
});

