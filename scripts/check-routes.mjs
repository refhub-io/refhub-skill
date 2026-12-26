#!/usr/bin/env node
// The API drift check (refhub-io/refhub.io#445; fields since refhub-io/.netlify#101). Every route the
// skill's docs name must be in the API's OpenAPI description (GET /api/v1/openapi.json), not
// deprecated, at an API version the skill supports (SKILL.md frontmatter `api:`); and every query
// param (`?q=&author=`) and body field (`{ name, color? }`) the docs give a route must be one that
// route takes. Routes the docs don't name are ignored. The same check as the CLI's
// (refhub-cli scripts/route-drift.mjs), reading markdown instead of code.
//
//   node scripts/check-routes.mjs          check against the pinned copy, api-openapi.json (CI)
//   node scripts/check-routes.mjs --live   check against the live API (the daily api-drift workflow)
//   node scripts/check-routes.mjs --pin    replace api-openapi.json with the live description
//
// Exit codes: 0 fine, 1 drift (one problem per line on stdout), 2 the description couldn't be loaded.
// REFHUB_OPENAPI_URL overrides the live address (for a local API).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LIVE_URL = process.env.REFHUB_OPENAPI_URL ?? 'https://refhub-api.netlify.app/api/v1/openapi.json';
const ROOT = new URL('../', import.meta.url);
/** The files whose routes are checked; SKILL.md's frontmatter declares the supported API versions. */
export const DOCS = ['skills/refhub-skill/SKILL.md', 'docs/api-mapping.md', 'docs/spec.md', 'AGENTS.md'];
const METHODS = 'GET|POST|PATCH|PUT|DELETE';
const WITH_BODY = new Set(['POST', 'PUT', 'PATCH']);

/** A path as compared: no /api/v1 prefix, no query, every parameter (:id, {id}, ${id}) written ":". */
export function normalizePath(path) {
  return path
    .replace(/^\/api\/v1(?=\/)/, '')
    .split('?')[0]
    .split('/')
    .map((part) => (part.startsWith(':') || part.startsWith('${') || /^\{.+\}$/.test(part) ? ':' : part))
    .join('/');
}

/** Lines documenting removed routes, which extractDocRoutes skips. */
const REMOVED = /removed in API/i;

/** A path's alternatives: a segment written `a|b` stands for both (the query is dropped first). */
function expandPath(raw) {
  let paths = [raw.split('?')[0]];
  while (paths.some((p) => p.includes('|'))) {
    paths = paths.flatMap((p) => {
      const segments = p.split('/');
      const i = segments.findIndex((s) => s.includes('|'));
      return i < 0 ? [p] : segments[i].split('|').map((alt) => [...segments.slice(0, i), alt, ...segments.slice(i + 1)].join('/'));
    });
  }
  return paths;
}

/** The query param names in `?q=&author=`. */
const queryNames = (raw) => [...(raw.split('?')[1] ?? '').matchAll(/(?:^|&)([a-z_]+)=/g)].map((m) => m[1]);

/** The top-level field names of a `{ a, b?, c: [{ d }] }` list: a, b, c (quoted text skipped). */
function topLevelFields(inner) {
  const fields = [];
  let depth = 0; let token = ''; let quote = null; let afterColon = false;
  const flush = () => { if (depth === 0 && !afterColon && /^[a-z_][a-z0-9_]*$/.test(token)) fields.push(token); token = ''; };
  for (const ch of inner) {
    if (quote) { if (ch === quote) quote = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if ('[{(<'.includes(ch)) { flush(); depth += 1; continue; }
    if (']})>'.includes(ch)) { depth -= 1; token = ''; continue; }
    if (depth > 0) continue;
    if (/[A-Za-z0-9_]/.test(ch)) { token += ch; continue; }
    if (ch === ':') { flush(); afterColon = true; continue; }
    if (ch === ',') { flush(); afterColon = false; continue; }
    flush();
  }
  flush();
  return [...new Set(fields)];
}

/** The `{ … }` that follows a route on its line, if it's a request body: not after an arrow or "returns". */
function bodyAfter(rest) {
  const open = rest.indexOf('{');
  if (open < 0) return [];
  if (/→|->|\bresponse\b|\breturns?\b|\banswers?\b|\b[1-5]\d\d\b/i.test(rest.slice(0, open))) return [];
  let depth = 0;
  for (let i = open; i < rest.length; i += 1) {
    if (rest[i] === '{') depth += 1;
    if (rest[i] === '}' && (depth -= 1) === 0) return topLevelFields(rest.slice(open + 1, i));
  }
  return [];
}

/** The routes one line names: in backticks, or (in a code block) at the start of the line. */
function routesInLine(line, inCode) {
  const found = [];
  for (const match of line.matchAll(new RegExp(`\`((?:${METHODS})(?:/(?:${METHODS}))*)\\s+(/[^\`\\s]*)\``, 'g'))) {
    found.push({ methods: match[1], raw: match[2], end: match.index + match[0].length });
  }
  if (inCode) {
    const match = line.match(new RegExp(`^((?:${METHODS})(?:/(?:${METHODS}))*)\\s+(/\\S+)`));
    if (match) found.push({ methods: match[1], raw: match[2], end: match[0].length });
  }
  return found.flatMap(({ methods, raw, end }, i) => {
    // The body is the braces after this route and before the next one on the line.
    const rest = line.slice(end, found[i + 1] ? line.indexOf(found[i + 1].raw, end) : undefined);
    return methods.split('/').flatMap((method) => expandPath(raw).map((path) => ({
      method,
      path: normalizePath(path),
      query: queryNames(raw),
      fields: WITH_BODY.has(method) ? bodyAfter(rest) : [],
    })));
  });
}

/** Every route the markdown names, with the query params and body fields it gives each. */
export function extractDocRoutes(markdown) {
  const routes = [];
  let inCode = false;
  for (const line of markdown.split('\n')) {
    if (line.trimStart().startsWith('```')) { inCode = !inCode; continue; }
    if (REMOVED.test(line)) continue;
    routes.push(...routesInLine(line, inCode));
  }
  return routes;
}

/** The description's operations by "METHOD /path" (parameters written ":"), with their $refs resolved where needed. */
function operationsOf(doc) {
  const resolve = (node) => (node && typeof node.$ref === 'string' && node.$ref.startsWith('#/')
    ? node.$ref.slice(2).split('/').reduce((at, key) => at?.[key], doc) ?? {}
    : node);
  const operations = new Map();
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const [method, operation] of Object.entries(item)) {
      const parameters = (operation.parameters ?? []).map(resolve);
      const schema = resolve(operation.requestBody?.content?.['application/json']?.schema);
      const properties = new Set(Object.keys(schema?.properties ?? {}));
      for (const branch of [...(schema?.anyOf ?? []), ...(schema?.oneOf ?? []), ...(schema?.allOf ?? [])]) for (const key of Object.keys(resolve(branch)?.properties ?? {})) properties.add(key);
      operations.set(`${method.toUpperCase()} ${normalizePath(path)}`, {
        operation,
        query: new Set(parameters.filter((p) => p.in === 'query').map((p) => p.name)),
        body: schema ? properties : null,
      });
    }
  }
  return operations;
}

