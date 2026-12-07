# Terminal setup and interactive editing

The terminal launcher uses the project's Docker development image. The default
provider is the China mainland MiniMax M Plan API, and the default ETAS version
is 0.4.1. Prepare the Docker environment and the pinned ETAS cache from the
project root:

```sh
docker compose build dev
scripts/etas-041-official-container.sh prepare
scripts/etas-041-official-container.sh build
scripts/etas-041-official-container.sh verify
```

The preparation step obtains the pinned dependencies; the build uses the
prepared cache. The launcher checks the selected ETAS binary and lock
configuration. Historical sessions retain their recorded budget formats.

The launcher's built-in help is available with:

```sh
scripts/nomo-read.sh --help
```

Interactive output uses aligned tags such as `[MODEL  ]`, `[EDIT   ]`,
`[APPROVE]`, `[CHECK  ]` and `[ERROR  ]`, with colors on supported terminals.
Set `NO_COLOR=1` to keep the tags without color. Set `NOMO_LOG_FORMAT=raw`
to show the original output, for example when running a protocol-parsing PTY
probe. Redirected output stays in its original plain-text format. Formatting
does not change recorded events, controller input, or the complete edit preview.

Current text capacities are shared across decoding, model context and saved-state
validation: a user request accepts 64 KiB; a delegated task, child answer, parent
answer or edit summary accepts 1 MiB; a literal edit target or replacement accepts
the existing 1 MiB file capacity. Delegations and answers can contain normal
line breaks and tabs. JSON envelopes accept 8 MiB for messages and 16 MiB for
edit responses, with up to 32 MiB for a serialized model context. Encoded events
accept 8 MiB each and an event frame accepts 64 MiB. Check output keeps up to
1 MiB per stream before excerpting. Native storage permits 512 MiB values and
results, with a 4 GiB pending-write envelope. Model token reservations and
provider context windows still determine how much can actually be generated
or sent in one request; these byte capacities do not increase those reservations.

Set `MINIMAX_API_KEY` in the calling shell to your M Plan subscription key.
Keep the key out of source files, documentation and command history. One way
to enter it in Bash without echoing it is:

```sh
read -rs -p 'MiniMax M Plan key: ' MINIMAX_API_KEY; echo
export MINIMAX_API_KEY
```


To start an interactive session in the current workspace after setup, run:

```sh
/path/to/nomo/scripts/nomo
```

Use `--root /absolute/path` to select another workspace, or `--id SESSION_ID`
to continue a specific session. Use `--latest` to resume the most recently used
compatible session bound to the current workspace, or `--status --latest` to
inspect it. New sessions bind the resolved workspace path and directory device
and inode; a different directory is rejected. Older unbound sessions remain
available by explicit ID without an identity guarantee. `NOMO_STATE_DIR`
optionally selects a separate state directory. Use `--check` last to provide a
command that runs after a confirmed edit.

Use `--page N` to choose the initial discovery page from 0 through 7, including
for `--once` and `--id` sessions. The default is page 0.

Use `--allow src/a.py,README.md` to select one to four relative files instead
of automatic discovery. This option also works when resuming by ID and cannot
be combined with `--page`.

Within an interactive session, `/scope` shows the current selection,
`/allow src/a.py,README.md` selects files for later turns, and `/discover N`
returns to discovery at page `N` (0–7; omit `N` for page 0). Earlier session
history remains available after changing the selection.

Use `scripts/nomo --status --id SESSION_ID` to inspect an existing session
offline without selecting a workspace. Select the same ETAS graph and state
directory used for that session.
Add `--events` to include recorded events in the offline status view.

