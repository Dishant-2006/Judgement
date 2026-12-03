/**
 * Game Table UI Controller.
 * Renders virtual table, radial seats, trick play area, integrated bidding panel,
 * and bottom docked hand. Ensures cards ALWAYS remain visible during bidding.
 */

class GameController {
  constructor() {
    this.selectedCardId = null;
    this.lastState = null;
    this.currentRoomCode = null;
    this.lastDealtRound = null;
    this.previousLeaderId = null;
  }

  init() {
    // Play selected card button in hand dock
    const btnPlayCard = document.getElementById("btn-play-card");
    if (btnPlayCard) {
      btnPlayCard.addEventListener("click", () => {
        this.attemptPlaySelectedCard();
      });
    }

    // Rules / Settings buttons in HUD
    const btnRulesGame = document.getElementById("btn-rules-game");
    const btnSettingsGame = document.getElementById("btn-settings-game");

    if (btnRulesGame) {
      btnRulesGame.addEventListener("click", () => {
        window.uiController.openModal("modal-rules");
      });
    }

    if (btnSettingsGame) {
      btnSettingsGame.addEventListener("click", () => {
        window.uiController.openModal("modal-settings");
      });
    }

    // Deselect card when clicking on background felt (excluding interactive elements)
    const tableFelt = document.getElementById("table-felt");
    if (tableFelt) {
      tableFelt.addEventListener("click", (e) => {
        if (
          e.target.closest("#ready-prompt-container") ||
          e.target.closest("#bidding-panel-container") ||
          e.target.closest(".card") ||
          e.target.closest(".player-seat")
        ) {
          return;
        }
        this.selectCard(null);
      });
    }
  }

