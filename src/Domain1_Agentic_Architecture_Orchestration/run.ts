/**
 * Entrypoint helpers shared by every example file.
 *
 * Each example is both an importable module and a runnable script. The guard
 * below is what keeps those two modes separate: importing a module must never
 * fire an API call as a side effect.
 */
import { pathToFileURL } from "node:url";

/** Runs `main` only when this module is the process entrypoint. */
export function runIfMain(moduleUrl: string, main: () => Promise<unknown>): void {
  if (!process.argv[1] || moduleUrl !== pathToFileURL(process.argv[1]).href) return;
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}

/**
 * Examples that call the Messages API need a key; the ones built on the Agent
 * SDK (`query()`) do not — those ride your existing Claude Code login.
 */
export function hasApiKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function skipWithoutApiKey(what: string): boolean {
  if (hasApiKey()) return false;
  console.log(`[skipped] ${what} needs ANTHROPIC_API_KEY — copy .env.example to .env and add one.`);
  return true;
}
