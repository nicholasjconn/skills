---
name: slack-inbox
description: >-
  Catch the user up on Slack and keep a small personal note of when you last
  checked together and which threads they are holding to reply to or read
  later. Use when the user asks to check Slack, catch up on Slack, see what's
  new in Slack, or review or change held Slack threads. Claude only; other
  agents dispatch the request to Claude. Not for one-off searches, drafting a
  single message, or building Slack apps.
compatibility: Requires Claude with the Slack MCP server's search and read tools, and a gitignored working directory for the note.
---

# Slack Inbox

Only Claude runs this skill. Any other agent must not use its own Slack access
or edit the note; dispatch the request to Claude and relay Claude's answer.

The Slack tools can read everything the user can, but they cannot see or change
the user's Slack read state. Only the user decides what is read, held, or done:
change an item only on their explicit word, and never claim what they have or
have not read in Slack.

## The note

Use `.agent-layer/working/slack.md` unless the user or repository instructions
name another path. Before the first write to a path inside a Git repository,
confirm with `git check-ignore` that it is ignored; if it is not, stop and ask
the user.

```md
# Slack inbox
Last check: 2026-12-11T15:20-05:00
Always check: #team-eng, #incidents

## Needs reply
- [DM Jane Doe](<permalink>): header follow-up (2026-12-11)

## Saved for later
- [#release thread](<permalink>): rollout decision (2026-12-10)
```

`Always check` is optional: channels the user wants covered even without a
mention. Each item is a conversation name, the held message's permalink and
date, and a generic topic of a few words. If a conversation name identifies a
customer, patient, or other outside party, use a generic label such as
`Slack Connect DM`. Never store message text, details about people or
organizations discussed, health or financial details, or credentials.

## Held items

An item's new activity is replies in its thread or, for an unthreaded DM
message, later messages in that DM, newer than `Last check` (or the item's date
if there is no `Last check`).

When the user asks what they are holding, read the note and report each item
with its age and new activity. When the user adds, moves, or resolves an item,
update that item right away. If the user has replied to an item, in Slack or
through you, ask before removing it; a reply alone does not resolve it. None of
this changes `Last check`.

## Catch-up

1. Read the note. Use a window the user gives. Otherwise start at
   `Last check`; if it is missing or more than a week old, ask the user how far
   back to look.
2. Record the current time as this check's start.
3. Search for messages newer than the window start in the user's DMs and group
   DMs, messages that mention the user's Slack ID, and `Always check` channels.
   Slack's `after:` excludes the named day and may use a different timezone, so
   search after two days before the window start, then drop older messages.
   Page through results.
4. Check each held item for new activity since the window start.
5. Update the note before presenting: re-read it and set `Last check` to the
   start time from step 2. Leave it unchanged if the searches did not finish,
   or if the user narrowed the scope or chose a window starting after a
   `Last check` that was not missing or stale.
6. Present new messages grouped by conversation, summarizing busy channels
   rather than listing every message. Then list every held item with its age,
   noting any new activity. State what the search covered: outside DMs and
   `Always check` channels, it misses messages that do not mention the user's
   Slack ID, including `@here`, `@channel`, user-group mentions, and replies in
   threads the user follows.

## Acting in Slack

Create drafts, send, schedule, react, or change to-dos, canvases, or lists only
at the user's request, with the content and destination stated or confirmed by
the user.
