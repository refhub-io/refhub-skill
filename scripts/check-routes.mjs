#!/usr/bin/env node
// The API drift check (refhub-io/refhub.io#445). Every route the skill's docs name must be on the
// API's route list (GET /api/v1/routes), not deprecated, at an API version the skill supports
// (SKILL.md frontmatter `api:`). Routes the docs don't name are ignored. The same check as the CLI's
// (refhub-cli scripts/route-drift.mjs), reading markdown instead of code.
//
//   node scripts/check-routes.mjs          check against the pinned copy, api-routes.json (CI)
//   node scripts/check-routes.mjs --live   check against the live API (the daily api-drift workflow)
//   node scripts/check-routes.mjs --pin    replace api-routes.json with the live list
//
// Exit codes: 0 fine, 1 drift (one problem per line on stdout), 2 the list couldn't be loaded.
// REFHUB_ROUTES_URL overrides the live address (for a local API).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LIVE_URL = process.env.REFHUB_ROUTES_URL ?? 'https://refhub-api.netlify.app/api/v1/routes';
const ROOT = new URL('../', import.meta.url);
/** The files whose routes are checked; SKILL.md's frontmatter declares the supported API versions. */
export const DOCS = ['skills/refhub-skill/SKILL.md', 'docs/api-mapping.md', 'docs/spec.md', 'AGENTS.md'];

/** A path as compared: no /api/v1 prefix, no query, every parameter written ":". */
export function normalizePath(path) {
  return path
    .replace(/^\/api\/v1(?=\/)/, '')
    .split('?')[0]
    .split('/')
    .map((part) => (part.startsWith(':') || part.startsWith('${') ? ':' : part))
    .join('/');
}

/**
 * Every route the markdown names in backticks: `METHOD /path` or `METHOD/METHOD /api/v1/path`. A path
 * segment written `a|b` stands for both. The query is dropped first, so `?format=json|bibtex` doesn't
 * count. Partial paths (`.../x`), bare paths without a method, and lines that document a route as
 * removed (`removed in API`) are skipped.
 */
export function extractDocRoutes(markdown) {
  return markdown.split('\n').filter((line) => !REMOVED.test(line)).flatMap(routesInLine);
}

/** Lines documenting removed routes, which extractDocRoutes skips. */
const REMOVED = /removed in API/i;

/**
 * Current routes named on a skipped "removed in API" line, which the check would never see. Docs keep
 * removed routes on lines of their own; a current route there goes unchecked, so it's flagged.
 */
export function routesOnRemovedLines(markdown, list) {
  const listed = new Set(list.routes.map((route) => `${route.method} ${normalizePath(route.path)}`));
  const found = markdown.split('\n').filter((line) => REMOVED.test(line)).flatMap(routesInLine)
    .map(({ method, path }) => `${method} ${path}`).filter((key) => listed.has(key));
  return [...new Set(found)];
}

/** The routes one line names in backticks. */
function routesInLine(line) {
  const routes = [];
  for (const [, methods, raw] of line.matchAll(/`((?:GET|POST|PATCH|PUT|DELETE)(?:\/(?:GET|POST|PATCH|PUT|DELETE))*)\s+(\/[^`\s]*)`/g)) {
    let paths = [raw.split('?')[0]];
    while (paths.some((p) => p.includes('|'))) {
      paths = paths.flatMap((p) => {
        const segments = p.split('/');
        const i = segments.findIndex((s) => s.includes('|'));
        return i < 0 ? [p] : segments[i].split('|').map((alt) => [...segments.slice(0, i), alt, ...segments.slice(i + 1)].join('/'));
      });
    }
    for (const method of methods.split('/')) for (const path of paths) routes.push({ method, path: normalizePath(path) });
  }
  return routes;
}

/** The docs' text and the supported API range from SKILL.md's frontmatter. */
export function loadDocs() {
  const read = (file) => readFileSync(new URL(file, ROOT), 'utf8');
  const skill = read(DOCS[0]);
  const range = skill.match(/^---\n[\s\S]*?^api:\s*["']?([^"'\n]+)["']?\s*$[\s\S]*?^---/m)?.[1];
  if (!range) throw new Error(`${DOCS[0]} has no api: range in its frontmatter`);
  return { range, text: DOCS.map(read).join('\n') };
}

/** Whether a version satisfies a ">=x.y.z <N" range (the only form the CLI declares). */
export function satisfies(version, range) {
  const parse = (v) => v.split('.').map(Number);
  const [major, minor, patch] = parse(version);
  const floor = range.match(/>=\s*(\d+\.\d+\.\d+)/)?.[1];
  const ceiling = range.match(/<\s*(\d+)(?!\.)/)?.[1];
  if (floor) {
    const [fM, fm, fp] = parse(floor);
    if (major < fM || (major === fM && (minor < fm || (minor === fm && patch < fp)))) return false;
  }
  if (ceiling && major >= Number(ceiling)) return false;
  return true;
}

/** What's wrong with the routes this client uses, against a route list. Empty when nothing is. */
export function checkRoutes(used, list, range) {
  const problems = [];
  if (!satisfies(list.api_version ?? '0.0.0', range)) problems.push(`api_version ${list.api_version} is outside ${range}`);
  const byKey = new Map(list.routes.map((route) => [`${route.method} ${normalizePath(route.path)}`, route]));
  const seen = new Set();
  for (const { method, path } of used) {
    const key = `${method} ${path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const route = byKey.get(key);
    if (!route) problems.push(`missing: ${key}`);
    else if (route.deprecated) {
      const { since, removal, replacement } = route.deprecated;
      problems.push(`deprecated: ${key} (since ${since}, removal ${removal}${replacement ? `, use ${replacement}` : ''})`);
    }
  }
  return problems;
}

async function fetchLive() {
  const res = await fetch(LIVE_URL, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${LIVE_URL} answered ${res.status}`);
  const list = await res.json();
  if (!list || !Array.isArray(list.routes) || typeof list.api_version !== 'string') throw new Error(`${LIVE_URL} did not answer a route list`);
  return list;
}

async function main(args) {
  let list;
  try {
    list = args.includes('--live') || args.includes('--pin') ? await fetchLive() : JSON.parse(readFileSync(new URL('api-routes.json', ROOT), 'utf8'));
  } catch (error) {
    console.error(`couldn't load the route list: ${error instanceof Error ? error.message : error}`);
    return 2;
  }
  if (args.includes('--pin')) {
    writeFileSync(new URL('api-routes.json', ROOT), `${JSON.stringify(list, null, 2)}\n`);
    console.log(`pinned ${list.routes.length} routes from API ${list.api_version}`);
    return 0;
  }
  const { range, text } = loadDocs();
  const problems = [
    ...checkRoutes(extractDocRoutes(text), list, range),
    ...routesOnRemovedLines(text, list).map((key) => `unchecked: ${key} is named on a "removed in API" line; give it a line of its own`),
  ];
  for (const problem of problems) console.log(problem);
  if (problems.length === 0) console.error(`ok: every route the skill names is on API ${list.api_version}'s list`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
