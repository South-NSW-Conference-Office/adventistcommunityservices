// `node --import ./lint/release-bot/register.mjs scripts/release-to-main.mjs` runs the real
// release script with git and gh played by fake-child-process.mjs. Nothing reaches GitHub.
import { registerHooks } from "node:module";

const fake = new URL("./fake-child-process.mjs", import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "node:child_process" && context.parentURL?.endsWith("/scripts/release-to-main.mjs")) {
      return { url: fake, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
