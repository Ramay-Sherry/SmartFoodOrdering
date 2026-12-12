const { spawn } = require("node:child_process");
const path = require("node:path");

const appUrl = "http://localhost:3000/";
const startupTimeoutMs = 120000;

async function isAppReady() {
  try {
    const response = await fetch(appUrl, {
      signal: AbortSignal.timeout(1000)
    });
    return response.ok;
  } catch {
    return false;
  }
}

function openBrowser() {
  let command;
  let args;

  if (process.platform === "win32") {
    command = process.env.ComSpec || "cmd.exe";
    args = ["/d", "/s", "/c", `start "" "${appUrl}"`];
  } else if (process.platform === "darwin") {
    command = "open";
    args = [appUrl];
  } else {
    command = "xdg-open";
    args = [appUrl];
  }

  const browser = spawn(command, args, { detached: true, stdio: "ignore" });
  browser.on("error", error => {
    console.error(`Could not open a browser: ${error.message}`);
    console.error(`Open ${appUrl} manually.`);
  });
  browser.unref();
}

async function startApp() {
  if (await isAppReady()) {
    console.log(`App is already running at ${appUrl}`);
    openBrowser();
    return;
  }

  const backend = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, "backend"),
    stdio: "inherit"
  });
  let exited = false;
  let exitCode;

  backend.on("exit", code => {
    exited = true;
    exitCode = code;
  });

  await new Promise((resolve, reject) => {
    backend.once("spawn", resolve);
    backend.once("error", reject);
  });

  const stopBackend = signal => {
    if (!backend.killed) backend.kill(signal);
  };
  process.once("SIGINT", () => stopBackend("SIGINT"));
  process.once("SIGTERM", () => stopBackend("SIGTERM"));

  const deadline = Date.now() + startupTimeoutMs;
  while (Date.now() < deadline) {
    if (await isAppReady()) {
      console.log(`App is ready at ${appUrl}`);
      openBrowser();
      return;
    }

    if (exited) {
      throw new Error(`Backend stopped before startup (exit code ${exitCode}).`);
    }

    await new Promise(resolve => setTimeout(resolve, 500));
  }

  stopBackend("SIGTERM");
  throw new Error(`App did not become ready within ${startupTimeoutMs / 1000} seconds.`);
}

startApp().catch(error => {
  console.error("Could not start SmartBite:", error.message);
  process.exitCode = 1;
});
