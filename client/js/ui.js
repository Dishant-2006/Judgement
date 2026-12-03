/**
 * UI Controller for Modals, Toasts, Scoreboards, Bidding HUD, and Settings.
 */

class UIController {
  constructor() {
    this.selectedBid = null;
    this.maxBidAllowed = 0;
    this.forbiddenBid = null;
    this.currentRoomCode = null;
    this.logOpen = false;
    this.hasSubmittedBidThisRound = false;
    this.lastBiddingRound = null;
  }

  init() {
    // Setup modal close buttons
    document
      .querySelectorAll(".modal-close, [data-modal-close]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const modal = btn.closest(".modal-overlay");
          if (modal) {
            modal.classList.remove("active");
          }
        });
      });

    // Close modal on clicking backdrop
    document.querySelectorAll(".modal-overlay").forEach((overlay) => {
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) {
          overlay.classList.remove("active");
        }
      });
    });

    // Audio Unlock Pill in HUD
    const audioUnlockPill = document.getElementById("audio-unlock-pill");
    if (audioUnlockPill) {
      audioUnlockPill.addEventListener("click", () => {
        window.soundManager.init();
        if (window.soundManager.audioCtx) {
          window.soundManager.audioCtx.resume().then(() => {
            window.soundManager.isUnlocked = true;
            audioUnlockPill.style.display = "none";
            if (window.soundManager.musicEnabled) {
              window.soundManager.startBackgroundMusic();
            }
          });
        }
      });
    }

    // Player Ready button (Review hand phase)
    const btnPlayerReady = document.getElementById("btn-player-ready");
    if (btnPlayerReady) {
      btnPlayerReady.addEventListener("click", async () => {
        const roomCode =
          this.currentRoomCode ||
          (window.gameController && window.gameController.currentRoomCode) ||
          localStorage.getItem("judgement_room_code") ||
          "";

        console.log("[READY] Button clicked for room:", roomCode);

        // Verify player has cards dealt
        const lastState =
          window.gameController && window.gameController.lastState;
        if (
          !lastState ||
          !lastState.yourPlayer ||
          !lastState.yourPlayer.hand ||
          lastState.yourPlayer.hand.length === 0
        ) {
          this.showToast("Please wait for your cards to be dealt.", "error");
          return;
        }

        btnPlayerReady.disabled = true;
        btnPlayerReady.innerText = "✓ READY";
        window.soundManager.playReady();

        const res = await window.socketClient.playerReady(roomCode);
        if (!res || !res.success) {
          console.warn(
            "[READY] Failed to mark ready:",
            res ? res.error : "No response",
          );
          this.showToast((res && res.error) || "Failed to mark ready", "error");
          btnPlayerReady.disabled = false;
          btnPlayerReady.innerText = "👍 I'M READY";
        } else {
          console.log("[READY] Successfully marked ready!");
        }
      });
    }

    // Bid submit button in integrated Bidding Panel
    const btnConfirmBid = document.getElementById("btn-confirm-bid");
    if (btnConfirmBid) {
      btnConfirmBid.addEventListener("click", async () => {
        if (!this.currentRoomCode || this.selectedBid === null) return;

        btnConfirmBid.disabled = true;
        btnConfirmBid.innerText = "Submitting...";

        const res = await window.socketClient.submitBid(
          this.currentRoomCode,
          this.selectedBid,
        );

        if (!res || !res.success) {
          this.showToast((res && res.error) || "Invalid bid", "error");
          window.soundManager.playError();
          btnConfirmBid.disabled = false;
          btnConfirmBid.innerText = "Submit Bid 🎯";
        } else {
          window.soundManager.playBidConfirm();
          this.hasSubmittedBidThisRound = true;
          this.showSubmittedBidState(this.selectedBid);
        }
      });
    }

    // Round Result Next Round
    const btnNextRound = document.getElementById("btn-next-round");
    if (btnNextRound) {
      btnNextRound.addEventListener("click", async () => {
        if (!this.currentRoomCode) return;
        btnNextRound.disabled = true;
        const res = await window.socketClient.nextRound(this.currentRoomCode);
        if (!res.success) {
          this.showToast(res.error || "Failed to start next round", "error");
          btnNextRound.disabled = false;
        } else {
          this.closeModal("modal-round-result");
        }
      });
    }

    // Game Over Rematch
    const btnRematch = document.getElementById("btn-rematch");
    if (btnRematch) {
      btnRematch.addEventListener("click", async () => {
        if (!this.currentRoomCode) return;
        btnRematch.disabled = true;
        const res = await window.socketClient.requestRematch(
          this.currentRoomCode,
        );
        if (!res.success) {
          this.showToast(res.error || "Failed to restart game", "error");
          btnRematch.disabled = false;
        } else {
          this.closeModal("modal-game-over");
        }
      });
    }

    const endGameEntry = document.getElementById("settings-end-game-action");
    if (endGameEntry) {
      endGameEntry.addEventListener("click", () => {
        this.closeModal("modal-settings");
        this.openModal("modal-confirm-end-game");
      });
    }

    const confirmEndGame = document.getElementById("btn-confirm-end-game");
    if (confirmEndGame) {
      confirmEndGame.addEventListener("click", async () => {
        if (!this.currentRoomCode || confirmEndGame.disabled) return;
        confirmEndGame.disabled = true;
        const res = await window.socketClient.endGameEarly(this.currentRoomCode);
        if (!res || !res.success) {
          this.showToast((res && res.error) || "Could not end the game", "error");
          confirmEndGame.disabled = false;
          return;
        }
        this.closeModal("modal-confirm-end-game");
      });
    }

    const earlyRematch = document.getElementById("btn-early-rematch");
    if (earlyRematch) {
      earlyRematch.addEventListener("click", async () => {
        if (!this.currentRoomCode || earlyRematch.disabled) return;
        earlyRematch.disabled = true;
        const res = await window.socketClient.requestRematch(this.currentRoomCode);
        if (!res || !res.success) {
          this.showToast((res && res.error) || "Could not start a rematch", "error");
          earlyRematch.disabled = false;
        }
      });
    }

    // Settings Modal Controls
    this.setupSettingsControls();

    // Activity log toggle
    const logHeader = document.getElementById("log-header");
    if (logHeader) {
      logHeader.addEventListener("click", () => {
        this.toggleActivityLog();
      });
    }

    // Fetch server LAN info
    this.fetchServerInfo();
  }

  setupSettingsControls() {
    const toggleMusic = document.getElementById("toggle-music");
    const sliderMusic = document.getElementById("slider-music-volume");
    const labelMusic = document.getElementById("label-music-volume");

    const toggleSound = document.getElementById("toggle-sound");
    const sliderSfx = document.getElementById("slider-sfx-volume");
    const labelSfx = document.getElementById("label-sfx-volume");

    const toggleAnimations = document.getElementById("toggle-animations");

    // Initialize values from SoundManager
    if (toggleMusic) {
      toggleMusic.checked = window.soundManager.musicEnabled;
      toggleMusic.addEventListener("change", () => {
        window.soundManager.setMusicEnabled(toggleMusic.checked);
        this.showToast(
          toggleMusic.checked ? "Background Music Enabled" : "Music Muted",
          "info",
        );
      });
    }

    if (sliderMusic) {
      sliderMusic.value = Math.round(window.soundManager.musicVolume * 100);
      if (labelMusic) labelMusic.innerText = `${sliderMusic.value}%`;
      sliderMusic.addEventListener("input", () => {
        const val = parseInt(sliderMusic.value, 10);
        if (labelMusic) labelMusic.innerText = `${val}%`;
        window.soundManager.setMusicVolume(val / 100);
      });
    }

    if (toggleSound) {
      toggleSound.checked = window.soundManager.sfxEnabled;
      toggleSound.addEventListener("change", () => {
        window.soundManager.setSfxEnabled(toggleSound.checked);
        this.showToast(
          toggleSound.checked ? "Sound Effects Enabled" : "Effects Muted",
          "info",
        );
      });
    }

    if (sliderSfx) {
      sliderSfx.value = Math.round(window.soundManager.sfxVolume * 100);
      if (labelSfx) labelSfx.innerText = `${sliderSfx.value}%`;
      sliderSfx.addEventListener("input", () => {
        const val = parseInt(sliderSfx.value, 10);
        if (labelSfx) labelSfx.innerText = `${val}%`;
        window.soundManager.setSfxVolume(val / 100);
      });
    }

    if (toggleAnimations) {
      toggleAnimations.checked = window.soundManager.animationsEnabled;
      toggleAnimations.addEventListener("change", () => {
        window.soundManager.setAnimationsEnabled(toggleAnimations.checked);
        this.showToast(
          toggleAnimations.checked ? "Animations Enabled" : "Animations Disabled",
          "info",
        );
      });
    }
  }

  async fetchServerInfo() {
    const gameLinkEls = document.querySelectorAll(".lan-url-display");
    const fallbackUrl = window.location.origin;
    gameLinkEls.forEach((el) => {
      el.innerText = fallbackUrl;
    });

    try {
      const backendUrl = window.JUDGEMENT_BACKEND_URL;
      const res = await fetch(`${backendUrl}/api/info`);
      if (!res.ok) throw new Error(`Server info returned ${res.status}`);
      const data = await res.json();
      const gameUrl = window.JudgementDeployment.selectGameLink(
        window.location,
        data.lanUrl,
      );
      gameLinkEls.forEach((el) => {
        el.innerText = gameUrl;
      });
    } catch (e) {
      // Keep the current frontend URL available if the backend is waking up.
    }
  }

  showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.innerText = message;
    container.appendChild(toast);

    setTimeout(() => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 4000);
  }

  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add("active");
    }
  }

  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove("active");
    }
  }

  toggleActivityLog() {
    const drawer = document.getElementById("log-drawer");
    if (drawer) {
      this.logOpen = !this.logOpen;
      drawer.classList.toggle("open", this.logOpen);
    }
  }

  addLogEntry(message) {
    const body = document.getElementById("log-body");
    if (!body) return;

    const entry = document.createElement("div");
    entry.className = "log-entry";
    entry.innerText = message;
    body.appendChild(entry);
    body.scrollTop = body.scrollHeight;
  }

  /* ========================================================================= */
  /* INTEGRATED IN-TABLE BIDDING PANEL                                         */
  /* Never obscures or covers player cards at bottom dock!                     */
  /* ========================================================================= */

  showBiddingPanel(state) {
    const panelContainer = document.getElementById("bidding-panel-container");
    if (!panelContainer) return;

    this.currentRoomCode = state.roomCode;
    const round = state.round;
    const yourPlayer = state.yourPlayer;
    if (!round || !yourPlayer) return;

    // Reset submitted state if this is a new round
    if (this.lastBiddingRound !== round.roundNumber) {
      this.lastBiddingRound = round.roundNumber;
      this.hasSubmittedBidThisRound = false;
      this.selectedBid = null;
    }

    panelContainer.style.display = "block";

    this.maxBidAllowed = round.cardsPerPlayer;
    this.forbiddenBid = round.forbiddenBid;

    // 1. Header Information
    const roundTitle = document.getElementById("bidding-round-title");
    if (roundTitle) {
      roundTitle.innerText = `Round ${round.roundNumber} Bidding (${round.cardsPerPlayer} Card${round.cardsPerPlayer > 1 ? "s" : ""} • ${round.trumpSuit})`;
    }

    const starterInfo = document.getElementById("bidding-starting-player-info");
    if (starterInfo) {
      starterInfo.innerText = `👑 Starter: ${round.startingPlayerName || "-"}`;
    }

    // 2. Render Clockwise Bidding Order
    const tableBody = document.getElementById("bidding-table-body");
    let currentTotal = 0;

    if (tableBody && round.biddingOrder) {
      tableBody.innerHTML = "";
      round.biddingOrder.forEach((pId, idx) => {
        const p = state.players.find((pl) => pl.id === pId);
        const pName = p ? p.name : "Player";
        const isYou = pId === yourPlayer.id;
        const hasBid = round.bids[pId] !== undefined && round.bids[pId] !== null;
        const bidVal = hasBid ? round.bids[pId] : null;
        if (typeof bidVal === "number") currentTotal += bidVal;

        const isCurrent = round.currentBidderId === pId;

        const chip = document.createElement("div");
        chip.className = `bidding-player-chip${isCurrent ? " is-current" : ""}${hasBid ? " has-bid" : ""}`;

        let statusText = "";
        let statusClass = "waiting";

        if (hasBid) {
          statusText = `✓ ${bidVal}`;
          statusClass = "bid";
        } else if (isCurrent) {
          statusText = "🟢 Current";
          statusClass = "current";
        } else {
          statusText = "○ Waiting";
          statusClass = "waiting";
        }

        chip.innerHTML = `
          <span>${idx + 1}. <strong>${pName}</strong>${isYou ? ' <span style="color: var(--gold);">(YOU)</span>' : ""}</span>
          <span class="chip-status ${statusClass}">${statusText}</span>
        `;
        tableBody.appendChild(chip);
      });
    }

    // Update total bids count
    const totalEl = document.getElementById("bidding-current-total");
    if (totalEl) totalEl.innerText = currentTotal;

    // 3. Turn Indicators & Interactive Controls
    const isMyTurn = round.currentBidderId === yourPlayer.id;
    const hasAlreadyBid = yourPlayer.bid !== null && yourPlayer.bid !== undefined;

    const turnPrompt = document.getElementById("bidding-turn-prompt");
    const turnText = document.getElementById("bidding-turn-text");
    const waitingNameEl = document.getElementById("bidding-waiting-name");
    const activeControls = document.getElementById("bidding-active-controls");
    const submittedBadge = document.getElementById("bidding-submitted-badge");
    const submittedVal = document.getElementById("bidding-submitted-val");

    if (hasAlreadyBid) {
      // Local player has already bid
      if (activeControls) activeControls.style.display = "none";
      if (submittedBadge) {
        submittedBadge.style.display = "block";
        if (submittedVal) submittedVal.innerText = yourPlayer.bid;
      }
      if (turnPrompt) turnPrompt.style.display = "none";
      if (waitingNameEl) {
        const bidder = state.players.find((p) => p.id === round.currentBidderId);
        waitingNameEl.style.display = "block";
        waitingNameEl.innerText = `Waiting for ${bidder ? bidder.name : "other players"} to bid...`;
      }
    } else if (isMyTurn) {
      // Local player's turn to bid
      if (submittedBadge) submittedBadge.style.display = "none";
      if (waitingNameEl) waitingNameEl.style.display = "none";
      if (turnPrompt) {
        turnPrompt.style.display = "inline-flex";
        if (turnText) turnText.innerText = "🎯 YOUR TURN TO BID";
      }
      if (activeControls) activeControls.style.display = "flex";

      // Render direct bid buttons [0] [1] ... [N]
      this.renderBidButtonsGrid();
    } else {
      // Waiting for another player to bid
      if (submittedBadge) submittedBadge.style.display = "none";
      if (turnPrompt) turnPrompt.style.display = "none";
      if (waitingNameEl) {
        const bidder = state.players.find((p) => p.id === round.currentBidderId);
        waitingNameEl.style.display = "block";
        waitingNameEl.innerText = `Waiting for ${bidder ? bidder.name : "player"} to bid...`;
      }
      if (activeControls) activeControls.style.display = "none";
    }
  }

  renderBidButtonsGrid() {
    const grid = document.getElementById("bid-buttons-grid");
    const btnSubmit = document.getElementById("btn-confirm-bid");
    const alertBox = document.getElementById("forbidden-bid-alert");
    if (!grid) return;

    grid.innerHTML = "";

    // If no bid currently selected, select 0 (or 1 if 0 is forbidden)
    if (this.selectedBid === null) {
      this.selectedBid = 0;
      if (this.selectedBid === this.forbiddenBid && this.maxBidAllowed > 0) {
        this.selectedBid = 1;
      }
    }

    for (let b = 0; b <= this.maxBidAllowed; b++) {
      const btn = document.createElement("button");
      btn.type = "button";
      const isForbidden = b === this.forbiddenBid;
      const isSelected = b === this.selectedBid;

      btn.className = `bid-btn${isSelected ? " selected" : ""}${isForbidden ? " forbidden" : ""}`;
      btn.innerText = b;

      if (isForbidden) {
        btn.disabled = true;
        btn.title = `Forbidden: Total bids cannot equal ${this.maxBidAllowed}`;
      } else {
        btn.addEventListener("click", () => {
          this.selectedBid = b;
          window.soundManager.playBidSelect();
          this.renderBidButtonsGrid();
        });
      }

      grid.appendChild(btn);
    }

    // Forbidden bid alert
    if (alertBox) {
      if (typeof this.forbiddenBid === "number" && this.forbiddenBid >= 0 && this.forbiddenBid <= this.maxBidAllowed) {
        alertBox.style.display = "block";
        alertBox.innerText = `⚠️ Special Rule: Bid ${this.forbiddenBid} is forbidden (total bids cannot equal ${this.maxBidAllowed}).`;
      } else {
        alertBox.style.display = "none";
      }
    }

    // Submit button state
    if (btnSubmit) {
      const isSelectedForbidden = this.selectedBid === this.forbiddenBid;
      btnSubmit.disabled = isSelectedForbidden || this.selectedBid === null;
      btnSubmit.innerText = `Submit Bid (${this.selectedBid ?? "-"}) 🎯`;
    }
  }

  showSubmittedBidState(bidValue) {
    const activeControls = document.getElementById("bidding-active-controls");
    const submittedBadge = document.getElementById("bidding-submitted-badge");
    const submittedVal = document.getElementById("bidding-submitted-val");

    if (activeControls) activeControls.style.display = "none";
    if (submittedBadge) {
      submittedBadge.style.display = "block";
      if (submittedVal) submittedVal.innerText = bidValue;
    }
  }

  hideBiddingPanel() {
    const panel = document.getElementById("bidding-panel-container");
    if (panel) {
      panel.style.display = "none";
    }
  }

  /* ========================================================================= */
  /* Scoreboard & Game Over Modals                                             */
  /* ========================================================================= */

  showRoundResultsModal(state) {
    this.currentRoomCode = state.roomCode;
    const round = state.round;
    if (!round || !round.roundResults) return;

    this.hideBiddingPanel();

    const roundTitle = document.getElementById("round-result-title");
    if (roundTitle) {
      roundTitle.innerText = `Round ${round.roundNumber} Complete 🎴`;
    }

    const tableBody = document.getElementById("round-results-table-body");
    if (tableBody) {
      tableBody.innerHTML = "";
      round.roundResults.forEach((res) => {
        const tr = document.createElement("tr");
        tr.className = `scoreboard-row ${res.isExact ? "exact" : "failed"}`;
        tr.innerHTML = `
          <td><strong>${res.name}</strong></td>
          <td>${res.bid}</td>
          <td>${res.won}</td>
          <td><span class="score-tag ${res.score > 0 ? "positive" : "zero"}">+${res.score}</span></td>
          <td><strong>${res.totalScore} pts</strong></td>
        `;
        tableBody.appendChild(tr);
      });
    }

    const btnNext = document.getElementById("btn-next-round");
    const waitingNotice = document.getElementById("round-result-waiting-notice");
    const isHost = state.yourPlayer && state.yourPlayer.isHost;

    if (btnNext && waitingNotice) {
      if (isHost) {
        btnNext.style.display = "inline-flex";
        btnNext.disabled = false;
        waitingNotice.style.display = "none";
      } else {
        btnNext.style.display = "none";
        waitingNotice.style.display = "block";
        waitingNotice.innerText = "Waiting for host to proceed to next round...";
      }
    }

    this.openModal("modal-round-result");
  }

  showGameOverModal(state) {
    this.currentRoomCode = state.roomCode;
    const winner = state.winner;
    if (!winner) return;

    this.hideBiddingPanel();
    this.closeModal("modal-round-result");

    const winnerNameEl = document.getElementById("game-over-winner-name");
    if (winnerNameEl) {
      if (winner.isTie) {
        winnerNameEl.innerText = `Tie: ${winner.winners.map((w) => w.name).join(" & ")}!`;
      } else {
        winnerNameEl.innerText = `🏆 ${winner.winners[0].name} Wins!`;
      }
    }

    const winnerScoreEl = document.getElementById("game-over-winner-score");
    if (winnerScoreEl) {
      winnerScoreEl.innerText = `Final Score: ${winner.score} pts`;
    }

    const tableBody = document.getElementById("game-over-table-body");
    if (tableBody) {
      tableBody.innerHTML = "";
      const medals = ["🥇", "🥈", "🥉"];
      const sorted = [...state.players].sort((a, b) => b.totalScore - a.totalScore);

      sorted.forEach((p, idx) => {
        const tr = document.createElement("tr");
        const rankIcon = medals[idx] || `${idx + 1}`;
        const isWinner = idx === 0;
        tr.innerHTML = `
          <td style="font-size: 1.25rem; text-align: center;">${rankIcon}</td>
          <td><strong style="color: ${isWinner ? "var(--gold)" : "inherit"};">${p.name}</strong></td>
          <td style="text-align: right;"><strong>${p.totalScore} pts</strong></td>
        `;
        tableBody.appendChild(tr);
      });
    }

    const btnRematch = document.getElementById("btn-rematch");
    const waitingNotice = document.getElementById("game-over-waiting-notice");
    const isHost = state.yourPlayer && state.yourPlayer.isHost;

    if (btnRematch && waitingNotice) {
      if (isHost) {
        btnRematch.style.display = "inline-flex";
        btnRematch.disabled = false;
        waitingNotice.style.display = "none";
      } else {
        btnRematch.style.display = "none";
        waitingNotice.style.display = "block";
        waitingNotice.innerText = "Waiting for host to start a rematch...";
      }
    }

    this.openModal("modal-game-over");
  }

  showEarlyEndModal(state) {
    this.currentRoomCode = state.roomCode;
    this.hideBiddingPanel();
    this.closeModal("modal-round-result");
    this.closeModal("modal-game-over");

    const endInfo = state.earlyEnd || {};
    const completed = Number.isInteger(endInfo.completedRounds) ? endInfo.completedRounds : 0;
    const total = Number.isInteger(endInfo.totalRounds) ? endInfo.totalRounds : state.totalRounds;
    const summary = document.getElementById("early-end-summary");
    if (summary) {
      const endedBy = endInfo.endedBy && endInfo.endedBy.name;
      summary.innerText = `The game ended before all planned rounds were completed. ${completed} of ${total} rounds completed${endedBy ? `; ended by ${endedBy}` : ""}.`;
    }

    const ordered = [...(state.players || [])].sort((a, b) => b.totalScore - a.totalScore);
    const leaderName = document.getElementById("early-end-leader");
    if (leaderName) {
      if (!ordered.length) leaderName.innerText = "No standings available";
      else {
        const leaders = ordered.filter((player) => player.totalScore === ordered[0].totalScore);
        leaderName.innerText = `${leaders.map((player) => player.name).join(" & ")} leading at the time the game ended`;
      }
    }

    const rows = document.getElementById("early-end-table-body");
    if (rows) {
      rows.innerHTML = "";
      ordered.forEach((player, index) => {
        const row = document.createElement("tr");
        const rank = document.createElement("td");
        const name = document.createElement("td");
        const score = document.createElement("td");
        rank.innerText = String(index + 1);
        name.innerText = player.name;
        score.innerText = `${player.totalScore} pts`;
        row.append(rank, name, score);
        rows.appendChild(row);
      });
    }

    const rematch = document.getElementById("btn-early-rematch");
    const waiting = document.getElementById("early-end-waiting-notice");
    const isHost = Boolean(state.yourPlayer && state.yourPlayer.isHost);
    if (rematch) {
      rematch.style.display = isHost ? "inline-flex" : "none";
      rematch.disabled = false;
    }
    if (waiting) {
      waiting.style.display = isHost ? "none" : "block";
      waiting.innerText = "Waiting for the host to start a rematch...";
    }
    this.openModal("modal-early-end");
  }
}

window.uiController = new UIController();