  renderGame(state) {
    this.lastState = state;
    this.currentRoomCode = state.roomCode;
    window.uiController.currentRoomCode = state.roomCode;
    const yourPlayer = state.yourPlayer;
    const round = state.round;

    if (!yourPlayer) return;

    const endGameAction = document.getElementById("settings-end-game-action");
    if (endGameAction) {
      endGameAction.style.display =
        yourPlayer.isHost && state.gamePhase !== "GAME_OVER" ? "flex" : "none";
    }

    // 0. Inform sound manager to evaluate transitions for sound effects without duplication
    window.soundManager.handleStateTransitions(state);

    // Auto-dismiss previous round scoreboard when an active round starts
    if (state.gamePhase === "ROUND_ACTIVE") {
      window.uiController.closeModal("modal-round-result");
    }

    // 1. Update Header HUD
    if (round) {
      const hudRound = document.getElementById("hud-round-number");
      const hudCards = document.getElementById("hud-cards-count");
      const hudTrumpSymbol = document.getElementById("hud-trump-symbol");
      const hudTrumpName = document.getElementById("hud-trump-name");

      if (hudRound) {
        hudRound.innerText = `${round.roundNumber} / ${state.totalRounds}`;
      }
      if (hudCards) {
        hudCards.innerText = `${round.cardsPerPlayer}`;
      }

      if (hudTrumpSymbol && hudTrumpName) {
        const symbolMap = {
          SPADES: "♠",
          DIAMONDS: "♦",
          CLUBS: "♣",
          HEARTS: "♥",
        };
        const colorMap = {
          SPADES: "black",
          DIAMONDS: "red",
          CLUBS: "black",
          HEARTS: "red",
        };
        const symbol = symbolMap[round.trumpSuit] || "?";
        const color = colorMap[round.trumpSuit] || "black";

        hudTrumpSymbol.innerText = symbol;
        hudTrumpSymbol.className = `trump-symbol ${color}`;
        hudTrumpName.innerText = round.trumpSuit;
      }
    }

    // 2. Render Opponent Seats around the Table
    this.renderOpponentSeats(state);

    // 3. Render Center Trick Plays (only when PLAYING or TRICK_RESULT)
    this.renderTrickArea(state);

    // 4. Render Turn Indicator Banner
    this.renderTurnBanner(state);

    // 5. Render Local Player Hand (ALWAYS visible and rendered immediately)
    this.renderPlayerHand(state);

    // 6. Handle WAITING_FOR_READY vs BIDDING Phase
    const readyContainer = document.getElementById("ready-prompt-container");
    const btnReady = document.getElementById("btn-player-ready");
    const readyStatusText = document.getElementById("ready-status-text");
    const readyRoundInfo = document.getElementById("ready-round-info");

    if (round && round.roundPhase === "WAITING_FOR_READY") {
      // Hide bidding panel during ready phase
      window.uiController.hideBiddingPanel();

      if (readyContainer) {
        readyContainer.style.display = "block";

        if (readyRoundInfo) {
          readyRoundInfo.innerText = `Round ${round.roundNumber} (${round.cardsPerPlayer} Card${round.cardsPerPlayer > 1 ? "s" : ""} • Trump: ${round.trumpSuit}) — Starter: ${round.startingPlayerName || "-"}`;
        }

        const isReady =
          round.isReady ||
          (round.readyPlayers && round.readyPlayers.includes(yourPlayer.id));

        if (isReady) {
          if (btnReady) {
            btnReady.disabled = true;
            btnReady.innerText = "✓ READY";
          }
          if (readyStatusText) {
            readyStatusText.style.display = "block";
            const readyCount = round.readyPlayers ? round.readyPlayers.length : 1;
            readyStatusText.innerText = `✓ Ready! Waiting for others (${readyCount}/${state.players.length})...`;
          }
        } else {
          if (btnReady) {
            btnReady.style.display = "inline-flex";
            btnReady.disabled = false;
            btnReady.innerText = "👍 I'M READY";
          }
          if (readyStatusText) readyStatusText.style.display = "none";
        }
      }
    } else {
      if (readyContainer) readyContainer.style.display = "none";
    }

    // 7. Handle BIDDING Phase (Integrated Panel inside table - HAND REMAINS 100% VISIBLE!)
    if (round && round.roundPhase === "BIDDING") {
      window.uiController.showBiddingPanel(state);
    } else {
      window.uiController.hideBiddingPanel();
    }

    // 8. Check Round Result / Game Over Modals
    if (state.gamePhase === "ROUND_RESULT" && round && round.roundResults) {
      window.uiController.hideBiddingPanel();
      const roundModalActive = document
        .getElementById("modal-round-result")
        ?.classList.contains("active");
      if (!roundModalActive) {
        window.uiController.showRoundResultsModal(state);
      }
    } else if (state.gamePhase === "GAME_OVER" && state.earlyEnd) {
      window.uiController.hideBiddingPanel();
      window.uiController.showEarlyEndModal(state);
    } else if (state.gamePhase === "GAME_OVER" && state.winner) {
      window.uiController.hideBiddingPanel();
      window.uiController.closeModal("modal-round-result");
      const gameOverActive = document
        .getElementById("modal-game-over")
        ?.classList.contains("active");
      if (!gameOverActive) {
        window.uiController.showGameOverModal(state);
      }
    }

    // 9. Render live scorecard leaderboard
    this.renderLiveScorecard(state);
  }

  /**
   * Renders the live current-points scorecard strip.
   */
  renderLiveScorecard(state) {
    const rowsEl = document.getElementById("live-scorecard-rows");
    const scorecardEl = document.getElementById("live-scorecard");
    if (!rowsEl || !scorecardEl) return;

    if (
      state.gamePhase === "LOBBY" ||
      !state.players ||
      state.players.length === 0
    ) {
      scorecardEl.style.display = "none";
      return;
    }

    scorecardEl.style.display = "flex";

    const sorted = [...state.players].sort(
      (a, b) => b.totalScore - a.totalScore,
    );
    const topScore = sorted.length > 0 ? sorted[0].totalScore : -1;

    rowsEl.innerHTML = "";
    sorted.forEach((p) => {
      const isLeader = p.totalScore === topScore && topScore > 0;
      const isYou = state.yourPlayer && p.id === state.yourPlayer.id;

      const row = document.createElement("div");
      row.className = `live-score-row${isLeader ? " live-score-leader" : ""}`;
      row.innerHTML = `
        <span class="live-score-name">${isLeader ? "🥇 " : ""}${p.name}${isYou ? " (You)" : ""}</span>
        <span class="live-score-pts">${p.totalScore} pts</span>
      `;
      rowsEl.appendChild(row);
    });
  }

