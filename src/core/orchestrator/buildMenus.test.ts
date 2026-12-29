/**
 * The settings menu on a plan's approval (INF-21588's approved plan;
 * docs/task-graph.md, "Settings picked at approval"). The captain's words:
 * "the dropdown menu would provide granular control for this kind of things".
 * The plan: the menu lists each computer that can take the project's work and
 * each placed model once at its strongest level, one that cannot take the
 * work now with why; only the approval of a plan that declares parts opens
 * it; and only the person's own press carries its picks, never an agent, a
 * card's script or an automatic choice.
 */

import { hasBuildMenu } from "@shared/buildMenu";
import type { BuildSettings } from "@shared/buildSettings";
import { PLAN_CRITIQUE_ACTION } from "@shared/planCritique";
import { describe, expect, it } from "vitest";
import { fakeCrewTimersEachTest, type SetupExtras, tick } from "../../../tests/helpers/crewHarness";
import { GOOGLE_REQUEST, plannerWithPlanCard } from "../../../tests/helpers/planCards";
import { homeVoiceCardHost } from "../call/homeCardActs";
import type { CrewMachines } from "../placed/crewMachines";
import { seedProject } from "../workspace/seedProject";
import { CardDrafts } from "./cardDrafts";
import type { ChoiceSource } from "./voiceClickOnly";

fakeCrewTimersEachTest();

const MINI = "device-mini";
const HOME = "Studio";

/** The paired computer joins once the plan's card is up, so its planner runs here. */
let paired = false;
const machines = {
  computers: () => (paired ? [MINI] : []),
  ready: () => true,
  nameOf: () => "Mac mini",
  signInWait: () => undefined,
  signInsOf: async () => undefined,
  served: async () => ({ available: [] }),
  accountOf: () => undefined,
  cutOffOf: () => undefined,
} as unknown as CrewMachines;

const BUILD = {
  id: "meter-page",
  title: "Show the reset date on the meter page",
  goal: "The meter page names the day its reading resets.",
  kind: "implement" as const,
  repo: "meter",
  needs: [],
};
const ANSWER = {
  id: "first-read",
  title: "Find where the reading goes negative",
  goal: "Name the reading that first goes below zero and why.",
  kind: "research" as const,
  repo: "meter",
  needs: [],
};

const GPT = { provider: "openai-codex", id: "gpt-6" };
const GROK = { provider: "xai", id: "grok-5-heavy" };
const HAIKU = { provider: "anthropic-claude", id: "claude-haiku-5-5" };

async function planUp(parts: object[], extras: SetupExtras = { machines }) {
  paired = false;
  const h = await plannerWithPlanCard(
    undefined,
    (h) => {
      seedProject(h.db, {
        id: "meter",
        name: "meter",
        path: "/work/meter",
        origin: "https://github.com/acme/meter.git",
        delivery: "direct-pr",
        runsOn: null,
      });
      return { parts, required_actions: parts.length ? [] : [GOOGLE_REQUEST] };
    },
    {
      ...extras,
      routedModel: GPT,
      // Grok is spent at home and serves on the other computer.
      placedModels: (where) => [
        { ref: HAIKU, slots: ["low"] },
        { ref: GPT, slots: ["medium", "high"] },
        { ref: GROK, slots: ["premium", "high"], ...(where === "here" ? { miss: "spent" } : {}) },
      ],
    },
  );
  paired = true;
  return h;
}

const PICKS: BuildSettings = { computer: "this-mac", priority: "urgent", merging: "own" };

describe("the settings menu on a plan's approval", () => {
  it("lists the computers that take the project's work and each placed model once, strongest first, a spent one with why", async () => {
    const h = await planUp([BUILD, ANSWER]);
    const { buildMenus } = h.supervisor.cardActions;
    const read = (picked: string | null) => buildMenus.read(h.plan.id, "build", picked, HOME);
    const models = [
      { key: "xai/grok-5-heavy", name: "grok-5-heavy", level: "premium" },
      { key: "openai-codex/gpt-6", name: "gpt-6", level: "high" },
      { key: "anthropic-claude/claude-haiku-5-5", name: "claude-haiku-5-5", level: "low" },
    ];
    expect(await read(null)).toEqual({
      ok: true,
      computers: [
        { id: "this-mac", name: HOME },
        { id: MINI, name: "Mac mini" },
      ],
      models: [{ ...models[0], miss: "spent" }, models[1], models[2]],
      merging: true,
    });
    // The picked computer's own sign-ins say which models can take the builds.
    expect(await read(MINI)).toMatchObject({ ok: true, models });
  });

  it("names no computers with only one to choose, and no merging where every part is an answer", async () => {
    const h = await planUp([ANSWER], {});
    expect(
      await h.supervisor.cardActions.buildMenus.read(h.plan.id, "build", null, HOME),
    ).toMatchObject({ ok: true, computers: [], merging: false });
  });

  it("opens from the approval of a plan with parts alone", async () => {
    const h = await planUp([BUILD]);
    const { buildMenus } = h.supervisor.cardActions;
    expect(h.plan.actions.filter(hasBuildMenu).map((action) => action.id)).toEqual(["build"]);
    for (const other of ["defer", "abandon", PLAN_CRITIQUE_ACTION])
      expect(await buildMenus.read(h.plan.id, other, null, HOME)).toEqual({
        ok: false,
        reason: "no-menu",
      });
    const steps = await planUp([]);
    expect(steps.plan.actions.filter(hasBuildMenu)).toEqual([]);
  });
});

describe("whose press carries the picks", () => {
  // Every source a choice arrives from (`ChoiceSource`), on every button of the card.
  const SOURCES = ["chrome", "voice", "frame", "firstmate", "host"] as const;
  const BUTTONS = ["build", "defer", "abandon"] as const;
  it.each(SOURCES.flatMap((source) => BUTTONS.map((button) => ({ source, button }))))(
    "a $source press of $button",
    async ({ source, button }) => {
      const h = await planUp([BUILD]);
      const press = () =>
        h.supervisor.cardActions.act(h.plan.id, button, source as ChoiceSource, {
          answers: [],
          buildSettings: PICKS,
        });
      try {
        press();
      } catch {
        // A source that may not press this button at all carries nothing either.
      }
      await tick();
      const kept = h.supervisor.cards.newestResolutionForTask(h.taskId)?.buildSettings;
      const theirs = (source === "chrome" || source === "voice") && button === "build";
      expect(kept).toEqual(theirs ? PICKS : undefined);
    },
  );

  it("a call's voice presses with the settings the card shows, and only on their own button", async () => {
    const press = async (actionId: string) => {
      const h = await planUp([BUILD]);
      const drafts = new CardDrafts(h.db, () => {});
      const picked = drafts.change(h.plan.id, {
        since: 0,
        ...(h.plan.lifecycleId ? { lifecycle: h.plan.lifecycleId } : {}),
        buildSettings: { actionId: "build", settings: PICKS },
      });
      expect(picked).not.toHaveProperty("refused");
      const came = homeVoiceCardHost({ supervisor: h.supervisor, drafts, tasks: h.tasks }).press(
        h.plan.id,
        actionId,
        [],
        { id: "spoken-press", lifecycleId: h.plan.lifecycleId, offerId: h.plan.offerId } as never,
      );
      expect(came).not.toHaveProperty("refusal");
      await tick();
      return h.supervisor.cards.newestResolutionForTask(h.taskId)?.buildSettings;
    };
    expect(await press("build")).toEqual(PICKS);
    expect(await press("defer")).toBeUndefined();
  });
});
