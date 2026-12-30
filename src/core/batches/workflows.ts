import { BATCH_BRANCH_PREFIX, batchNameOfBranch } from "@shared/batchBranchName";
import type { BatchHold, BatchRecord } from "@shared/batches";
import { isRedCheckState } from "@shared/checkSnapshot";
import type { ForgeCheck, ForgeChecks } from "../forge";
import { awaitingWorkflows, lackingWorkflows, mayStillRegister } from "../forge/awaitedWorkflows";

/** A workflow a batch's checks ran, by the host's id for it and the event that started it. */
export type BatchWorkflow = NonNullable<BatchRecord["workflows"]>[number];

const same = (a: { workflow?: number; event?: string }, b: BatchWorkflow) =>
  a.workflow === b.workflow && a.event === b.event;

/**
 * The workflows a finished reading ran, each once in a fixed order; undefined while any row
 * is pending, the reading is incomplete or unreadable, no row names its workflow (a host
 * whose checks are not workflow runs), or a row stands for one that never started and nobody
 * answered yet, so the next batch still expects it.
 */
export function workflowsRan(
  checks: Pick<ForgeChecks, "complete" | "problem">,
  items: readonly ForgeCheck[],
): BatchWorkflow[] | undefined {
  if (checks.complete === false || checks.problem) return undefined;
  if (items.some((item) => item.state === "pending")) return undefined;
  if (items.some((item) => item.awaited && isRedCheckState(item.state))) return undefined;
  const ran: BatchWorkflow[] = [];
  for (const item of items) {
    if (item.awaited || item.workflow === undefined || item.event === undefined) continue;
    const workflow = {
      workflow: item.workflow,
      event: item.event,
      name: item.workflowName ?? item.name,
    };
    if (!ran.some((known) => same(known, workflow))) ran.push(workflow);
  }
  ran.sort((a, b) => a.workflow - b.workflow || a.event.localeCompare(b.event));
  return ran.length ? ran : undefined;
}

/** The batch branch name `BatchRecord.workflows` was read under. */
const readUnder = (record: BatchRecord): string => record.workflowsOn ?? BATCH_BRANCH_PREFIX;

const nameOf = (branch: string): string => batchNameOfBranch(branch) ?? BATCH_BRANCH_PREFIX;

/** The record with the workflows `branch`'s finished reading ran, for the next batch; itself where they stand. */
export function withWorkflows(
  record: BatchRecord,
  branch: string,
  workflows: BatchWorkflow[],
): BatchRecord {
  const name = nameOf(branch);
  if (name === readUnder(record) && JSON.stringify(workflows) === JSON.stringify(record.workflows))
    return record;
  const { workflowsOn: _before, ...rest } = record;
  return { ...rest, workflows, ...(name === BATCH_BRANCH_PREFIX ? {} : { workflowsOn: name }) };
}

/**
 * A batch version's checks as the batch counts them, at its own commit or an early run's: the
 * failed ones answered on a rerun passed, and each workflow the last finished batch ran waited
 * for a while after the push (docs/forge.md, "A batch's own workflows").
 *
 * One that still never started is read without, since its paths may leave the version out; but on
 * the first batch under another branch name it counts as failed, since a rule on the old name may
 * be all that kept it from starting ("A project's batch branch name").
 */
export function batchItems(
  checks: ForgeChecks,
  record: BatchRecord,
  version: {
    branch: string;
    head: string;
    /** When this version reached the host. */
    pushed: number;
    now: number;
    /** Whether the pull request conflicts, when GitHub starts no workflow on any branch. */
    conflicts: boolean;
  },
): ForgeCheck[] {
  const { workflows, repairSet } = record;
  const renamed = nameOf(version.branch) !== readUnder(record);
  const whole = checks.complete !== false && !checks.problem && !version.conflicts;
  const missing =
    renamed && whole && !mayStillRegister(version.pushed, version.now)
      ? lackingWorkflows(checks.items, workflows, "failure")
      : [];
  const answered = repairSet?.passed?.head === version.head ? repairSet.passed.checks : [];
  return awaitingWorkflows(
    [...checks.items, ...missing].map((item) =>
      isRedCheckState(item.state) && answered.includes(item.name)
        ? { ...item, state: "success" as const }
        : item,
    ),
    workflows,
    version.pushed,
    version.now,
  );
}

/** What a hold says of the workflows that never started on `branch`, the first under its name. */
export function notStartedOn(
  items: readonly ForgeCheck[],
  record: BatchRecord,
  branch: string,
): Pick<BatchHold, "notStarted"> {
  const workflows = items.flatMap(({ awaited, state, workflowName }) =>
    awaited && isRedCheckState(state) && workflowName ? [workflowName] : [],
  );
  return workflows.length
    ? { notStarted: { workflows: [...new Set(workflows)], branch, before: readUnder(record) } }
    : {};
}
