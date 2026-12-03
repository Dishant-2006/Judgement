# 🂠 Judgement — Multiplayer Card Game Web App

A production-ready, server-authoritative multiplayer web application for the traditional trick-taking card game **Judgement** (also known as Kachuful). Designed specifically to allow seamless gameplay across phones, tablets, and laptops over a **local Wi-Fi / LAN network** without requiring internet access, while being structured for instant deployment to cloud hosting.

---

## 🌟 Key Features

- **Authoritative Server Architecture**: All game state, deck shuffling, dealing, turn validation, follow-suit rules, trick winner resolution, and score calculations are executed on the Node.js server.
- **Complete Hand Privacy**: Sanitized state updates guarantee that clients only receive their own private cards. Other players' cards are never leaked over the network.
- **Zero External Dependencies on Client**: Built with clean, modern HTML5, CSS3, and vanilla JavaScript. Features custom pure CSS playing cards and Web Audio API synthesized sound effects with zero external audio assets.
- **LAN & Wi-Fi Ready**: Server automatically binds to `0.0.0.0` and detects the host machine's private IPv4 address (e.g. `192.168.x.x` or `10.x.x.x`), displaying immediate join links and QR compatibility.
- **Flexible Player Count**: Supports **2 to 8 players** dynamically. Cards per round dynamically adapt according to `min(13, floor(52 / playerCount))`.
- **Standard Judgement Rules**:
  - Trump suit rotates: **♠ Spades → ♦ Diamonds → ♣ Clubs → ♥ Hearts**.
  - Round starting player moves **1 position clockwise** every round.
  - **Strict Bidding Constraint**: Total sum of all bids **cannot equal** the round's card count (`sum !== cardsPerPlayer`).
  - Strict follow-suit enforcement with trump hierarchy.
- **Session Reconnection**: Reconnection tokens stored in client storage preserve player seats and scores during accidental page refreshes.
- **Modular Scoring Engine**: Isolated scoring module defaulting to standard `exactBid` (`10 + bid` for exact bids, `0` for missed bids), easily configurable via environment variables.
- **Responsive Mobile-First UI**: Virtual felt card table, dynamic radial player seating relative to the bottom local player, animated trick center, bidding HUD with forbidden bid warnings, and comprehensive in-game rulebook.

---

## 📋 System Requirements

- **Node.js**: v18.0.0 or higher
- **npm**: v9.0.0 or higher
- Any modern web browser (Chrome, Safari, Edge, Firefox) on Android, iOS, Windows, macOS, or Linux.

---

## 🚀 Quick Start Guide

### 1. Installation

Clone or extract the repository and install dependencies:

```bash
git clone <repository-url>
cd Cards
npm install
```

### 2. Run the Server

Start the production server:

```bash
npm start
```

For auto-reloading during development:

```bash
npm run dev
```

### 3. Run Automated Tests

Execute the automated test suite (covering Deck, Bidding, Trick rules, Scoring, Progression, and Socket.IO multi-client flows):

```bash
npm test
```

---

## 📡 Playing Over Local Wi-Fi / LAN

```text
       ┌───────────────────────────────┐
       │     HOST COMPUTER (Server)    │
       │        Runs: npm start        │
       │   LAN IP: 192.168.1.15:3000   │
       └──────────────┬────────────────┘
                      │ Local Wi-Fi Router
         ┌────────────┼────────────┐
         │            │            │
  ┌──────▼──────┐┌────▼───────┐┌───▼───────────┐
  │   Phone 1   ││   Phone 2  ││   Laptop 3    │
  │ (Player 1)  ││ (Player 2) ││  (Player 3)   │
  └─────────────┘└────────────┘└───────────────┘
```

### Step 1: Host Computer

