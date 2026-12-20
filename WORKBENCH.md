# OmniDev Studio Workbench

Open **Workbench** in the title bar or use the command icon above Settings. Open a trusted workspace before running development scripts or connecting an AI client.

## Navigation

| Shortcut | Action |
| --- | --- |
| Ctrl + K | Open the command palette |
| Ctrl + P | Find files by name or path |
| Ctrl + Shift + F | Find literal text across indexed project files |
| Ctrl + B | Toggle the sidebar |
| Ctrl + Shift + Z | Toggle focus mode |
| Ctrl + backtick | Open shell sessions |
| Ctrl + S | Save the active editor document |

In Preferences, choose a theme, customize shortcuts, or reset the layout. Drag a sidebar heading to the left or right half of the window. Drag the output panel heading up or down. Home returns to the active project. Recent workspaces opens the project list without closing the active project.

## Files and source control

- Right-click an Explorer item for create, move, duplicate, path copy, archive and recycle actions. Drag a file onto a folder to move it. ZIP operations have a 64 MB limit.
- Split view opens a read-only reference beside the editable document. Reopen the reference to refresh it.
- Workspace search uses the indexed tree, skips selected binary and environment files and reads UTF-8 files up to 1 MB. Replace operations create file backups. Bulk replacement stops at a detected conflict. Earlier replacements can remain in place.
- Open a repository at its root for Source control. Review the diff, stage individual paths and commit. Pull is fast-forward only. To resolve a conflict, edit the file or choose a whole side, review it and stage the resolution. Push uses the configured upstream and existing Git credentials.
- Project detects common framework markers and npm scripts. Shell sessions accept line input and retain their working directory. They are pipes, so programs requiring a full terminal emulator may not work. End the shell to stop a development server you launched there.

## AI activity and recovery

1. Choose MCP access. Enable the optional checkpoint before the first tracked file change per application session. Existing checkpoints exclude vendor folders and large files.
2. Create an expiring project key. Choose read-only for direct file reading and file metadata, or normal for access governed by the workspace and tool policies. A normal key can grant powerful tools. Share the generated URL or QR only with a trusted client. Revoke that key when finished.
3. Activity records calls by session, time, client label and duration. A live SSE stream and a recent HTTP request mean different things. Clients sharing the primary key share a label.
4. Review shows eligible direct file changes. Inspect the saved before version against the current file. Accept marks a change as reviewed. Undo replaces the file or removes a tracked newly created file. Session undo skips accepted edits and checks for conflicting content before applying. Close open editor tabs first.
5. Recovery compares older snapshots and can restore individual files. Checkpoint restore copies saved files over the project and leaves newer files in place.

Review retains up to 300 file entries across workspaces and covers regular files up to 8 MB changed by built-in write, edit, move, copy and delete tools. Activity retains up to 1,000 events. Shell, Git, database and external edits are outside file-level session undo. Keep independent backups. Stored backups can contain sensitive data. Diff masking is best effort.

Pause blocks new tool calls. Emergency stop also rejects pending approvals, clears session approvals and attempts to cancel tracked jobs and Workbench shells. Untracked processes and already-running requests may continue. Protected paths restrict the MCP tool set to direct file operations. Desktop operations remain available. These controls do not isolate an untrusted project or plugin.

## Database and automation

Use Database Browser to discover a connection or remember a manual connection for the current workspace session. Open a table for SQL history, schema, CSV, JSON and Excel export. Read-only mode accepts a single SELECT and returns up to 5,000 rows. Turn off read-only to edit a non-key cell on the original table view. Editing requires a single primary key and unchanged original value.

Use SQLite backups only on closed, offline databases up to 64 MB. MySQL backup and restore need mysql and mysqldump on PATH. Record the returned backup ID. Restore can replace live data and is not transactional. Test on a separate database first.

In Settings → Automation, Cron uses five fields in local time. Scheduled tools run while Studio is open with the same workspace selected and follow tool approval rules. The Utilities HTTP client uses browser networking rules.

Windows startup and update checks require an installed build. Update checks use GitHub release metadata. Download requires confirmation. No release is published by the test or local build commands.

## Verification

Run npm run test:studio for file, Git, SQLite, local MCP and hidden Electron window tests. Run npm run test:maria separately with MariaDB utilities on PATH. The latter initializes a temporary local database server on a loopback port.
