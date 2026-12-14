import { run } from "./run-utils.mjs";

run("npm", ["install"]);
run("npm", ["run", "services:start"]);
run("npm", ["run", "db:migrate"]);
run("npm", ["run", "db:seed"]);

console.log("Setup development completato.");
