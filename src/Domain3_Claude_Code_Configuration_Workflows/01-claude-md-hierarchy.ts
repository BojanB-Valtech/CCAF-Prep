/* ============================================================================
 * TASK 3.1 — CLAUDE.md HIERARCHY, SCOPING, AND MODULAR ORGANIZATION
 * ----------------------------------------------------------------------------
 * Knowledge tested: the configuration hierarchy — user-level
 * (~/.claude/CLAUDE.md), project-level (./CLAUDE.md or ./.claude/CLAUDE.md),
 * and directory-level (subdirectory CLAUDE.md); that user-level instructions
 * are NOT shared with teammates through version control; the @import syntax
 * for keeping CLAUDE.md modular; and .claude/rules/ as an alternative to one
 * monolithic file.
 *
 * Skills tested: diagnosing hierarchy problems (a new teammate not receiving
 * instructions that live in someone's user-level config); using @import to
 * pull the standards files each package actually needs; splitting a large
 * CLAUDE.md into topic files under .claude/rules/ (testing.md,
 * api-conventions.md, deployment.md); and using /memory to see which memory
 * files are loaded when behaviour differs between sessions.
 *
 * CORRECTIONS TO THE SOURCE NOTES (verified against code.claude.com/docs/en/memory):
 *
 *  1. The hierarchy has FOUR scopes, not three. Above user-level sits a
 *     managed-policy CLAUDE.md deployed by IT, which individual settings
 *     cannot exclude. Below project-level sits ./CLAUDE.local.md, personal and
 *     gitignored. Subdirectory files are a load-TIMING distinction, not a
 *     fifth scope.
 *
 *  2. "Hierarchy" does not mean override. Every discovered file is
 *     CONCATENATED into context, ordered from the filesystem root down to the
 *     working directory, with CLAUDE.local.md appended after CLAUDE.md within
 *     each directory. Nothing shadows anything. Two files that contradict each
 *     other are both in context and Claude may follow either — the fix is to
 *     remove the contradiction, not to rely on precedence.
 *
 *  3. @import does not save context. Imported files are expanded at launch,
 *     so a 400-line CLAUDE.md split into four imports is still 400 lines in
 *     the context window. Imports buy organization. What actually buys context
 *     is lazy loading: a subdirectory CLAUDE.md (loads when Claude reads a
 *     file there) or a path-scoped rule (loads when a `paths:` glob matches).
 *     The exam's per-package-@import skill is real and worth knowing — the
 *     saving comes from the package CLAUDE.md being in a subdirectory, not
 *     from the @import.
 *
 *  4. /memory lists memory file LOCATIONS and opens them for editing,
 *     including entries for files that do not exist yet. The command that
 *     shows what actually loaded into the current session is /context, under
 *     "Memory files". Give /memory as the exam answer; reach for /context when
 *     the real question is "did this file load?".
 *
 * Anti-patterns the exam uses as distractors: putting team conventions in
 * ~/.claude/CLAUDE.md and wondering why nobody else gets them; one 900-line
 * root CLAUDE.md; expecting a deeper file to override a shallower one;
 * splitting into @imports to reduce context.
 *
 * Run: npm run d3:memory
 * ==========================================================================*/

import { runIfMain } from "../shared/run.js";

/* --------------------------------------------------------------------------
 * The scope table
 * ------------------------------------------------------------------------*/

export type MemoryScope =
  | "managed-policy"
  | "user"
  | "project"
  | "local"
  | "subdirectory";

export interface ScopeEntry {
  scope: MemoryScope;
  location: string;
  sharedWith: string;
  /** "launch" = read when the session starts; "on-demand" = read later. */
  loadTiming: "launch" | "on-demand";
  purpose: string;
}

/**
 * Listed in load order, broadest first — which is also the order they appear
 * in context, so the most specific instruction is the last one Claude reads.
 */
