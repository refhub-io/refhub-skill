// The API drift check (refhub-io/refhub.io#445; fields since refhub-io/.netlify#101): every route the
// skill's docs name is in the API's OpenAPI description, with the query params and body fields the
// docs give it. Run with `node --test scripts/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRoutes, extractDocRoutes, loadDocs, normalizePath, routesOnRemovedLines, satisfies } from './check-routes.mjs';
import { readFileSync } from 'node:fs';

/** An OpenAPI description with these operations: { 'GET /vaults/{vaultId}': operation }. */
function openapi(operations, version = '3.20.1') {
  const paths = {};
  for (const [key, operation] of Object.entries(operations)) {
    const [method, path] = key.split(' ');
    (paths[path] ??= {})[method.toLowerCase()] = operation;
  }
  return { openapi: '3.1.0', info: { version }, paths, components: { schemas: {} } };
}
const body = (properties) => ({ requestBody: { content: { 'application/json': { schema: { type: 'object', properties: Object.fromEntries(properties.map((p) => [p, {}])) } } } } });
const query = (names) => ({ parameters: names.map((name) => ({ name, in: 'query', schema: { type: 'string' } })) });
const route = (method, path, more = {}) => ({ method, path, query: [], fields: [], ...more });

test('reads backticked routes, with or without /api/v1, however they are spaced', () => {
  assert.deepEqual(extractDocRoutes('Use `GET    /api/v1/vaults/:vaultId` or `DELETE /vaults/:vaultId/tags/:tagId`.'), [
    route('GET', '/vaults/:'),
    route('DELETE', '/vaults/:/tags/:'),
  ]);
});

test('expands GET/DELETE and a|b path segments, and keeps a | inside the query out of it', () => {
  assert.deepEqual(extractDocRoutes('- `GET/DELETE /api/v1/google-drive`\n- `POST /api/v1/google-drive/connect|folder`\n- `GET /vaults/:vaultId/export?format=json|bibtex`'), [
    route('GET', '/google-drive'),
    route('DELETE', '/google-drive'),
    route('POST', '/google-drive/connect'),
    route('POST', '/google-drive/folder'),
    route('GET', '/vaults/:/export', { query: ['format'] }),
  ]);
});

test('skips lines that document a route as removed, partial paths, and bare paths without a method', () => {
  const doc = [
    '- `POST /api/v1/recommendations|search` removed in API 3.0.0 (`410 route_removed`)',
    '- `GET .../items/:itemId/pdf/content` for short',
    '- see `/semantic-scholar/lookup`',
  ].join('\n');
  assert.deepEqual(extractDocRoutes(doc), []);
});

test('reads route lines in code blocks too, with their query params and the fields in their comment', () => {
  const doc = [
    '```',
    'GET    /vaults/:vaultId/search?q=&author=&page=   # search (vaults:read)',
    'POST   /vaults/:vaultId/tags                # create { name, color?, parent_id? } (vaults:write)',
    '```',
    'GET /not/in/a/code/block',
  ].join('\n');
  assert.deepEqual(extractDocRoutes(doc), [
    route('GET', '/vaults/:/search', { query: ['q', 'author', 'page'] }),
    route('POST', '/vaults/:/tags', { fields: ['name', 'color', 'parent_id'] }),
  ]);
});

test("takes a body's fields only for POST, PUT and PATCH, from the nearest braces after the route, never a response", () => {
  const lines = [
    '`POST /keys` with `{ label, description?, scopes: [\'vaults:read\'], vault_ids? }`',
    '`DELETE /keys/:keyId` → `200 { data: { id } }`',
    '`POST /vaults/:vaultId/archive` → `200 { data: <vault> }`',
    '`PATCH /vaults/:vaultId/visibility` with `{ visibility: \'private\'|\'public\', public_slug? }`',
    '`GET /keys`, `POST /keys` (`{ label, scopes }`)',
    '`POST /vaults/:vaultId/items` with `{ items: [{ title, authors? }] }`',
  ];
  assert.deepEqual(extractDocRoutes(lines.join('\n')).map((r) => `${r.method} ${r.path} ${r.fields.join(',')}`), [
    'POST /keys label,description,scopes,vault_ids',
    'DELETE /keys/: ',
    'POST /vaults/:/archive ',
    'PATCH /vaults/:/visibility visibility,public_slug',
    'GET /keys ',
    'POST /keys label,scopes',
    'POST /vaults/:/items items',
  ]);
});

test('compares parameters by position and drops the query', () => {
  assert.equal(normalizePath('/vaults/:vaultId/items'), normalizePath('/vaults/{id}/items'));
  assert.equal(normalizePath('/api/v1/audit?since=&until='), '/audit');
});

test('checks a >=x.y.z <N range', () => {
  assert.equal(satisfies('3.7.0', '>=3.7.0 <4'), true);
  assert.equal(satisfies('3.6.9', '>=3.7.0 <4'), false);
  assert.equal(satisfies('4.0.0', '>=3.7.0 <4'), false);
});

test('reports missing and deprecated routes and an unsupported version, ignoring unused routes', () => {
  const used = [route('GET', '/vaults/:'), route('POST', '/gone'), route('GET', '/old')];
  const doc = openapi({
    'GET /vaults/{vaultId}': {},
    'GET /old': { deprecated: true, 'x-refhub-deprecation': { since: '3.8.0', removal: '4.0.0' } },
    'GET /unused': {},
  }, '4.1.0');
  assert.deepEqual(checkRoutes(used, doc, '>=3.7.0 <4'), [
    'api version 4.1.0 is outside >=3.7.0 <4',
    'missing: POST /gone',
    'deprecated: GET /old (since 3.8.0, removal 4.0.0)',
  ]);
});

test('reports a query param or a body field the docs name that the route does not take', () => {
  const used = [route('GET', '/vaults/:/search', { query: ['q', 'authr'] }), route('POST', '/vaults/:/tags', { fields: ['name', 'colour'] }), route('POST', '/inbox/:/reject', { fields: ['reason'] })];
  const doc = openapi({ 'GET /vaults/{vaultId}/search': query(['q', 'author']), 'POST /vaults/{vaultId}/tags': body(['name', 'color']), 'POST /inbox/{itemId}/reject': {} });
  assert.deepEqual(checkRoutes(used, doc, '>=3.7.0 <4'), [
    'GET /vaults/:/search: query param authr is not one this route takes',
    'POST /vaults/:/tags: body field colour is not one this route takes',
    'POST /inbox/:/reject: body field reason is not one this route takes',
  ]);
});

test('flags a current route named on a line the check skips as "removed in API"', () => {
  const doc = openapi({ 'POST /semantic-scholar/recommendations': {} });
  const text = 'Use `POST /semantic-scholar/recommendations` (the root routes were removed in API 3.0.0)\n- `POST /api/v1/recommendations` removed in API 3.0.0';
  assert.deepEqual(routesOnRemovedLines(text, doc), ['POST /semantic-scholar/recommendations']);
});

test("the skill's docs name only routes, query params and fields in the pinned description, at a version it supports", () => {
  const doc = JSON.parse(readFileSync(new URL('../api-openapi.json', import.meta.url), 'utf8'));
  const { range, text } = loadDocs();
  const used = extractDocRoutes(text);
  assert.ok(used.length > 50, `only ${used.length} routes found`);
  assert.ok(used.filter((r) => r.fields.length).length > 20, 'too few documented bodies found');
  assert.deepEqual(checkRoutes(used, doc, range), []);
  assert.deepEqual(routesOnRemovedLines(text, doc), [], 'a current route is named on a "removed in API" line, where it is not checked: move it to its own line');
});
