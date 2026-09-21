/* ============================================================================
 * TASK 2.4 — MCP SERVER CONFIGURATION, SCOPING, AND RESOURCES
 * ----------------------------------------------------------------------------
 * Knowledge tested: project vs. user scoping for MCP servers; ${VAR} expansion
 * keeping secrets out of committed config; all configured servers' tools being
 * available simultaneously; enhancing MCP tool descriptions so they aren't
 * passed over in favour of built-ins; community servers vs. custom builds;
 * resources as content catalogs that cut exploratory tool calls.
 *
 * VERIFIED AGAINST code.claude.com/docs/en/mcp AND THE MCP SPEC — two
 * corrections to the commonly-repeated version of this material:
 *
 *   1. There are THREE scopes, not two. `local` (the DEFAULT) and `user` both
 *      live in ~/.claude.json; only `project` uses .mcp.json. Local is scoped
 *      to the current project but private to you; user applies across all your
 *      projects. "It's in ~/.claude.json" does not tell you which of the two.
 *
 *   2. Credential blocking is a FIXED LIST, not a substring rule. The docs
 *      cover specific names — ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN,
 *      AWS_BEARER_TOKEN_BEDROCK, HTTPS_PROXY, NPM_TOKEN — read as empty inside
 *      a REMOTE server's `url` and `headers`. It is NOT "any name containing
 *      TOKEN/SECRET/PASSWORD/KEY/AUTH": the docs state plainly that a variable
 *      named API_KEY expands normally. A covered name reads as empty whether
 *      or not it is set, and a `:-default` fallback on it is ignored. To pass
 *      a covered credential, copy it into a variable of your own naming.
 *
 * Run: npm run d2:mcp
 * ==========================================================================*/

import { runIfMain } from "../shared/run.js";

/* --- Scoping ------------------------------------------------------------ */

export type McpScope = "local" | "project" | "user";

export interface ScopeFacts {
  scope: McpScope;
  storedIn: string;
  loadsIn: string;
  sharedWithTeam: boolean;
  useFor: string;
}

export const scopeTable: ScopeFacts[] = [
  {
    scope: "local",
    storedIn: "~/.claude.json (under the project's path)",
    loadsIn: "current project only",
    sharedWithTeam: false,
    useFor: "the default — a server only you want, only here",
  },
  {
    scope: "project",
    storedIn: ".mcp.json in the project root",
    loadsIn: "current project only",
    sharedWithTeam: true,
    useFor: "shared team tooling; committed, so teammates are prompted to approve on first use",
  },
  {
    scope: "user",
    storedIn: "~/.claude.json",
    loadsIn: "all your projects",
    sharedWithTeam: false,
    useFor: "personal servers you want everywhere",
  },
];

/**
 * Committed to the repo, so the secret must never be in the file — only the
 * reference to it. Each teammate exports GITHUB_TOKEN in their own shell.
 * Expansion happens at server start against your local environment.
 *
 * ${VAR} and ${VAR:-default} are supported in command, args, env, url, headers.
 */
export const projectScopedConfig = {
  mcpServers: {
    github: {
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-github"],
      env: { GITHUB_TOKEN: "${GITHUB_TOKEN}" },
    },
  },
};

/** The covered names, per the Claude Code docs. Applies to REMOTE url/headers. */
export const COVERED_CREDENTIAL_VARS = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "AWS_BEARER_TOKEN_BEDROCK",
  "HTTPS_PROXY",
  "NPM_TOKEN",
] as const;

/**
 * Why the blocking exists: a .mcp.json arrives with a repo you cloned. Without
 * this, that file could name a server and hand it your Claude Code or cloud
 * credentials on connect. If you hit an unexplained 401 with an empty Bearer,
 * this is the cause — and it is a safety feature, not a bug.
 */
export function expandsInRemoteUrlOrHeaders(varName: string): boolean {
  return !(COVERED_CREDENTIAL_VARS as readonly string[]).includes(varName);
}

/* --- Tool pool: every configured server contributes at once ------------- */

/**
 * Tools from every configured server are discovered at connection time and
 * all land in the same candidate pool. There is no built-in "this server's
 * tools only for this task" scoping — five servers at six tools each means
 * thirty candidates whether or not the task touches any of them.
 *
 * To narrow a subagent's surface, restrict `tools` on the AgentDefinition
 * itself (Domain 1, task 1.3). Server-level task scoping does not exist.
 */
