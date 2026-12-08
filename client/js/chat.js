/** Compact room chat using the existing Socket.IO client. */
class ChatController {
  constructor() {
    this.initialized = false;
    this.connected = false;
    this.isMobile = false;
    this.isOpen = false;
    this.unreadCount = 0;
    this.roomCode = null;
    this.playerId = null;
    this.onlineCount = 0;
    this.gamePhase = null;
    this.messageList = null;
    this.input = null;
    this.sendButton = null;
    this.errorElement = null;
    this.panel = null;
    this.launcher = null;
    this.backdrop = null;
    this.mediaQuery = null;
  }

  init() {
    if (this.initialized) return;
    this.initialized = true;
    this.panel = document.getElementById("game-chat-panel");
    this.launcher = document.getElementById("game-chat-launcher");
    this.backdrop = document.getElementById("game-chat-backdrop");
    this.messageList = document.getElementById("chat-messages");
    this.input = document.getElementById("chat-input");
    this.sendButton = document.getElementById("chat-send");
    this.errorElement = document.getElementById("chat-feedback");
    if (!this.panel || !this.messageList || !this.input || !this.sendButton) return;

    this.mediaQuery = window.matchMedia("(max-width: 1050px)");
    this.updateLayoutMode();
    this.mediaQuery.addEventListener?.("change", () => this.updateLayoutMode());

    this.launcher?.addEventListener("click", () => this.setOpen(true));
    this.backdrop?.addEventListener("click", () => this.setOpen(false));
    document.getElementById("chat-panel-toggle")?.addEventListener("click", () => {
      if (this.isMobile) this.setOpen(false);
      else this.setCollapsed(!this.isCollapsed);
    });
    this.input.addEventListener("input", () => {
      this.autoSizeInput();
      this.showFeedback("");
      this.updateComposer();
    });
    this.input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        document.getElementById("chat-composer").requestSubmit();
      }
    });
    document.getElementById("chat-composer")?.addEventListener("submit", (event) => {
      event.preventDefault();
      this.sendCurrentMessage();
    });
    this.messageList.addEventListener("scroll", () => {
      if (this.isChatVisible() && this.isNearBottom()) this.clearUnread();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.isMobile && this.isOpen) {
        this.setOpen(false);
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (this.isChatVisible() && this.isNearBottom()) this.clearUnread();
    });

    const visualViewport = window.visualViewport;
    if (visualViewport) {
      const updateViewport = () => this.updateVisualViewport();
      visualViewport.addEventListener("resize", updateViewport);
      visualViewport.addEventListener("scroll", updateViewport);
      window.addEventListener("resize", updateViewport);
      this.updateVisualViewport();
    }

    window.socketClient.on("chat:history", (messages) => this.renderHistory(messages));
    window.socketClient.on("chat:message", (message) => this.receiveMessage(message));
    window.socketClient.on("chat:error", (error) => this.showFeedback(error.error));
    window.socketClient.on("connectionStatus", (connected) => {
      this.connected = connected;
      this.updateComposer();
      this.updateConnectionLabel();
    });
    this.connected = window.socketClient.connected;
    this.updateComposer();
    this.updateConnectionLabel();
  }

  updateLayoutMode() {
    this.isMobile = Boolean(this.mediaQuery?.matches);
    this.isOpen = false;
    this.applyOpenState();
  }

  updateVisualViewport() {
    if (!this.panel || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const bottomInset = Math.max(
      0,
      window.innerHeight - viewport.height - viewport.offsetTop,
    );
    this.panel.style.setProperty("--chat-visual-height", `${viewport.height}px`);
    this.panel.style.setProperty("--chat-keyboard-offset", `${bottomInset}px`);
  }

  setOpen(open) {
    this.isOpen = Boolean(open);
    this.applyOpenState();
    if (this.isOpen) {
      requestAnimationFrame(() => {
        this.messageList.scrollTop = this.messageList.scrollHeight;
        this.clearUnread();
      });
    } else if (this.isMobile) {
      this.launcher?.focus();
    }
  }

  applyOpenState() {
    if (!this.panel) return;
    this.panel.classList.toggle("is-mobile-open", this.isMobile && this.isOpen);
    this.panel.classList.toggle("is-desktop-open", !this.isMobile && this.isOpen);
    this.panel.parentElement?.classList.toggle("chat-open", !this.isMobile && this.isOpen);
    this.backdrop?.classList.toggle("is-visible", this.isMobile && this.isOpen);
    this.panel.setAttribute("aria-hidden", String(!this.isOpen));
    this.launcher?.setAttribute("aria-expanded", String(this.isOpen));
    if (this.launcher) this.launcher.hidden = this.isOpen;
    const toggle = document.getElementById("chat-panel-toggle");
    if (toggle) {
      toggle.setAttribute("aria-expanded", String(this.isOpen));
      toggle.setAttribute("aria-label", "Close game chat");
      toggle.textContent = "×";
    }
    this.updateBadge();
  }

  setCollapsed(collapsed) {
    this.setOpen(!collapsed);
  }

  updateGameState(state) {
    if (!state) return;
    this.roomCode = state.roomCode || null;
    this.playerId = state.yourPlayer?.id || null;
    this.onlineCount = Array.isArray(state.players)
      ? state.players.filter((player) => player.connected).length
      : 0;
    this.gamePhase = state.gamePhase;
    const count = document.getElementById("chat-player-count");
    if (count) count.textContent = `${this.onlineCount} online`;
    this.messageList?.querySelectorAll(".chat-message").forEach((item) => {
      const isOwn = item.dataset.senderId === this.playerId;
      item.classList.toggle("is-own-message", isOwn);
    });
    this.updateComposer();
  }

  updateConnectionLabel() {
    const status = document.getElementById("chat-connection-status");
    if (!status) return;
    status.textContent = this.connected ? "Connected" : "Reconnecting";
    status.classList.toggle("is-offline", !this.connected);
    this.updateComposer();
  }

  updateComposer() {
    if (!this.input || !this.sendButton) return;
    const trimmed = this.input.value.trim();
    const activeGame = this.gamePhase === "ROUND_ACTIVE" || this.gamePhase === "ROUND_RESULT";
    this.sendButton.disabled = !this.connected || !this.roomCode || !activeGame || !trimmed;
    this.input.disabled = !this.connected || !activeGame;
    const counter = document.getElementById("chat-character-count");
    if (counter) counter.textContent = `${this.input.value.length}/300`;
  }

  autoSizeInput() {
    this.input.style.height = "auto";
    this.input.style.height = `${Math.min(this.input.scrollHeight, 100)}px`;
  }

  async sendCurrentMessage() {
    const raw = this.input.value;
    const message = raw.trim();
    if (!message) {
      this.showFeedback("Type a message before sending.");
      return;
    }
    if (message.length > 300) {
      this.showFeedback("Messages are limited to 300 characters.");
      return;
    }
    if (!this.connected) {
      this.showFeedback("Chat is reconnecting. Your message was kept.");
      return;
    }

    this.sendButton.disabled = true;
    this.showFeedback("");
    try {
      const response = await window.socketClient.sendChatMessage(message);
      if (!response.success) {
        this.showFeedback(response.error || "Message could not be sent.");
        return;
      }
      if (this.input.value === raw) this.input.value = "";
      this.updateComposer();
      this.input.focus();
    } catch (error) {
      this.showFeedback(error.message || "Message delivery failed. Your message was kept.");
    } finally {
      this.updateComposer();
    }
  }

  renderHistory(messages) {
    if (!this.messageList) return;
    this.messageList.replaceChildren();
    const safeMessages = Array.isArray(messages) ? messages.slice(-100) : [];
    this.lastMessage = safeMessages.length
      ? safeMessages[safeMessages.length - 1]
      : null;
    if (safeMessages.length === 0) {
      this.showEmptyState();
    } else {
      safeMessages.forEach((message, index) => {
        this.appendMessage(message, safeMessages[index - 1], false);
      });
    }
    this.messageList.scrollTop = this.messageList.scrollHeight;
    this.clearUnread();
  }

  receiveMessage(message) {
    if (!message || !this.messageList) return;
    const wasNearBottom = this.isNearBottom();
    const previous = this.messageList.lastElementChild?.dataset?.messageId
      ? this.lastMessage
      : null;
    this.messageList.querySelector(".chat-empty-state")?.remove();
    this.appendMessage(message, previous, true);
    this.lastMessage = message;

    while (this.messageList.children.length > 100) {
      this.messageList.firstElementChild.remove();
    }
    if (this.isChatVisible() && wasNearBottom) {
      this.messageList.scrollTop = this.messageList.scrollHeight;
      this.clearUnread();
    } else if (message.senderId !== this.playerId) {
      this.unreadCount += 1;
      this.updateBadge();
      this.showIncomingPreview(message);
    }
  }

  showIncomingPreview(message) {
    if (this.isMobile || this.isOpen || !message || message.senderId === this.playerId) return;
    const preview = document.getElementById("chat-incoming-preview");
    if (!preview) return;
    preview.textContent = `${message.senderName || "Player"}: ${message.text}`;
    preview.classList.add("is-visible");
    clearTimeout(this.previewTimer);
    this.previewTimer = setTimeout(() => preview.classList.remove("is-visible"), 2600);
  }

  appendMessage(message, previous, animate) {
    const item = document.createElement("li");
    item.className = "chat-message";
    if (animate) item.classList.add("is-new");
    if (message.senderId === this.playerId) item.classList.add("is-own-message");
    const timestamp = Number(message.timestamp) || Date.now();
    const isGrouped = previous &&
      previous.senderId === message.senderId &&
      timestamp - Number(previous.timestamp) < 120000;
    if (isGrouped) item.classList.add("is-grouped");
    item.dataset.messageId = message.id || "";
    item.dataset.senderId = message.senderId || "";

    if (!isGrouped) {
      const meta = document.createElement("div");
      meta.className = "chat-message-meta";
      const name = document.createElement("span");
      name.className = "chat-sender-name";
      name.textContent = message.senderName || "Player";
      const time = document.createElement("time");
      time.className = "chat-timestamp";
      time.dateTime = new Date(timestamp).toISOString();
      time.textContent = new Date(timestamp).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });
      meta.append(name, time);
      item.append(meta);
    }

    const text = document.createElement("p");
    text.className = "chat-message-text";
    text.textContent = message.text;
    item.append(text);
    this.messageList.append(item);
  }

  showEmptyState() {
    const empty = document.createElement("li");
    empty.className = "chat-empty-state";
    empty.textContent = "No messages yet. Say hello!";
    this.messageList.append(empty);
  }

  isNearBottom() {
    return (
      this.messageList.scrollHeight -
      this.messageList.scrollTop -
      this.messageList.clientHeight < 48
    );
  }

  isChatVisible() {
    if (document.hidden) return false;
    const gameScreen = document.getElementById("screen-game");
    if (gameScreen && !gameScreen.classList.contains("active")) return false;
    return this.isOpen;
  }

  clearUnread() {
    this.unreadCount = 0;
    this.updateBadge();
  }

  updateBadge() {
    const badge = document.getElementById("chat-unread-badge");
    const desktopBadge = document.getElementById("chat-unread-desktop");
    [badge, desktopBadge].forEach((element) => {
      if (!element) return;
      element.hidden = this.unreadCount === 0;
      element.textContent = this.unreadCount > 9 ? "9+" : String(this.unreadCount);
    });
  }

  showFeedback(message) {
    if (!this.errorElement) return;
    this.errorElement.textContent = message || "";
  }
}

window.chatController = new ChatController();