Use an existing absolute directory as the read root. Select one to four
relative file paths with `--allow`, or use `--discover` with `session-chat`
to discover candidates under that root. Discovery traverses up to seven levels
and 512 directories, in pages of at most 256 files and up to eight pages.
Interactive tasks may request the next page automatically; each page uses
a further session turn, and traversal is repeated rather than a snapshot. Common configuration paths such as `.github`,
`.gitignore`, `.editorconfig`, and `.env.example` are included. Repository
metadata, dependency/build/cache directories and certain local configuration
paths are excluded. Git ignore rules are not currently applied. The terminal reports deeper directories and unsupported
names or file types as incomplete; directory or file-count overflow is an error.
A link that points outside the selected workspace can stop discovery.
A read turn allows up to three read/search calls. A search may target up to
four named files or the current candidate set (up to 256 files on the current page); per-file,
total-byte and match limits apply. Whole-candidate discovery search scans up
to 64 KiB per file and 4 MiB in total, returning at most eight matches. Oversized
or unsupported files consume a conservative share of the scan budget and are
reported as skipped; results marked incomplete are partial. The current
session's multi-step reads and confirmed work edits support selected UTF-8
files up to 64 KiB; older scripted entry points retain their previous limits.
Explicitly named search limits depend on the selected workflow. Read operations
mount the directory read-only. Model
context and budgets can impose lower practical limits; some older scripted
workflows retain smaller limits. Relative paths and literal search terms may
contain UTF-8 text. Path components may contain internal ASCII spaces, but not
leading or trailing spaces. Common framework characters `@`, `+`, `(`, `)`,
`[` and `]` are supported; commas and other restricted punctuation remain
unsupported. Quote these paths in shell arguments, for example
`--allow 'src/routes/[slug]/+page.svelte'` or
`--allow 'project docs/setup guide.md'`. Older Nomo versions may reject newly
saved paths with these characters. Searches use exact text without Unicode normalization. In a current multi-step session, an explicit search may scan up to 64 KiB total across the selected files. Interactive natural-language edits use the same root
as the edit workspace, so it must be owned by you and not writable by group or
other users. Ordinary mode 0755 is supported. Only selected existing files can be chosen for an edit.

```sh
scripts/nomo-read.sh ask --root /absolute/path/to/context --allow notes.txt \
  --once 'Summarize this file'
scripts/nomo-read.sh chat --root /absolute/path/to/context --allow notes.txt
```

Interactive `chat` supports two tasks by default, or four with `--turns 4`.
It carries forward only the immediately preceding successful task, result and
answer in the same process. `/help` displays the bounds and `/exit` ends chat.

## Persistent sessions

The separate session commands preserve a bounded conversation across
processes. Default non-event sessions support two read turns; event-recording
sessions support additional turns. To use a stable ID, create a private sessions directory outside the
read root. The following uses an example location; choose paths that exist on
your machine:

```sh
mkdir -m 700 /tmp/nomo-sessions
scripts/nomo-read.sh session-id start --sessions-dir /tmp/nomo-sessions \
  --root /absolute/path/to/context --allow notes.txt --once 'Summarize this file'
```

The launcher prints a session ID and a resume example. Substitute that ID in
the following commands:

```sh
scripts/nomo-read.sh session-id resume --sessions-dir /tmp/nomo-sessions \
  --id SESSION_ID --root /absolute/path/to/context --allow notes.txt \
  --once 'What did we discuss?'
scripts/nomo-read.sh session-id status --sessions-dir /tmp/nomo-sessions --id SESSION_ID
```

To create a session and continue in the same interactive terminal, use:

```bash
scripts/nomo-read.sh session-chat --sessions-dir /tmp/nomo-sessions \
  --new --root /path/to/project --allow relative/path/to/file
```

The first question creates the session; in event-recording mode an earlier
`/check --run` can also create it. The terminal displays its ID and a command
for continuing it. To continue an existing session, use:

```bash
scripts/nomo-read.sh session-chat --sessions-dir /tmp/nomo-sessions \
  --id SESSION_ID --root /path/to/project --allow relative/path/to/file
```

