# Skills

Skills are organized as `skills/<group>/<skill>/` so independent groups can
live alongside one another without mixing their skill directories.

When a leaf skill name exists in more than one group, install it with its
namespaced `<group>/<skill>` identifier. For example:

```bash
gh skill install nicholasjconn/skills tools/request-human-html-review
```

## Development

- [`request-human-code-review`](skills/development/request-human-code-review/)
  requests a human review of a Git diff or standalone patch in a browser with
  file review tracking and text comments.
- [`pr-retrospective`](skills/development/pr-retrospective/): Scores a merged GitHub PR across seven engineering dimensions.

## Steward

- [`fact-check`](skills/steward/fact-check/): Produces a cited, claim-by-claim evidence report for content that needs verification.
- [`paper-writing`](skills/steward/paper-writing/) develops a research paper
  from source evidence through independent drafts, synthesis, LaTeX builds,
  and tracked HTML review.
- [`x-write`](skills/steward/x-write/): Turns Nick's rough dictation or source material into a draft X post or reply.

## Tools

- [`request-human-auth`](skills/tools/request-human-auth/): Routes
  interactive CLI and MCP authentication to the user's Agent Access app so
  they can approve and finish sign-in from their Mac, iPhone, or iPad.
- [`request-human-html-review`](skills/tools/request-human-html-review/)
  requests element- and text-linked human feedback on local HTML through an
  interactive browser overlay.
- [`slack-inbox`](skills/tools/slack-inbox/): Catches the user up on Slack
  (Claude only) and keeps a small gitignored note of the last check and held
  threads.
- [`stew-engine`](skills/tools/stew-engine/): Guides delegating coding tasks
  and managing jobs with Steward Engine (`stew-engine`), including scoping,
  parallelization, and handling waits and failures.

## Instructions

[`instructions/rules.md`](instructions/rules.md) and
[`instructions/memory.md`](instructions/memory.md) are reusable Markdown
instruction files covered by the root MIT license. Agent Layer imports them
with `al instructions add` and explicit numeric order. They are separate from
the skill directory catalog.
