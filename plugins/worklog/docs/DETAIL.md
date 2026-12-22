# Worklog

Worklog keeps a local record of what you plan to do and what you actually finish.

- **Four quadrants** — add todos to important/urgent quadrants and complete them when done.
- **Completed items** — tasks appear here only after you click Complete on a todo; completed tasks stay as evidence and can be reopened, edited, or deleted.
- **Bundled report skills** — use `/worklog-weekly`, `/worklog-review`, or `/worklog-upward` in the current session. The Agent reads Worklog tasks and writes a Markdown report under the workspace `reports/` directory; reports are not stored or displayed by Worklog.
- **Agent tools** — other DSH sessions can call `worklog_add_task`, `worklog_list_tasks`, `worklog_complete_task`, and `worklog_delete_task` against the same local work log. A new task requires its task content; details and quadrant are optional, and an omitted quadrant defaults to not important and not urgent (q4).
- **Refresh** — the Worklog page reloads on focus and has a manual Refresh button so tasks created from another session appear without reopening the panel.
- **Local data** — tasks are stored in the plugin's DSH storage domain; reports are local Markdown files written by the current session Agent.
