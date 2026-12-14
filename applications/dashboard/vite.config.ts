import tailwindcss from "@tailwindcss/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { defineConfig } from "vite";

const tlsEnabled = process.env.SMTF_DASHBOARD_TLS_ENABLED === "true";

const findProjectRoot = (): string => {
  let current = process.cwd();

  while (dirname(current) !== current) {
    const packageJson = resolve(current, "package.json");
    if (existsSync(packageJson)) {
      try {
        const parsed = JSON.parse(readFileSync(packageJson, "utf8")) as { name?: string };
        if (parsed.name === "fleet-monitoring-system") {
          return current;
        }
      } catch {
        return current;
      }
    }

    current = dirname(current);
  }

  return process.cwd();
};

const resolveLocalPath = (path: string): string =>
  isAbsolute(path) ? path : resolve(findProjectRoot(), path);

const readRequiredFile = (path: string | undefined, label: string): Buffer => {
  if (path === undefined || path.trim() === "") {
    throw new Error(`${label} is required when dashboard TLS is enabled`);
  }

  return readFileSync(resolveLocalPath(path));
};

const https = tlsEnabled
  ? {
      key: readRequiredFile(process.env.SMTF_DASHBOARD_TLS_KEY_PATH, "SMTF_DASHBOARD_TLS_KEY_PATH"),
      cert: readRequiredFile(process.env.SMTF_DASHBOARD_TLS_CERT_PATH, "SMTF_DASHBOARD_TLS_CERT_PATH"),
      ca:
        process.env.SMTF_DASHBOARD_TLS_CA_PATH === undefined || process.env.SMTF_DASHBOARD_TLS_CA_PATH === ""
          ? undefined
          : readFileSync(resolveLocalPath(process.env.SMTF_DASHBOARD_TLS_CA_PATH))
    }
  : undefined;

export default defineConfig({
  plugins: [tailwindcss(), sveltekit()],
  server: {
    https
  },
  preview: {
    https
  }
});
