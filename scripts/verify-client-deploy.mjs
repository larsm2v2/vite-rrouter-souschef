import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../client/firebase.json", import.meta.url), "utf8"));
const site = config.hosting.site;
if (typeof site !== "string" || !/^[a-z0-9-]+$/.test(site)) {
  throw new Error("firebase.json must select a valid Hosting site.");
}
const built = readFileSync(new URL("../client/dist/index.html", import.meta.url), "utf8");
const asset = built.match(/\/assets\/index-[^"]+\.js/)?.[0];
if (!asset) throw new Error("Built index.html does not contain a versioned JavaScript asset.");
const url = `https://${site}.web.app`;
for (let attempt = 1; attempt <= 12; attempt++) {
  const response = await fetch(`${url}/?deploy=${Date.now()}`, {
    cache: "no-store", signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Hosting returned HTTP ${response.status}.`);
  const html = await response.text();
  if (html.includes(asset)) {
    const bundle = await fetch(`${url}${asset}`, { signal: AbortSignal.timeout(30000) });
    if (!bundle.ok) throw new Error(`Deployed bundle returned HTTP ${bundle.status}.`);
    console.log(`${url} serves the expected build (${asset}).`);
    process.exit(0);
  }
  console.log(`Waiting for Hosting to serve ${asset} (attempt ${attempt}/12).`);
  await new Promise((resolve) => setTimeout(resolve, 5000));
}
throw new Error(`Hosting did not serve the expected build. Inspect release history at ${url}.`);