1. Connect your computer to your home/office Wi-Fi router (or turn on your phone's Mobile Hotspot and connect your computer to it).
2. Open terminal/PowerShell and run:
   ```bash
   npm start
   ```
3. Look at the startup banner in your terminal:

   ```text
   ============================================================
                 🂠  JUDGEMENT MULTIPLAYER SERVER 🂠
   ============================================================
    Server running on 0.0.0.0:3000

    Local access:  http://localhost:3000
    LAN / Wi-Fi:   http://192.168.1.15:3000

    Share the LAN URL with friends on the same Wi-Fi network!
   ============================================================
   ```

4. Open `http://localhost:3000` on your host computer, enter your name, and click **Create New Game**. Note the **5-character Room Code** (e.g. `A7K29`).

### Step 2: Friends Connecting from Phones / Tablets / Laptops

1. Connect their devices to the **same Wi-Fi network** (or phone hotspot).
2. Open their browser (Safari on iPhone, Chrome on Android).
3. Navigate to the LAN URL displayed in the host terminal (e.g. `http://192.168.1.15:3000`).
4. Click **Join Existing Game**, enter their nickname and the Room Code.
5. Once everyone has joined the lobby, the host clicks **Start Game ♠**.

---

## 🛡️ Windows Firewall & LAN Troubleshooting

### 1. Windows Firewall Prompt

When you run `npm start` for the first time, Windows Defender Firewall may prompt:

> _"Windows Defender Firewall has blocked some features of Node.js on all public and private networks."_

- **Action**: Check the box for **"Private networks (such as my home or work network)"** and click **"Allow access"**.
- Do **NOT** turn off your firewall completely.

#### Manual Inbound Rule (If Friends Cannot Connect):

If friends get a connection timeout, allow port 3000 through Windows Firewall via PowerShell (Run as Administrator):

```powershell
New-NetFirewallRule -DisplayName "Judgement LAN Server" -Direction Inbound -LocalPort 3000 -Protocol TCP -Action Allow
```

### 2. Wi-Fi "Client / AP Isolation" (Guest Wi-Fi)

- If devices are connected to the same Wi-Fi but cannot open the LAN URL, your router might have **AP Isolation / Client Isolation** enabled (standard on guest networks, hotel Wi-Fi, or public coffee shops).
- **Fix**: Use a home private Wi-Fi network or have one phone turn on **Mobile Hotspot** and connect all other devices to that hotspot.

### 3. Finding Host IP Address Manually

If the auto-detected IP does not match your active Wi-Fi adapter:

- **Windows**: Open PowerShell/CMD and type:
  ```powershell
  ipconfig
  ```
  Look for `IPv4 Address` under your active **Wireless LAN adapter Wi-Fi** (e.g. `192.168.1.X`).
- **macOS**:
  ```bash
  ifconfig | grep "inet " | grep -v 127.0.0.1
  ```
- **Linux**:
  ```bash
  ip -4 addr show
  ```

---

## ⚙️ Configuration & Environment Variables

Copy `.env.example` to `.env` to customize runtime settings:

```env
# Server Port (default 3000)
PORT=3000

# Vercel frontend origin(s), comma-separated. Set after Vercel gives the project its domain.
# Example: FRONTEND_URL=https://your-project.vercel.app
FRONTEND_URL=

# Scoring Mode: "exactBid" (default: 10 + bid if won == bid else 0), "penalty", or "simple"
SCORING_MODE=exactBid

# Enable detailed server state transition logs
DEBUG=false
```

To run on an alternate port on Windows PowerShell:

```powershell
$env:PORT=8080; npm start
```

---

## 📖 Game Rules Quick Reference

1. **Rounds & Dealing**: Starts with 1 card per player in Round 1, increasing by 1 card each round up to `min(13, floor(52 / playerCount))` cards.
2. **Trump Order**: Rotates strictly each round: **♠ Spades → ♦ Diamonds → ♣ Clubs → ♥ Hearts**.
3. **Seating & Start Player**: Clockwise seating order is fixed. Round 1 picks a random starting player; subsequent rounds rotate the starting player **1 position clockwise**.
4. **Bidding**: Each player bids how many tricks they will win.
   - **No-Equal-Total Rule**: The sum of all player bids **cannot equal** the total cards in that round. The last bidder is prohibited from choosing the bid that would make the sum equal.
5. **Playing**: Lead suit must be followed if the player holds cards in that suit. Highest trump wins; if no trump played, highest card of the lead suit wins (ranks: `2 < 3 < ... < K < A`). Trick winner leads the next trick.
6. **Scoring**:
   - Exact bid made: `10 + bid` points.
   - Missed bid: `0` points.
   - Player with the highest aggregate score after the final round wins.

---

## 🌐 Vercel + Render Deployment

The client is a static site in `client/`; `vercel.json` publishes that directory. Socket.IO and `/api/info` use the Render backend at `https://judgement-backend-68ms.onrender.com`.

### Vercel frontend

1. Import this repository into Vercel.
2. Use the repository root as the project root. The checked-in `vercel.json` sets the static output directory to `client`.
3. No build command is needed for the vanilla HTML, CSS, and JavaScript client.
4. After the first deployment, copy the assigned production origin (scheme and hostname only).

### Render backend

1. Deploy the repository as a Node web service with `npm install` as the install command and `npm start` as the start command.
2. Render provides `PORT`; the server listens on `0.0.0.0`.
3. Add `FRONTEND_URL` to the Render environment after the Vercel domain is assigned. Use the exact origin, for example `https://your-project.vercel.app`. Multiple approved origins can be comma-separated. Invalid values stop the backend at startup so they can be corrected.
4. A blank `FRONTEND_URL` temporarily allows all browser origins to bootstrap the first Vercel deployment. Set it in Render before production use. Once configured, Socket.IO polling, WebSocket upgrades, and `/api/info` allow only configured Vercel origins plus local development origins.
5. Requests without an `Origin` header are treated as non-browser clients for CORS handling; a missing header does not authenticate the caller. No credentials are enabled.
6. Confirm the backend at `https://judgement-backend-68ms.onrender.com/health` and `/api/info`.

`FRONTEND_URL` is intentionally left blank in `.env.example` because the Vercel domain is not known yet. The browser client uses the local same-origin server when opened at localhost on port 3000, and Render for Live Server or deployed Vercel sites. The Socket.IO client bundle is served from `client/vendor/` so Vercel does not depend on the Express `/socket.io/socket.io.js` route. To change the backend endpoint, update `DEPLOYED_BACKEND_URL` in `client/js/deployment.js`.

Health monitoring is available at `GET /health`.

---

## 📁 Project Structure

```text
Cards/
├── package.json               # Dependencies & scripts
├── .env.example               # Environment template
├── .gitignore
├── README.md                  # Complete documentation
│
├── server/
│   ├── index.js               # Express server, LAN IP detection, static hosting, /health
│   ├── game/
│   │   ├── Card.js            # Card class, suits, ranks, values
│   │   ├── Deck.js            # 52-card standard deck with Fisher-Yates shuffle
│   │   ├── Player.js          # Player state, private hands, session IDs
│   │   ├── Trick.js           # Trick state, lead suit, play tracking, winner evaluation
│   │   ├── Round.js           # Round lifecycle (deal, bidding, tricks, round score)
│   │   ├── Game.js            # Master state machine, clockwise rotation, state sanitization
│   │   ├── scoring.js         # Isolated, configurable scoring formula
│   │   └── rules.js           # Trump rotation, max cards, bid/play validation, trick winner
│   └── socket/
│       └── handlers.js        # Socket.IO room routing, events, animated delays
│
├── client/
│   ├── index.html             # Single-page responsive structure
│   ├── assets/
│   │   └── icon.svg           # Vector app icon
│   ├── css/
│   │   ├── main.css           # Base variables, reset, toast notifications, connection pill
│   │   ├── cards.css          # Pure CSS playing cards with hover lift & dimming
│   │   ├── lobby.css          # Landing menu, waiting room, room code copy, player chips
│   │   ├── game.css           # Table layout, radial seating, trick center, bottom hand dock
│   │   └── modal.css          # Bidding HUD, round scoreboard, game over podium, rulebook
│   └── js/
│       ├── audio.js           # Web Audio API sound synthesizer
│       ├── cards.js           # Card rendering & sorting utilities
│       ├── socket.js          # Socket.IO client manager & auto-reconnect
│       ├── lobby.js           # Lobby UI controller
│       ├── game.js            # Game table renderer & player action handler
│       ├── ui.js              # Modals, scoreboard, bidding stepper, activity log
│       └── app.js             # Client bootstrap & event router
│
└── tests/
    ├── deck.test.js           # 52 cards, unique IDs, Fisher-Yates shuffle
    ├── bidding.test.js        # Min/max bids, last bidder forbidden sum rule
    ├── trick.test.js          # Follow-suit rule, trump priority, highest rank
    ├── scoring.test.js        # Exact bid scoring vs failed bid scoring
    ├── game.test.js           # Player rotation, round limits, private hand isolation
    └── e2e_multiplayer.test.js # Full 3-player socket lifecycle integration test
```

---

## ⚖️ License

MIT License. Free to use, modify, and distribute.