/**
 * Current routes named on a skipped "removed in API" line, which the check would never see. Docs keep
 * removed routes on lines of their own; a current route there goes unchecked, so it's flagged.
 */
export function routesOnRemovedLines(markdown, doc) {
  const operations = operationsOf(doc);
  const found = markdown.split('\n').filter((line) => REMOVED.test(line)).flatMap((line) => routesInLine(line, false))
    .map(({ method, path }) => `${method} ${path}`).filter((key) => operations.has(key));
  return [...new Set(found)];
}

/** The docs' text and the supported API range from SKILL.md's frontmatter. */
export function loadDocs() {
  const read = (file) => readFileSync(new URL(file, ROOT), 'utf8');
  const skill = read(DOCS[0]);
  const range = skill.match(/^---\n[\s\S]*?^api:\s*["']?([^"'\n]+)["']?\s*$[\s\S]*?^---/m)?.[1];
  if (!range) throw new Error(`${DOCS[0]} has no api: range in its frontmatter`);
  return { range, text: DOCS.map(read).join('\n') };
}

/** Whether a version satisfies a ">=x.y.z <N" range. */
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

/** What's wrong with the routes the docs name, against an OpenAPI description. Empty when nothing is. */
export function checkRoutes(used, doc, range) {
  const problems = [];
  const version = doc?.info?.version ?? '0.0.0';
  if (!satisfies(version, range)) problems.push(`api version ${version} is outside ${range}`);
  const operations = operationsOf(doc);
  const seen = new Set();
  for (const { method, path, query = [], fields = [] } of used) {
    const key = `${method} ${path}`;
    const found = operations.get(key);
    if (!seen.has(key)) {
      seen.add(key);
      if (!found) { problems.push(`missing: ${key}`); continue; }
      if (found.operation.deprecated) {
        const { since, removal, replacement } = found.operation['x-refhub-deprecation'] ?? {};
        problems.push(`deprecated: ${key} (since ${since}, removal ${removal}${replacement ? `, use ${replacement}` : ''})`);
      }
    }
    if (!found) continue;
    for (const name of query) if (!found.query.has(name)) problems.push(`${key}: query param ${name} is not one this route takes`);
    for (const name of fields) if (!found.body?.has(name)) problems.push(`${key}: body field ${name} is not one this route takes`);
  }
  return [...new Set(problems)];
}

async function fetchLive() {
  const res = await fetch(LIVE_URL, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${LIVE_URL} answered ${res.status}`);
  const doc = await res.json();
  if (!doc || typeof doc.paths !== 'object' || typeof doc.info?.version !== 'string') throw new Error(`${LIVE_URL} did not answer an OpenAPI description`);
  return doc;
}

async function main(args) {
  let doc;
  try {
    doc = args.includes('--live') || args.includes('--pin') ? await fetchLive() : JSON.parse(readFileSync(new URL('api-openapi.json', ROOT), 'utf8'));
  } catch (error) {
    console.error(`couldn't load the OpenAPI description: ${error instanceof Error ? error.message : error}`);
    return 2;
  }
  if (args.includes('--pin')) {
    writeFileSync(new URL('api-openapi.json', ROOT), `${JSON.stringify(doc, null, 2)}\n`);
    console.log(`pinned ${Object.keys(doc.paths).length} paths from API ${doc.info.version}`);
    return 0;
  }
  const { range, text } = loadDocs();
  const problems = [
    ...checkRoutes(extractDocRoutes(text), doc, range),
    ...routesOnRemovedLines(text, doc).map((key) => `unchecked: ${key} is named on a "removed in API" line; give it a line of its own`),
  ];
  for (const problem of problems) console.log(problem);
  if (problems.length === 0) console.error(`ok: every route, query param and body field the skill names is in API ${doc.info.version}'s description`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
