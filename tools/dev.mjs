import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const python = join(
  root,
  ".venv",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
const require = createRequire(import.meta.url);
const children = new Set();

function stop(code) {
  for (const child of children) child.kill();
  children.clear();
  process.exitCode = code;
}

function launch(executable, args) {
  const child = spawn(executable, args, {
    cwd: root,
    stdio: "inherit",
    windowsHide: true,
  });
  children.add(child);
  child.once("error", (error) => {
    console.error(error.message);
    stop(1);
  });
  child.once("exit", (code) => {
    if (children.delete(child)) stop(code ?? 1);
  });
}

async function ready() {
  const response = await fetch("http://127.0.0.1:8010/openapi.json", {
    signal: AbortSignal.timeout(1500),
  }).catch(() => null);
  if (!response) return false;
  const schema = await response.json().catch(() => null);
  if (
    schema?.info?.title !== "FairStop" ||
    !schema.paths?.["/catalog"] ||
    !schema.paths?.["/rank"]
  )
    throw new Error(
      "Port 8010 is occupied by another service. FairStop needs this port for its API.",
    );
  return true;
}

async function start() {
  console.log("Starting FairStop from", root);
  const missing = [
    "public/network.json",
    ...["rail", "bus", "metro"].map(
      (mode) => "data/compiled/" + mode + ".json.gz",
    ),
  ].filter((file) => !existsSync(join(root, file)));
  if (missing.length)
    throw new Error(
      "Missing " +
        missing.join(", ") +
        ". Run python -m backend.prepare in this folder first.",
    );
  if (!existsSync(join(root, "public/tiles/10-719-456.pbf")))
    console.warn(
      "Missing Mumbai map tiles. Run python tools/map_tiles.py to download them.",
    );

  if (await ready()) {
    console.log("Using the running FairStop API on port 8010.");
  } else {
    if (!existsSync(python))
      throw new Error("Missing .venv. Follow the local setup in README.md.");
    launch(python, [
      "-m",
      "uvicorn",
      "backend.api:app",
      "--host",
      "127.0.0.1",
      "--port",
      "8010",
    ]);
    const deadline = Date.now() + 60000;
    while (!(await ready())) {
      if (!children.size) return;
      if (Date.now() > deadline)
        throw new Error("The FairStop API did not start within 60 seconds.");
      await sleep(250);
    }
  }
  const args = process.argv.slice(2);
  const production = args[0] === "--production";
  if (production) {
    args.shift();
    if (!args.some((arg) => ["--port", "-p"].includes(arg)))
      args.push("-p", "3100");
  }
  if (!args.some((arg) => ["--hostname", "-H"].includes(arg)))
    args.push("-H", "127.0.0.1");
  launch(process.execPath, [
    require.resolve("next/dist/bin/next"),
    production ? "start" : "dev",
    ...args,
  ]);
}

process.once("SIGINT", () => stop(0));
process.once("SIGTERM", () => stop(0));
start().catch((error) => {
  console.error(error.message);
  stop(1);
});