  /**
   * Arranges opponent players radially around the virtual table.
   */
  renderOpponentSeats(state) {
    const container = document.getElementById("opponents-layer");
    if (!container) return;

    container.innerHTML = "";
    const players = state.players;
    const yourId = state.yourPlayer.id;
    const round = state.round;

    const yourIndex = players.findIndex((p) => p.id === yourId);
    if (yourIndex === -1) return;

    // Clockwise order starting immediately after local player
    const opponents = [];
    for (let i = 1; i < players.length; i++) {
      const idx = (yourIndex + i) % players.length;
      opponents.push(players[idx]);
    }

    const seatClasses = this.getSeatClassLayout(opponents.length);

    opponents.forEach((opp, i) => {
      const seatEl = document.createElement("div");
      const posClass = seatClasses[i] || "seat-top";
      const isCurrentTurn =
        (round &&
          round.roundPhase === "PLAYING" &&
          round.currentPlayerId === opp.id) ||
        (round &&
          round.roundPhase === "BIDDING" &&
          round.currentBidderId === opp.id);

      seatEl.className = `player-seat ${posClass} ${isCurrentTurn ? "active-turn" : ""}`;

      // Mini card backs for opponent cards
      let miniCardsHtml = "";
      const cardCount = opp.cardCount || 0;
      for (let c = 0; c < Math.min(cardCount, 8); c++) {
        miniCardsHtml += '<div class="mini-card-back"></div>';
      }

      const isStartingPlayer = round && round.startingPlayerId === opp.id;
      const isOppReady =
        round && round.readyPlayers && round.readyPlayers.includes(opp.id);

      let readyBadgeHtml = "";
      if (round && round.roundPhase === "WAITING_FOR_READY") {
        readyBadgeHtml = isOppReady
          ? '<span style="color: var(--success); font-size: 0.72rem; font-weight: 800;">(Ready 👍)</span>'
          : '<span style="color: var(--text-muted); font-size: 0.72rem;">(Reviewing...)</span>';
      }

      const bidDisplay = opp.bid !== null && opp.bid !== undefined ? opp.bid : "-";
      const wonDisplay = opp.tricksWon !== undefined ? opp.tricksWon : 0;

      seatEl.innerHTML = `
        <div class="player-avatar-box">
          <div class="player-seat-name">${opp.name} ${isStartingPlayer ? "👑" : ""}</div>
          ${readyBadgeHtml ? `<div style="margin: 2px 0;">${readyBadgeHtml}</div>` : ""}
          <div class="player-stats-row">
            <span class="stat-badge bid" title="Bid">Bid: ${bidDisplay}</span>
            <span class="stat-badge won" title="Won">Won: ${wonDisplay}</span>
          </div>
          <div class="player-stats-row" style="margin-top: 2px;">
            <span style="font-size: 0.72rem; color: var(--gold);">${opp.totalScore} pts</span>
            ${!opp.connected ? '<span style="color: var(--danger); font-size: 0.65rem;">(offline)</span>' : ""}
          </div>
        </div>
        <div class="opponent-cards-fan">
          ${miniCardsHtml}
        </div>
      `;

      container.appendChild(seatEl);
    });
  }