In an interactive terminal, enter a question or a natural-language edit request on each line. For an edit request, the agent selects a target from the files named in `--allow` using the request and current read evidence. It then proposes an edit in the selected root; review the complete preview and answer both confirmation prompts before any write. If it cannot identify a target, clarify the request. Model selection can be wrong, so confirm the path and content yourself. The selected root must meet the ownership and permissions requirement above. `/help` lists the available controls, `/status` shows recorded state, `/outputs` displays available saved check output in the default mode, and `/exit` leaves the loop. In event-recording mode, `/status` shows bounded check output, `/events` shows the confirmed event timeline and labels work of unknown order `UNORDERED`, and `/outputs` is unavailable. The timeline contains selected work facts rather than every operation. Work and its timeline copy are saved separately; if the copy fails, inspect `/status` before taking further action. The timeline shares a 4,096-event and 8 MiB limit, and copied work facts consume this capacity. The existing session's turn and budget limits still apply; new event-recording sessions support up to 48 read turns; older saved formats retain their original limits, while the default mode supports two. A failed or interrupted turn stops the loop. In an interactive terminal, `/work OP_ID EDIT_ROOT PATH "TASK" [--check COMMAND ARG ...]` starts the first edit workflow using a newly selected edit root and fresh confirmations. After it completes, `/followup OP_ID EDIT_ROOT PATH "TASK" [--check COMMAND ARG ...]` starts a second bounded work operation with a different operation ID, fresh selection and confirmations. Quote arguments containing spaces. In event-recording mode, `/followup` can be used for up to 48 additional operations; three work operations have been exercised with a synthetic provider. The default non-event mode supports two work operations.

For a non-interactive read-only turn, either pass `--once QUESTION` or pipe one UTF-8 line to `session-chat`. A question must be nonempty and at most 65536 UTF-8 bytes. Piped input must reach EOF within two seconds; additional lines are rejected. The child receives EOF, so piped input cannot answer an edit confirmation. When stdin is a terminal but stdout is redirected, use `--once QUESTION` explicitly. An older Nomo version may reject newly saved questions over 128 bytes.

An experimental event-recording mode can preserve bounded chat, read-tool, work and check records across processes. Create a private policy directory, initialize it with `scripts/nomo-read.sh event-policy-init --directory DIRECTORY`, and provide its `policy.json` as described in `scripts/nomo-read.sh --help`. Pass `--events-policy-dir DIRECTORY` consistently when starting, resuming, checking status, using `session-chat`, or starting a work operation. Keep the policy and its binding key unchanged: a mismatch prevents resumption. This mode only filters exact literals supplied in the policy; other content may still be retained. It does not identify the physical workspace or migrate existing sessions. It supports two initial confirmed work operations and up to 48 additional `/followup` operations, each with an optional offline check; three operations have been exercised with a synthetic provider. Check output recording is bounded and may be marked omitted or truncated.

For large-file work, a new event-backed session reserves up to 2,811,008 configured native tokens and 286,720 output tokens per work operation, and 3,048,576 configured native tokens and 278,528 output tokens per six-call read turn. The two main coordination calls, work read final stage, and edit subagent are configured for 1,000,000 input-plus-output tokens and a 131,072-token output limit. Historical work retains its recorded allowances. Context serialization and selection allow up to 8 MiB; a 1.31 MiB synthetic context reached a local fake provider. Other stages and individual files have smaller limits, and a full 1M-token input has not been verified. These are configured limits, not measured provider usage or a price. Actual provider usage is not available here; historical usage is unknown. Some legacy non-event work paths share increased stage limits, so their historical 196,608 allowance is not a provider total-token cap. New work formats may not be readable by older Nomo versions. The 64 KiB workflow has been exercised with a local synthetic provider; real-provider context and cost have not been verified for that file size.

### Try one edit in a disposable workspace

The following example creates separate private workspace, session and policy
directories with synthetic files. It uses the configured MiniMax service and
may incur provider usage. Run it in an interactive terminal from the project
root after the setup above:

```sh
NOMO_DEMO="$(mktemp -d)"
export NOMO_DEMO
mkdir -m 700 "$NOMO_DEMO/workspace" "$NOMO_DEMO/sessions" "$NOMO_DEMO/policy"
printf 'The requested color is green.\n' > "$NOMO_DEMO/workspace/context.txt"
printf 'before old\n' > "$NOMO_DEMO/workspace/note.txt"
scripts/nomo-read.sh event-policy-init --directory "$NOMO_DEMO/policy"
(umask 077; printf '%s\n' '{"format":1,"literals":["EXAMPLE_ONLY_NOT_A_SECRET"]}' > "$NOMO_DEMO/policy/policy.json")
scripts/nomo-read.sh session-chat --sessions-dir "$NOMO_DEMO/sessions" \
  --new --root "$NOMO_DEMO/workspace" --discover \
  --events-policy-dir "$NOMO_DEMO/policy" \
  --check /bin/sh -c 'test "$(cat note.txt)" = "before green"'
```

This example policy contains a synthetic literal, not your credentials; it
only filters exact configured values. Use synthetic, non-sensitive content for
this example. For real use, create a private policy with the exact known
literals to filter, without entering secrets as shell arguments.

At the `nomo>` prompt, enter:

```text
Replace old with green in the line that begins with before, preserving the rest of the file.
```

The agent can discover, read and search the example files to identify the target. Inspect
the entire preview: the intended target is `note.txt`, changing `before old`
to `before green`. Approve the native and application prompts only if the
preview is exactly what you want. The supplied `--check` runs after every
successful natural-language edit in this invocation. It must appear last in
the startup command; its command and arguments are passed directly, without
implicit shell expansion. A check executes in the selected workspace and can
itself modify files. Omit `--check` if no check is wanted. In an event-backed
session, Nomo displays the recorded check outcome directly. The result remains
available as context in later turns and the check is not rerun for display.

In an event-backed interactive session, a request that asks for both an edit
and a test may also lead Nomo to propose a check after the edit. The command
is shown for separate confirmation, and its recorded outcome is displayed
directly. If the configured check already ran, Nomo does not propose it again. Model selection of a suitable command is not guaranteed.

During the interactive session, `/check` shows the automatic check,
`/check COMMAND ARG ...` sets it for subsequent natural-language edits, and
`/check --clear` removes it. `/check --run` runs the configured check now.
In an event-backed session, its outcome and filtered output are saved as an
independent check event and included in later model context, including after
resuming by ID. If an independent check stops and cleanup is confirmed, you
may inspect the workspace and explicitly continue the same session. Its
outcome may not be recorded, and Nomo will not repeat the command. Running a check before the first question initializes a session
without calling the model, so the first question can use the result. In a
session without event recording, the result is displayed but not saved or sent
to the model. Saved results describe an earlier check; files may have changed
since it ran. Arguments are parsed as words and passed directly;
shell operators require an explicit shell command. This setting lasts until the
interactive process exits. Explicit `/work` and `/followup` use their own
optional `--check` arguments.

In an interactive event-recording session, an explicit natural-language
request for a check can also lead the model to propose one command. The
terminal displays its exact arguments and asks for `y` or `yes` before running
it. Declining does not execute it. After recording a completed check, Nomo
displays its recorded exit status and filtered output without repeating the
check. The command runs in the selected workspace and can modify its files. This route is not
available in non-event or one-shot mode.

For the default event-backed workflow, check output is displayed after the
check finishes as a bounded excerpt. Each stream is captured up to 4 MiB;
longer captured output is reduced to a marked head-and-tail excerpt of up to
4 KiB. A stream exceeding the capture limit is omitted and marked truncated.
When a check returns exit 127, available filtered output is shown for diagnosis, but the outcome remains unknown and is not recorded as a completed check. Other uncertain capture or cleanup outcomes may omit output. The same recorded excerpt is available as context for later work. Only exact
configured literals and known provider values are filtered; other sensitive
content can remain. A session containing an independent check event uses a new
event format that earlier Nomo versions cannot read.

The model may ask for clarification or propose a different target or change;
a refusal or failure does not mean an edit succeeded. Use `/status` to inspect
recorded phases, `/events` to display committed events, and `/exit` to leave.
The terminal prints a session ID and an interactive resume command. On resume,
select the current root and files again and retain the same policy directory;
the printed interactive resume command preserves `--check`, if supplied.

If the terminal exits after a failure, inspect the retained state using the
printed session ID and the same policy directory:

```sh
scripts/nomo-read.sh session-id status --sessions-dir "$NOMO_DEMO/sessions" \
  --id SESSION_ID --events-policy-dir "$NOMO_DEMO/policy"
```

Replace `SESSION_ID` with the printed ID. A recorded edit completion describes
the earlier operation, not the file's current contents. Before starting a
separate session, ensure the earlier invocation has stopped and inspect the
workspace. A new session does not resolve the old one and requires fresh
approval; interrupted work is not automatically replayed.

Each invocation uses the currently selected read root and file allowlist.
Saved history is untrusted context and may be sent to the model; it is stored
as bounded plaintext in the private state directory. A `FINAL` is provisional
until `SAVED` confirms the state update. A running or uncertain turn is not
automatically replayed. Default read-session commands support at most two turns; new event-recording sessions support up to 48, subject to budget and context limits; old formats retain their limits.
New sessions verify the saved workspace path and directory identity on resume;
older unbound sessions retain their explicit-ID behavior without this guarantee.
Use `--latest` on the main launcher to select a compatible bound session. For
approved one-shot editing and optional checks using saved context, see
`session-id work` in launcher help. It requires a current user-owned edit workspace,
an existing target file, a separate operation ID and two interactive confirmations.
For natural-language edits the target must be in the selected or discovered file list, and each edit requires separate confirmation. In an event-backed session, a request for multiple existing files can proceed through up to three separately confirmed edits; if further edits remain or selection is unclear, Nomo stops and reports the incomplete work. If a check was requested, it can be separately proposed after the final edit. The event-backed workflow can fill an already-existing empty file; creating a new file remains unsupported. If an edit stops, including when its preview is declined, an event-backed session can offer to abandon the operation and continue after cleanup is confirmed. Inspect the workspace before deciding: the recorded effect may be unknown, and the prior budget remains consumed. A new edit needs a new request and confirmations. Stopped edits are not automatically resumed.
After a completed work and its completed check, remaining read turns can use
the recorded work summary and check result as historical context. This does not
verify the currently selected workspace or start another edit.

Natural coding requests now proceed through edit selection, confirmed writing,
a model-proposed offline check, and review of its recorded result. A failed
check can lead to a new proposed repair without another user prompt; each edit
and newly proposed check retains its own confirmation. Automatic review stops
after 12 rounds and preserves all completed work. Natural actions are typed
fields, so edit selection and a check command cannot become one mixed reply.
Check commands are typed argv arrays; a shell script must explicitly select
`/bin/sh -c`, and no shell is inserted by the terminal.

For MiniMax, an explicit HTTP 429 waits for `Retry-After` (otherwise 15, 30,
then 60 seconds), with at most five HTTP attempts for the same logical model
call. The terminal shows the provider error code and message. Exhausted
5-hour/weekly quota or balance is reported without waiting through retries.
Each request has a 10-minute default deadline, configurable with
`NOMO_MODEL_REQUEST_DEADLINE_MS`. A disconnected request is left unresolved;
the transport never replays an edit or check. Ledger call counts describe
logical stages; provider-throttled HTTP attempts are logged separately.
MiniMax-M3.1-Flash uses `reasoning_effort=medium` by default, avoiding the
provider's implicit `max` effort for routine delegations. Set
`NOMO_REASONING_EFFORT=high`, `xhigh` or `max` when desired; the 131072-token
generation cap remains available. New high-input sessions use format 19:
every chat call reserves 131072 output tokens (six calls/786432 per turn,
6291456 cumulative context tokens). Each editing operation separately reserves
seven calls/917504 output tokens and 7340032 cumulative context tokens.

The earlier Qwen route is available for `ask` and `chat` by explicitly setting
`NOMO_MODEL_PROVIDER=qwen` and its endpoint and key variables. See launcher
help for those variables and for supported ETAS selectors. The session commands
currently use MiniMax and ETAS 0.4.1 by default.

Model answers may be incorrect. `ask`, `chat`, and the read-session start,
resume and status commands do not edit files.
