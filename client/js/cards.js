/**
 * Card rendering and layout utilities.
 */

const SUIT_ORDER = {
  SPADES: 1,
  DIAMONDS: 2,
  CLUBS: 3,
  HEARTS: 4,
};

/**
 * Creates a DOM element representing a playing card.
 *
 * @param {Object} card - { id, suit, rank, symbol, color, value }
 * @param {Object} options - { isPlayable, isSelected, onClick, disabled, dealIndex }
 * @returns {HTMLElement}
 */
function createCardElement(card, options = {}) {
  const cardEl = document.createElement("div");
  const colorClass = card.color || (card.suit === "HEARTS" || card.suit === "DIAMONDS" ? "red" : "black");
  cardEl.className = `card ${colorClass}`;
  cardEl.dataset.cardId = card.id;

  if (options.isPlayable) {
    cardEl.classList.add("playable");
  }
  if (options.isSelected) {
    cardEl.classList.add("selected");
  }
  if (options.disabled) {
    cardEl.classList.add("disabled");
  }
  if (typeof options.dealIndex === "number") {
    cardEl.classList.add("deal-animate");
    cardEl.style.setProperty("--deal-idx", options.dealIndex);
  }

  cardEl.innerHTML = `
    <div class="card-corner top-left">
      <span class="card-rank">${card.rank}</span>
      <span class="card-suit-sm">${card.symbol}</span>
    </div>
    <div class="card-center">${card.symbol}</div>
    <div class="card-corner bottom-right">
      <span class="card-rank">${card.rank}</span>
      <span class="card-suit-sm">${card.symbol}</span>
    </div>
  `;

  if (options.onClick) {
    cardEl.addEventListener("click", (e) => {
      e.stopPropagation();
      options.onClick(card);
    });
  }

  return cardEl;
}

/**
 * Sorts player hand by suit and then ascending by rank.
 * @param {Array<Object>} hand
 * @returns {Array<Object>}
 */
function sortHand(hand) {
  if (!hand) return [];
  return [...hand].sort((a, b) => {
    const suitA = SUIT_ORDER[a.suit] || 0;
    const suitB = SUIT_ORDER[b.suit] || 0;
    if (suitA !== suitB) {
      return suitA - suitB;
    }
    return a.value - b.value;
  });
}

window.CardUtils = {
  createCardElement,
  sortHand,
};
