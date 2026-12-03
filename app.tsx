// bb-plugin-key-handoff: the password form shown in the thread composer while request_keys waits.
// Values live in this component's state only and go straight to the plugin server on submit.
import { useState } from "react";
import type { FormEvent } from "react";
import { definePluginApp } from "@get-bb/plugin-sdk/app";
import type { PluginPendingInteractionProps } from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type KeySpec = { name: string; description: string };
type Payload = { purpose: string; file: string; keys: KeySpec[] };

function readPayload(value: unknown): Payload | null {
  if (!value || typeof value !== "object") return null;
  const p = value as Partial<Payload>;
  if (typeof p.purpose !== "string" || typeof p.file !== "string" || !Array.isArray(p.keys)) return null;
  const keys = p.keys.filter(
    (k): k is KeySpec => !!k && typeof (k as KeySpec).name === "string" && typeof (k as KeySpec).description === "string",
  );
  return { purpose: p.purpose, file: p.file, keys };
}

function KeyForm({ interaction, submit, cancel }: PluginPendingInteractionProps) {
  const payload = readPayload(interaction.payload);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!payload) {
    return (
      <div className="p-3 text-sm">
        This key request could not be read.{" "}
        <Button variant="outline" size="sm" onClick={() => void cancel()}>
          Close
        </Button>
      </div>
    );
  }

  const filled = payload.keys.some((k) => (values[k.name] ?? "").trim().length > 0);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!filled || busy) return;
    setBusy(true);
    setError(null);
    try {
      await submit({ values });
      setValues({});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 p-3" autoComplete="off">
      <div>
        <div className="text-sm font-medium">{payload.purpose}</div>
        <div className="mt-1 text-xs text-muted-foreground">
          Saved to <code>{payload.file}</code> (readable by you only). The agent never sees what you type here.
        </div>
      </div>
      {payload.keys.map((key, index) => (
        <label key={key.name} className="flex flex-col gap-1">
          <span className="text-xs font-medium">
            <code>{key.name}</code>
            <span className="ml-2 font-normal text-muted-foreground">{key.description}</span>
          </span>
          <Input
            type="password"
            autoComplete="new-password"
            spellCheck={false}
            autoFocus={index === 0}
            value={values[key.name] ?? ""}
            onChange={(e) => setValues((prev) => ({ ...prev, [key.name]: e.target.value }))}
            placeholder={`Paste ${key.name}`}
            aria-label={key.name}
          />
        </label>
      ))}
      {error ? <div className="text-xs text-destructive">{error}</div> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void cancel()}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!filled || busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

export default definePluginApp((app) => {
  app.slots.pendingInteraction({ id: "key-form", component: KeyForm });
});
