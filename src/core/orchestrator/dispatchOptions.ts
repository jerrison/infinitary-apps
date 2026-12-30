import type { AttachmentRef } from "@shared/attachments";
import type { TASK_CARD_VIA } from "@shared/provenance";
import type { MessageFile } from "../overflow";

/** How one queued row is dispatched (`CrewStarts.dispatchQueuedTask`). */
export type DispatchOptions = {
  ignoreAsk?: boolean;
  /**
   * The captain's Start now on a task that waits for room: this one attempt
   * passes the `room-wait` hold, and no later one does.
   */
  anyway?: true;
  /**
   * `behind` is a start the first mate's tool answered before it ran
   * (`CrewStarts.startBehind`); `spawned` marks the start of a task it
   * spawned just now, which posts no Starting line, as a spawn never has.
   */
  requested?: {
    by: "firstmate" | "captain";
    from?: typeof TASK_CARD_VIA;
    panel?: string;
    behind?: boolean;
    spawned?: boolean;
    /** The task was in the backlog when this start behind the answer queued it. */
    backlog?: boolean;
  };
  message?: { attachments: readonly AttachmentRef[]; files: readonly MessageFile[] };
  /**
   * Work this start waits for before it reads the record: the close of the
   * attempt a stronger-model retry replaces. Its claim on the task is
   * held meanwhile, so a ready sweep passes over the row, asking for no go
   * and waiting for none of that work, and the start runs by itself once
   * the work is done. When that work fails, nothing starts and no go is kept.
   */
  after?: Promise<unknown>;
};
