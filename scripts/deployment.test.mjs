import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { checkBackend } from "./wait-for-backend.mjs";

const commit = "a".repeat(40);
const routes = [
  { path: "/api/planner/settings", methods: ["get"] },
  { path: "/api/meal-plan", methods: ["get"] },
  { path: "/auth/refresh", methods: ["post"] },
  { path: "/api/recipes/:id/activation", methods: ["patch"] },
  { path: "/api/recipes/:id", methods: ["delete"] },
];

function backend({ deployed = commit, percent = 100, ready = true } = {}) {
  mock.method(childProcess, "execFileSync", (_command, args) => JSON.stringify(
    args[1] === "services"
      ? { status: { url: "https://backend.example", traffic: [{ percent, revisionName: "revision" }] } }
      : { metadata: { labels: { "commit-sha": deployed } }, status: { conditions: [{ type: "Ready", status: ready ? "True" : "False" }] } },
  ));
  syncBuiltinESMExports();
}

afterEach(() => {
  mock.restoreAll();
  syncBuiltinESMExports();
});

test("requires the exact commit, ready revision, and 100 percent traffic", async () => {
  for (const settings of [{ deployed: "b".repeat(40) }, { percent: 50 }, { ready: false }]) {
    backend(settings);
    const fetch = mock.method(globalThis, "fetch", () => { throw new Error("Must not probe an old revision"); });
    assert.equal(typeof await checkBackend("souschef4me", commit), "string");
    assert.equal(fetch.mock.callCount(), 0);
    mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test("requires database readiness and the correct lifecycle route methods", async () => {
  backend();
  mock.method(globalThis, "fetch", async () => new Response("", { status: 503 }));
  assert.match(await checkBackend("souschef4me", commit), /readiness returned HTTP 503/);
  mock.method(globalThis, "fetch", async (url) => new Response(JSON.stringify(
    url.endsWith("/ready") ? {} : { routes: routes.map((route) => ({ ...route, methods: ["get"] })) },
  )));
  assert.match(await checkBackend("souschef4me", commit), /missing POST/);
});

test("passes only when the matching live backend exposes all required routes", async () => {
  backend();
  mock.method(globalThis, "fetch", async (url) => new Response(JSON.stringify(
    url.endsWith("/ready") ? { status: "ready" } : { routes },
  )));
  assert.equal(await checkBackend("souschef4me", commit), null);
});