  getSeatClassLayout(count) {
    if (count === 1) return ["seat-top"];
    if (count === 2) return ["seat-left", "seat-right"];
    if (count === 3) return ["seat-left", "seat-top", "seat-right"];
    if (count === 4) {
      return [
        "seat-bottom-left",
        "seat-top-left",
        "seat-top-right",
        "seat-bottom-right",
      ];
    }
    if (count === 5) {
      return [
        "seat-bottom-left",
        "seat-left",
        "seat-top",
        "seat-right",
        "seat-bottom-right",
      ];
    }
    return [
      "seat-bottom-left",
      "seat-left",
      "seat-top-left",
      "seat-top",
      "seat-top-right",
      "seat-right",
      "seat-bottom-right",
    ];
  }

  /**
   * Renders played cards in the center trick play area.
   */
  renderTrickArea(state) {
    const container = document.getElementById("trick-plays-container");
    const leadSuitEl = document.getElementById("trick-lead-suit-indicator");
    const trickCenter = document.getElementById("trick-center");
    if (!container || !trickCenter) return;

    const round = state.round;

    // Hide trick play area during BIDDING or READY phase
    if (
      !round ||
      round.roundPhase === "WAITING_FOR_READY" ||
      round.roundPhase === "BIDDING"
    ) {
      trickCenter.style.display = "none";
      return;
    }

    trickCenter.style.display = "flex";
    container.innerHTML = "";

    if (!round.currentTrick) {
      if (leadSuitEl) leadSuitEl.style.display = "none";
      return;
    }

    const trick = round.currentTrick;
    if (leadSuitEl) {
      if (trick.leadSuit) {
        leadSuitEl.style.display = "block";
        leadSuitEl.innerText = `Lead Suit: ${trick.leadSuit}`;
      } else {
        leadSuitEl.style.display = "none";
      }
    }

    // Render cards played in this trick
    trick.plays.forEach((play) => {
      const player = state.players.find((p) => p.id === play.playerId);
      const playerName = player
        ? play.playerId === state.yourPlayer.id
          ? "You"
          : player.name
        : "Player";

      const cardEl = window.CardUtils.createCardElement(play.card);
      const wrapper = document.createElement("div");
      wrapper.className = "trick-card-wrapper";
      wrapper.id = `trick-card-${play.card.id}`;
      wrapper.appendChild(cardEl);

      const label = document.createElement("span");
      label.className = "trick-player-label";
      label.innerText = playerName;
      wrapper.appendChild(label);

      container.appendChild(wrapper);
    });
  }

  /**
   * Renders banner stating whose turn it is.
   */
  renderTurnBanner(state) {
    const banner = document.getElementById("turn-banner");
    if (!banner) return;

    const round = state.round;
    const yourId = state.yourPlayer.id;

    if (!round) {
      banner.innerText = "Waiting for round to begin...";
      banner.className = "turn-banner";
      return;
    }

    const startPlayerName = round.startingPlayerName || "Starting Player";

    if (round.roundPhase === "WAITING_FOR_READY") {
      banner.innerText = `🂠 Review your cards & trump (Starter: ${startPlayerName})`;
      banner.className = "turn-banner";
    } else if (round.roundPhase === "BIDDING") {
      if (round.currentBidderId === yourId) {
        banner.innerText = `🎯 YOUR TURN TO BID (Round Starter: ${startPlayerName})`;
        banner.className = "turn-banner your-turn";
      } else {
        const bidder = state.players.find(
          (p) => p.id === round.currentBidderId,
        );
        banner.innerText = `Waiting for ${bidder ? bidder.name : "player"} to bid... (Starter: ${startPlayerName})`;
        banner.className = "turn-banner";
      }
    } else if (round.roundPhase === "PLAYING") {
      if (round.currentPlayerId === yourId) {
        banner.innerText = "🂠 YOUR TURN TO PLAY A CARD";
        banner.className = "turn-banner your-turn";
      } else {
        const player = state.players.find(
          (p) => p.id === round.currentPlayerId,
        );
        banner.innerText = `Waiting for ${player ? player.name : "player"} to play...`;
        banner.className = "turn-banner";
      }
    } else if (round.roundPhase === "TRICK_RESULT") {
      banner.innerText = "Resolving trick...";
      banner.className = "turn-banner";
    } else if (round.roundPhase === "ROUND_RESULT") {
      banner.innerText = `Round ${round.roundNumber} Complete!`;
      banner.className = "turn-banner";
    }
  }

