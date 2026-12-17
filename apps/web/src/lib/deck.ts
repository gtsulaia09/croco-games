/**
 * Card colours: the classic two-colour deck (red hearts and diamonds, black spades and clubs) or
 * the four-colour deck (diamonds blue, clubs green) that makes flush draws easier to read. The
 * choice is stored on this device and set as <html data-deck>, which the card inks read.
 */
export type DeckColours = "two" | "four";

const KEY = "corpo:deck";

export function storedDeck(): DeckColours {
  try {
    return localStorage.getItem(KEY) === "four" ? "four" : "two";
  } catch {
    return "two";
  }
}

export function applyDeck(deck: DeckColours): void {
  if (deck === "four") document.documentElement.dataset.deck = "four";
  else delete document.documentElement.dataset.deck;
}

export function saveDeck(deck: DeckColours): void {
  try {
    localStorage.setItem(KEY, deck);
  } catch {
    // No storage: the choice lasts for this page only.
  }
  applyDeck(deck);
}
