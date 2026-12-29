# Changelog

All notable changes to `refhub-skill` are documented in this file.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this
project uses [Semantic Versioning](https://semver.org/). History prior to
1.1.0 was not tracked in this file.

## [3.5.0] - 2026-12-29

### Added
- **Expand a vault (cascading citation expansion):** a `SKILL.md` workflow and the `AGENTS.md` route for `POST /vaults/:vaultId/expand` (API 3.26.0). Run the three sources (references, citing, similar) in parallel, from up to 50 seed papers; candidates come most related first with one `relatedness` score, and `in_vault` / `near_copy_of` flags. Add only what the user approves, then save the `cites` links to the seeds. Owners only.

### Changed
- **`api-openapi.json` re-pinned** to API 3.26.0.

## [3.4.2] - 2026-12-28

### Changed
- **Installing the CLI notes its Node version**: `@refhub/cli` 4.0 needs Node 22.12 or newer; on Node 18 or 20, `npm install -g @refhub/cli@3` installs the last 3.x. In `SKILL.md` and `AGENTS.md` (the same setup step, kept in step) and the README.

### Fixed
- **The README's link to the CLI** pointed at `github.com/refhub/refhub-cli`; it's `github.com/refhub-io/refhub-cli`.

## [3.4.1] - 2026-12-27

### Changed
- **The README points chat-app users to refhub's MCP server** (part of refhub-io/.netlify#102). In claude.ai or ChatGPT you add `https://refhub-api.netlify.app/mcp` as a connector and approve it on refhub, with a link to the step-by-step guide. This skill is for coding agents. No change to the skill itself.

## [3.4.0] - 2026-12-27

### Added
- **Tagging several papers and arranging sections in one go** (API 3.22.0, refhub-io/.netlify#143; part of refhub-io/.netlify#102). `SKILL.md` and `AGENTS.md` describe:
  - `POST /tags/apply`: 1–50 papers, all or nothing. Tags can be named: a name the vault lacks is created, and agents are told to report `created`.
  - `POST /sections/arrange`: the owner's sections in one go, all or nothing. Agents are told to confirm removals first.
  - The CLI forms `refhub tags apply` and `refhub sections arrange` (CLI 3.2.0).

### Changed
- `api-openapi.json` re-pinned from API 3.22.0; version 3.4.0 in every manifest.

## [3.3.0] - 2026-12-27

### Added
- **Searching all papers** (API 3.21.0, refhub-io/.netlify#140; part of refhub-io/.netlify#102). `SKILL.md` and `AGENTS.md` describe `GET /search`: everything the key's owner can read, one entry per paper with the vaults and copies holding it, paged by `meta.next_cursor`. A vault-limited key searches only its vaults, and `meta.scope` says so: agents are told to mention it, so "not found" isn't read as "not in my library". Also the CLI's `refhub items search` without `--vault` (CLI 3.1.0).

### Changed
- The vault search matches every word as the web app does, newest first (API 3.21.0). The "most words first" fallback and "best first" are gone from the docs.
- `api-openapi.json` re-pinned from API 3.21.0. The plugin manifests carry 3.3.0.

### Removed
- `410 route_removed` from both error tables and the Semantic Scholar notes: API 3.21.0 dropped those signposts, so the old root discovery routes now get the usual answer for an unknown route (`404 route_not_found`, once the key checks out).

## [3.2.4] - 2026-12-26

### Removed
- **`docs/spec.md` and `docs/api-mapping.md`.** The spec was the skill's original design, now implemented. The mapping was a third hand-kept copy of the API's route table (after the API's README and its OpenAPI description), and both had drifted. Docs keep only what says how to use, run or extend the skill.
  - `SKILL.md`'s References now point to the API's own description (`/api/v1/openapi.json`) and README.
  - The README, CONTRIBUTING and the drift check's file list (`scripts/check-routes.mjs`: `SKILL.md` and `AGENTS.md`) are updated to match.

## [3.2.3] - 2026-12-26

### Changed
- **The API drift check checks fields, not just routes** (refhub-io/.netlify#101). `scripts/check-routes.mjs` reads the API's OpenAPI description (`GET /api/v1/openapi.json`, pinned as `api-openapi.json`; `api-routes.json` is gone).
  - Besides routes (present, not deprecated) and the version range, it checks that every **query param** the docs give a route (`?q=&author=`) and every **body field** (`{ name, color? }` after a POST, PUT or PATCH route) is one the route takes.
  - It also reads the route lines in the docs' code blocks, which it used to skip.
  - Today that's 394 route mentions, 22 documented query lists and 55 documented bodies; all match API 3.20.1. No dependencies added; CI and the daily workflow are unchanged apart from their wording.

## [3.2.2] - 2026-12-26

### Changed
- Search docs: `author` matches part of a name in any case and order (API 3.17.1, refhub-io/.netlify#133); `q` described as the word search it has been since API 3.9.0.

## [3.2.1] - 2026-12-26

### Changed
- **Docs brought up to API 3.15.0** (refhub-io/.netlify#101). `SKILL.md`, `AGENTS.md` and `docs/api-mapping.md` now describe:
  - vault create with `public_slug`, `category`, `abstract`, `bibbi_allowed`, and vault update taking `visibility`, `public_slug`, `bibbi_allowed` (3.13.0). The rule "never send visibility to `PATCH /vaults/:vaultId`" is gone;
  - share update with `name`; relation update moving either paper; the owner-only curation fields on add and upsert, and upsert applying `tag_ids` (it used to ignore them);
  - `PATCH /keys/:keyId` (label and description only; scopes, expiry and vault limits answer `immutable_field`);
  - the errors enforced routes give: `400 unknown_field`, `invalid_<thing>_id`, `invalid_body`/`invalid_query` with `details.fields` (tags, sections and relations since 3.14.0, vaults and shares since 3.15.0), and a new rule: never resend an `unknown_field` request unchanged.
- Also API 3.16.0 (refhub-io/.netlify#131): every paper response carries `tag_ids` and `drive_pdf_url`; the changes feed pages (`meta.total`, keep reading pages); inbox accept answers with the filed paper.
- `api-routes.json` re-pinned from API 3.15.0 (adds `PATCH /keys/:keyId`).

## [3.2.0] - 2026-12-25

### Added
- **`/refhub paper <request>` in Claude Code, Codex, Pi and OpenCode**, next to `/refhub <request>`: `paper …` goes to `refhub-paper-drafter`, anything else to `refhub-skill`.
  - Claude Code: `/refhub` (also listed as `/refhub-skill:refhub`), from the new `skills/refhub` routing skill (user-invoked only).
  - Codex: `$refhub …`, the same skill; Codex plugins can't add slash commands.
  - Pi: `prompts/refhub.md`, plus `/skill:refhub`.
  - OpenCode: `opencode/commands/refhub.md`, copied into its commands folder.
- The routing text is written once (`scripts/refhub-command.md`); `scripts/build-commands.mjs` writes every copy, and `scripts/refhub-command.test.mjs` (in CI) fails if a copy differs or if a frontmatter wouldn't parse.

### Changed
- The README lists Claude Code, Codex, Pi and OpenCode; every other harness (Cursor, Windsurf, Gemini, …) is under one "other harnesses" section, which points to `AGENTS.md` and `skills/refhub-skill/SKILL.md` and asks for a pull request to support a harness properly. The Gemini CLI and Cursor sections are gone.

## [3.1.0] - 2026-12-25

### Added
- **Pi support.** `pi install git:github.com/refhub-io/refhub-skill` installs the skill in [Pi](https://pi.dev), from git, without an npm package: `package.json` declares a Pi package that loads `skills/` and `prompts/`.
- **`/refhub <command>` in Pi** (`prompts/refhub.md`): loads `refhub-skill` and runs the request, e.g. `/refhub list my vaults`. A request to draft or review a paper goes to `refhub-paper-drafter` when that skill is installed.
- `scripts/pi-package.test.mjs` checks the Pi manifest and the prompt, and that `package.json` and every plugin manifest carry the same version; CI runs it.

## [3.0.2] - 2026-12-23

### Fixed
- `SKILL.md`'s "Paper lookup" workflow named current discovery routes on the same line as the note about removed root routes. The route check skips that line, so those routes went unchecked. The two repeated steps are now one step naming `POST /semantic-scholar/recommendations`, `references` and `citations` in full, and the removal note has a line of its own.
- The Semantic Scholar summary in `SKILL.md`, `AGENTS.md`, `docs/api-mapping.md` and `docs/spec.md` named seven of its eight routes as bare paths, which the check doesn't read. It's now `POST /api/v1/semantic-scholar/lookup|doi-metadata|search|recommendations|related|references|citations|cited-by`, so all eight are checked, in every harness's copy. The check now covers 73 routes, up from 70.

### Added
- The route check fails when a "removed in API" line names a route that's still current (`unchecked: …`), so a current route can't hide on a skipped line again.
- All three manifests are 3.0.2.

## [3.0.1] - 2026-12-23

### Added
- API drift check (refhub-io/refhub.io#445). `SKILL.md`'s frontmatter declares the API versions the skill was written for (`api: ">=3.7.0 <4"`), and `api-routes.json` pins the API's route list (`GET /api/v1/routes`, API 3.7.0+).
  - `scripts/check-routes.mjs` checks every route that `SKILL.md`, `docs/api-mapping.md`, `docs/spec.md` and `AGENTS.md` name in backticks against the list. It fails on a missing or deprecated route, or an unsupported API version.
  - The repo's first CI (`.github/workflows/ci.yml`) runs it, with its tests, on every PR.
  - The daily `API drift` workflow runs it against the live API and opens (or comments on) an issue when a route the docs name changed.
- All three manifests are 3.0.1.

## [3.0.0] - 2026-12-19

### Changed
- Version 3.0.0, to match refhub 3.0. The workflows are the same as in 1.5.6. All three manifests are 3.0.0.
- The README, `SKILL.md`, `AGENTS.md`, `docs/` and the manifests no longer call the API "v2": its routes are under `/api/v1`.
- The README's stack no longer mentions a planned MCP server.

## [1.5.6] - 2026-12-14

### Changed
- **The root discovery routes are gone** (API 3.0.0, refhub-io/.netlify#98): `SKILL.md`, `AGENTS.md` and `docs/` no longer describe `/lookup`, `/doi-metadata`, `/search`, `/recommendations`, `/references` and `/citations` as the browser's session routes, and both error tables list `410 route_removed`, whose `error.details.use` names the `/semantic-scholar/<name>` path. `/semantic-scholar/*` takes a signed-in session as well as an API key (API 2.19.0).
- **`doi-metadata` asks CrossRef first**, then OpenAlex, then Semantic Scholar, and returns `volume`, `issue` and `pages` (API 2.19.0).
- `docs/spec.md` still gave the Semantic Scholar limit as "1 request per second": it's one limit shared by every user of the server's key; wait `retry_after_seconds` on a 429.
- All three manifests are 1.5.6.

## [1.5.5] - 2026-12-14

### Changed
- **Imports skip papers already in the vault** (API 2.18.0, refhub-io/.netlify#93), in `SKILL.md`, `AGENTS.md` and `docs/spec.md`: a DOI import answers `409 duplicate_doi` naming the existing item, and a BibTeX import lists skipped entries in `duplicates`, so re-importing is safe. Both error tables list `duplicate_doi`. The "search first" advice is kept for older APIs.
- **`?doi=` search ignores case and a `doi.org`/`doi:` prefix** (API 2.18.0); the "bare, lowercase" caveat is gone.
- **`refhub import url --title`** (refhub-cli 1.11.0, refhub-io/refhub-cli#34) is mentioned where the skill says to pass a title.
- All three manifests are 1.5.5.

## [1.5.4] - 2026-12-13

### Changed
- **A duplicate relation is `409 relation_exists`** (API 2.17.12, refhub-io/.netlify#92), in `SKILL.md`, `AGENTS.md` and `docs/`. Two items have at most one relation in each direction, whatever its type; the 409's `error.details` names the existing one, so agents report it or `PATCH` its type rather than retrying. Both error tables list it. `AGENTS.md` (generic harnesses) had no note on duplicates at all.
- All three manifests are 1.5.4.

## [1.5.3] - 2026-12-13

### Fixed
- **The import docs** in `SKILL.md`, `AGENTS.md` and `docs/spec.md` described an API that doesn't exist; checked against the API's code and a local run:
  - BibTeX's field is `content`, not `bibtex` (an agent following the skill got `400 invalid_body`). API 2.17.11 (refhub-io/.netlify#91) also accepts `bibtex`.
  - BibTeX import returns `{ created, errors, skipped_fields }`, not `{ created, skipped }`.
  - No import checks for duplicates: there's no `409` for a DOI already in the vault, and BibTeX doesn't skip existing `bibtex_key`s. Importing a paper twice creates two copies, so the skill now says to search the vault first (`?doi=`, an exact match).
  - DOI import reads CrossRef, then OpenAlex, not Semantic Scholar, and doesn't need `SEMANTIC_SCHOLAR_API_KEY`.
  - URL import doesn't fetch the page (no Open Graph scrape): it titles the item `title`, or the URL's host name.
  - `tag_ids` on import is applied from API 2.17.11; earlier versions ignored it.
- **The rest of the skill, audited against the API** (route table, handlers, schema, and a local run). In `SKILL.md` (Claude Code, Codex, Gemini CLI), `AGENTS.md` (Cursor, Windsurf, pi and other harnesses), the README and `docs/`:
  - Publication-level PDF upload (`/publications/:id/pdf/session|complete`) is session-JWT only; the skill said API keys work, and they get `401 refhub_api_key_not_supported`.
  - The enrichment and discovery steps in `SKILL.md` used the unprefixed `/doi-metadata`, `/recommendations`, `/references`, `/citations`, which are session-JWT routes (`401` for an API key); they now say `/semantic-scholar/...`.
  - Semantic Scholar's rate limit is one bucket shared by every user of the server's key, not "per-user, 1 req/s".
  - A vault read returns `{ vault, permission, publications, tags, publication_tags, publication_relations }`, not items/relations.
  - Search's `q` matches title and abstract, not authors; `author` and `doi` are exact matches.
  - Stats returns `{ vault_id, item_count, tag_count, relation_count }` (no `last_updated`).
  - Deleting a tag makes its children top-level; they don't move to its parent.
  - Vault audit needs the vault owner's key; an editor's or viewer's gets `403`.
  - A duplicate relation currently answers `500 internal_error`, not `409`; there's no `409` for imports either, and no `service_error` code.
  - `api-mapping.md` listed a `POST /google-drive` that doesn't exist (`/connect` and `/folder` do).
  - The CLI's `--authors` splits on `;` (commas only without one); `--author` per author is unambiguous.
- All three manifests are 1.5.3.

## [1.5.2] - 2026-12-06

### Fixed
- The inbox sections in `SKILL.md`, `AGENTS.md`, `docs/spec.md` and `docs/api-mapping.md` said the routes and CLI commands were unreleased PRs (refhub-io/.netlify#41, refhub-io/refhub-cli#21), so agents double-checked a feature that works. Both shipped in September 2026: the API routes and `refhub-cli` 1.7.0.
- `.codex-plugin/plugin.json` was still at 1.4.0. All three manifests are now 1.5.2.

## [1.5.1] - 2026-12-05

### Changed
- Error tables in `SKILL.md` and `AGENTS.md`, for the API now running vault routes under the database's own access rules (refhub-io/.netlify#49):
  - **`404 vault_not_found`** now also means a private or protected vault the key's owner has no access to (API 2.13.0+), which used to be `403 insufficient_vault_access`. Agents should ask the user rather than assume a mistyped id.
  - **`403 insufficient_vault_access`** also covers a write the database refuses (API 2.14.0+).

## [1.5.0] - 2026-12-05

### Added
- Downloading a Drive-hosted PDF (#9): `GET /api/v1/vaults/:vaultId/items/:itemId/pdf/content` (API 2.11.0+, refhub-io/.netlify#67) and `refhub pdf download` (CLI 1.10.0, refhub-io/refhub-cli#31), in `SKILL.md`, `AGENTS.md`, `README.md`, `docs/spec.md` §7.27 and `docs/api-mapping.md`. When a publication has no `pdf_url` but has a `drive_pdf_url`, the skill now downloads and reads the file instead of only reporting the link. It's the caller's own copy only, and the skill never calls Google's Drive API itself. "Reading the byte content of a Drive-hosted PDF" is gone from "Not yet implemented"; reading another member's PDF in a shared vault takes its place.

## [1.4.1] - 2026-12-05

### Changed
- BibTeX inbox capture: documented the API's per-entry saving (`.netlify` 2.10.0, refhub-io/.netlify#40) in `SKILL.md`, `AGENTS.md`, `docs/spec.md` and `docs/api-mapping.md`. An entry that fails no longer stops the others; failed entries come back in a top-level `errors` array (`index`, `source_ref`, `error`), and agents should retry only those, not the whole batch. The old advice (check `GET /inbox` after a 500 before retrying) stays for API versions before 2.10.0.

## [1.4.0] - 2026-09-13

### Added
- Documented the paper inbox (`GET/POST /inbox`, `POST /inbox/:itemId/accept|reject|merge|postpone`, `DELETE /inbox/:itemId`) across `AGENTS.md`, `SKILL.md`, `docs/spec.md`, and `docs/api-mapping.md`, matching `.netlify`'s new `/api/v1/inbox` route family. **Not yet available**: the backend PR (`.netlify#41`) and the CLI commands documented here (`refhub-cli#21`, not yet published as a released version) are both still open — this documents the finished contract so the skill is ready the moment both ship, not a currently-reachable feature. Unlike every other documented resource, inbox items are account-scoped, not vault-scoped, until `accept` files one into a vault — every route except `accept` ignores the key's vault restriction entirely. `accept`/`reject`/`merge`/`postpone` fail with `409 item_not_pending` once an item is no longer pending; `merge` additionally requires a detected duplicate (`409 no_duplicate_target` otherwise). `reject`, `merge`, and `delete` are permanent — no un-reject/un-merge route exists. `accept` only attaches tags belonging to the target vault (or the caller's own personal tags); others are silently dropped. `GET /inbox` is paginated (default 50, max 200). BibTeX capture has no idempotency guarantee across a batch.

## [1.3.0] - 2026-09-08

### Added
- Documented curated vault sections (`GET/POST /vaults/:vaultId/sections`, `PATCH/DELETE .../sections/:sectionId`) across `AGENTS.md`, `SKILL.md`, `docs/spec.md`, and `docs/api-mapping.md`, matching `.netlify` v2.7.0 (#196). List is viewer-level; writes require vault **owner** permission specifically, not just editor.
- Documented `section_id`/`section_position`/`featured`/`featured_note` as accepted fields on `PATCH /vaults/:vaultId/items/:itemId`, and the owner-only access check the backend runs for them separately from the rest of that endpoint.
- Documented citation-based relationship-suggestion scanning as now supported: `refhub relations scan --vault <id> [--item <id>] [--dry-run] [--limit <n>]` (`refhub-cli` v1.6.0) — pure client-side orchestration on the existing Semantic Scholar and relation endpoints, no dedicated backend route, mirroring `refhub enrich`'s pattern. Only ever proposes `cites` relations.

### Fixed
- `AGENTS.md`'s Vaults route list was missing `POST /vaults/:vaultId/archive` even though the rest of the file already documented the workflow — added.
- Corrected `403` error-code documentation in `AGENTS.md` and `SKILL.md`: the real codes are `insufficient_vault_access` and `vault_not_allowed`, not the previously-documented `vault_access_denied` (which doesn't exist); `vault_not_found` is `404`, not `403`.

### Changed
- Removed relationship-suggestion scanning from every "not yet implemented" / "do not apply" / non-goals list across all four docs — manual relation CRUD was already supported, and the automated scanning step now is too, via the CLI.

## [1.2.0] - 2026-09-08

### Added
- Documented vault archiving (`POST /vaults/:vaultId/archive`, `vaults:admin` + owner) across `AGENTS.md`, `SKILL.md`, `docs/spec.md`, and `docs/api-mapping.md`, matching refhub.io #152 and `.netlify` v2.6.0. Includes the `409 vault_archived` error code and the `archived_at` vault field.

### Changed
- Corrected every prior "vault archiving has no API route" claim — it now does. Unarchiving remains explicitly documented as never supported, by design (not a deferred gap).
- Added relationship-suggestion scanning (the frontend's citation-matching workflow) to the not-yet-implemented lists that previously only mentioned vault archiving — manual relation CRUD was already, and remains, fully supported.

## [1.1.1] - 2026-07-21

### Added
- Documented `reading_state` (`unread`/`skimmed`/`read`, defaults to
  `unread`) and `important` (boolean, defaults to `false`) as accepted
  item fields in `docs/spec.md` and `SKILL.md`, matching refhub.io v1.7.0
  (issue #94) and the `.netlify` v2.5.0 API update. Like `notes`, both are
  vault-local per item and never propagate to sibling copies of the same
  paper in other vaults.

## [1.1.0] - 2026-07-08

### Added
- When the `refhub` CLI isn't found, the skill now asks the user upfront
  (with the install/setup commands included) whether to set it up,
  instead of silently falling back to direct API calls. Declining (or
  not responding) still falls back to direct HTTP calls — this is a
  nudge, not a hard requirement.
- Documented `url`/`pdf_url` fields on item add/update, and the full
  bibtex-oriented field set, matching the frontend's publication dialog
  one-for-one.
- Documented that the stored Drive PDF link is now readable back as
  `drive_pdf_url` on item reads and the refreshed row from item update
  (previously only ever returned once, in the upload response).
- Documented that publication-level PDF upload
  (`POST /publications/:publicationId/pdf/session` + `/complete`, for
  library-only papers with no vault) is API-key compatible
  (`vaults:write`) — corrected from six places across this repo that
  previously and incorrectly grouped it with JWT-only management routes.
- Synced `docs/spec.md`'s "exists now" list with `AGENTS.md`: added the
  `/related` and `/cited-by` Semantic Scholar routes and the
  publication-level PDF upload route, which were missing from `spec.md`
  but already correct in `AGENTS.md`.

### Changed
- Renamed the PDF upload response field `pdfUrl` → `driveUrl` across
  `SKILL.md`, `docs/spec.md`, `README.md`, `docs/api-mapping.md` — it
  collided in name with the unrelated `pdf_url` (publisher-hosted PDF)
  field despite being a different concept (the Google Drive-hosted copy).
- Documented that PDF upload always uses the resumable Drive flow now,
  regardless of file size — the raw-bytes upload path is gone, matching
  the backend's resumable-only pivot.
