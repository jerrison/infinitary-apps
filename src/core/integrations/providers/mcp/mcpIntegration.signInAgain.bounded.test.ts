import type { IntegrationAsk } from "@shared/writeAsk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { integrationKeys } from "../../../../../tests/helpers/integrationKeys";
import {
  closeOpened,
  opened,
  serviceIn,
  task,
} from "../../../../../tests/helpers/mcpIntegrationHome";
import { serveSignInNotes } from "../../../../../tests/helpers/mcpSignInStandIn";
import { NOTES_ADD_TOOL, type StandInEra } from "../../../../../tests/helpers/mcpStandIn";
import { scratchDir } from "../../../../../tests/helpers/scratchDirs";

vi.setConfig({ testTimeout: 10_000 });

afterEach(closeOpened);

/**
 * Signing in again to a web MCP server ends whole (INF-23259, the defect
 * INF-23252 found: a list that failed after the new sign-in was saved left
 * the earlier sign-in's yeses covering it, both sign-ins' keys in Secrets
 * and the earlier one never revoked). The stand-in registers one client for
 * each sign-in, so the client a key was issued to says whose it is.
 */

const EARLIER = "client-1";
const NEW = "client-2";
const REASON = "The week's notes need this line.";
const REFUSED =
  "Notes refused the sign-in you just made. Check that the account you signed in with can use it.";
const NOT_LISTED =
  "Notes accepted your sign-in, then could not list what it offers, so the new sign-in was not kept. Nothing else changed. Try again in a few minutes.";

type Yes = "always" | "task";

/** Where a sign-in again is as it goes, in order, and what a test does there before it goes on. */
const POINTS = [
  "before",
  "probe",
  "page",
  "keep",
  "handshake",
  "tools/list",
  "resources/list",
  "forget",
  "after",
] as const;
type Point = (typeof POINTS)[number];

/** Notes added and signed in to, as Settings does, with the yes `yes` for adding a note. */
async function signedInWorld(era: StandInEra, yes: Yes) {
  const secrets = integrationKeys();
  const { keys } = secrets;
  const standIn = await serveSignInNotes(era);
  const hooks: {
    /** Runs as the sign-in again reaches each point, which waits for it. */
    at?: (point: Point) => Promise<void>;
    /** What the server answers a request in place of its own. */
    answers?: NonNullable<typeof standIn.meets>;
    /** Holds the answer to a renewal of the earlier sign-in, once it is given, until this ends. */
    renewed?: () => Promise<void>;
    /** The crewmate's calls are read by a reviewer, which allows each once this ends. */
    reviewed?: () => Promise<void>;
  } = {};
  const world = serviceIn(
    scratchDir("mcp-sign-in-again-"),
    keys,
    {
      open: async (page) => {
        await hooks.at?.("page");
        void standIn.browse(page);
      },
    },
    {
      crew: {
        mode: () => (hooks.reviewed ? "auto" : "full"),
        review: async () => {
          await hooks.reviewed?.();
          return "allow";
        },
      },
    },
  );
  const { service, tasks } = world;
  const entry = {
    service,
    close: () => {
      world.close();
      void standIn.close();
    },
  };
  opened.push(entry);
  await service.add("mcp", { name: "Notes", runs: standIn.url }, true);
  /** Whose key carried each note the server was asked to add, in order. */
  const carried: string[] = [];
  standIn.meets = async (method, client) => {
    if (client === undefined) await hooks.at?.("probe");
    if (client === NEW)
      await hooks.at?.(
        method === "tools/list" || method === "resources/list" ? method : "handshake",
      );
    const status = await hooks.answers?.(method, client);
    if (status === undefined && client && method === "tools/call") carried.push(client);
    return status;
  };
  const keep = keys.keepHidden.bind(keys);
  keys.keepHidden = async (input) => {
    await hooks.at?.("keep");
    return keep(input);
  };
  const use = keys.use.bind(keys);
  keys.use = async (input) => {
    const { op, server } = input.input as { op?: string; server?: string };
    if (op === "revoke") await hooks.at?.("forget");
    const used = await use(input);
    if (op === "renew" && server === "mcp-notes") await hooks.renewed?.();
    return used;
  };
  const add = (text: string) => service.call(task, "Notes", NOTES_ADD_TOOL, { text }, REASON);
  const asks = () =>
    (tasks.get(task.taskId)?.delivery?.writeAsks ?? []).filter(
      (ask): ask is IntegrationAsk => ask.kind === "integration" && ask.sentAt === undefined,
    );
  if (yes === "always") service.setRule("mcp-notes", NOTES_ADD_TOOL, true);
  else {
    await add("The first line");
    await service.sendAsk(task.taskId, asks()[0]?.id ?? "", "task");
    carried.length = 0;
  }
  return {
    service,
    standIn,
    hooks,
    carried,
    add,
    asks,
    row: () => service.view().integrations.find((one) => one.id === "mcp-notes"),
    rule: () =>
      service
        .view()
        .integrations.flatMap((one) => one.actions)
        .find((action) => action.name === NOTES_ADD_TOOL)?.rule,
    /** What Secrets keeps now: a sign-in's lasting key each. */
    refs: async () => (await secrets.entries()).map((one) => one.ref),
    /** Close this one now, where many are made in one test. */
    end: async () => {
      opened.splice(opened.indexOf(entry), 1);
      await service.dispose();
      entry.close();
    },
  };
}

