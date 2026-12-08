/**
 * Main Client Application Bootstrap & Event Router.
 */

document.addEventListener("DOMContentLoaded", () => {
  // 1. Initialize UI, Audio, and Game Controllers
  window.uiController.init();
  window.lobbyController.init();
  window.gameController.init();
  window.chatController.init();
  window.socketClient.init();

  // 2. Setup Screen Routing based on Game State
  window.socketClient.onState((state) => {
    if (!state) return;
    window.chatController.updateGameState(state);

    const currentScreen =
      state.gamePhase === "LOBBY" ? "screen-lobby" : "screen-game";
    showScreen(currentScreen);

    if (state.gamePhase === "LOBBY") {
      window.lobbyController.renderLobby(state);
    } else {
      window.gameController.renderGame(state);
    }
  });

  // 3. Socket notification handlers for audio, animations, and user feedback.
  window.socketClient.on("playerJoined", (data) => {
    window.uiController.showToast(`${data.name} joined the room!`, "info");
  });

  window.socketClient.on("playerDisconnected", (data) => {
    window.uiController.showToast(`⚠ ${data.name} disconnected`, "error");
  });

  window.socketClient.on("gameStarted", (data) => {
    window.soundManager.playGameStart();
    window.uiController.closeModal("modal-round-result");
    window.uiController.showToast(
      `Game started! Trump is ${data.trumpSuit} (Starter: ${data.startingPlayerName || "Player"})`,
      "success",
    );
  });

  window.socketClient.on("biddingStarted", (data) => {
    window.uiController.showToast(
      `🎯 Bidding started! ${data.firstBidderName} bids first`,
      "info",
    );
  });

  window.socketClient.on("cardPlayed", (data) => {
    window.soundManager.playCard();
  });

  window.socketClient.on("trickCompleted", (data) => {
    window.soundManager.playTrickWin();
    // 1. Highlight the winning card on the table
    if (data.winningCard && data.winningCard.id) {
      const winningWrapper = document.getElementById(`trick-card-${data.winningCard.id}`);
      if (winningWrapper) {
        winningWrapper.classList.add("winning-card");
      }
    }

    // 2. Show temporary trick winner banner on table
    const winnerBanner = document.getElementById("trick-winner-banner");
    if (winnerBanner) {
      winnerBanner.innerText = `👑 ${data.winnerName} won with ${data.winningCard.symbol}${data.winningCard.rank}`;
      winnerBanner.style.display = "block";
    }

    // 3. Short pause, then sweep cards away before next trick
    setTimeout(() => {
      document.querySelectorAll(".trick-card-wrapper").forEach((el) => {
        el.classList.add("sweep-out");
      });
    }, 1100);

    setTimeout(() => {
      if (winnerBanner) {
        winnerBanner.style.display = "none";
      }
    }, 1700);
  });

  window.socketClient.on("roundStarted", (data) => {
    window.soundManager.playDeal();
    window.uiController.closeModal("modal-round-result");
    window.uiController.hideBiddingPanel();
    window.uiController.showToast(
      `Round ${data.roundNumber} started (${data.cardsPerPlayer} Cards, Trump: ${data.trumpSuit}, Starter: ${data.startingPlayerName || "Player"})`,
      "info",
    );
  });

  window.socketClient.on("roundCompleted", (data) => {
    window.soundManager.playRoundComplete();
  });

  window.socketClient.on("gameReset", () => {
    window.uiController.closeModal("modal-game-over");
    window.uiController.closeModal("modal-round-result");
    window.uiController.hideBiddingPanel();
    window.uiController.showToast("Game has been reset for a rematch!", "info");
  });
});

/**
 * Switches active top-level screen.
 * @param {string} screenId
 */
function showScreen(screenId) {
  const screens = ["screen-landing", "screen-lobby", "screen-game"];
  screens.forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.classList.toggle("active", id === screenId);
    }
  });
}
