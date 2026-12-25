// Writes `/refhub` for each harness from one routing text, scripts/refhub-command.md.
// Run `node scripts/build-commands.mjs` after editing it; scripts/refhub-command.test.mjs checks the copies.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const DESCRIPTION = 'route a refhub request: `paper …` drafts or reviews a paper with refhub-paper-drafter, anything else goes to refhub-skill';
// Quoted in YAML frontmatter: ": " inside it would make a plain value invalid (Pi then skips the file).
const HINT = '[paper] <what to do, e.g. list my vaults>';

export function outputs() {
  const body = readFileSync(join(root, 'scripts/refhub-command.md'), 'utf8').trim();
  const withRequest = (token) => body.replace('{{REQUEST}}', token);
  return {
    // Claude Code (/refhub), Codex ($refhub), Pi (/skill:refhub). Codex doesn't fill in $ARGUMENTS.
    'skills/refhub/SKILL.md': `---\nname: refhub\ndescription: ${JSON.stringify(DESCRIPTION)}\nargument-hint: "${HINT}"\ndisable-model-invocation: true\n---\n${withRequest('$ARGUMENTS')}\n\nIf the request line above is empty or still a placeholder, take the request from the message that invoked this skill.\n`,
    // Pi (/refhub)
    'prompts/refhub.md': `---\ndescription: ${JSON.stringify(DESCRIPTION)}\nargument-hint: "${HINT}"\n---\n${withRequest('$@')}\n`,
    // Gemini CLI extension (/refhub)
    'commands/refhub.toml': `description = ${JSON.stringify(DESCRIPTION)}\nprompt = """\n${withRequest('{{args}}')}\n"""\n`,
    // OpenCode (/refhub): copied into ~/.config/opencode/commands/ or .opencode/commands/
    'opencode/commands/refhub.md': `---\ndescription: ${JSON.stringify(DESCRIPTION)}\n---\n${withRequest('$ARGUMENTS')}\n`,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [path, content] of Object.entries(outputs())) {
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), content);
    console.log('wrote', path);
  }
}