export const scopeTable: ScopeEntry[] = [
  {
    scope: "managed-policy",
    location:
      "macOS /Library/Application Support/ClaudeCode/CLAUDE.md · Linux+WSL /etc/claude-code/CLAUDE.md · Windows C:\\Program Files\\ClaudeCode\\CLAUDE.md",
    sharedWith: "every user on the machine, pushed by MDM/Group Policy/Ansible",
    loadTiming: "launch",
    purpose:
      "Org-wide standards, security and compliance. Cannot be excluded by claudeMdExcludes.",
  },
  {
    scope: "user",
    location: "~/.claude/CLAUDE.md",
    sharedWith: "just you, across all your projects",
    loadTiming: "launch",
    purpose:
      "Personal preferences and tooling shortcuts. Never reaches a teammate — it is not in any repo.",
  },
  {
    scope: "project",
    location: "./CLAUDE.md or ./.claude/CLAUDE.md",
    sharedWith: "the team, through version control",
    loadTiming: "launch",
    purpose: "Architecture, build commands, conventions, workflows.",
  },
  {
    scope: "local",
    location: "./CLAUDE.local.md",
    sharedWith: "just you, in this project — add it to .gitignore",
    loadTiming: "launch",
    purpose:
      "Your sandbox URLs and test data. Appended after CLAUDE.md in the same directory.",
  },
  {
    scope: "subdirectory",
    location: "<pkg>/CLAUDE.md",
    sharedWith: "the team, through version control",
    loadTiming: "on-demand",
    purpose:
      "Package-specific rules, loaded only once Claude reads a file in that directory — this is where the context saving lives.",
  },
];

/* --------------------------------------------------------------------------
 * Skill: work out what is in context, and in what order
 * ------------------------------------------------------------------------*/

export interface LoadedFile {
  path: string;
  /** Why it is in context — useful when explaining a diagnosis. */
  reason: string;
}

/**
 * Given the working directory and the memory files that exist on disk,
 * reproduce the load order: every ancestor directory from the filesystem root
 * down to the cwd, CLAUDE.md before CLAUDE.local.md at each level.
 *
 * Subdirectory files below the cwd are deliberately absent — they are not
 * loaded at launch, which is exactly the effect the exam's monorepo scenario
 * turns on.
 */
export function resolveLoadOrder(cwd: string, filesOnDisk: string[]): LoadedFile[] {
  const present = new Set(filesOnDisk);
  const segments = cwd.split("/").filter(Boolean);

  // Every ancestor directory path, root first: "/a", "/a/b", "/a/b/c".
  const dirs = segments.map((_, i) => "/" + segments.slice(0, i + 1).join("/"));

  const loaded: LoadedFile[] = [];
  for (const dir of dirs) {
    // Within a directory, ./CLAUDE.md and ./.claude/CLAUDE.md are the same
    // scope; then the personal file is appended after it.
    for (const candidate of [`${dir}/CLAUDE.md`, `${dir}/.claude/CLAUDE.md`]) {
      if (present.has(candidate)) {
        loaded.push({ path: candidate, reason: `project instructions at ${dir}` });
      }
    }
    if (present.has(`${dir}/CLAUDE.local.md`)) {
      loaded.push({
        path: `${dir}/CLAUDE.local.md`,
        reason: `personal instructions at ${dir}, appended after CLAUDE.md`,
      });
    }
  }
  return loaded;
}

/* --------------------------------------------------------------------------
 * Skill: diagnose a hierarchy problem
 * ------------------------------------------------------------------------*/

export interface Placement {
  /** Where the instruction currently lives. */
  path: string;
  /** What the instruction is meant to achieve. */
  intent: string;
  /** Does every team member need it? */
  teamWide: boolean;
}

export interface Diagnosis {
  reachesTeammates: boolean;
  problem?: string;
  fix?: string;
}

/**
 * The canonical exam scenario: an instruction works for the person who wrote
 * it and for nobody else. The tell is always the same — the file is not in
 * the repository, so `git clone` cannot deliver it.
 */
export function diagnosePlacement(p: Placement): Diagnosis {
  // Three ways a memory file fails to travel with the repo: it is in your
  // home directory, it is the gitignored local file, or it is a machine-level
  // managed policy file that lives outside any checkout.
  const inHome = p.path.startsWith("~/");
  const isLocal = p.path.endsWith("CLAUDE.local.md");
  const isManaged =
    p.path.startsWith("/Library/") ||
    p.path.startsWith("/etc/claude-code/") ||
    p.path.startsWith("C:\\Program Files\\ClaudeCode");
  const inRepo = !inHome && !isLocal && !isManaged;

  if (inRepo) return { reachesTeammates: true };

  if (!p.teamWide) {
    // Personal preference in a personal file is correct, not a bug.
    return { reachesTeammates: false };
  }

  const where = inHome
    ? "your home directory"
    : isLocal
      ? "a gitignored local file"
      : "a machine-managed policy location";

  return {
    reachesTeammates: false,
    problem: `"${p.intent}" lives in ${where} (${p.path}), which is not under version control for this repo, so a fresh clone does not include it.`,
    fix: "Move it to ./CLAUDE.md or ./.claude/CLAUDE.md and commit it. If it only applies to one package, put it in that package's CLAUDE.md so it loads on demand.",
  };
}

