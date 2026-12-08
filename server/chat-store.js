const MAX_CHAT_HISTORY = 100;

class ChatStore {
  constructor(maxMessages = MAX_CHAT_HISTORY) {
    this.maxMessages = maxMessages;
    this.rooms = new Map();
  }

  get(roomCode) {
    return [...(this.rooms.get(roomCode) || [])];
  }

  add(roomCode, message) {
    const history = this.rooms.get(roomCode) || [];
    history.push(message);
    if (history.length > this.maxMessages) {
      history.splice(0, history.length - this.maxMessages);
    }
    this.rooms.set(roomCode, history);
    return message;
  }

  deleteRoom(roomCode) {
    this.rooms.delete(roomCode);
  }
}

module.exports = { ChatStore, MAX_CHAT_HISTORY };
