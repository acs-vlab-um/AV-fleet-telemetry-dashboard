import { run } from "./run-utils.mjs";

run("npm", ["run", "typecheck"]);
run("npm", ["run", "lint"]);
run("npm", ["run", "build"]);
run("npm", ["run", "test:integration"]);

console.log("Verifica completa superata.");
