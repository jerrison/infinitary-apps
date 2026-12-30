import type { ThisMac } from "@shared/devices";
import * as m from "@shared/i18n/messages.generated";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { invite, NAME, openedBrowsers, view } from "./browsersTab";
import { AIR, shown } from "./devicesTab";

/**
 * Settings -> Devices' browsers in a window on another computer
 * (docs/browser-door.md, "The certificate"), from the person's report: they read "the
 * Tailscale app on this computer" as the computer in front of them, where it
 * already ran, while the line meant the one their first mate lives on.
 */

const CONTROLS_MINI: ThisMac = {
  role: "view",
  deviceId: AIR.id,
  name: "Mac mini",
  address: "192.168.1.20",
  joinedAt: Date.now() - 3_600_000,
  contact: "in-reach",
  readOnly: null,
  heardAt: Date.now(),
  caughtUp: 0,
};

/** A line as the first mate's computer says it of itself, naming that computer instead. */
const ofMini = (line: string) => line.replace("this computer", "Mac mini");

test("in a window on another computer, each line about Tailscale names the first mate's computer", async () => {
  const none = view({ browsers: [], tailscale: { state: "none" } });
  const { bridge, devices } = await openedBrowsers(none, (answers) =>
    answers.answer("inf:devices:this-mac", CONTROLS_MINI),
  );
  bridge.answer("inf:browsers:invite", invite(false));
  const section = devices.querySelector("[data-browsers]") as HTMLElement;
  expect(section.textContent).toContain(ofMini(m.devicesBrowsersSay()));

  await userEvent.click(section.querySelector('[data-device-add="browser"]') as HTMLElement);
  const line = async (state: string) =>
    (await shown(`[data-browser-panel] [data-browser-tailscale="${state}"]`)).textContent;
  expect(await line("none")).toBe(ofMini(m.devicesBrowserTailscaleNone()));

  bridge.push("inf:browsers", { ...none, tailscale: { state: "no-certificates" } });
  expect(await line("no-certificates")).toContain(
    ofMini(m.devicesBrowserTailscaleNoCertificates()),
  );

  bridge.push("inf:browsers", { ...none, tailscale: { state: "ask", name: NAME } });
  expect(await line("ask")).toContain(ofMini(m.devicesBrowserTailscaleAsk({ name: NAME })));

  bridge.answer("inf:browsers:invite", invite(true));
  bridge.push("inf:browsers", { ...none, tailscale: { state: "ready", name: NAME } });
  const code = await shown("[data-browser-panel] [data-phone-code]");
  expect(code.getAttribute("aria-label")).toBe(ofMini(m.devicesBrowserCodeLabel()));
  expect(section.textContent).not.toMatch(/this computer/i);
});