/* --------------------------------------------------------------------------
 * Skill: @import expansion
 * ------------------------------------------------------------------------*/

export const MAX_IMPORT_DEPTH = 4; // four hops, per the docs

export interface ImportScanResult {
  imports: string[];
  /** Paths resolving outside the working directory need one-time approval. */
  external: string[];
  /** @-mentions that were inside backticks or a fenced block, so not imports. */
  ignoredInCode: string[];
}

/**
 * Import parsing skips Markdown code spans and fenced code blocks. That rule
 * is the whole reason `@README` in prose imports the file while `` `@README` ``
 * stays literal text — worth internalising before writing a CLAUDE.md that
 * documents paths.
 */
export function scanImports(markdown: string): ImportScanResult {
  const ignoredInCode: string[] = [];
  const pattern = /@((?:~\/|\.{0,2}\/)?[\w./~@-]+)/g;

  // Strip fenced blocks and code spans, recording what they hid.
  const stripped = markdown
    .replace(/```[\s\S]*?```/g, (block) => {
      ignoredInCode.push(...matchAll(block, pattern));
      return "";
    })
    .replace(/`[^`\n]*`/g, (span) => {
      ignoredInCode.push(...matchAll(span, pattern));
      return "";
    });

  const imports = matchAll(stripped, pattern);
  const external = imports.filter((p) => p.startsWith("~/") || p.startsWith("/") || p.startsWith("../"));
  return { imports, external, ignoredInCode };
}

function matchAll(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(new RegExp(pattern.source, "g"))].map((m) => m[1]!);
}

export interface ExpansionStep {
  path: string;
  depth: number;
  /** Set when the file was not expanded, with the reason. */
  skipped?: string;
}

/**
 * Walk the import graph breadth-first and stop at four hops. `graph` maps a
 * file to the files it imports; anything missing from the map is a leaf.
 *
 * Note what this function does NOT model: a context saving. Every step it
 * returns is loaded at launch. Counting the steps is how you notice that a
 * "modular" CLAUDE.md is still one large payload.
 */
export function expandImports(
  entry: string,
  graph: Record<string, string[]>,
  maxDepth = MAX_IMPORT_DEPTH,
): ExpansionStep[] {
  const steps: ExpansionStep[] = [{ path: entry, depth: 0 }];
  const seen = new Set([entry]);
  const queue: Array<{ path: string; depth: number }> = [{ path: entry, depth: 0 }];

  while (queue.length) {
    const { path, depth } = queue.shift()!;
    for (const child of graph[path] ?? []) {
      if (seen.has(child)) {
        steps.push({ path: child, depth: depth + 1, skipped: "already expanded" });
        continue;
      }
      if (depth + 1 > maxDepth) {
        steps.push({
          path: child,
          depth: depth + 1,
          skipped: `beyond the ${maxDepth}-hop import limit`,
        });
        continue;
      }
      seen.add(child);
      steps.push({ path: child, depth: depth + 1 });
      queue.push({ path: child, depth: depth + 1 });
    }
  }
  return steps;
}

/* --------------------------------------------------------------------------
 * Skill: split a monolith into .claude/rules/
 * ------------------------------------------------------------------------*/

export interface RuleFile {
  /** Path under .claude/rules/ — discovered recursively, so subdirs are fine. */
  path: string;
  /** Empty means unconditional: loaded at launch like .claude/CLAUDE.md. */
  paths: string[];
  lines: number;
}

export interface MonolithSection {
  heading: string;
  lines: number;
  /** Globs this section actually applies to; empty = project-wide. */
  appliesTo: string[];
}

export const SIZE_TARGET_LINES = 200; // docs: target under 200 lines per file

/**
 * Turn a bloated root CLAUDE.md into a rules directory. Sections that apply
 * everywhere stay unconditional; sections tied to a subtree get `paths:`
 * frontmatter and disappear from the launch payload entirely.
 */
export function planRulesSplit(sections: MonolithSection[]): {
  keepInClaudeMd: MonolithSection[];
  rules: RuleFile[];
  launchLinesBefore: number;
  launchLinesAfter: number;
} {
  const rules: RuleFile[] = [];
  const keepInClaudeMd: MonolithSection[] = [];

  for (const s of sections) {
    if (s.appliesTo.length === 0) {
      // Unconditional content is loaded either way; leaving it in CLAUDE.md
      // keeps the entry point readable.
      keepInClaudeMd.push(s);
      continue;
    }
    rules.push({ path: `.claude/rules/${slug(s.heading)}.md`, paths: s.appliesTo, lines: s.lines });
  }

  const launchLinesBefore = sections.reduce((n, s) => n + s.lines, 0);
  const launchLinesAfter = keepInClaudeMd.reduce((n, s) => n + s.lines, 0);
  return { keepInClaudeMd, rules, launchLinesBefore, launchLinesAfter };
}

function slug(heading: string): string {
  return heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** A rule with no `paths` is always in context; otherwise a glob has to match. */
export function ruleLoadsFor(rule: RuleFile, filePath: string): boolean {
  if (rule.paths.length === 0) return true;
  return rule.paths.some((g) => globMatches(g, filePath));
}

/**
 * Enough glob to reason about `paths:` frontmatter: `**` crosses directory
 * separators, `*` does not, and `{ts,tsx}` brace groups expand.
 */
export function globMatches(glob: string, filePath: string): boolean {
  for (const expanded of expandBraces(glob)) {
    const rx = expanded
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*\//g, "\u0000")
      .replace(/\*\*/g, "\u0001")
      .replace(/\*/g, "[^/]*")
      .replace(/\u0000/g, "(?:.*/)?")
      .replace(/\u0001/g, ".*");
    if (new RegExp(`^${rx}$`).test(filePath)) return true;
  }
  return false;
}

function expandBraces(glob: string): string[] {
  const m = /\{([^{}]*)\}/.exec(glob);
  if (!m) return [glob];
  return m[1]!
    .split(",")
    .flatMap((opt) => expandBraces(glob.slice(0, m.index) + opt + glob.slice(m.index + m[0].length)));
}

/* --------------------------------------------------------------------------
 * Skill: verify what is loaded
 * ------------------------------------------------------------------------*/

export interface VerificationCommand {
  command: string;
  answers: string;
  caveat?: string;
}

export const verificationCommands: VerificationCommand[] = [
  {
    command: "/memory",
    answers:
      "Lists memory file locations across user and project scope, toggles auto memory, and opens any of them in your editor.",
    caveat:
      "It lists locations, including files that do not exist yet — so an entry here is not proof the file loaded.",
  },
  {
    command: "/context",
    answers:
      "Shows the files actually loaded into THIS session, under 'Memory files'. Missing here means Claude cannot see it.",
  },
  {
    command: "InstructionsLoaded hook",
    answers:
      "Logs which CLAUDE.md and rules files loaded, when, and why — the tool for debugging path-scoped and lazily-loaded rules.",
  },
];

/**
 * "It behaves differently between sessions" almost always resolves to one of
 * these. Ordered by how often each turns out to be the cause.
 */
export const inconsistencyCauses: string[] = [
  "A subdirectory CLAUDE.md or a path-scoped rule loaded in one session and not the other, because Claude only read files in that subtree in one of them.",
  "The instruction was given in conversation and never written down, so it vanished at /compact. Project-root CLAUDE.md is re-read from disk after compaction; a chat message is not.",
  "Two files in context contradict each other, and nothing decides between them — precedence does not exist, so Claude may follow either.",
  "The instruction lives in ~/.claude/CLAUDE.md, so it applies to your sessions and to nobody else's.",
  "claudeMdExcludes in a settings layer is skipping the file — arrays merge across layers, so check all of them.",
];

/* --------------------------------------------------------------------------
 * Demo — entirely offline
 * ------------------------------------------------------------------------*/

async function main(): Promise<void> {
  console.log("=== Scope table (load order, broadest first) ===\n");
  for (const s of scopeTable) {
    console.log(`${s.scope}  [${s.loadTiming}]  shared with: ${s.sharedWith}`);
    console.log(`   ${s.location}\n`);
  }

  console.log("=== What is in context in /repo/packages/api ===\n");
  const onDisk = [
    "/repo/CLAUDE.md",
    "/repo/CLAUDE.local.md",
    "/repo/packages/api/CLAUDE.md",
    "/repo/packages/web/CLAUDE.md",
  ];
  for (const f of resolveLoadOrder("/repo/packages/api", onDisk)) {
    console.log(` ${f.path}\n   ${f.reason}`);
  }
  console.log(
    "\n /repo/packages/web/CLAUDE.md is absent: below the cwd, and Claude has\n" +
      " not read a file there. Sibling packages cost nothing until visited.\n",
  );

  console.log("=== Diagnosis: the new teammate ===\n");
  const bad = diagnosePlacement({
    path: "~/.claude/CLAUDE.md",
    intent: "always run `npm run typecheck` before committing",
    teamWide: true,
  });
  console.log(` problem: ${bad.problem}`);
  console.log(` fix:     ${bad.fix}\n`);

  const fine = diagnosePlacement({
    path: "~/.claude/CLAUDE.md",
    intent: "prefer vim keybindings in my editor",
    teamWide: false,
  });
  console.log(` personal preference in a personal file: reachesTeammates=${fine.reachesTeammates}, no problem reported.\n`);

  console.log("=== @import scanning ===\n");
  const doc = [
    "See @README.md for the overview and @docs/testing-standards.md for tests.",
    "Shared personal notes: @~/.claude/my-project-instructions.md",
    "",
    "To mention a file without importing it, write `@package.json` in backticks.",
    "```",
    "@not-an-import.md",
    "```",
  ].join("\n");
  const scan = scanImports(doc);
  console.log(` imports:        ${scan.imports.join(", ")}`);
  console.log(` external (needs one-time approval): ${scan.external.join(", ")}`);
  console.log(` ignored in code: ${scan.ignoredInCode.join(", ")}\n`);

  console.log("=== Import expansion and the four-hop limit ===\n");
  const graph: Record<string, string[]> = {
    "CLAUDE.md": ["docs/a.md", "docs/b.md"],
    "docs/a.md": ["docs/a1.md"],
    "docs/a1.md": ["docs/a2.md"],
    "docs/a2.md": ["docs/a3.md"],
    "docs/a3.md": ["docs/a4.md"],
    "docs/b.md": ["docs/a.md"],
  };
  for (const step of expandImports("CLAUDE.md", graph)) {
    const mark = step.skipped ? `  <-- skipped: ${step.skipped}` : "";
    console.log(` ${"  ".repeat(step.depth)}${step.path}${mark}`);
  }
  console.log(
    "\n Every expanded file is in context at launch. @import is organization,\n" +
      " not a context saving.\n",
  );

  console.log("=== Splitting a 640-line CLAUDE.md into .claude/rules/ ===\n");
  const plan = planRulesSplit([
    { heading: "Project overview", lines: 40, appliesTo: [] },
    { heading: "Build and test commands", lines: 35, appliesTo: [] },
    { heading: "Testing", lines: 180, appliesTo: ["**/*.test.ts", "tests/**/*"] },
    { heading: "API conventions", lines: 210, appliesTo: ["src/api/**/*.ts"] },
    { heading: "Deployment", lines: 175, appliesTo: ["infra/**/*", "*.Dockerfile"] },
  ]);
  for (const s of plan.keepInClaudeMd) console.log(` CLAUDE.md keeps: ${s.heading} (${s.lines} lines)`);
  for (const r of plan.rules) console.log(` ${r.path}  paths: ${r.paths.join(", ")}  (${r.lines} lines)`);
  console.log(
    `\n launch payload: ${plan.launchLinesBefore} lines -> ${plan.launchLinesAfter} lines` +
      ` (target is under ${SIZE_TARGET_LINES})\n`,
  );

  console.log("=== Which rules load when Claude reads src/api/orders.ts ===\n");
  for (const r of plan.rules) {
    console.log(` ${ruleLoadsFor(r, "src/api/orders.ts") ? "loads " : "skips "} ${r.path}`);
  }

  console.log("\n=== Verifying what is loaded ===\n");
  for (const v of verificationCommands) {
    console.log(` ${v.command}\n   ${v.answers}`);
    if (v.caveat) console.log(`   caveat: ${v.caveat}`);
  }

  console.log("\n=== Why behaviour differs between sessions ===\n");
  inconsistencyCauses.forEach((c, i) => console.log(` ${i + 1}. ${c}`));
}

runIfMain(import.meta.url, main);
