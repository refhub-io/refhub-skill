// `/refhub <request>` and `/refhub paper <request>` in every harness. The routing text is written once
// (scripts/refhub-command.md) and scripts/build-commands.mjs writes each harness's copy; this checks
// the copies match. Run with `node --test scripts/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');
const built = existsSync(join(root, 'scripts/build-commands.mjs')) ? await import('./build-commands.mjs') : null;

test('the routing text sends `paper …` to refhub-paper-drafter and everything else to refhub-skill', () => {
  const body = read('scripts/refhub-command.md');
  assert.match(body, /\{\{REQUEST\}\}/);
  assert.match(body, /starts with the word `paper`/);
  assert.match(body, /`refhub-paper-drafter`/);
  assert.match(body, /`refhub-skill`/);
});

test('every harness copy is exactly what the build writes (run `node scripts/build-commands.mjs` after editing the routing text)', () => {
  assert.ok(built, 'scripts/build-commands.mjs exists');
  for (const [path, content] of Object.entries(built.outputs())) assert.equal(read(path), content, path);
});

test('each copy passes the request the way its harness does', () => {
  assert.ok(built);
  const outputs = built.outputs();
  const expect = {
    'skills/refhub/SKILL.md': '$ARGUMENTS',          // Claude Code /refhub, Codex $refhub, Pi /skill:refhub
    'prompts/refhub.md': '$@',                       // Pi /refhub
    'opencode/commands/refhub.md': '$ARGUMENTS',     // OpenCode /refhub (copied into its commands folder)
  };
  assert.deepEqual(Object.keys(outputs).sort(), Object.keys(expect).sort());
  for (const [path, token] of Object.entries(expect)) assert.ok(outputs[path].includes(`Request: ${token}`), path);
});

test('every frontmatter parses (a bare ": " in a value makes Pi skip the file)', () => {
  for (const p of ['skills/refhub/SKILL.md', 'prompts/refhub.md', 'opencode/commands/refhub.md']) {
    const fm = read(p).split('---\n')[1];
    for (const line of fm.trim().split('\n')) assert.match(line, /^[a-z-]+: (".*"|true|false|[^:"]*)$/, `${p}: ${line}`);
  }
});

test('the refhub skill is only run when asked for (the model loads refhub-skill itself)', () => {
  const skill = read('skills/refhub/SKILL.md');
  assert.match(skill, /^---\nname: refhub\ndescription: .+\nargument-hint: .+\ndisable-model-invocation: true\n---\n/);
});

test('Claude Code and Codex load the refhub skill', () => {
  const claude = JSON.parse(read('.claude-plugin/plugin.json'));
  assert.ok(claude.skills.includes('./skills/refhub'), 'claude plugin lists ./skills/refhub');
  assert.equal(JSON.parse(read('.codex-plugin/plugin.json')).skills, './skills/');
});

test('the README lists Claude Code, Codex, Pi and OpenCode, and every other harness under one generic section', () => {
  const readme = read('README.md');
  const harnesses = [...readme.matchAll(/^### (.+)$/gm)].map((m) => m[1]).filter((h) => !h.startsWith('the `/refhub`'));
  assert.deepEqual(harnesses, ['claude code', 'codex', 'pi', 'opencode', 'other harnesses']);
  assert.match(readme, /open a pull request/);
});
