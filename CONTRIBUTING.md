# Contributing to refhub-skill

This is the process guide for changing `refhub-skill`. `AGENTS.md` and `SKILL.md` are agent-runtime instructions for operating RefHub; keep them focused on usage, safety, auth, and API behavior.

## Brand, style, and identity

Agent-facing docs still represent RefHub. Use `refhub-style-guide/refhub-identity.md` for public docs/copy, preserve concise operational wording, and keep route/auth examples concrete without adding imaginary surfaces.

Core rules:

- Prefer concise, practical wording over marketing copy.
- Preserve lowercase, `//` comment-style headings, snake_case labels, and monospace conventions where the repo surface already uses them.
- Keep examples concrete and operational: vaults, papers, tags, relations, PDFs, exports, agents, and API keys.
- Do not introduce a one-off visual, copy, naming, or interaction style for a single feature.

## Existing conventions

Before changing behavior, read:

- `AGENTS.md`
- `SKILL.md`
- `README.md`
- the API's description, `GET /api/v1/openapi.json` (pinned as `api-openapi.json`)

The public API contract comes from the backend and CLI. Do not document imaginary routes or frontend-only Supabase behavior as public API support.

## Scope and branch discipline

Do the work that was asked for. Keep unrelated refactors, formatting sweeps, and speculative API expansions out of focused PRs.

## Pull requests

Never commit directly to `main`.

Use a fresh branch from current `origin/main`:

- `fix/...` for incorrect route/auth/safety guidance.
- `feature/...` for new supported agent workflows.
- `docs/...` for documentation-only changes.
- `chore/...` for packaging or marketplace maintenance.

Open a PR for every change.

## Verification

For doc/runtime instruction changes, verify the public surface by reading the relevant backend/CLI docs or code. For packaging changes, validate JSON manifests and paths:

```sh
python -m json.tool .codex-plugin/plugin.json >/dev/null
python -m json.tool .agents/plugins/marketplace.json >/dev/null
```

When the local toolchain supports it, smoke-test plugin/skill discovery in the target harness before merging.

Every route the docs name in backticks (`` `GET /vaults/:vaultId` ``, with or without `/api/v1`) is checked against the API's route list. CI runs these, and so can you (Node 20+, no install):

```sh
node --test scripts/check-routes.test.mjs   # the check's own tests
node scripts/check-routes.mjs               # the docs' routes, query params and fields against the pinned description, api-openapi.json
node scripts/check-routes.mjs --live        # the docs against the live API
```

- A route the API doesn't have, or has marked deprecated, fails the check. Fix the doc.
- When documenting new routes, re-pin first with `node scripts/check-routes.mjs --pin`.
- `GET/POST /path` and `/path/a|b` are read as every combination.
- A line that says a route was `removed in API` is skipped, so removed routes can still be documented. Keep current routes off those lines: the check fails if one is named there.
- `SKILL.md`'s frontmatter `api:` names the API versions the skill supports. Update it when the API moves to a new major version.
- The daily `API drift` workflow runs `--live` and opens an issue when something the docs name changed.

## The `/refhub` command

`/refhub` exists once per harness (`skills/refhub/SKILL.md`, `prompts/refhub.md`, `opencode/commands/refhub.md`). Edit the routing text in `scripts/refhub-command.md`, then run `node scripts/build-commands.mjs`; `node --test scripts/` fails if a copy is out of date.

## Changelog and semver

Keep `CHANGELOG.md` current in the same PR as the shipped change. The file uses Keep a Changelog and Semantic Versioning.

Bump package/plugin metadata when the installable skill behavior changes:

- Patch: corrected guidance, safety fixes, route docs fixes, packaging tweaks.
- Minor: new supported workflows or newly documented API surfaces.
- Major: breaking install layout, auth assumptions, or runtime behavior.

Do not put secrets, API keys, local vault values, or user-specific credentials in examples.

## Security and credentials

Never commit API keys, bearer tokens, local env files, private vault data, source-map contents, or user-specific credentials. Examples must use placeholders only.
