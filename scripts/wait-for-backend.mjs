import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

function describe(project, resource, name) {
  return JSON.parse(execFileSync(process.platform === "win32" ? "gcloud.cmd" : "gcloud", [
    "run", resource, "describe", name,
    "--project", project, "--region", "us-central1", "--format=json",
  ], { encoding: "utf8", timeout: 60000 }));
}

const requiredRoutes = [
  ["get", "/api/planner/settings"],
  ["get", "/api/meal-plan"],
  ["post", "/auth/refresh"],
  ["patch", "/api/recipes/:id/activation"],
  ["delete", "/api/recipes/:id"],
];

async function healthy(url) {
  const ready = await fetch(`${url}/ready`, { signal: AbortSignal.timeout(30000) });
  if (!ready.ok) throw new Error(`Backend readiness returned HTTP ${ready.status}.`);
  const response = await fetch(`${url}/debug/routes`, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Backend routes returned HTTP ${response.status}.`);
  const { routes } = await response.json();
  for (const [method, path] of requiredRoutes) {
    if (!Array.isArray(routes) || !routes.some((route) =>
      route.path === path && route.methods?.includes(method))) {
      throw new Error(`Backend is missing ${method.toUpperCase()} ${path}.`);
    }
  }
}

export async function checkBackend(project, commit) {
  // Permission/configuration failures are not retried: they require operator action.
  const service = describe(project, "services", "souschef-api");
  const traffic = service.status?.traffic ?? [];
  const serving = traffic.filter((entry) => entry.percent > 0);
  if (serving.length === 1 && serving[0].percent === 100 && serving[0].revisionName) {
    const revision = describe(project, "revisions", serving[0].revisionName);
    const deployedCommit = revision.metadata?.labels?.["commit-sha"];
    const ready = revision.status?.conditions?.some((condition) =>
      condition.type === "Ready" && condition.status === "True");
    if (deployedCommit === commit && ready) {
      try {
        await healthy(service.status.url);
        return null;
      } catch (error) {
        return error.message;
      }
    } else {
      return `Serving commit ${deployedCommit ?? "unlabelled"}, waiting for ${commit}.`;
    }
  } else {
    return "Waiting for one ready backend revision to receive 100% of traffic.";
  }
}

async function main() {
  const project = process.env.FIREBASE_PROJECT;
  const commit = process.env.EXPECTED_COMMIT;
  if (!project || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)) {
    throw new Error("FIREBASE_PROJECT must be a valid Google Cloud project ID.");
  }
  if (!commit || !/^[a-f0-9]{40}$/.test(commit)) {
    throw new Error("EXPECTED_COMMIT must be a full git commit SHA.");
  }
  const deadline = Date.now() + 30 * 60 * 1000;
  let lastStatus = "Backend trigger has not deployed this commit.";
  while (Date.now() < deadline) {
    lastStatus = await checkBackend(project, commit);
    if (lastStatus === null) {
      console.log(`Backend is ready for commit ${commit}.`);
      return;
    }
    console.log(lastStatus);
    await new Promise((resolve) => setTimeout(resolve, 15000));
  }
  throw new Error(`Timed out waiting for the backend. ${lastStatus} Check the Cloud Build trigger; Hosting was not deployed.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
