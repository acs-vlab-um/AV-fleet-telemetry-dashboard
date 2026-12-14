import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { resolve } from "node:path";

export const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    shell: false,
    ...options
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
};

export const runShell = (command, options = {}) => {
  const result = spawnSync(command, {
    stdio: "inherit",
    shell: true,
    ...options
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
};

export const requireEnv = (name, fallbackName) => {
  const value = process.env[name] ?? (fallbackName === undefined ? undefined : process.env[fallbackName]);
  if (value === undefined || value.trim() === "") {
    const suffix = fallbackName === undefined ? "" : ` oppure ${fallbackName}`;
    console.error(`Set ${name}${suffix} before running this command.`);
    process.exit(1);
  }
  return value;
};

export const rootPath = (path) => resolve(new URL("..", import.meta.url).pathname, path);

export const waitForHttp = async (url, options = {}) => {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const started = Date.now();
  let lastError;

  while (Date.now() - started < timeoutMs) {
    try {
      const statusCode = await new Promise((resolveRequest, rejectRequest) => {
        const parsedUrl = new URL(url);
        const client = parsedUrl.protocol === "https:" ? https : http;
        const request = client.request(
          parsedUrl,
          {
            method: "GET",
            ca: options.caPath === undefined ? undefined : readFileSync(options.caPath),
            timeout: 2_000
          },
          (response) => {
            response.resume();
            response.on("end", () => resolveRequest(response.statusCode ?? 0));
          }
        );
        request.on("timeout", () => {
          request.destroy(new Error(`HTTP timeout for ${url}`));
        });
        request.on("error", rejectRequest);
        request.end();
      });

      if (statusCode >= 200 && statusCode < 300) {
        return;
      }
      lastError = new Error(`${url} ha risposto ${statusCode}`);
    } catch (error) {
      lastError = error;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(`Service unavailable within ${timeoutMs} ms: ${url}`, { cause: lastError });
};

export const spawnManaged = (label, command, args, options = {}) => {
  const child = spawn(command, args, {
    stdio: "inherit",
    shell: false,
    ...options
  });

  child.on("exit", (code, signal) => {
    if (signal === null && code !== 0) {
      console.error(`[${label}] stopped with code ${code}`);
    }
  });

  return child;
};

export const stopOnSignal = (children) => {
  const stop = () => {
    for (const child of children) {
      if (!child.killed) {
        child.kill("SIGTERM");
      }
    }
  };

  process.once("SIGINT", () => {
    stop();
    process.exit(130);
  });
  process.once("SIGTERM", () => {
    stop();
    process.exit(143);
  });
};
