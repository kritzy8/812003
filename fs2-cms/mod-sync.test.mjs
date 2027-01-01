import assert from "node:assert/strict";
import {test} from "node:test";
import {DatabaseSync} from "node:sqlite";
import {ModSync} from "./mod-sync.mjs";

test("published checks survive restart and retry only failed or changed mods", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const entries = ["one", "two"].map(project => ({project, name:project, installed:"1"}));
  const store = {db, publishedMods:{current:"26.3", target:"26.4", entries}};
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const checks = [];
  let offline = false;
  t.mock.method(globalThis, "fetch", async url => {
    const path = new URL(url).pathname;
    if (path.endsWith("/projects")) return Response.json([]);
    checks.push(path);
    if (offline) throw Error("Offline");
    return Response.json([{id:"build", version_number:"1", version_type:"release",
      date_published:"2026-10-01", game_versions:["26.3","26.4"], files:[]}]);
  });
  let sync = new ModSync(store);
  await Promise.all([sync.refresh(), sync.refresh()]);
  assert.equal(checks.length, 2);
  assert.equal(sync.status().next, now + 3600000);
  assert.equal(sync.status().manual, now + 300000);
  sync = new ModSync(store);
  await sync.refresh();
  assert.equal(checks.length, 2);
  assert.equal(Object.keys(sync.snapshot()).length, 2);

  now += 60000;
  entries[0].installed = "2";
  await sync.refresh();
  assert.equal(checks.length, 3);
  assert.equal(checks.at(-1), "/v2/project/one/version");
  now += 59 * 60000;
  offline = true;
  await sync.refresh();
  assert.deepEqual(sync.status().failed, ["two"]);
  assert.equal(Object.values(sync.snapshot()).find(row => row.failed).versions[0].id, "build");
  now += 60000;
  offline = false;
  await sync.refresh();
  assert.equal(sync.status().next, now + 14 * 60000);
  now += 14 * 60000;
  await sync.refresh();
  assert.equal(checks.length, 6);
  assert.deepEqual(sync.status().failed, []);
  assert.equal(checks.at(-1), "/v2/project/two/version");
  entries.pop();
  assert.equal(Object.keys(sync.snapshot()).length, 1);
});
