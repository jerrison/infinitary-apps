# A project's batch branch name

The migration `src/core/storage/migration-steps/project-batch-branch.ts` adds the nullable `repos.batch_branch`:
the text the branch of the project's next batch starts with (`docs/forge.md`, "A project's batch branch name").
`RepoRegistry` is its only writer.
Every existing row keeps null, which reads as the app's own `infinitary-batch/`, so nothing changes until a person writes another name.

A project's batch record (`BatchRecord`) adds three optional fields, each absent until a batch opens under another name:

- `BatchRecord.workflowsOn`: the name the last finished batch's branch was made from, where it is not the app's own.
- `BatchRecord.ownBranches`: the branches this home was about to push under a name of the project's own, with the address and time of each, until the host was read without them.
- `BatchHold.notStarted`: the workflows that never started on the first batch under another name, that batch's branch and the name before it.

A record without them reads as one whose batches all had the app's own name.
An older build refuses the profile, because its migration history names a migration it does not know (`docs/saved-data-compatibility.md`, "Before services start").
To undo it, drop the column and remove the migration's history row.
The older build then drops the three fields as it next saves a batch's record.
It reads an open batch by the branch on its record, so that batch still finishes, and it removes no leftover branch under a name of the project's own.
The format revision therefore stays at 1.
