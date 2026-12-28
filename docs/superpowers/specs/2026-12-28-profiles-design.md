# Profiles and "What you did"

## Why
Each task should belong to a profile (Work, Study, Gym), and Insights should answer "what did I do?" for each one.

## Goals
- "Life area" is called "Profile" everywhere the user sees it. Existing areas, their colours and task assignments carry over.
- Picking a profile is quick when adding a task: a picker beside quick add (preset to the profile the board is filtered to) and a visible field in the task dialog, not inside the collapsed section. `#work` in quick add keeps working.
- Profiles can be added, renamed and recoloured from Settings as well as from Goals.
- Insights gets "What you did": for a chosen week, each profile's finished-task count and focus time. Tapping a profile lists its tasks by day, with time.

## Not doing
- No separate planners per profile and no extra logins.
- No notification changes. Alerts with the app closed get their own design next.

## Rules
- Focus time is time on the focus timer. Finished tasks without it show no time.
- Time on an unfinished task counts, and the task is listed as "worked on", not finished.
- Tasks without a profile, timer rounds without a task, and time on deleted tasks go under "None".
- Moving a task to another profile moves its past time and count with it.

## Approaches
1. **Turn Life area into Profile (chosen).** Reuses the existing data, so nothing to migrate.
2. A second Profile field beside Life area. More work, and two near-identical pickers on every task.

## Left to the builder
- Internal names stay `area`; only visible text changes.
- Layout details, following the existing Insights styles on phone and desktop.
- Tests: unit tests for the per-profile totals, and end-to-end coverage for picking a profile and seeing it in Insights.
