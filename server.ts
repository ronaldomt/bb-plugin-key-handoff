// bb-plugin-key-handoff: agents get API keys into .env files without ever seeing them.
//
// One native agent tool, `request_keys`, offered to every provider bb runs (Claude Code, Codex,
// Pi, ACP agents and the models behind them). The tool opens a password form in the thread's
// composer (app.tsx). bb hands the agent a waiting notice at once; when the user submits, the
// server writes the values into the dotenv file on the thread's own machine with mode 0600 and
// tells the agent only the names it saved. Values never reach the agent, the transcript or logs.
import { posix as path } from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

const RENDERER_ID = "key-form";
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_KEYS = 10;
const FORM_TIMEOUT_MS = 30 * 60 * 1000;

const keySpec = z.object({
  name: z.string().regex(NAME, "letters, digits and _ only, not starting with a digit"),
  description: z.string().trim().min(1).max(300),
});

const parameters = z.object({
  keys: z.array(keySpec).min(1).max(MAX_KEYS),
  file: z
    .string()
    .trim()
    .min(1)
    .describe(
      "The dotenv file the consuming tool reads. Absolute path (expand ~ yourself), or relative to the thread's working folder.",
    ),
  purpose: z.string().trim().min(1).max(300),
});

const INSTRUCTIONS = `Credentials rule (key-handoff): when a task needs an API key, token or other secret that is not set, call request_keys. Never ask the user to paste a secret into the chat, never put one in a command line, and never read, print or grep a file that holds one (cat, grep, sed, env, printenv). Batch every key the task needs into one call, with the exact file the consuming tool reads. After the user saves, prove each key with one cheap real call through the tool that uses it; a 401 or "invalid key" means a bad copy or a revoked key (call request_keys again), a "not set" error means the tool reads another file. If a secret appears in the chat anyway, do not repeat or use it: tell the user to revoke it and store a new one with request_keys.`;

type Submitted = { values: Record<string, string> };

function parseSubmission(value: unknown, names: string[]): Submitted | string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "The form returned no values.";
  const raw = (value as { values?: unknown }).values;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "The form returned no values.";
  const values: Record<string, string> = {};
  for (const name of names) {
    const v = (raw as Record<string, unknown>)[name];
    if (typeof v !== "string") continue;
    const trimmed = v.trim();
    if (!trimmed) continue;
    if (/[\r\n\0]/.test(trimmed)) return `The value for ${name} spans several lines; a dotenv value must be one line.`;
    values[name] = trimmed;
  }
  return { values };
}

/** Dotenv-safe rendering: plain when the value is a simple token, double-quoted otherwise. */
function renderValue(v: string): string {
  if (/^[A-Za-z0-9_\-.:/+=@~,]+$/.test(v)) return v;
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$/g, "\\$")}"`;
}

/** Replace NAME= / export NAME= lines for the given names, keep everything else, append the new values. */
export function mergeDotenv(existing: string, values: Record<string, string>): { content: string; added: string[]; updated: string[] } {
  const names = Object.keys(values);
  const added: string[] = [];
  const updated: string[] = [];
  const lines = existing.length ? existing.replace(/\r\n/g, "\n").split("\n") : [];
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const kept = lines.filter((line) => {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (m && names.includes(m[1]!)) {
      if (!updated.includes(m[1]!)) updated.push(m[1]!);
      return false;
    }
    return true;
  });
  for (const name of names) {
    if (!updated.includes(name)) added.push(name);
    kept.push(`${name}=${renderValue(values[name]!)}`);
  }
  return { content: kept.join("\n") + "\n", added, updated };
}