  /**
   * Renders local player's hand.
   * This is permanently visible, responsive, and interactive.
   */
  renderPlayerHand(state) {
    const handRow = document.getElementById("hand-cards-row");
    const yourStats = document.getElementById("your-player-stats");
    const btnPlay = document.getElementById("btn-play-card");
    if (!handRow || !state.yourPlayer) return;

    const yourPlayer = state.yourPlayer;
    const rawHand = yourPlayer.hand || [];
    const sortedHand = window.CardUtils.sortHand(rawHand);
    const round = state.round;

    // Check if this is the first render of a newly dealt hand
    const isNewHandDeal = round && round.roundNumber !== this.lastDealtRound;
    if (isNewHandDeal) {
      this.lastDealtRound = round.roundNumber;
    }

    // Toggle crowded class for tight overlapping on phones if hand is large
    handRow.classList.toggle("crowded", sortedHand.length > 5);

    handRow.innerHTML = "";

    // Update bottom stats label
    if (yourStats) {
      const bid = yourPlayer.bid !== null && yourPlayer.bid !== undefined ? yourPlayer.bid : "-";
      const won = yourPlayer.tricksWon !== undefined ? yourPlayer.tricksWon : 0;
      const isStarter = round && round.startingPlayerId === yourPlayer.id;
      yourStats.innerText = `You (${yourPlayer.name})${isStarter ? " 👑 Starter" : ""} — Bid: ${bid} | Won: ${won} | Total: ${yourPlayer.totalScore} pts`;
    }

    const isMyPlayTurn =
      round &&
      round.roundPhase === "PLAYING" &&
      round.currentPlayerId === yourPlayer.id;

    // Follow-suit rule validation
    const leadSuit =
      round && round.currentTrick ? round.currentTrick.leadSuit : null;
    const hasLeadSuit = leadSuit
      ? sortedHand.some((c) => c.suit === leadSuit)
      : false;

    sortedHand.forEach((card, index) => {
      let isPlayable = false;
      let isDisabled = false;

      if (isMyPlayTurn) {
        if (!leadSuit || !hasLeadSuit || card.suit === leadSuit) {
          isPlayable = true;
        } else {
          isDisabled = true;
        }
      }

      const isSelected = this.selectedCardId === card.id;

      const cardEl = window.CardUtils.createCardElement(card, {
        isPlayable,
        isSelected,
        disabled: isDisabled,
        dealIndex: isNewHandDeal ? index : undefined,
        onClick: (clickedCard) => {
          if (!isMyPlayTurn || isDisabled) {
            if (isDisabled) {
              window.uiController.showToast(
                `You must follow lead suit (${leadSuit})`,
                "error",
              );
              window.soundManager.playError();
            }
            return;
          }

          // Double tap plays card immediately
          if (this.selectedCardId === clickedCard.id) {
            this.attemptPlaySelectedCard();
          } else {
            this.selectCard(clickedCard.id);
            window.soundManager.playCard();
          }
        },
      });

      handRow.appendChild(cardEl);
    });

    if (btnPlay) {
      btnPlay.disabled = !isMyPlayTurn || !this.selectedCardId;
    }
  }

  selectCard(cardId) {
    this.selectedCardId = cardId;
    if (this.lastState) {
      this.renderPlayerHand(this.lastState);
    }
  }

  async attemptPlaySelectedCard() {
    if (!this.selectedCardId || !this.currentRoomCode) return;

    const cardToPlay = this.selectedCardId;
    this.selectCard(null);

    const res = await window.socketClient.playCard(
      this.currentRoomCode,
      cardToPlay,
    );
    if (!res || !res.success) {
      window.uiController.showToast(
        (res && res.error) || "Cannot play card",
        "error",
      );
      window.soundManager.playError();
    } else {
      window.soundManager.playCard();
    }
  }
}

window.gameController = new GameController();
