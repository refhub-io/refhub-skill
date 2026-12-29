# RefHub Agent Instructions

Agent-facing instructions for operating [RefHub](https://refhub.io) through its public API (`/api/v1`). Covers the full API surface across both auth modes — API key for data routes, session JWT for management routes. No local state, no Supabase direct access, no invented behavior.

## When to apply these instructions

Apply whenever the user asks you to:
- read, search, or export vault contents
- add, update, delete, or import references
- capture a paper into the inbox to file into a vault later, or triage pending inbox items (accept/reject/merge/postpone)
- create or configure vaults (name, visibility, collaborators)
- archive a vault (permanent, read-only lockdown — confirm with the user first; there is no unarchive)
- manage tags or relations on vault items
- scan a vault's items for citation-based relationship suggestions (creates `cites` relations only; manual relation types remain manual)
- curate a vault's sections or featured items for its public Codex page (requires vault owner access, not just editor)
- sync changes incrementally
- enrich incomplete publication metadata from Semantic Scholar
- upload a PDF and store it in the user's linked Google Drive
- manage API keys or Google Drive settings

Do **not** apply for features with no API route: item revision history, item move/copy between vaults, webhooks.

## Execution layer

If the `refhub` CLI is available (`which refhub` succeeds), use it instead of making HTTP calls directly.

```sh
export REFHUB_API_KEY=rhk_<publicId>_<secret>   # for data routes
refhub --help            # discover commands
refhub vaults --help     # group-level help
```

Exit codes: `0` success · `1` API error · `2` bad arguments · `3` auth error.

The CLI covers data routes, API-key Semantic Scholar discovery/enrichment, and API-key item-scoped PDF upload. For account setup routes (Google Drive link management, key management) fall back to direct HTTP (base URL: `https://refhub-api.netlify.app/api/v1`).

**If `which refhub` fails**, don't silently fall back to raw HTTP calls — ask the user first, upfront with the setup commands, e.g.:

> The RefHub CLI isn't installed. It's the recommended way to run RefHub workflows — it handles auth, consistent JSON output, and error formatting for you. Want me to set it up now?
>
> ```sh
> npm install -g @refhub/cli          # needs Node 22.12+; on Node 18 or 20: npm install -g @refhub/cli@3
> export REFHUB_API_KEY=rhk_<publicId>_<secret>   # get one from the RefHub web UI if you don't have one yet
> ```
>
> If you'd rather not, I'll call the API directly for this session instead.

If the user declines (or doesn't respond, or the environment can't run `npm install`), proceed with direct HTTP calls as documented below — don't block the task on CLI setup.

## Authentication

Two modes — never mix them.

**API key** (all data routes):
```
Authorization: Bearer rhk_<publicId>_<secret>
```

**Session JWT** (management routes — key lifecycle, Google Drive connect/disconnect, global audit):
```
Authorization: Bearer <supabase-session-jwt>
```

Sending an API key to a management route returns `401 refhub_api_key_not_supported`. Switch to JWT for that call — do not retry with the API key.

**Scope requirements:**

| Scope | Grants |
|---|---|
| `vaults:read` | list/read vaults, search, stats, changes, audit |
| `vaults:write` | add/update/delete items, tags, relations, import |
| `vaults:export` | export vault as JSON or BibTeX |
| `vaults:admin` | create/update/delete vaults, visibility, shares |

If a credential is missing or has insufficient scope: stop, report clearly, ask the user to provide a valid key. Do not attempt workarounds.

## Guardrails — follow these without exception

- **Never infer `vault_id` from a vault name.** Always call `GET /vaults` and resolve it from the response.
- **Key management** (session JWT): `GET/POST /keys`, `PATCH /keys/:keyId` (`label`, `description` only, API 3.13.0+), `POST /keys/:keyId/revoke`, `DELETE /keys/:keyId`. Scopes, expiry and vault limits never change — `400 immutable_field`; make a new key.
- **Use the right auth for the right route.** Management routes (key management, Google Drive link management, global audit) require a session JWT and reject API keys with `401 refhub_api_key_not_supported`. Data routes require an API key.
- **Never assume a tag exists.** List tags before using `tag_ids` in any write.
- **Never create tags implicitly during item writes.** Tag creation is a separate step.
- **Never retry a bulk write after ambiguous failure** unless you have an `idempotency_key`.
- **Never assume frontend capability equals API support.** UI features backed by direct Supabase may not have a public API route.
- **Never proceed with vault or item deletion without explicit user confirmation.** Both are hard deletes with no undo.
- **Never accept, reject, merge, or delete an inbox item without confirming with the user first.** `accept` permanently files real data; `reject`, `merge`, and `delete` permanently discard the item — none of the four can be undone. Only `postpone` is harmless.
- **Never guess a target `vault_id` for inbox accept.** Treat `suggested_vault_id` as a suggestion to confirm, never as a silent default.
- **Never resend a request that answered `400 unknown_field` unchanged.** Fix or drop the field `error.details.fields` names.
- **`tag_ids` on item update is a full replacement, not an append.** Make this explicit to the user before patching.

## Supported operations

### Vaults

```
GET    /vaults                              # list (vaults:read)
GET    /vaults/:vaultId                     # read: { vault, permission, publications, tags, publication_tags, publication_relations } (vaults:read)
POST   /vaults                              # create { name, description?, color?, visibility?, public_slug?, category?, abstract?, bibbi_allowed? } (vaults:admin)
PATCH  /vaults/:vaultId                     # update any of those; visibility follows the visibility route's rules (API 3.13.0+) (vaults:admin + owner)
DELETE /vaults/:vaultId                     # hard delete — confirm first (vaults:admin + owner)
POST   /vaults/:vaultId/archive             # permanent, read-only — confirm first, no unarchive (vaults:admin + owner)
PATCH  /vaults/:vaultId/visibility          # set visibility/slug (vaults:admin + owner)
GET    /vaults/:vaultId/shares              # list collaborators (vaults:read)
POST   /vaults/:vaultId/shares              # add collaborator — email required, role: viewer|editor (vaults:admin)
PATCH  /vaults/:vaultId/shares/:shareId     # update { role?, name? } (vaults:admin)
DELETE /vaults/:vaultId/shares/:shareId     # remove collaborator (vaults:admin)
```

Notes:
- `visibility` values: `private` | `protected` | `public`
- `public` requires a unique `public_slug` (lowercase alphanumeric + hyphens)
- Adding a share to a `private` vault auto-upgrades it to `protected`
- Vault delete cascades: all items, tags, shares, and key restrictions are removed

### Items

```
POST   /vaults/:vaultId/items               # add one or more items (vaults:write)
PATCH  /vaults/:vaultId/items/:itemId       # update item (vaults:write)
DELETE /vaults/:vaultId/items/:itemId       # hard delete — confirm first (vaults:write)
POST   /vaults/:vaultId/items/upsert        # bulk upsert by DOI / bibtex_key (vaults:write)
POST   /vaults/:vaultId/items/import-preview # dry-run upsert — writes nothing (vaults:read)
```

Notes:
- Each item must include `title`
- Add and upsert also take the owner-only curation fields (`section_id`, `section_position`, `featured`, `featured_note`), API 3.13.0+
- `authors` is a **string array** e.g. `["Smith J", "Doe A"]`, not a plain string
- `tag_ids` must reference existing vault tags
- `tag_ids` on update **replaces the full tag set** — not additive
- Bulk upsert matches on DOI first, then `bibtex_key`; items with neither are always created
- Upsert applies `tag_ids` since API 3.13.0 (replaces an updated item's tags); older APIs ignored it
- Pass `idempotency_key` on bulk upsert for safe retries (TTL: 5 minutes)
- Item delete removes the `vault_publications` row; the underlying `publications` row is preserved
- `section_id`, `section_position`, `featured`, `featured_note` on item update are vault-local curation fields (grouping/highlighting for the public Codex page) and require **vault owner** access — an editor-scoped key gets `403 insufficient_vault_access` for these specific fields even though it can update every other item field. CLI: `refhub items update <itemId> --vault <id> [--section <sectionId> | --unset-section] [--featured | --unfeature] [--featured-note <text>]`

### Inbox

Account-scoped, not vault-scoped, until `accept` files an item into one.

**Availability:** live in the API since September 2026, and in `refhub-cli` 1.7.0+. An older CLI has no `inbox` command: suggest upgrading, or call the routes directly.

```
GET    /inbox?page=&limit=       # list pending items, ordered by sort_order then created_at; limit defaults 50, max 200 (vaults:read)
POST   /inbox                    # capture: { source_type: "doi"|"bibtex"|"manual", source_ref?, parsed_fields? } (vaults:write)
POST   /inbox/:itemId/accept     # file into a vault: { vault_id, tag_ids? } (vaults:write + editor on vault_id)
POST   /inbox/:itemId/reject     # discard — no undo (vaults:write)
POST   /inbox/:itemId/merge      # file as duplicate of duplicate_of_publication_id — no undo (vaults:write)
POST   /inbox/:itemId/postpone   # move to back of queue — harmless (vaults:write)
DELETE /inbox/:itemId            # hard delete regardless of status — no undo (vaults:write)
```

Notes:
- capture body by source: `{ source_type: "doi", source_ref: "<doi>" }` · `{ source_type: "bibtex", source_ref: "<bibtex string>" }` (bulk — one item per entry, response `data` is an array) · `{ source_type: "manual", parsed_fields: { title } }`
- bibtex capture saves each entry on its own: failed entries come back in a top-level `errors` array (`{ index, source_ref, error }`) next to the created items in `data`; retry only those entries, never the whole batch (no idempotency key)
- `accept` response: `{ data: { vault_publication_id, publication_id, item } }` (`item`: the filed paper, complete, API 3.16.0+); atomically creates the publication, files it into the vault, attaches tags, marks the item accepted — but only attaches tags belonging to the target vault (or the caller's own personal tags); a tag from a different vault is silently dropped, not an error
- always confirm the target `vault_id` with the user before calling accept, even when `suggested_vault_id` is set — treat it only as a candidate to present, never as a default to act on
- `merge` only works when the item already has `duplicate_of_publication_id` set — otherwise `409 no_duplicate_target`
- `accept`/`reject`/`merge`/`postpone` all return `409 item_not_pending` once the item is no longer `pending`
- `reject`/`merge`/`delete` don't need editor access on any vault (there isn't one yet); `accept` is the one call that checks vault permission, against `vault_id` in the body
- a vault-restricted key can freely list/capture/reject/merge/postpone/delete inbox items regardless of its vault restriction, but `accept` still enforces it against `vault_id`
- CLI: `refhub inbox list [--page <n>] [--limit <n>]` · `refhub inbox capture doi <doi>` · `refhub inbox capture bibtex (--bibtex <string> | --file <path>)` · `refhub inbox capture manual --title <title>` · `refhub inbox accept <itemId> --vault <id> [--tags <id,id>]` · `refhub inbox reject <itemId> --confirm` · `refhub inbox merge <itemId> --confirm` · `refhub inbox postpone <itemId>` · `refhub inbox delete <itemId> --confirm`

### Import

```
POST   /vaults/:vaultId/import/doi          # from DOI (vaults:write)
POST   /vaults/:vaultId/import/bibtex       # from BibTeX string (vaults:write)
POST   /vaults/:vaultId/import/url          # from a URL, no page fetch (vaults:write)
```

Notes:
- Bodies: DOI `{ doi, tag_ids? }`; BibTeX `{ content, tag_ids? }` (API 2.17.11+ also accepts `bibtex` for `content`); URL `{ url, title?, tag_ids? }`
- DOI import reads the DOI's metadata from CrossRef, then OpenAlex; `404 doi_not_found` when neither has it. Returns the created item, or `409 duplicate_doi` with the existing `item_id` in `error.details` when the vault already has it (API 2.18.0+)
- BibTeX import returns `{ created, duplicates, errors, skipped_fields }`: entries already in the vault are skipped into `duplicates` (API 2.18.0+), a failing entry is listed in `errors` while the rest are created; `skipped_fields` lists BibTeX fields refhub can't store
- URL import doesn't fetch the page: it creates a `misc` item titled `title`, or the URL's host name (CLI 1.11.0+: `--title`). It doesn't check for duplicates
- Duplicates (API 2.18.0+): the same DOI (prefix and case ignored), or for an entry without a DOI the same BibTeX key, is the same paper and isn't imported again. Older APIs create another copy; search first with `GET /vaults/:vaultId/search?doi=<doi>`
- `tag_ids` tags every created item (API 2.17.11+; earlier versions ignore it). Each tag must belong to the vault, or nothing is imported (`400 invalid_tag_ids`)

### Tags

```
GET    /vaults/:vaultId/tags                # list (vaults:read)
POST   /vaults/:vaultId/tags                # create { name, color?, parent_id? } (vaults:write)
PATCH  /vaults/:vaultId/tags/:tagId         # update { name?, color?, parent_id? } (vaults:write)
DELETE /vaults/:vaultId/tags/:tagId         # delete; child tags become top-level (vaults:write)
POST   /vaults/:vaultId/tags/attach         # attach { item_id, tag_ids } — idempotent (vaults:write)
POST   /vaults/:vaultId/tags/detach         # detach { item_id, tag_ids } — ignores unattached (vaults:write)
POST   /vaults/:vaultId/tags/apply          # { item_ids (1–50), add?, add_names?, remove? } — several papers, all or nothing; names a vault lacks are created; API 3.22.0+ (vaults:write)
```

Tags don't power the public Codex discovery surface directly — Codex topic/tag pages derive their topics from tag names, keywords, and notes at read time; there is no separate "curated tag" resource. Section/featured curation (below) is the mechanism for controlling what a vault's public page highlights.

### Sections

Curated sections group a vault's items for display on its public Codex page. List needs only viewer access; writes require **vault owner** access — an editor share cannot manage sections even with `vaults:admin` on its key.

```
GET    /vaults/:vaultId/sections               # list (vaults:read)
POST   /vaults/:vaultId/sections               # create { name, description?, position? } (vaults:admin + owner)
PATCH  /vaults/:vaultId/sections/:sectionId    # update any subset of { name, description, position } (vaults:admin + owner)
DELETE /vaults/:vaultId/sections/:sectionId    # delete (vaults:admin + owner)
POST   /vaults/:vaultId/sections/arrange       # { sections?: [{ section_id?, name, description?, item_ids? }], remove_section_ids? } — all or nothing; API 3.22.0+ (vaults:admin + owner)
```

- `name` required (non-empty) on create
- deleting a section unfiles its items (`vault_publications.section_id` set to `null`) rather than deleting them
- `sections/arrange`: listed sections in their new order (one without `section_id` is created); with `item_ids` they hold exactly those papers, in order; without, their papers stay; unlisted sections keep their order after these. Confirm removals with the user.
- CLI: `refhub sections list|create|update|delete|arrange --vault <id> ...`; `refhub tags apply --vault <id> --items <id,id> [--add-name <n> ...]` (CLI 3.2.0+)

### Relations

```
GET    /vaults/:vaultId/relations?type=     # list; only type filter supported (vaults:read)
POST   /vaults/:vaultId/relations           # create; one per direction per pair: a second → 409 relation_exists (vaults:write)
PATCH  /vaults/:vaultId/relations/:id       # update relation_type and/or move it: publication_id, related_publication_id (API 3.13.0+) (vaults:write)
DELETE /vaults/:vaultId/relations/:id       # delete (vaults:write)
```

Citation-based relationship-suggestion scanning has no dedicated backend route, but is supported via the CLI as pure client-side orchestration on the existing discovery/relation endpoints: `refhub relations scan --vault <id> [--item <itemId>] [--dry-run] [--limit <n>]`. For each item with a DOI, it looks up Semantic Scholar references/citations and matches them against sibling vault items (DOI match, falling back to exact title match), creating a `cites` relation for each new match — it never proposes `extends`/`contradicts`/`related`/etc., those stay manual via relation create/update. Recommend `--dry-run` first on a vault the user hasn't scanned before.

Notes:
- `publication_id` and `related_publication_id` are the item's `id` field (the `vault_publications` row id), **not** `original_publication_id`
- Supported types: `cites` `extends` `builds_on` `contradicts` `reviews` `related`
- Duplicate pair returns an error — list relations before creating

### Search, stats, sync

```
GET    /search?q=&author=&year=&doi=&tag=&type=&sort=&order=&per_page=&cursor=   # all papers the key can read (library, own + shared vaults; a vault-limited key: only its vaults, meta.scope), each with vaults + copies; page by meta.next_cursor; API 3.21.0+ (vaults:read)
GET    /vaults/:vaultId/search?q=&author=&year=&doi=&tag=&type=&page=&per_page=   # q: every word in title/abstract/venue/authors/keywords (parts of words match), newest first (API 3.21.0+); author: part of one author's name, any case/order (API 3.17.1+); doi: ignores case and doi.org/doi: prefix, API 2.18.0+ (vaults:read)
GET    /vaults/:vaultId/stats               # { vault_id, item_count, tag_count, relation_count } (vaults:read)
GET    /vaults/:vaultId/changes?since=      # items updated after ISO timestamp; paged (page, per_page ≤ 1000, meta.total) since API 3.16.0 (vaults:read)
```

- `per_page` default 25, max 100
- `GET /search` matches as the web app's All papers, and the vault search as its vault view: the same words find the same papers. With a vault-limited key, say so when reporting results (`meta.scope.note`).
- CLI: `refhub items search [--q <words>] ... [--cursor <c>]` searches all papers; add `--vault <id>` (and `--page`) for one vault (CLI 3.1.0+).

### Cascading citation expansion

The vault's owner only; an API key with `vaults:read`, or a signed-in session (API 3.26.0+).

```text
POST   /vaults/:vaultId/expand   # { source: references | citing | similar, seeds?: [≤50 ids] | topic? } → candidates { paper, links, in_vault, near_copy_of, relatedness }, most related first
```

### Semantic Scholar enrichment and lookup

These routes live under `/semantic-scholar/*` and take an API key with `vaults:read`, or a signed-in session (API 2.19.0+). The old root routes (`/lookup`, `/recommendations`, …) were removed in API 3.0.0.

```text
POST   /semantic-scholar/doi-metadata      # { doi } → metadata incl. volume/issue/pages (CrossRef, then OpenAlex, then Semantic Scholar); null if not found
POST   /semantic-scholar/lookup            # { doi } or { title } → Semantic Scholar paper_id
POST   /semantic-scholar/search            # { query, limit? } → topic/keyword search
POST   /semantic-scholar/recommendations   # { paper_id, limit? } → recommended papers
POST   /semantic-scholar/related           # alias for recommendations
POST   /semantic-scholar/references        # { paper_id, limit? } → papers this paper cites
POST   /semantic-scholar/citations         # { paper_id, limit? } → papers citing this paper
POST   /semantic-scholar/cited-by          # alias for citations
```

CLI: `refhub discover ...` for lookup/search/graph traversal, and `refhub enrich --vault <id> [--item <id>] [--dry-run]` for DOI metadata enrichment.

### PDF upload

Requires `vaults:write` and Google Drive already linked to the account through the web UI.

```
POST   /vaults/:vaultId/items/:itemId/pdf          # JSON source_url only → backend fetches, stores in Drive server-side
POST   /vaults/:vaultId/items/:itemId/pdf/session  # create resumable Drive session (the only way to upload bytes you hold locally)
POST   /vaults/:vaultId/items/:itemId/pdf/complete # complete resumable upload
```

- There is no raw-bytes upload path, at any file size. Use the resumable flow: create `/vaults/:vaultId/items/:itemId/pdf/session`, direct `PUT` bytes to the returned Google Drive `upload_url`, then call `/vaults/:vaultId/items/:itemId/pdf/complete`.
- `POST /vaults/:vaultId/items/:itemId/pdf` itself only accepts a JSON `{ source_url }` body; a raw PDF body there returns `410 raw_pdf_upload_removed`.
- CLI: `refhub pdf upload --vault <vaultId> --item <itemId> --file <path.pdf>` (always uses the resumable flow internally)
- Errors: `404 publication_not_found` · `503 drive_not_linked` · `502 drive_upload_failed`

### PDF download

`GET /vaults/:vaultId/items/:itemId/pdf/content` (API 2.11.0+, `vaults:read`) downloads it: the route redirects to a link valid for one minute, which streams the PDF (follow redirects, e.g. `curl -L`). It's the caller's **own** copy, the file in their Drive whose link is `drive_pdf_url`; another member's PDF in a shared vault isn't available. No Google token is ever handed out. CLI: `refhub pdf download --vault <vaultId> --item <itemId> --output <path.pdf>`. Errors: `404 pdf_not_found` (no PDF of yours for the item), `409 google_drive_not_linked`, `413 pdf_too_large` (over 20 MB; `details.drive_pdf_url` links to it), `410 download_link_expired` (request it again).

### Export and audit

```
GET    /vaults/:vaultId/export?format=json|bibtex   # (vaults:export)
GET    /vaults/:vaultId/audit?since=&until=&per_page=&page=   # vault-scoped (vault owner's API key, any scope)
GET    /audit?since=&until=&per_page=&page=            # global (JWT only)
```

- Audit `per_page` default 25, max 100

## Error handling

| Status | Action |
|---|---|
| `400 unknown_field` | A field the route doesn't take; `error.details.fields` names it. Fix or drop it, never resend unchanged (tags/sections/relations since API 3.14.0, vaults/shares since 3.15.0). |
| `400 invalid_<thing>_id` | A path id isn't a UUID (was `500`). Use the item's `id`. |
| `400 immutable_field` | `PATCH /keys/:keyId` with scopes/expiry/vault limits. Make a new key instead. |
| `401 missing_api_key` / `invalid_api_key_format` / `expired` / `revoked` | Stop. Report clearly. Ask user for a valid key. Do not retry with same key. |
| `401 refhub_api_key_not_supported` | API key sent to a JWT-only route. Switch auth mode or stop. |
| `403 missing_scope` | Report which scope is needed. Do not attempt a workaround. |
| `403 insufficient_vault_access` | Key's permission on this vault is below what the operation needs (e.g. a viewer writing, or an editor trying an owner-only operation like sections or `items update`'s section/featured fields). Since API 2.14.0 the database decides vault writes, and a change it refuses answers this too. Report and stop — do not retry with the same key. |
| `403 vault_not_allowed` | Key is vault-restricted and this vault isn't in its allowed set. Report and stop; do not try a different vault silently. |
| `404 vault_not_found` | The vault doesn't exist, or it's private/protected and the key's owner has no access (API 2.13.0+; it used to be `403 insufficient_vault_access`). Don't assume a typo: tell the user it doesn't exist or isn't shared with them, and ask. |
| `404` | Resource doesn't exist. Verify the id. Do not create a replacement silently. |
| `409 duplicate_doi` | DOI import of a paper the vault already has (API 2.18.0+); `error.details.item_id` is it. Tell the user, don't retry. |
| `409 relation_exists` | The items already have a relation in this direction (any type). `error.details.relation_id` is it: report it, or `PATCH` its type. Don't retry the create. |
| `409 vault_archived` | Target vault is archived (`editor`/`owner`-level operation attempted). Report this and stop — do not retry, do not attempt a workaround. Reads are unaffected; only writes are rejected. |
| `409 item_not_pending` | Inbox item was already accepted, rejected, or merged. Report its current state; do not retry the same action. |
| `409 no_duplicate_target` | Tried to `merge` an inbox item with no detected duplicate. Use `accept` instead, or ask the user which publication it duplicates. |
| `410 raw_pdf_upload_removed` | Sent raw PDF bytes to `POST /vaults/:vaultId/items/:itemId/pdf`. Use the resumable flow instead (`/vaults/:vaultId/items/:itemId/pdf/session`, direct Drive `PUT`, then `/vaults/:vaultId/items/:itemId/pdf/complete`); do not retry the same request. |
| `413 request_too_large` | Split batch requests. |
| `429 rate_limit_exceeded` | Back off using `retry_after_seconds`. |
| `500 bulk_insert_partial_failure` | Partial write may have occurred. Do not retry without `idempotency_key`. Alert user for manual review. |
| `5xx` | Retry once with backoff. If it persists, report and stop. |

Every error response includes `error.code`, `error.message`, and `meta.request_id`. Always surface `request_id` when reporting failures.

## Not yet implemented

Do not attempt these — the current public API does not support them:

- Vault soft-delete or restore (vault archiving IS supported — see above; there is deliberately no unarchive/restore path, by design, not as a temporary gap)
- Item revision history or restore
- Item move or copy between vaults
- Webhooks or event subscriptions
- Direct Supabase access as a fallback

State this clearly if the user requests one; do not improvise an alternative.


## API-key Semantic Scholar and PDF workflows (2026-06)

Normal agent runtime is API-key-only:

- Semantic Scholar: `POST /api/v1/semantic-scholar/lookup|doi-metadata|search|recommendations|related|references|citations|cited-by`; all require `vaults:read`. CLI: `refhub discover ...` and `refhub enrich --vault <id> [--item <id>] [--dry-run]`.
- Item PDF upload requires `vaults:write` and a Google Drive account already linked in the RefHub web UI. Uploading bytes always uses the resumable flow — API-key `POST /vaults/:vaultId/items/:itemId/pdf/session`, direct Drive `PUT` to `upload_url`, then `POST /vaults/:vaultId/items/:itemId/pdf/complete` — at any file size; there is no raw-bytes upload path. CLI: `refhub pdf upload --vault <vaultId> --item <itemId> --file <path.pdf>`.
- Publication-level PDF upload (`POST /publications/:publicationId/pdf/session` + `/complete`, for a library paper outside any vault) is a **session-JWT route** (every `/publications/*` path is): an API key gets `401 refhub_api_key_not_supported`. API-key agents upload through the item route instead.
- Google Drive connect/disconnect, API-key lifecycle, and global audit remain session-JWT/browser account-management flows.
- Search/list accepts canonical `per_page` and `tag`; backend also accepts compatibility aliases `limit` and `tag_id`. DOI filtering is supported.
