import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * Plays every game in local practice mode against bots for a number of human turns,
 * through the real UI. A turn counts when "Your turn" disappears after our input.
 */
const GAMES = ["joker", "japanese_joker", "bura3", "bura5", "holdem", "omaha", "dominoes", "backgammon", "phurti", "durak"] as const;
const HUMAN_TURNS = 6;

async function firstEnabled(scope: Locator): Promise<Locator | null> {
  const all = await scope.all();
  for (const el of all) if ((await el.isVisible()) && (await el.isEnabled())) return el;
  return null;
}

/**
 * Clicks like a player would. A big hand on a narrow screen overlaps its cards, so the next card
 * covers the middle of this one, where Playwright clicks by default. Cards are tapped on their
 * left edge, which stays visible.
 */
async function tap(el: Locator): Promise<void> {
  if (await el.evaluate((n) => n.classList.contains("pcard"))) {
    const box = await el.boundingBox();
    if (box) {
      await el.click({ position: { x: Math.min(10, box.width * 0.15), y: box.height / 2 } });
      return;
    }
  }
  await el.click();
}

async function clickFirst(scope: Locator): Promise<boolean> {
  const el = await firstEnabled(scope);
  if (!el) return false;
  await tap(el);
  return true;
}

const hand = (page: Page) => page.getByRole("group", { name: "Your hand" });

