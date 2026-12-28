# refhub-skill

> // agent_skill for [refhub.io](https://refhub.io)

agent skill for operating refhub through its public api (`/api/v1`). agents load `SKILL.md` to discover workflows; exact route contracts are in the API's own description (`/api/v1/openapi.json`). no implementation code — the skill is the contract.

**using claude.ai or chatgpt?** you don't need this skill there: add refhub's mcp server, `https://refhub-api.netlify.app/mcp`, as a connector and approve it on refhub ([step by step](https://refhub.io/guides/chat-apps/)). this skill is for coding agents (claude code, codex, pi, opencode and others): it adds the `/refhub` command and the paper drafter, and works through the cli, which can also read files on your computer.

---

## // capabilities

with a scoped refhub api key for normal runtime work, an agent can:

- manage vaults (create, update, delete, visibility, collaborators)
- add, update, delete and bulk-upsert papers; search one vault or all your papers
- import references from a doi, bibtex string, or url
- manage tags and relations as first-class objects
- sync incrementally via the changes feed
- export vaults as json or bibtex
- read audit logs
- enrich incomplete publication metadata from semantic scholar (api key)
- upload pdfs to google drive and link them to vault items (api key after Drive is connected)

---

## // structure

```
skills/refhub-skill/SKILL.md  ← skill entry point
skills/refhub/SKILL.md         ← `/refhub` (claude code) and `$refhub` (codex): routes `paper …` to refhub-paper-drafter
prompts/refhub.md              ← pi's `/refhub`
opencode/commands/refhub.md    ← opencode's `/refhub`
scripts/refhub-command.md      ← the routing text all of the above are built from (scripts/build-commands.mjs)
package.json                   ← pi package manifest (`pi install git:github.com/refhub-io/refhub-skill`)
AGENTS.md                      ← instructions for other harnesses
.claude-plugin/                ← Claude Code plugin + self-hosted marketplace manifest
.codex-plugin/                 ← Codex plugin manifest
.agents/plugins/marketplace.json ← self-hosted Codex marketplace manifest
api-openapi.json               ← pinned copy of the API's description, for the drift check (scripts/check-routes.mjs)
```

---

## // auth

two modes — use the right one for the right route:

**api key** — all data routes (vaults, items, tags, relations, import, export, audit):
```
REFHUB_API_KEY=rhk_<publicId>_<secret>
```

Keep this in your shell environment or a local env file. Do not paste live keys into Claude, Codex, or plugin chats.

**session jwt** — setup/admin routes only (google drive link management, key management, global audit). These are normally handled through the refhub UI; do not require a session JWT for ordinary CLI agent workflows.

---

## // execution layer

the [`refhub` cli](https://github.com/refhub-io/refhub-cli) is the recommended execution layer:

```sh
npm i -g @refhub/cli      # needs node 22.12+; on node 18 or 20: npm i -g @refhub/cli@3
```

when available, agents use it instead of making http calls directly. the cli handles authentication, error formatting, and consistent output.

```sh
export REFHUB_API_KEY=rhk_<publicId>_<secret>   # data routes
refhub vaults list
refhub enrich --vault <id>                       # semantic scholar enrichment
refhub pdf upload --vault <id> --item <id> --file <f>  # pdf → google drive
refhub pdf download --vault <id> --item <id> --output <f>  # google drive → pdf
refhub --help               # discover all commands
```

exit codes: `0` success · `1` api error · `2` bad arguments · `3` auth error.

the cli covers all data routes plus `enrich` and `pdf upload`. for other management routes (google drive, key management) fall back to direct http as `SKILL.md` documents (the API's `/api/v1/openapi.json` has every route's schemas).

---

## // install

### the `/refhub` command

one command in claude code, codex, pi and opencode: `/refhub <what to do>` works with your vaults through refhub-skill, and `/refhub paper <what to do>` drafts or reviews a paper with [refhub-paper-drafter](https://github.com/refhub-io/refhub-paper-drafter) (install that too).

| harness | type |
|---|---|
| claude code, pi, opencode | `/refhub list my vaults` · `/refhub paper draft an intro from ./notes` |
| codex | `$refhub list my vaults` · `$refhub paper …` (codex plugins can't add slash commands; `$` mentions a skill) |

the routing text is written once (`scripts/refhub-command.md`) and `node scripts/build-commands.mjs` writes each harness's copy.

### claude code

```sh
claude plugin marketplace add https://github.com/refhub-io/refhub-skill
claude plugin install refhub-skill@refhub-skill
```

available in the next session. automatically invoked when you ask claude to work with refhub vaults or papers, or run `/refhub <what to do>` / `/refhub paper <what to do>` (also listed as `/refhub-skill:refhub`).

Why the explicit HTTPS URL: `claude plugin marketplace add refhub-io/refhub-skill` uses GitHub shorthand and Claude clones it over SSH (`git@github.com:...`), which fails on machines without a GitHub SSH key. The HTTPS repo URL avoids that while keeping the normal Claude marketplace flow.

### codex

**from github** — add to your Codex plugin marketplace configuration (`~/.agents/plugins/marketplace.json` or project `.agents/plugins/marketplace.json`):

```json
{
  "name": "refhub-skill",
  "source": { "source": "github", "repo": "refhub-io/refhub-skill" },
  "policy": { "installation": "AVAILABLE", "authentication": "ON_INSTALL" },
  "category": "Productivity"
}
```

this repo already ships its own `.agents/plugins/marketplace.json`, so cloning it locally and pointing Codex at the clone works too:

```json
{
  "name": "refhub-skill",
  "source": { "source": "local", "path": "~/plugins/refhub-skill" },
  "policy": { "installation": "AVAILABLE", "authentication": "ON_INSTALL" },
  "category": "Productivity"
}
```

manifest: `.codex-plugin/plugin.json`. run it with `$refhub <what to do>` or `$refhub paper <what to do>`.

### pi

```sh
pi install git:github.com/refhub-io/refhub-skill
```

add `-l` to install it for the current project only. then, in pi:

```text
/refhub list my vaults
/refhub add 10.1145/3313831.3376145 to my reading vault
/refhub paper review my draft in ./paper
```

`/refhub <what to do>` loads the skill and runs your request; `/refhub paper …` goes to refhub-paper-drafter. pi also picks the skill on its own when you ask about refhub, and `/skill:refhub-skill` loads it directly. installed from git, no npm package needed: `package.json` points pi at `skills/` and `prompts/`.

### opencode

```sh
mkdir -p ~/.config/opencode/skills/refhub-skill ~/.config/opencode/commands
curl -o ~/.config/opencode/skills/refhub-skill/SKILL.md \
  https://raw.githubusercontent.com/refhub-io/refhub-skill/main/skills/refhub-skill/SKILL.md
curl -o ~/.config/opencode/commands/refhub.md \
  https://raw.githubusercontent.com/refhub-io/refhub-skill/main/opencode/commands/refhub.md
```

restart opencode to load the skill and `/refhub`.

### other harnesses

anything else (cursor, windsurf, copilot, gemini, …) gets the generic setup, which should work in any agent that reads instructions or [agent skills](https://agentskills.io):

- `AGENTS.md`: copy it to your project root, or add it through your agent's rules/settings ui:
  ```sh
  curl -O https://raw.githubusercontent.com/refhub-io/refhub-skill/main/AGENTS.md
  ```
- `skills/refhub-skill/SKILL.md`: copy the folder into your agent's skills folder if it reads agent skills (many also read `~/.agents/skills/`).

using a harness you'd like supported properly, with its own install and `/refhub` command? open a pull request.

## // keep the api key out of chat

Recommended pattern: store the key in a local env file and launch agents through a small wrapper instead of pasting the key into prompts.

Create the env file once:

```sh
mkdir -p ~/.config/refhub
cat > ~/.config/refhub/env <<'EOF'
export REFHUB_API_KEY='rhk_REPLACE_ME'
EOF
chmod 600 ~/.config/refhub/env
```

Optional wrappers:

```sh
mkdir -p ~/.local/bin
cat > ~/.local/bin/claude-refhub <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
source "$HOME/.config/refhub/env"
exec claude "$@"
EOF
cat > ~/.local/bin/codex-refhub <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
source "$HOME/.config/refhub/env"
exec codex "$@"
EOF
chmod +x ~/.local/bin/claude-refhub ~/.local/bin/codex-refhub
```

Then start the agent with `claude-refhub` or `codex-refhub`. The plugin/skill reads `REFHUB_API_KEY` from the environment, and the key never needs to appear in chat history.

---

## // stack

```
agent  →  refhub-skill  →  refhub cli  →  refhub api
```

the api is canonical. the skill adapts its surface into agent-friendly workflows without inventing behavior the api does not support.


## API-key Semantic Scholar and PDF workflows (2026-06)

Normal agent runtime is API-key-only:

- Semantic Scholar: `POST /api/v1/semantic-scholar/lookup`, `/doi-metadata`, `/search`, `/recommendations`, `/related`, `/references`, `/citations`, `/cited-by`; all require `vaults:read`. CLI: `refhub discover ...` and `refhub enrich --vault <id> [--item <id>] [--dry-run]`.
- Item PDF upload requires `vaults:write` and a Google Drive account already linked in the refhub web UI. CLI: `refhub pdf upload --vault <vaultId> --item <itemId> --file <path.pdf>`.
- All API-key item PDF uploads use the resumable flow: `POST /api/v1/vaults/:vaultId/items/:itemId/pdf/session`, direct `PUT` of the PDF bytes to the returned Google Drive `upload_url`, then `POST /api/v1/vaults/:vaultId/items/:itemId/pdf/complete` — at any file size, with no raw-bytes upload path. `POST /api/v1/vaults/:vaultId/items/:itemId/pdf` itself only accepts a JSON `{ source_url }` body now; a raw `application/pdf` body there returns `410 raw_pdf_upload_removed`.
- The resulting Google Drive URL is returned as `data.driveUrl` (with `data.fileId`) in the complete response immediately, and is also readable back afterward as `drive_pdf_url` on item reads — see the field-parity note below. `driveUrl`/`drive_pdf_url` are deliberately distinct from `pdf_url` (the publisher-hosted PDF link) — they are unrelated fields that happened to share a near-identical name before this rename.
- Browser/session JWT item PDF routes live under `/api/v1/google-drive/vaults/:vaultId/items/:itemId/pdf`, `/session`, and `/complete`. API-key agents must not call those `/google-drive/...` routes.
- Publication-level PDF upload (`POST /publications/:publicationId/pdf/session` + `/complete`, for a library paper outside any vault) is a **session-JWT route** (every `/publications/*` path is): an API key gets `401 refhub_api_key_not_supported`. API-key agents upload through the item route instead.
- Google Drive connect/disconnect, API-key lifecycle, and global audit remain session-JWT/browser account-management flows.
- Search/list accepts canonical `per_page` and `tag`; backend also accepts compatibility aliases `limit` and `tag_id`. DOI filtering is supported.

## Publication field parity with the frontend (2026-07)

Verified against the live API that `POST/PATCH /vaults/:vaultId/items[/:itemId]` already accept the full field set from the frontend's publication dialog (`url`, `pdf_url`/`publisher_pdf`, `notes`, plus the bibtex-oriented fields) — CLI `items add`/`items update` now expose `--url` and `--pdf-url` alongside the existing `--notes`.

`refhub pdf upload` performs a real Drive upload and returns the resulting URL in its response (`data.driveUrl`) immediately. It's also readable back afterward as `drive_pdf_url` on `items get`/`items list`/the refreshed row from `items update`. See `SKILL.md`'s "PDF upload" section.

**Naming:** `data.driveUrl` (upload response) / `drive_pdf_url` (read routes) and `pdf_url` (publisher-hosted PDF, on the publication object) are unrelated fields — deliberately named differently to avoid confusion, since they used to share a near-identical name (`pdfUrl`) before this rename.

**Reading PDFs:** `pdf_url` is a plain external link — fetch it like any web resource. `drive_pdf_url`/`driveUrl` is a Google Drive `view` link (an HTML viewer page); download the file itself with `refhub pdf download --vault <id> --item <id> --output <f>` or `GET /api/v1/vaults/:vaultId/items/:itemId/pdf/content` (API 2.11.0+, your own copy only). See `SKILL.md`'s "Reading a publication's PDF(s)" section.