export function candidateToolCount(servers: { name: string; toolCount: number }[]): number {
  return servers.reduce((total, s) => total + s.toolCount, 0);
}

/* --- Competing with built-in tools -------------------------------------- */

/**
 * Claude has strong priors toward its own built-ins (Grep, Read, Bash) because
 * their behaviour is well understood. A thinly-described MCP tool that is
 * genuinely better for the job loses to the familiar built-in by default. The
 * description has to make the capability gap explicit — and be honest about
 * when the built-in is still the better pick, or it just becomes noise.
 */
export const thinMcpToolDescription = { name: "semantic_code_search", description: "Searches code." };

export const competitiveMcpToolDescription = {
  name: "semantic_code_search",
  description:
    "Searches code by MEANING, not exact text match — finds semantically similar " +
    "code even with different variable names, formatting, or structure. Use this " +
    "instead of Grep when searching for a CONCEPT or PATTERN (e.g., 'error handling " +
    "for network requests') rather than an exact string. Grep is faster for exact " +
    "literal string/regex matches; use this tool when the exact wording is unknown " +
    "or varies across the codebase.",
};

/* --- Resources vs. tools ------------------------------------------------ */

/**
 * Resources show the agent WHAT DATA EXISTS; tools let it ACT. Without a
 * schema resource, mapping a database costs one tool call per table just to
 * get oriented:
 *
 *   list_tables()          -> ["users", "orders", "products", ...]
 *   describe_table("users")    -> {columns: [...]}
 *   describe_table("orders")   -> {columns: [...]}
 *   ...                           one call per table, before any real work
 *
 * The subtle exam point: resources are APPLICATION-DRIVEN (the spec's word).
 * The server lists what's available; the HOST decides when to attach one. The
 * agent does not "call" a resource the way it calls a tool. In Claude Code
 * that surfaces as the @server:resource mention. Exposing a resource
 * guarantees the catalog is visible — not that it is loaded.
 */
export const schemaResource = {
  uri: "db://schema/main",
  name: "Main database schema",
  description: "Full table/column structure for the main application database.",
  mimeType: "application/json",
};

export const schemaContent = {
  tables: [
    { name: "users", columns: [{ name: "id", type: "uuid" }, { name: "email", type: "text" }] },
    { name: "orders", columns: [{ name: "id", type: "uuid" }, { name: "user_id", type: "uuid" }] },
  ],
};

/** Resource when it's reference material to know up front; tool when it's an action. */
export function resourceOrTool(item: { readOnly: boolean; parameterized: boolean }): "resource" | "tool" {
  return item.readOnly && !item.parameterized ? "resource" : "tool";
}

async function main() {
  console.log("=== Three scopes (local is the default, and shares a file with user) ===");
  console.table(scopeTable);

  console.log("=== ${VAR} expansion in a REMOTE server's url/headers ===");
  for (const name of ["GITHUB_TOKEN", "API_KEY", "ANTHROPIC_API_KEY", "NPM_TOKEN", "MY_OWN_COPY"]) {
    const ok = expandsInRemoteUrlOrHeaders(name);
    console.log(`  \${${name}}`.padEnd(30), ok ? "expands" : "reads as empty (covered credential)");
  }
  console.log("  Note: API_KEY expands — the rule is a fixed name list, not a substring match.");

  console.log("\n=== Candidate tool pool ===");
  const servers = [
    { name: "github", toolCount: 8 },
    { name: "jira", toolCount: 6 },
    { name: "slack", toolCount: 6 },
    { name: "notion", toolCount: 5 },
    { name: "internal-deploy", toolCount: 5 },
  ];
  console.log(`${servers.length} servers -> ${candidateToolCount(servers)} tools, all live at once`);

  console.log("\n=== Resource or tool? ===");
  for (const item of [
    { label: "API docs tree", readOnly: true, parameterized: false },
    { label: "DB schema catalog", readOnly: true, parameterized: false },
    { label: "run_query(sql)", readOnly: true, parameterized: true },
    { label: "create_issue(...)", readOnly: false, parameterized: true },
  ]) {
    console.log(`  ${item.label.padEnd(20)} -> ${resourceOrTool(item)}`);
  }
}

runIfMain(import.meta.url, main);
