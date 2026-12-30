import { buildCrewmateSystemPrompt } from "../../src/core/pi/piResources";
import { crewGuideText } from "../../src/core/prompts/crewGuides";
import { crewRunbookText, Runbooks } from "../../src/core/runbooks/runbooks";

/**
 * What a Careful builder on a project is served, short text and bundled runbooks included. The
 * packet's reader opens no guide, so the one on consent, which these cases turn on, follows as its
 * command answers it.
 */
export function carefulBuilderPrompt(family: "claude" | "codex", bundled: string): string {
  const backend = family === "claude" ? "claude" : "pi";
  const books = new Runbooks(bundled, { getRunbookStates: () => ({}), setRunbookStates: () => {} });
  const procedure = { delivery: "direct-pr", rigor: "reviewed", builder: true } as const;
  const crew = books.crew({
    kind: "implement",
    place: "project",
    delivery: procedure.delivery,
    care: procedure.rigor,
    backend,
    builder: true,
  });
  const nothing = undefined;
  const prompt = buildCrewmateSystemPrompt(
    backend,
    true,
    nothing,
    procedure,
    nothing,
    nothing,
    nothing,
    crewRunbookText(crew),
    nothing,
    nothing,
    nothing,
    nothing,
    nothing,
    nothing,
    nothing,
    nothing,
    nothing,
    true,
  );
  return `${prompt}\n\n${crewGuideText("consent", { builder: true })}`;
}
