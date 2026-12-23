// The API drift check (refhub-io/refhub.io#445): every route the skill's docs name is on the API's
// route list. Run with `node --test scripts/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRoutes, extractDocRoutes, loadDocs, normalizePath, routesOnRemovedLines, satisfies } from './check-routes.mjs';
import { readFileSync } from 'node:fs';

const entry = (method, path, deprecated = null) => ({ method, path, auth: ['api_key'], scope: 'vaults:read', deprecated });

test('reads backticked routes, with or without /api/v1, however they are spaced', () => {
  assert.deepEqual(extractDocRoutes('Use `GET    /api/v1/vaults/:vaultId` or `DELETE /vaults/:vaultId/tags/:tagId`.'), [
    { method: 'GET', path: '/vaults/:' },
    { method: 'DELETE', path: '/vaults/:/tags/:' },
  ]);
});

test('expands GET/DELETE and a|b path segments, and keeps a | inside the query out of it', () => {
  assert.deepEqual(extractDocRoutes('- `GET/DELETE /api/v1/google-drive`\n- `POST /api/v1/google-drive/connect|folder`\n- `GET /vaults/:vaultId/export?format=json|bibtex`'), [
    { method: 'GET', path: '/google-drive' },
    { method: 'DELETE', path: '/google-drive' },
    { method: 'POST', path: '/google-drive/connect' },
    { method: 'POST', path: '/google-drive/folder' },
    { method: 'GET', path: '/vaults/:/export' },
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

test('compares parameters by position and drops the query', () => {
  assert.equal(normalizePath('/vaults/:vaultId/items'), normalizePath('/vaults/:id/items'));
  assert.equal(normalizePath('/api/v1/audit?since=&until='), '/audit');
});

test('checks a >=x.y.z <N range', () => {
  assert.equal(satisfies('3.7.0', '>=3.7.0 <4'), true);
  assert.equal(satisfies('3.6.9', '>=3.7.0 <4'), false);
  assert.equal(satisfies('4.0.0', '>=3.7.0 <4'), false);
});

test('reports missing and deprecated routes and an unsupported version, ignoring unused routes', () => {
  const used = [{ method: 'GET', path: '/vaults/:' }, { method: 'POST', path: '/gone' }, { method: 'GET', path: '/old' }];
  const list = { api_version: '4.1.0', routes: [entry('GET', '/vaults/:vaultId'), entry('GET', '/old', { since: '3.8.0', removal: '4.0.0' }), entry('GET', '/unused')] };
  assert.deepEqual(checkRoutes(used, list, '>=3.7.0 <4'), [
    'api_version 4.1.0 is outside >=3.7.0 <4',
    'missing: POST /gone',
    'deprecated: GET /old (since 3.8.0, removal 4.0.0)',
  ]);
});

test('flags a current route named on a line the check skips as "removed in API"', () => {
  const list = { api_version: '3.7.0', routes: [entry('POST', '/semantic-scholar/recommendations')] };
  const doc = 'Use `POST /semantic-scholar/recommendations` (the root routes were removed in API 3.0.0)\n- `POST /api/v1/recommendations` removed in API 3.0.0';
  assert.deepEqual(routesOnRemovedLines(doc, list), ['POST /semantic-scholar/recommendations']);
});

test("the skill's docs name only routes on the pinned list, at a version it supports", () => {
  const list = JSON.parse(readFileSync(new URL('../api-routes.json', import.meta.url), 'utf8'));
  const { range, text } = loadDocs();
  const used = extractDocRoutes(text);
  assert.ok(used.length > 50, `only ${used.length} routes found`);
  assert.deepEqual(checkRoutes(used, list, range), []);
  assert.deepEqual(routesOnRemovedLines(text, list), [], 'a current route is named on a "removed in API" line, where it is not checked: move it to its own line');
});
