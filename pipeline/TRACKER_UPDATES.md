# Tracker updates (Projects page)

A round of project updates is loaded on the Projects page with **Import update file**. The file never goes in this repository, which is public: it can hold staff notes, donor names and, for the Holiday section, children's details. It goes from your computer straight into the database under your sign-in.

## Making the file

`pipeline/tracker_package.py` turns an update package folder into one import file:

```bash
python3 -I pipeline/tracker_package.py <package folder> <hints.json or -> tracker-update.json
```

`hints.json` is optional: `{ "U7": "computer lab" }` maps a package ID to words in the project's title, so the import can pre-select the match.

## What the import does

1. **Changes to existing items.** The dialog lists each change with a drop-down of current projects. Check the match, or leave "skip for now". Each applied change sets the fields it names and adds a dated update. Skipped ones can be matched by importing the same file again; ones already applied are not repeated.
2. **New projects and leadership requests.** Added unless an item with the same title is already there.
3. **Holiday section and flags.** Stored privately (see `lib/tracker.js`) and shown only to people signed in with their own account who have Reports access.

Nothing is deleted.

## File format (`tracker-update-1`)

```json
{
  "format": "tracker-update-1",
  "label": "Tracker update <date>",
  "changes": [{ "id": "U7", "hint": "title words", "old": "On-track", "set": { "status": "Complete" }, "updates": [{ "text": "…", "waiting_on": "" }] }],
  "new": [{ "title": "…", "owner": "…", "status": "On-track", "importance": "Urgent", "due": "2026-12-18", "notes": "…" }],
  "leadership": { "rows": [{ "title": "LR1 · …", "owner": "asked by", "status": "In Progress", "group": "A. …", "notes": "Next step: …", "update": "…" }] },
  "holiday": { "title": "…", "campaign": "…", "goal": 2000, "checklist": [{ "text": "…", "done": false }], "donations": [] },
  "families": [],
  "flags": [{ "label": "F1", "text": "…" }]
}
```

Leadership request statuses map to the page's own: Done → Complete, In progress → In Progress, Waiting on others → On Hold, Not started → New.
