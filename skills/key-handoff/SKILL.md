---
name: key-handoff
description: Get an API key, token or other secret from the user into the right .env file without it ever appearing in the chat or the agent's context. Use whenever a task needs a credential that is not set yet, when a tool fails because a key is missing or rejected, or when the user says "set up the key", "add my token", "I have the API key".
---

# Key handoff

A secret must never pass through you. Do not ask for it in the chat, do not put it in a command
line, and never read, print or grep a file that holds one (`cat`, `grep`, `sed`, `env`, `printenv`).

## 1. Work out what is needed
- **Variable names:** from the tool's docs, README or `.env.example`. Never open a real `.env` to find them.
- **Destination:** the exact file the consuming tool reads, as an absolute path (expand `~` yourself),
  or a path relative to the thread's working folder.
- **Batch:** every key the task needs goes into one request.

## 2. Ask for it with `request_keys`
Call the `request_keys` tool:
- `keys`: one entry per variable, `{ name, description }`. The description says what the key is and
  where to find it, for example "Firecrawl API key, starts with fc-. Dashboard > API Keys".
- `file`: the destination.
- `purpose`: one line on why the keys are needed.

A secure form opens in the chat and you get a waiting notice. Tell the user in one line where to copy
the key from, then wait. When they save, you receive the names that were saved, never the values.

**If `request_keys` is not available** (outside bb), give the user one command to paste into their own
terminal instead. It asks at a hidden prompt and appends `NAME=value` with mode 600:

```bash
( umask 077; f=/absolute/path/.env; p="Paste NAME, then press Enter: "; if [ -n "$ZSH_VERSION" ]; then read -rs "k?$p"; else read -rsp "$p" k; fi; echo; [ -n "$k" ] && touch "$f" && { grep -Ev "^(export[[:space:]]+)?NAME=" "$f"; printf 'NAME=%s\n' "$k"; } > "$f.new" && mv "$f.new" "$f" && chmod 600 "$f" && echo "Saved NAME in $f" )
```

Replace `NAME` (four places) and the path before you show it.

## 3. Check it without looking at it
- Trust the result: `request_keys` returns the names saved and the file.
- Prove each key with one cheap real call through the tool that uses it (one search, one page, one list
  request). Report pass or fail and the error word for word.
- A 401 or "invalid key" means a bad copy (cut short, extra spaces) or a revoked key: call
  `request_keys` again. "Not set" means the tool reads a different file.

## If a secret appears in the chat anyway
Do not repeat it or use it. Tell the user it is now in the chat history, suggest revoking it in the
provider's dashboard, and store a fresh one with `request_keys`.
