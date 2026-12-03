# Key Handoff for bb

**Your agents set up API keys without ever seeing them, whichever AI runs the thread.**

When a task needs a key (Firecrawl, Exa, OpenAI, Stripe and so on), the agent does not ask you to paste it into the chat. It calls one tool, `request_keys`. A password form opens in the chat where the message box normally is. You paste the key and click **Save**. The plugin writes the key straight into the right `.env` file, readable by you only (mode 600). The agent gets back only the key's name and the file, then proves the key works with one real call.

The value never enters the chat, the agent's context, the thread history or the logs.

## Works with any provider

The tool is a native bb agent tool, so bb offers it to every thread: Claude Code, Codex, Pi, ACP agents (Cursor and others) and whatever model sits behind them, local models included. It was tested with Claude Code and Codex.

The agent does not wait while the form is open. bb hands it a "waiting for you" notice at once, and the result arrives as a new message when you save. If you close the form, the agent is told that nothing was saved.

## Install

You need bb 0.50 or later.

```bash
bb plugin install https://github.com/ronaldomt/bb-plugin-key-handoff --yes
```

Or clone the repo and install from the folder:

```bash
git clone https://github.com/ronaldomt/bb-plugin-key-handoff
cd bb-plugin-key-handoff
npm install
bb plugin install . --yes
```

Check that it runs: `bb plugin list` should show **Key Handoff** as running.

## What it looks like

![The key form in a Codex thread](screenshots/form.png)

![The agent gets back only the names](screenshots/saved.png)

## Try it

In any thread, ask: *"Set up my Firecrawl key so you can scrape pages."* You should see:

1. A form in the chat with a password field for `FIRECRAWL_API_KEY` and the file it will be saved to.
2. After you save: `Saved FIRECRAWL_API_KEY in /path/to/.env (mode 600; 1 added, 0 replaced)`. Never the key itself.
3. One real test call from the agent, reported as pass or fail.

To test it safely, ask the agent to call `request_keys` with a dummy name such as `TEST_KEY`, and type any value.

## What the tool does

The agent calls `request_keys` with:

| Field | Meaning |
|---|---|
| `keys` | 1 to 10 keys, each with a `name` (`A-Z`, `0-9`, `_`) and a short `description` of where to copy it from |
| `file` | The `.env` file the consuming tool reads. An absolute path, or a path relative to the thread's working folder |
| `purpose` | One line shown at the top of the form |

When you save, the plugin:

- writes on the machine where the thread runs (built for remote hosts too, but tested only on a local Mac so far);
- replaces any `NAME=` or `export NAME=` line for those keys and keeps every other line;
- quotes values that need it, and refuses values that span several lines;
- sets the file to mode 600 and creates missing folders;
- re-reads and retries if the file changes while it is saving, so it never overwrites someone else's edit.

Fields you leave empty are not saved, and the agent is told which ones.

## The rule agents get

The plugin also gives every agent a short credentials rule and a `key-handoff` skill:

- Never ask for a key in the chat, and never put one in a command line.
- Never read, print or grep a file that holds keys to "check" it. Trust the save message, then test with one real call.
- A 401 or "invalid key" means a bad copy or a revoked key: ask again with `request_keys`. "Not set" means the tool reads another file.
- If a key lands in the chat anyway, do not repeat or use it: tell the user to revoke it and store a new one.

Outside bb, the skill falls back to a one-line terminal command with a hidden prompt.

## Limits

- **The agent must call the tool.** Strong models do so on their own once the rule is loaded. Small local models may need a nudge, such as *"use request_keys"*.
- **It writes dotenv files only.** It does not write to keychains, cloud secret managers or shell profiles.
- **The form times out after 30 minutes.** Ask the agent to call the tool again.
- **Anything that can read the file can read the key.** Mode 600 keeps other users out, not other programs that run as you.

## Credit

bb already has a built-in command for this, `bb secret request`, which the agent runs from a shell. This plugin turns the same idea into a native tool with its own form, so that any provider can use it, and adds the rule that makes agents use it every time.

## Development

```bash
npm install
node --experimental-strip-types --test server.test.ts   # unit tests for the .env merge
npx tsc --noEmit                                         # type check
bb plugin build . && bb plugin install . --yes           # build and install locally
bb plugin logs key-handoff                               # server log
```

## License

MIT
