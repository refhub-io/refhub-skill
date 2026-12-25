// The Pi package (pi.dev): `pi install git:github.com/refhub-io/refhub-skill` loads the skill and the
// `/refhub <command>` prompt. Run with `node --test scripts/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const pkg = existsSync(join(root, 'package.json')) ? json('package.json') : {};

test('package.json declares a Pi package that loads the skill and the prompts', () => {
  assert.ok(pkg.keywords?.includes('pi-package'), 'pi-package keyword');
  assert.deepEqual(pkg.pi?.skills, ['./skills']);
  assert.deepEqual(pkg.pi?.prompts, ['./prompts/*.md']);
  assert.ok(existsSync(join(root, 'skills/refhub-skill/SKILL.md')));
});

test('/refhub loads refhub-skill and passes the whole request through', () => {
  const prompt = readFileSync(join(root, 'prompts/refhub.md'), 'utf8');
  assert.match(prompt, /^---\ndescription: .+\nargument-hint: .+\n---\n/);
  assert.match(prompt, /refhub-skill/);
  assert.match(prompt, /\$\{@:-[^}]+\}|\$@|\$ARGUMENTS/);
});

test('every manifest carries the same version', () => {
  const versions = {
    'package.json': pkg.version,
    '.claude-plugin/plugin.json': json('.claude-plugin/plugin.json').version,
    '.codex-plugin/plugin.json': json('.codex-plugin/plugin.json').version,
    '.claude-plugin/marketplace.json (metadata)': json('.claude-plugin/marketplace.json').metadata.version,
    '.claude-plugin/marketplace.json (plugin)': json('.claude-plugin/marketplace.json').plugins[0].version,
  };
  assert.equal(new Set(Object.values(versions)).size, 1, JSON.stringify(versions));
});