describe.each(["legacy", "modern"] as const)("signing in again, in the %s era", (era) => {
  describe.each([
    { list: "tools/list", status: 503, says: NOT_LISTED },
    { list: "tools/list", status: 401, says: REFUSED },
    { list: "resources/list", status: 503, says: NOT_LISTED },
    { list: "resources/list", status: 401, says: REFUSED },
  ])("while the first $list answers $status", ({ list, status, says }) => {
    it.each(["always", "task"] as const)(
      "undoes the new sign-in whole and says so, with the yes kept as %s",
      async (yes) => {
        const world = await signedInWorld(era, yes);
        const { standIn, hooks } = world;
        const held = await world.refs();
        const lasting = [...standIn.lasting];
        const access = [...standIn.access];
        const rule = world.rule();
        hooks.answers = (method, client) =>
          client === NEW && method === list ? status : undefined;

        await expect(world.service.signInAgain("mcp-notes")).rejects.toHaveProperty(
          "message",
          says,
        );

        // The sign-in that did not lead to a working server is gone at the server and in Secrets.
        expect(standIn.clients.size).toBe(2);
        expect([...standIn.lasting]).toEqual(lasting);
        expect([...standIn.access]).toEqual(access);
        expect(await world.refs()).toEqual(held);
        // The earlier one serves as it did, on the yes given under it.
        expect(world.row()).toMatchObject({ health: "ok", signIn: true });
        expect(world.rule()).toBe(rule);
        hooks.answers = undefined;
        expect((await world.add("Kept going")).refused).toBeUndefined();
        expect(world.carried).toEqual([EARLIER]);
        expect(world.asks()).toEqual([]);
      },
    );
  });

  it.each(["always", "task"] as const)(
    "ends the yes kept as %s, and forgets the earlier sign-in, once the new one is kept",
    async (yes) => {
      const world = await signedInWorld(era, yes);
      const { standIn } = world;
      const earlier = [...standIn.lasting, ...standIn.access];
      const held = await world.refs();

      await world.service.signInAgain("mcp-notes");

      expect(standIn.revoked.sort()).toEqual(earlier.sort());
      const refs = await world.refs();
      expect(refs).toHaveLength(1);
      expect(refs).not.toEqual(held);
      expect(world.rule()).toBe("ask");
      expect((await world.add("Not yet")).refused).toBe("refused");
      expect(world.carried).toEqual([]);
      expect(world.asks()).toHaveLength(1);
      // The click on that card is a yes given under the new sign-in, which carries it.
      await world.service.sendAsk(task.taskId, world.asks()[0]?.id ?? "");
      expect(world.carried).toEqual([NEW]);
    },
  );
});

/**
 * The rule, checked on every case up to its bound (method bounded):
 *
 * A yes given under one sign-in never lets a call run under another, and a
 * sign-in again, kept or not, ends with one sign-in: its lasting key alone
 * in Secrets and at the server, the yes standing only if it is the earlier
 * one.
 *
 * Bound: one server, one yes of either kind, one sign-in again that is kept
 * or that the handshake, the tools or the resources end with a 503, a 401
 * or Cancel, and one call made at each point it reaches - answered before
 * it goes on; renewing its key on the way, the renewal answered last; or
 * read by a reviewer, who allows it once the sign-in again is over.
 */
type Ending = { at: "handshake" | "tools/list" | "resources/list"; how: 503 | 401 | "cancel" };
const CALLS = ["answered", "renewing", "reviewed"] as const;
type Case = {
  yes: Yes;
  ending: Ending | undefined;
  call: (typeof CALLS)[number];
  when: Point;
};

const ENDINGS: (Ending | undefined)[] = [
  undefined,
  ...(["handshake", "tools/list", "resources/list"] as const).flatMap((at) =>
    ([503, 401, "cancel"] as const).map((how) => ({ at, how })),
  ),
];

