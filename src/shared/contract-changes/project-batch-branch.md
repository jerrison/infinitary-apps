# A project's batch branch name

Adds an optional `batchBranch` field to a project (`RepoView`): the text the branch of its next batch starts with.
`inf:repos:configure` takes an optional `batchBranch`: that text, or null to follow the app's own `infinitary-batch/`.
A batch hold takes an optional `notStarted`: the workflows that never started on the first batch under another name, that batch's branch and the name before it.

A home without the change sends no `batchBranch`, so a view shows `infinitary-batch/`, as that home names its batches.
A home without the change reads the patch strictly, so it refuses a view's `batchBranch` with its reason and changes nothing.
A view without the change ignores `batchBranch` and shows no field for it.
It ignores `notStarted` too and shows the hold by its checks, among which each such workflow has a row of its own.
