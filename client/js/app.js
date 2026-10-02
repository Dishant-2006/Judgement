/**
 * Main Client Application Bootstrap & Event Router.
 */

document.addEventListener("DOMContentLoaded", () => {
  // 1. Initialize UI, Audio, and Game Controllers
  window.uiController.init();
  window.lobbyController.init();
  window.gameController.init();
  window.socketClient.init();

  // 2. Setup Screen Routing based on Game State
  window.socketClient.onState((state) => {
    if (!state) return;

    const currentScreen =
      state.gamePhase === "LOBBY" ? "screen-lobby" : "screen-game";
    showScreen(currentScreen);

    if (state.gamePhase === "LOBBY") {
      window.lobbyController.renderLobby(state);
    } else {
      window.gameController.renderGame(state);
    }
  });

  // 3. Socket Notification Handlers for Audio, Animations & Activity Log
  window.socketClient.on("playerJoined", (data) => {
    window.uiController.showToast(`${data.name} joined the room!`, "info");
    window.uiController.addLogEntry(`👋 ${data.name} joined`);
  });

  window.socketClient.on("playerDisconnected", (data) => {
    window.uiController.showToast(`⚠ ${data.name} disconnected`, "error");
    window.uiController.addLogEntry(`⚠ ${data.name} disconnected`);
  });

  window.socketClient.on("gameStarted", (data) => {
    window.soundManager.playGameStart();
    window.uiController.closeModal("modal-round-result");
    window.uiController.showToast(
      `Game started! Trump is ${data.trumpSuit} (Starter: ${data.startingPlayerName || "Player"})`,
      "success",
    );
    window.uiController.addLogEntry(
      `🚀 Game started! Trump: ${data.trumpSuit}, Starter: ${data.startingPlayerName || "Player"}`,
    );
  });

  window.socketClient.on("playerReady", (data) => {
    window.uiController.addLogEntry(`👍 ${data.playerName} is ready`);
  });

  window.socketClient.on("biddingStarted", (data) => {
    window.uiController.showToast(
      `🎯 Bidding started! ${data.firstBidderName} bids first`,
      "info",
    );
    window.uiController.addLogEntry(
      `🎯 Bidding begins. First bidder: ${data.firstBidderName}`,
    );
  });

  window.socketClient.on("bidAccepted", (data) => {
    window.uiController.addLogEntry(`🎯 ${data.playerName} bid ${data.bid}`);
  });

  window.socketClient.on("cardPlayed", (data) => {
    window.soundManager.playCard();
    window.uiController.addLogEntry(
      `🂠 ${data.playerName} played ${data.card.symbol}${data.card.rank}`,
    );
  });

  window.socketClient.on("trickCompleted", (data) => {
    window.soundManager.playTrickWin();
    window.uiController.addLogEntry(
      `👑 ${data.winnerName} won the trick with ${data.winningCard.symbol}${data.winningCard.rank}`,
    );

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
    window.uiController.addLogEntry(
      `--- Round ${data.roundNumber} (${data.cardsPerPlayer} Cards, Trump: ${data.trumpSuit}, Starter: ${data.startingPlayerName || "Player"}) ---`,
    );
  });

  window.socketClient.on("roundCompleted", (data) => {
    window.soundManager.playRoundComplete();
    window.uiController.addLogEntry(`⭐ Round ${data.roundNumber} complete!`);
  });

  window.socketClient.on("gameReset", () => {
    window.uiController.closeModal("modal-game-over");
    window.uiController.closeModal("modal-round-result");
    window.uiController.hideBiddingPanel();
    window.uiController.showToast("Game has been reset for a rematch!", "info");
    window.uiController.addLogEntry("🔄 Rematch started!");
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
