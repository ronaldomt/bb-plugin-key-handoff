When a task needs an API key, the agent calls one tool, `request_keys`. A password form opens in the chat, you paste the key, and the plugin writes it into the right `.env` file with mode 600. The agent gets back only the name it saved, then tests the key with one real call.

## Any provider

`request_keys` is a native bb agent tool, so every thread gets it: Claude Code, Codex, Pi, ACP agents and the models behind them, local ones included. The agent is not blocked while you type, and the result arrives when you save.

## What you never see again

- An agent asking you to paste a key into the chat.
- Keys in command lines, transcripts or logs.
- Agents running `cat .env` to "check".

## Safe writes

- Replaces old values and keeps every other line of the file.
- Refuses values that span several lines.
- Works on the thread's own machine, remote hosts included.
- Re-reads and retries if the file changes during the save.

## Also included

A short credentials rule and a `key-handoff` skill. They tell every agent to use the form, to test keys with a real call instead of reading the file, and what to do when a key leaks into the chat.
