/**
 * Lobby & Landing UI controller.
 */

class LobbyController {
  constructor() {
    this.currentRoomCode = null;
    this.isHost = false;
  }

  init() {
    // Landing Buttons
    const btnGoCreate = document.getElementById("btn-go-create");
    const btnGoJoin = document.getElementById("btn-go-join");
    const btnBackCreate = document.getElementById("btn-back-create");
    const btnBackJoin = document.getElementById("btn-back-join");
    const btnRulesLanding = document.getElementById("btn-rules-landing");
    const btnSettingsLanding = document.getElementById("btn-settings-landing");

    const formCreate = document.getElementById("form-create-game");
    const formJoin = document.getElementById("form-join-game");
    const btnCopyRoom = document.getElementById("btn-copy-room");
    const btnStartGame = document.getElementById("btn-start-game");
    const btnLeaveLobby = document.getElementById("btn-leave-lobby");

    if (btnGoCreate) {
      btnGoCreate.addEventListener("click", () => {
        this.showView("landing-view-create");
      });
    }

    if (btnGoJoin) {
      btnGoJoin.addEventListener("click", () => {
        this.showView("landing-view-join");
      });
    }

    if (btnBackCreate) {
      btnBackCreate.addEventListener("click", () => {
        this.showView("landing-view-main");
      });
    }

    if (btnBackJoin) {
      btnBackJoin.addEventListener("click", () => {
        this.showView("landing-view-main");
      });
    }

    if (btnRulesLanding) {
      btnRulesLanding.addEventListener("click", () => {
        window.uiController.openModal("modal-rules");
      });
    }

    if (btnSettingsLanding) {
      btnSettingsLanding.addEventListener("click", () => {
        window.uiController.openModal("modal-settings");
      });
    }

    // Create Game Submit
    if (formCreate) {
      formCreate.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = document.getElementById("create-player-name").value.trim();
        if (!name) {
          window.uiController.showToast("Please enter your name", "error");
          return;
        }

        const res = await window.socketClient.createGame(name, 2, 8);
        if (!res.success) {
          window.uiController.showToast(
            res.error || "Failed to create room",
            "error",
          );
        }
      });
    }

    // Join Game Submit
    if (formJoin) {
      formJoin.addEventListener("submit", async (e) => {
        e.preventDefault();
        const code = document
          .getElementById("join-room-code")
          .value.trim()
          .toUpperCase();
        const name = document.getElementById("join-player-name").value.trim();

        if (!name) {
          window.uiController.showToast("Please enter your name", "error");
          return;
        }
        if (!code) {
          window.uiController.showToast("Please enter room code", "error");
          return;
        }

        const res = await window.socketClient.joinGame(code, name);
        if (!res.success) {
          window.uiController.showToast(
            res.error || "Failed to join room",
            "error",
          );
        }
      });
    }

    // Copy Room Code
    if (btnCopyRoom) {
      btnCopyRoom.addEventListener("click", () => {
        if (!this.currentRoomCode) return;
        navigator.clipboard
          .writeText(this.currentRoomCode)
          .then(() => {
            window.uiController.showToast(
              "Room code copied to clipboard!",
              "success",
            );
          })
          .catch(() => {
            window.uiController.showToast(
              `Room code: ${this.currentRoomCode}`,
              "info",
            );
          });
      });
    }

    // Copy LAN URL
    const btnCopyLanUrl = document.getElementById("btn-copy-lan-url");
    if (btnCopyLanUrl) {
      btnCopyLanUrl.addEventListener("click", () => {
        const lanUrlEl = document.querySelector(".lan-url-display");
        const urlToCopy =
          (lanUrlEl && lanUrlEl.innerText) || window.location.origin;
        navigator.clipboard
          .writeText(urlToCopy)
          .then(() => {
            window.uiController.showToast(
              "LAN Game Link copied to clipboard!",
              "success",
            );
          })
          .catch(() => {
            window.uiController.showToast(`LAN Link: ${urlToCopy}`, "info");
          });
      });
    }

    // Start Game
    if (btnStartGame) {
      btnStartGame.addEventListener("click", async () => {
        if (!this.currentRoomCode) return;
        btnStartGame.disabled = true;
        const selectEl = document.getElementById("select-game-length");
        const totalRounds = selectEl
          ? parseInt(selectEl.value, 10) || undefined
          : undefined;
        const res = await window.socketClient.startGame(
          this.currentRoomCode,
          totalRounds,
        );
        if (!res.success) {
          window.uiController.showToast(
            res.error || "Cannot start game",
            "error",
          );
          btnStartGame.disabled = false;
        }
      });
    }

    // Leave Lobby
    if (btnLeaveLobby) {
      btnLeaveLobby.addEventListener("click", async () => {
        if (this.currentRoomCode) {
          await window.socketClient.leaveGame(this.currentRoomCode);
        }
        window.location.reload();
      });
    }
  }

  showView(viewId) {
    const views = [
      "landing-view-main",
      "landing-view-create",
      "landing-view-join",
    ];
    views.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.style.display = id === viewId ? "flex" : "none";
    });
  }

  /**
   * Populates the game-length dropdown based on current player count.
   * Options: 1 .. min(13, floor(52 / playerCount)), default = min(4, max)
   */
  populateGameLengthDropdown(playerCount) {
    const selectEl = document.getElementById("select-game-length");
    if (!selectEl) return;

    const maxRounds = Math.min(13, Math.floor(52 / Math.max(2, playerCount)));
    const currentVal = parseInt(selectEl.value, 10) || 0;

    selectEl.innerHTML = "";
    for (let r = 1; r <= maxRounds; r++) {
      const opt = document.createElement("option");
      opt.value = r;
      opt.textContent = `${r} Round${r > 1 ? "s" : ""}`;
      selectEl.appendChild(opt);
    }

    // Default to min(4, maxRounds) or preserve existing valid selection
    if (currentVal >= 1 && currentVal <= maxRounds) {
      selectEl.value = currentVal;
    } else {
      selectEl.value = Math.min(4, maxRounds);
    }
  }

  renderLobby(state) {
    this.currentRoomCode = state.roomCode;
    const yourPlayer = state.yourPlayer;
    this.isHost = yourPlayer && yourPlayer.isHost;

    const roomCodeEl = document.getElementById("lobby-room-code-display");
    if (roomCodeEl) {
      roomCodeEl.innerText = state.roomCode;
    }

    const playersCountEl = document.getElementById("lobby-players-count");
    if (playersCountEl) {
      playersCountEl.innerText = `(${state.players.length}/8)`;
    }

    // Render player chips
    const listEl = document.getElementById("lobby-player-list");
    if (listEl) {
      listEl.innerHTML = "";
      state.players.forEach((p) => {
        const chip = document.createElement("div");
        chip.className = "player-chip";

        const isYou = yourPlayer && p.id === yourPlayer.id;
        const initial = (p.name || "?")[0].toUpperCase();

        chip.innerHTML = `
          <div class="player-chip-info">
            <div class="player-chip-avatar">${initial}</div>
            <div class="player-chip-name">${p.name}</div>
          </div>
          <div class="player-chip-badges">
            ${p.isHost ? '<span class="badge-host">HOST 👑</span>' : ""}
            ${isYou ? '<span class="badge-you">YOU</span>' : ""}
            <span class="status-dot ${p.connected ? "" : "disconnected"}"></span>
          </div>
        `;
        listEl.appendChild(chip);
      });
    }

    // Host controls
    const btnStart = document.getElementById("btn-start-game");
    const waitingNotice = document.getElementById("lobby-waiting-notice");
    const gameLengthSection = document.getElementById(
      "lobby-game-length-section",
    );

    if (this.isHost) {
      // Show and populate game length selector
      if (gameLengthSection) gameLengthSection.style.display = "block";
      this.populateGameLengthDropdown(state.players.length);

      if (btnStart && waitingNotice) {
        btnStart.style.display = "inline-flex";
        waitingNotice.style.display = "none";
        btnStart.disabled = state.players.length < 2;
        btnStart.innerText =
          state.players.length < 2
            ? "Need 2+ Players to Start"
            : "Start Game ♠";
      }
    } else {
      if (gameLengthSection) gameLengthSection.style.display = "none";
      if (btnStart) btnStart.style.display = "none";
      if (waitingNotice) {
        waitingNotice.style.display = "block";
        waitingNotice.innerText = "Waiting for host to start the game...";
      }
    }
  }
}

window.lobbyController = new LobbyController();