/** Every case of one yes and one kind of call; a call held on its way starts while the sign-in is still being made. */
function casesOf(yes: Yes, call: Case["call"]): Case[] {
  return ENDINGS.flatMap((ending) => {
    const made = POINTS.slice(0, POINTS.indexOf(ending?.at ?? "resources/list") + 1);
    const points: Point[] = call === "answered" ? [...made, "forget", "after"] : made;
    return points.map((when) => ({ yes, ending, call, when }));
  });
}

/** What one case broke, in words; none when the rule held. */
async function brokenBy({ yes, ending, call, when }: Case): Promise<string[]> {
  const world = await signedInWorld("modern", yes);
  const { service, standIn, hooks, carried } = world;
  const kept = ending === undefined;
  let over = () => {};
  const isOver = new Promise<void>((resolve) => {
    over = resolve;
  });
  let listed = () => {};
  /** A server a tenth of a second slow to renew, counted from the new sign-in's last list. */
  const slowly = new Promise<void>((resolve) => {
    listed = () => void setTimeout(resolve, 100);
  });
  let calling: ReturnType<typeof world.add> | undefined;
  const at = async (point: Point) => {
    if (point === when && !calling) {
      if (call === "reviewed") hooks.reviewed = () => isOver;
      if (call === "renewing") {
        for (const [key, client] of standIn.issuedTo)
          if (client === EARLIER) standIn.access.delete(key);
        hooks.renewed = () => Promise.race([isOver, slowly]);
      }
      calling = world.add("While it signs in");
      if (call === "answered") await calling;
    }
    if (point === "resources/list") listed();
    if (ending?.how === "cancel" && point === ending.at) service.cancelSignIn();
  };
  await at("before");
  hooks.at = at;
  if (ending && ending.how !== "cancel") {
    const { at: point, how } = ending;
    hooks.answers = (method, client) =>
      client === NEW && (point === "handshake" || method === point) ? how : undefined;
  }
  const failed = await service.signInAgain("mcp-notes").then(
    () => false,
    () => true,
  );
  over();
  hooks.answers = undefined;
  await at("after");
  const first = await calling;
  hooks.at = undefined;
  hooks.reviewed = undefined;
  const ranFirst = carried.length;

  const broken: string[] = [];
  const holds = (held: boolean, words: string) => {
    if (!held) broken.push(words);
  };
  holds(failed !== kept, kept ? "it was not kept" : "it was kept");
  holds(first !== undefined, "no call was made");
  holds(!carried.includes(NEW), "the call ran under the new sign-in");
  // A call answered before the new sign-in is kept runs as it always did, and every one does when it is not.
  if (!kept || (call === "answered" && when !== "forget" && when !== "after"))
    holds(ranFirst === 1 && first?.refused === undefined, "the call did not run");
  const last = await world.add("Once it is over");
  holds(!carried.includes(NEW), "the yes covers the new sign-in");
  holds(kept === (last.refused !== undefined), kept ? "the yes stands" : "the yes ended");
  holds(kept === carried.length <= ranFirst, "the last call ran or asked wrongly");
  const now = kept ? NEW : EARLIER;
  const whose = [...standIn.lasting].map((key) => standIn.issuedTo.get(key));
  holds(whose.length === 1 && whose[0] === now, `the lasting keys are ${whose.join(" and ")}'s`);
  holds(
    [...standIn.access].every((key) => standIn.issuedTo.get(key) === now),
    "an access key of the other sign-in still works",
  );
  holds((await world.refs()).length === 1, "Secrets keeps another key");
  holds(world.row()?.health === "ok", `the row reads ${world.row()?.health}`);
  await world.end();
  return broken;
}

describe("a yes and the sign-in it was given under", () => {
  it.each((["always", "task"] as const).flatMap((yes) => CALLS.map((call) => ({ yes, call }))))(
    "hold together at every point a call is $call, on a yes kept as $yes",
    async ({ yes, call }) => {
      const cases = casesOf(yes, call);
      const broken: string[] = [];
      // Eight worlds at a time: each has its own servers, Secrets and record.
      const waiting = cases.values();
      await Promise.all(
        Array.from({ length: 8 }, async () => {
          for (const one of waiting)
            for (const words of await brokenBy(one))
              broken.push(`${JSON.stringify(one)}: ${words}`);
        }),
      );

      expect(broken).toEqual([]);
      expect(cases).toHaveLength(call === "answered" ? 81 : 61);
    },
    60_000,
  );
});
