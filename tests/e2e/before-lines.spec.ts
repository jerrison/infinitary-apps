import { test, expect } from "@playwright/test";
import { openDatabase } from "../../src/core/storage/db";
import { scratchDir } from "../helpers/scratchDirs";
import { cardBody } from "./frames";
import { seedRepo } from "./githubStub";
import { launchApp } from "./launch";
import { resizeWindow } from "./layout";
import { windowShot } from "./pictures";
import { seedProject } from "./projectSeed";
import { promptInput } from "./prompt";
import { BUILD, KEEP, BUTTON_LINES_MARKER, BUTTON_LINES_TITLE, buttonLines } from "./scenarios/buttonLines";
import { cardReply, shownCard, shownEntry } from "./stack";
import { focusOn } from "./windowKeys";
let SHOTS = "";
test("before", async () => {
  test.setTimeout(120_000);
  SHOTS = test.info().outputPath("evidence");
  const userDataDir = scratchDir("infinitary-button-lines-");
  const repo = seedRepo(userDataDir);
  const db = openDatabase(userDataDir);
  seedProject(db, { id: "repo-shop", path: repo.repoDir, name: "shop", setupKind: "clone", origin: null, runsOn: null, delivery: "local-only", rigor: "standard" });
  db.close();
  const launched = await launchApp({ withMockProvider: true, scenarios: [buttonLines], userDataDir });
  try {
    const { app, page } = launched;
    await resizeWindow(app, page, { width: 1200, height: 900 });
    const input = promptInput(page);
    await input.click();
    await input.fill(`${BUTTON_LINES_MARKER} one button for both lists`);
    await input.press("Enter");
    await expect(shownCard(page, BUTTON_LINES_TITLE)).toBeVisible({ timeout: 60_000 });
    const button = (name: string) => shownEntry(page).getByRole("button", { name, exact: true });
    await cardReply(page).field.hover();
    await windowShot(page, `${SHOTS}/before-card-at-rest.png`);
    for (const [name, file] of [[BUILD.label, "default"], [KEEP.label, "keep"]] as const) {
      await button(name).hover();
      // The label shows after its rest delay; a button without words never shows one.
      await page.waitForTimeout(1500);
      await windowShot(page, `${SHOTS}/before-button-${file}.png`);
    }
    await focusOn(cardBody(page, BUTTON_LINES_TITLE).locator('input[name="careful"]').first(), { focusVisible: true });
    await windowShot(page, `${SHOTS}/before-careful-tick.png`);
  } finally { await launched.close(); }
});
