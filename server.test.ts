// Unit tests for the dotenv merge. Run: node --experimental-strip-types --test server.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeDotenv } from "./server.ts";

test("creates a file from nothing", () => {
  const r = mergeDotenv("", { A_KEY: "abc123" });
  assert.equal(r.content, "A_KEY=abc123\n");
  assert.deepEqual(r.added, ["A_KEY"]);
  assert.deepEqual(r.updated, []);
});

test("replaces an existing value and keeps other lines", () => {
  const r = mergeDotenv("# comment\nOTHER=1\nA_KEY=old\n", { A_KEY: "new" });
  assert.equal(r.content, "# comment\nOTHER=1\nA_KEY=new\n");
  assert.deepEqual(r.updated, ["A_KEY"]);
});

test("replaces export lines and duplicates", () => {
  const r = mergeDotenv("export A_KEY=old\nA_KEY=older\nB=2", { A_KEY: "new" });
  assert.equal(r.content, "B=2\nA_KEY=new\n");
});

test("does not touch keys that only share a prefix", () => {
  const r = mergeDotenv("A_KEY_2=keep\n", { A_KEY: "v" });
  assert.equal(r.content, "A_KEY_2=keep\nA_KEY=v\n");
});

test("quotes values with spaces, quotes and dollar signs", () => {
  const r = mergeDotenv("", { A: 'x y"$z' });
  assert.equal(r.content, 'A="x y\\"\\$z"\n');
});

test("keeps plain tokens unquoted", () => {
  const r = mergeDotenv("", { A: "fc-abc_DEF.123:/+=@~," });
  assert.equal(r.content, "A=fc-abc_DEF.123:/+=@~,\n");
});

test("normalises CRLF files", () => {
  const r = mergeDotenv("B=1\r\nA=old\r\n", { A: "new" });
  assert.equal(r.content, "B=1\nA=new\n");
});