export default async function plugin(bb: BbPluginApi) {
  async function resolveTarget(threadId: string, file: string): Promise<{ hostId: string | undefined; filePath: string } | string> {
    const thread = await bb.sdk.threads.get({ threadId });
    const environmentId = (thread as { environmentId?: string | null }).environmentId ?? null;
    let hostId: string | undefined;
    let cwd: string | null = null;
    if (environmentId) {
      const env = await bb.sdk.environments.get({ environmentId });
      hostId = env.hostId;
      cwd = env.path;
    }
    if (file.startsWith("~")) {
      return "Give the file as an absolute path: expand ~ to the user's home folder first (for example /Users/name/.claude/.env).";
    }
    if (path.isAbsolute(file)) return { hostId, filePath: path.normalize(file) };
    if (!cwd) return "This thread has no working folder, so give the file as an absolute path.";
    return { hostId, filePath: path.normalize(path.join(cwd, file)) };
  }

  async function writeValues(hostId: string | undefined, filePath: string, values: Record<string, string>) {
    for (let attempt = 0; attempt < 3; attempt++) {
      let existing = "";
      let sha: string | null = null;
      try {
        const read = await bb.sdk.files.read({ hostId, path: filePath });
        if ("content" in read) {
          existing = read.contentEncoding === "base64" ? Buffer.from(read.content, "base64").toString("utf8") : read.content;
          sha = read.sha256;
        }
      } catch {
        // A missing file is created below; any other read failure surfaces at write time.
        existing = "";
        sha = null;
      }
      const merged = mergeDotenv(existing, values);
      const result = await bb.sdk.files.write({
        hostId,
        path: filePath,
        content: merged.content,
        contentEncoding: "utf8",
        createParents: true,
        expectedSha256: sha,
        mode: 0o600,
      });
      if (result.outcome === "written") return { added: merged.added, updated: merged.updated };
    }
    throw new Error("The file kept changing while saving; nothing was written. Call request_keys again.");
  }

  bb.agents.registerTool({
    name: "request_keys",
    description:
      "Ask the user for API keys or other secrets in a secure form and save them straight into a dotenv file. You never see the values; you get back the names that were saved.",
    instructions: INSTRUCTIONS,
    presentation: {
      label: { pending: "Asking for API keys", completed: "Asked for API keys" },
      icon: { glyph: "KeyRound" },
    },
    parameters,
    async execute({ keys, file, purpose }, { threadId, signal }) {
      const names = [...new Set(keys.map((k) => k.name))];
      if (names.length !== keys.length) {
        return { content: [{ type: "text", text: "Each key name may appear only once." }], isError: true };
      }
      const target = await resolveTarget(threadId, file);
      if (typeof target === "string") return { content: [{ type: "text", text: target }], isError: true };

      const answer = await bb.ui.requestInput(
        {
          threadId,
          rendererId: RENDERER_ID,
          title: `API keys: ${names.join(", ")}`.slice(0, 120),
          payload: { purpose, file: target.filePath, keys },
          timeoutMs: FORM_TIMEOUT_MS,
          presentation: {
            label: { pending: "Waiting for your API keys", completed: "API keys saved" },
            icon: { glyph: "KeyRound" },
          },
          // Persisted on the timeline row: names and file only, never values.
          describeSubmission(value) {
            const parsed = parseSubmission(value, names);
            const saved = typeof parsed === "string" ? [] : Object.keys(parsed.values);
            return { title: saved.length ? `Saved ${saved.join(", ")}` : "No keys saved", detail: `File: \`${target.filePath}\`` };
          },
        },
        { signal },
      );

      if (answer.outcome !== "submitted") {
        return `The user closed the form without saving (${names.join(", ")}). Ask whether they still want to set the keys before calling request_keys again.`;
      }
      const parsed = parseSubmission(answer.value, names);
      if (typeof parsed === "string") return { content: [{ type: "text", text: parsed }], isError: true };
      const saved = Object.keys(parsed.values);
      const skipped = names.filter((n) => !saved.includes(n));
      if (!saved.length) return `The user submitted the form empty; nothing was saved (${names.join(", ")}).`;

      try {
        const { added, updated } = await writeValues(target.hostId, target.filePath, parsed.values);
        bb.log.info(`saved ${saved.length} key(s) in ${target.filePath}`);
        const parts = [
          `Saved ${saved.join(", ")} in ${target.filePath} (mode 600; ${added.length} added, ${updated.length} replaced). You did not and must not see the values.`,
          skipped.length ? `Left empty by the user, not saved: ${skipped.join(", ")}.` : "",
          "Next: prove each key with one cheap real call through the tool that reads this file. Do not open the file to check.",
        ];
        return parts.filter(Boolean).join(" ");
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { content: [{ type: "text", text: `Could not save to ${target.filePath}: ${message}` }], isError: true };
      }
    },
  });

  bb.log.info("key-handoff ready: request_keys registered");
}