async function step(page: Page, game: (typeof GAMES)[number]): Promise<void> {
  const dialog = page.getByRole("dialog");
  if (await dialog.isVisible()) {
    await clickFirst(dialog.locator("button:not([aria-label=close])"));
    return;
  }
  switch (game) {
    case "joker":
      if (await clickFirst(page.getByRole("group", { name: /Choose trump|Declare trump/ }).getByRole("button"))) return;
      if (await clickFirst(page.getByRole("group", { name: "How many tricks will you take?" }).getByRole("button"))) return;
      await clickFirst(hand(page).locator("button.pcard"));
      return;
    case "japanese_joker":
      if (await clickFirst(page.getByRole("group", { name: "Choose trump" }).getByRole("button"))) return;
      if (await clickFirst(hand(page).locator("button.pcard"))) return;
      await clickFirst(page.getByRole("group", { name: "My table cards" }).locator("button.pcard"));
      return;
    case "bura3":
    case "bura5": {
      // Decisions that interrupt the normal flow: the colour call that decides who leads, or an
      // opponent's Party Davi offer (refusing would lose the match).
      if (await clickFirst(page.getByRole("button", { name: "Red", exact: true }))) return;
      if (await clickFirst(page.getByRole("button", { name: "Accept", exact: true }))) return;
      // After taking a trick with 31+ points: keep playing instead of calling var.
      if (await clickFirst(page.getByRole("button", { name: "Continue", exact: true }))) return;
      const lead = page.getByRole("button", { name: "Lead", exact: true });
      if (await lead.isVisible()) {
        await clickFirst(hand(page).locator("button.pcard"));
        await lead.click();
        return;
      }
      // The answer hint names the number of cards: "Select N card(s) to answer", or against a
      // malutka "Answer the malutka: add N cards (up to M)".
      const respond = page.getByText(/Select (\d+) card\(s\) to answer|Answer the malutka: add (\d+) cards/).first();
      const need = Number((await respond.textContent({ timeout: 5000 }).catch(() => null))?.match(/\d+/)?.[0] ?? 1);
      const cards = await hand(page).locator("button.pcard").all();
      for (const c of cards.slice(0, need)) await tap(c);
      // Giving the cards up (face down in 3-Card Bura, face up in 5-Card Bura) is always legal; beating may not be.
      await page.getByRole("button", { name: game === "bura3" ? "Throw face down" : "Give the cards" }).click();
      return;
    }
    case "holdem":
    case "omaha":
      if (await clickFirst(page.getByRole("button", { name: "Check", exact: true }))) return;
      await clickFirst(page.getByRole("button", { name: /^Call \d+$/ }));
      return;
    case "dominoes":
      if (await page.getByText("Which end?").isVisible()) {
        await clickFirst(page.getByRole("button", { name: /^(Left|Right|Up|Down) \(/ }));
        return;
      }
      if (await clickFirst(hand(page).getByRole("button"))) return;
      if (await clickFirst(page.getByRole("button", { name: /^Draw/ }))) return;
      await clickFirst(page.getByRole("button", { name: "Pass", exact: true }));
      return;
    case "backgammon": {
      if (await clickFirst(page.getByRole("button", { name: "Take", exact: true }))) return;
      if (await clickFirst(page.getByRole("button", { name: "Roll", exact: true }))) return;
      // Georgian Nardi (default): every move is sent as soon as a highlighted point is clicked.
      await page.locator("[data-source]").first().dispatchEvent("click");
      await page.locator("[data-target]").first().dispatchEvent("click");
      return;
    }
    case "durak": {
      // Defender: take (always legal). Attacker: lead the first card. Throw-in round: decline.
      if (await clickFirst(page.getByRole("button", { name: "Take", exact: true }))) return;
      if (await clickFirst(page.getByRole("button", { name: /^(Beaten|Pass|Done)$/ }))) return;
      // Select a card only when none is selected (a second tap would unselect it), then wait for
      // the Attack button to render before pressing it.
      const selected = hand(page).locator('button.pcard[aria-pressed="true"]');
      if ((await selected.count()) === 0 && !(await clickFirst(hand(page).locator("button.pcard:not([disabled])")))) return;
      await page.getByRole("button", { name: /^Attack/ }).first().click({ timeout: 3000 }).catch(() => undefined);
      return;
    }
    case "phurti":
      // Play the first card; take the best capture when there is one, else place it on the table.
      if (!(await clickFirst(hand(page).locator("button.pcard")))) return;
      if (await clickFirst(page.getByRole("button", { name: /^(Best|Phurti)/ }))) {
        await clickFirst(page.getByRole("button", { name: /^Capture/ }));
        return;
      }
      await clickFirst(page.getByRole("button", { name: "Place on table", exact: true }));
      return;
  }
}

test.describe("practice mode", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("corpo.locale", "en"));
  });

  for (const game of GAMES) {
    test(`plays ${game} against bots`, async ({ guarded: page }) => {
      test.setTimeout(game === "durak" ? 240_000 : 90_000);
      await page.goto(`./#/practice/${game}`);
      await expect(page.getByText("Practice mode: runs entirely in your browser")).toBeVisible();
      // Joker and Bura open on the table-rules screen first.
      if (game === "joker" || game === "bura3" || game === "bura5") {
        const start = page.getByRole("button", { name: "Start game" });
        await expect(start).toBeVisible();
        await start.click();
      }
      const yourTurn = page.getByText("Your turn", { exact: true });
      const finished = page.getByText(/Match finished|You are out of chips/).first();
      let turns = 0;
      for (let guard = 0; turns < HUMAN_TURNS && guard < 60; guard++) {
        // A Duraka battle between two bots (attack, covers, throw-ins) can take a while to animate.
        await expect(yourTurn.or(finished)).toBeVisible({ timeout: game === "durak" ? 60_000 : 20_000 });
        if (await finished.isVisible()) break;
        await step(page, game);
        // Our input either ends the turn or (multi-step turns) keeps it; give the UI a moment.
        await page.waitForTimeout(150);
        if (!(await yourTurn.isVisible())) turns++;
      }
      expect(turns).toBeGreaterThan(0);
      await expect(page.getByText("invalid_action")).toHaveCount(0);
    });
  }

  test("new game restarts the table", async ({ guarded: page }) => {
    // The hand counter lives in the game-info window, so the bar stays one line.
    const handOne = async () => {
      await page.getByRole("button", { name: "Game info" }).click();
      const info = page.getByRole("dialog");
      await expect(info.getByText(/Hand 1 of/)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(info).toHaveCount(0);
    };
    await page.goto("./#/practice/dominoes");
    await handOne();
    await page.getByRole("button", { name: "New game" }).click();
    await handOne();
  });
});

test.describe("offline (PWA)", () => {
  test("practice keeps working offline after one visit", async ({ guarded: page, context }) => {
    await page.addInitScript(() => localStorage.setItem("corpo.locale", "en"));
    // A game without a table-rules screen, so the table is live right after each load.
    await page.goto("./#/practice/phurti");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    // Second visit runs through the now-controlling service worker and fills its cache.
    await page.reload();
    await expect(page.getByText("Your turn", { exact: true }).or(page.getByText(/Waiting for/))).toBeVisible();
    await page.evaluate(() => (navigator.serviceWorker.controller ? true : Promise.reject(new Error("not controlled"))));
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText("Practice mode: runs entirely in your browser")).toBeVisible();
    await expect(page.getByText("Your turn", { exact: true }).or(page.getByText(/Waiting for/))).toBeVisible();
    await context.setOffline(false);
  });
});
