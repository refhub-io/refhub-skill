# RefHub Skill Spec

## 1. Purpose

`refhub-skill` is an agent-facing adapter for RefHub.

Its job is to let an agent reliably do useful reference-management work without exposing raw backend complexity or pretending unsupported operations exist.

The skill is optimized for:

- managing vault structure (create, configure, share)
- reading vaults for analysis and synthesis
- adding, updating, deleting, and importing references
- organizing items with tags and relations
- searching and syncing vault contents incrementally
- exporting vault contents for downstream tools
- enriching incomplete publication metadata from Semantic Scholar
- uploading PDFs to Google Drive and linking them to publications
- working safely with scoped API keys and session JWTs

It should not become a second backend, an alternate database contract, or a thin wrapper around every future endpoint.

## 2. Design principles

### 2.1 API is canonical

The RefHub API defines the source of truth for what the skill can do over the network.

### 2.2 Workflow-first, not endpoint-first

The skill exposes tasks like:

- create and configure a vault
- inspect a vault and its contents
- add or import references to a vault
- update notes or metadata on an existing item
- classify items with tags and relations
- search for items without a full vault download
- export a vault for local processing
- enrich vault items with Semantic Scholar metadata
- upload a PDF to Google Drive and link it to a publication

not generic transport verbs.

### 2.3 Honest capability boundaries

If the product supports something via direct Supabase/frontend code but the public API does not yet support it, the skill must report that explicitly and fail clearly.

### 2.4 Stable outputs over cleverness

The skill should return structured results that downstream agents can rely on:

- normalized vault/item summaries
- request IDs when available
- explicit partial-failure reporting
- per-item action outcomes for upsert operations

### 2.5 No fake orchestration

No placeholder commands, no fake tool handlers, no pretend offline sync layer.

## 3. Core domain model

- `vault`
  - collection boundary for references and collaboration
  - key fields: `id`, `name`, `description`, `color`, `visibility`, `category`, `abstract`, `updated_at`, `archived_at`
  - visibility values: `private`, `protected`, `public`
  - `archived_at`: `null` unless permanently archived; once set, every `editor`/`owner`-level write against the vault is rejected. No unarchive path exists
- `vault item`
  - agent-facing term for a `vault_publications` row
  - carries title, authors, year, DOI, URL, abstract, notes, BibTeX-oriented metadata, version
  - also carries `section_id`, `section_position`, `featured`, `featured_note` — vault-local curation fields for the public Codex page; setting any of them requires vault owner permission, not just editor
- `canonical publication`
  - underlying `publications` row created alongside a vault item; shared across vaults
- `inbox item`
  - account-scoped, not vault-scoped — belongs to no vault until `accept` files it into one
  - key fields: `id`, `status` (`pending`/`accepted`/`rejected`/`merged`), `source_type` (`doi`/`bibtex`/`manual`), `source_ref`, `parsed_fields`, `suggested_vault_id`, `duplicate_of_publication_id`, `filed_publication_id`, `sort_order`
  - `list` only ever returns `pending` items; the other statuses are terminal and simply stop appearing there
- `section`
  - vault-scoped grouping of items for display on the public Codex page; `name`, `description`, `position`; owner-only writes
- `tag`
  - vault-scoped, supports `name`, `color`, optional `parent_id` for hierarchy
- `publication tag`
  - joins tag IDs to vault items
- `publication relation`
  - connects vault items; supported types include `cites`, `extends`, `builds_on`, `contradicts`, `reviews`, `related`
- `vault share`
  - collaborator entry: user + role (`viewer`, `editor`, `owner`)
- `api key`
  - scoped bearer credential; may carry `vaults:read`, `vaults:write`, `vaults:export`, `vaults:admin`

## 4. Actor model

### 4.1 Human owner

Creates and manages RefHub API keys through authenticated management routes (Supabase session JWT).

### 4.2 Agent using the skill

Uses a pre-issued API key for data routes. Key scope and vault restrictions bound what the agent can do. Supabase session JWT routes are account-management/browser flows, not ordinary agent runtime.

### 4.3 RefHub API

Authoritative service for all vault, item, tag, relation, import, search, audit, export, enrichment, and PDF upload operations.

## 5. Skill goals

The skill supports all workflows already backed by the current public API:

1. Discover accessible vaults.
2. Read one vault with its full contents.
3. Create, update metadata, delete, and permanently archive vaults (archiving has no unarchive path — confirm with the user first).
4. Set vault visibility and manage collaborators.
5. Add one or more items to a vault.
6. Update one existing vault item.
7. Delete an item from a vault.
8. Bulk-upsert items by DOI or title+year (with idempotency).
9. Preview what a bulk upsert would do (dry-run).
10. Import items from a DOI, a BibTeX string, or a URL.
11. List, create, update, and delete vault-scoped tags.
12. Attach and detach tags from items.
13. List, create, update, and delete relations between items.
14. Search/filter items within a vault.
15. Fetch vault stats (counts and last updated timestamp).
16. Fetch items changed since a given timestamp (incremental sync).
17. Export a vault as JSON or BibTeX.
18. Read audit logs for the key's owner, optionally scoped to a vault.
19. Provide enough response structure for downstream summarization, note generation, or local transformation.
20. Enrich incomplete vault items by fetching full metadata from Semantic Scholar (requires API key with `vaults:read`; patching requires `vaults:write`).
21. Upload PDFs to the user's linked Google Drive and link them to a vault item using the API-key resumable flow (`/pdf/session`, direct Drive `PUT`, then `/pdf/complete`), at any file size — there is no raw-bytes upload path.
22. Look up Semantic Scholar paper IDs and fetch recommendations, references, and citations for a paper.
23. List, create, update, and delete curated vault sections (owner-only writes).
24. Set an item's section and featured/highlighted state on a vault's public Codex page (owner-only, even when the key's general vault permission is editor).
25. Scan a vault's items for citation-based relationship suggestions and create `cites` relations from the matches (client-side orchestration on the Semantic Scholar and relation endpoints — no dedicated route).
26. Capture a paper into an account-scoped inbox (by DOI, BibTeX, or manual entry) and triage it later — accept into a vault, reject, merge into a detected duplicate, or postpone — without requiring a vault to be chosen at capture time.

## 6. Non-goals

Do not include these unless the API lands first:

- vault unarchiving (permanent by design, not deferred — vault archiving itself IS supported)
- vault soft-delete
- vault duplication or clone
- item restore after deletion
- item revision history
- item move/copy between vaults
- bulk relation import
- webhooks or event subscriptions
- full-text index-backed search (ILIKE is used for vault-scoped queries)

## 7. Primary workflows

### 7.1 List vaults

Intent: let an agent discover where it can act.

Endpoint: `GET /api/v1/vaults`

Output includes permission level and item count per vault.

### 7.2 Read vault

Intent: load enough structured content for analysis, summarization, curation, or export preparation.

Endpoint: `GET /api/v1/vaults/:vaultId`

Returns vault metadata, vault items, tags, item-tag links, and relations.

### 7.3 Create vault

Intent: set up a workspace for an automation task.

Endpoint: `POST /api/v1/vaults`

Requires `vaults:admin`. Body: `{ name, description?, color?, visibility?, public_slug?, category?, abstract?, bibbi_allowed? }`. Visibility defaults to `private`; `public` needs a `public_slug`. `category`, `abstract` and `bibbi_allowed` are saved since API 3.13.0.

### 7.4 Update vault

Intent: revise vault metadata.

Endpoint: `PATCH /api/v1/vaults/:vaultId`

Requires `vaults:admin` + owner permission. Accepts any subset of `{ name, description, color, category, abstract, visibility, public_slug, bibbi_allowed }` (API 3.13.0+); `visibility` and `public_slug` follow the visibility endpoint's rules (`public` needs a slug, `private` clears it). A fetched vault can be sent back whole: its read-only fields are accepted and ignored.

### 7.5 Delete vault

Intent: remove a vault and all its contents permanently.

Endpoint: `DELETE /api/v1/vaults/:vaultId`

Requires `vaults:admin` + owner permission. Hard delete. Cascades: items, tags, shares, API key vault restrictions. Returns `200 { data: { id } }`. No undo.

### 7.6 Set visibility

Intent: control who can discover and access the vault.

Endpoint: `PATCH /api/v1/vaults/:vaultId/visibility`

Requires `vaults:admin` + owner permission. Body: `{ visibility: 'private'|'protected'|'public', public_slug?: string }`.
- `public` requires a `public_slug` (lowercase alphanumeric + hyphens, unique).
- `private` clears `public_slug`.
- Adding a share to a `private` vault auto-upgrades it to `protected`.

### 7.7 Share management

Intent: add or modify collaborators on a vault.

Endpoints: `GET/POST /api/v1/vaults/:vaultId/shares`, `PATCH/DELETE /api/v1/vaults/:vaultId/shares/:shareId`

List requires `vaults:read` + viewer. All mutations require `vaults:admin` + owner. Valid roles: `viewer`, `editor`. `POST` body: `{ email, role, name? }` — `email` is required. `PATCH` body: `{ role?, name? }`, at least one (`name` since API 3.13.0). DELETE returns `200 { data: { id } }`.

### 7.8 Add items

Intent: import references prepared elsewhere.

Endpoint: `POST /api/v1/vaults/:vaultId/items`

Accepts one or more items. Each must include `title`. Tag IDs must already exist. Backend prevalidates and attempts rollback on failure. Accepts the full publication field set matching the frontend's publication dialog: `authors`, `year`, `doi`, `url`, `abstract`, `pdf_url` (publisher-hosted PDF link), `notes`, `reading_state` (`unread`/`skimmed`/`read`, defaults to `unread`), `important` (boolean, defaults to `false`), `publication_type`, and the remaining bibtex-oriented fields (`journal`, `volume`, `issue`, `pages`, `booktitle`, `chapter`, `edition`, `editor`, `howpublished`, `institution`, `number`, `organization`, `publisher`, `school`, `series`, `type`, `eid`, `isbn`, `issn`, `keywords`) — verified 2026-07 against the live API. Like `notes`, `reading_state`/`important` are vault-local per item and never propagate to sibling copies of the same paper in other vaults.

### 7.9 Update item

Intent: revise notes, metadata, or tags on an existing reference.

Endpoint: `PATCH /api/v1/vaults/:vaultId/items/:itemId`

Partial update. Accepts the same field set as add items (7.8). If `tag_ids` is present, it replaces the full tag set. Increments `version` on successful metadata updates.

Also accepts `section_id`, `section_position`, `featured`, `featured_note` (see §7.28) — these require vault **owner** permission specifically, checked separately from the `editor`-level check for every other field on this same endpoint. A non-owner editor key gets `403 insufficient_vault_access` for these fields alone.

Skill expectation: make tag replacement semantics explicit; distinguish `item not found` from `permission denied`.

### 7.10 Delete item

Intent: permanently remove a vault item.

Endpoint: `DELETE /api/v1/vaults/:vaultId/items/:itemId`

Requires `vaults:write` + editor. Hard delete from `vault_publications`. The underlying `publications` row is preserved (may be referenced by other vaults). Returns `200 { data: { id } }`.

### 7.11 Bulk upsert items

Intent: idempotently import a set of references.

Endpoint: `POST /api/v1/vaults/:vaultId/items/upsert`

Body: `{ items: [...], idempotency_key?: string }`. Match strategy: DOI first, then `bibtex_key` — items with neither are always created. An item without a usable title is reported in `errors`; the rest still go in. `tag_ids` is applied (API 3.13.0+): a created item gets those tags, an updated one has its tags replaced. The owner-only curation fields are accepted too. Response: `{ data: { created: [...], updated: [...], errors: [...] } }`, each item complete (with `tag_ids`, `drive_pdf_url`). If `idempotency_key` was seen within **5 minutes**, returns the cached result without re-executing.

### 7.12 Import preview (dry-run)

Intent: show the user what would change before committing.

Endpoint: `POST /api/v1/vaults/:vaultId/items/import-preview`

Requires only `vaults:read`. Same body as upsert. Writes nothing. Response: `{ data: { would_create: [...], would_update: [...], invalid: [...] } }`.

### 7.13 Import from DOI

Intent: enrich and create an item from a DOI in one step.

Endpoint: `POST /api/v1/vaults/:vaultId/import/doi`

Body: `{ doi, tag_ids?: [] }`. Reads the DOI's metadata from CrossRef, then OpenAlex; `404 doi_not_found` when neither has it. Returns the created item. A DOI already in the vault, prefix and case ignored, answers `409 duplicate_doi` with the existing `item_id` and `title` in `error.details` (API 2.18.0+; older APIs import a second copy).

### 7.14 Import from BibTeX

Intent: bulk-import from a BibTeX string.

Endpoint: `POST /api/v1/vaults/:vaultId/import/bibtex`

Body: `{ content, tag_ids?: [] }`; API 2.17.11 and later also accept `bibtex` in place of `content`. Parses single or multi-entry BibTeX. Entries already in the vault (the same DOI (prefix and case ignored), or for an entry without a DOI the same BibTeX key), or repeated earlier in the file, are skipped (API 2.18.0+; older APIs create every entry). Returns `{ created: [...], duplicates: [{ bibtex_key, title, doi, item_id }], errors: [{ title, error }], skipped_fields: [{ bibtex_key, title, fields }] }`: an entry that fails is listed in `errors` while the rest are created, and `skipped_fields` lists the BibTeX fields refhub can't store.

### 7.15 Import from URL

Intent: create an item from a webpage.

Endpoint: `POST /api/v1/vaults/:vaultId/import/url`

Body: `{ url, title?, tag_ids?: [] }`. Doesn't fetch the page: creates a `misc` item with the `url`, titled `title` or the URL's host name. Doesn't check for duplicates.

On all three, `tag_ids` tags every created item (API 2.17.11 and later; earlier versions ignore it). Each tag must belong to the vault: an unknown one is `400 invalid_tag_ids`, checked before anything is imported.

### 7.16 Tag CRUD

Intent: make tags independently manageable rather than only accessible through full vault reads.

Endpoints: `GET/POST /api/v1/vaults/:vaultId/tags`, `PATCH/DELETE /api/v1/vaults/:vaultId/tags/:tagId`

- Create: `{ name, color?, parent_id? }`. Depth computed from parent chain automatically.
- Update: any subset of `{ name, color, parent_id }`. Guards against circular parent references.
- Delete: removes the tag from every item; its child tags become top-level (`parent_id` null). Returns `200 { data: { id } }`.

### 7.17 Attach/detach tags

Intent: assign or remove tags from an existing item without a full item update.

Endpoints: `POST /api/v1/vaults/:vaultId/tags/attach`, `POST /api/v1/vaults/:vaultId/tags/detach`

Attach is idempotent — no duplicate rows. Detach silently ignores tag IDs not currently attached.

### 7.18 Relation CRUD

Intent: make item relationships independently manageable.

Endpoints: `GET/POST /api/v1/vaults/:vaultId/relations`, `PATCH/DELETE /api/v1/vaults/:vaultId/relations/:relationId`

List supports `?type=` query param only. Create: two items have at most one relation in each direction, whatever its type; creating another answers `409 relation_exists` with the existing `relation_id` and `relation_type` in `error.details` (from API 2.17.12; before that, `500 internal_error`). Change the type with `PATCH` instead. The reverse direction is a separate pair. `PATCH` takes `relation_type` and/or `publication_id` / `related_publication_id` (API 3.13.0+): a changed paper moves the relation, with create's checks. Delete returns `200 { data: { id } }`.

### 7.19 Search and filter items

Intent: answer narrow questions without downloading a full vault.

Endpoints: `GET /api/v1/vaults/:vaultId/search` or `GET /api/v1/vaults/:vaultId/items`

Query params: `?q=`, `?author=`, `?year=`, `?doi=`, `?tag=`, `?type=`, `?page=`, `?per_page=` (`limit`/`tag_id` aliases are accepted) (default 25, max 100). `q` finds papers with every word (filler words ignored, parts of words match) in title, abstract, venue, authors or keywords, best first. `author` matches part of one author's name, any case and order (API 3.17.1+). Returns paginated items, each with its `tag_ids` (API 3.16.0+).

### 7.20 Vault stats

Intent: quick summary for an agent planning how to work with a vault.

Endpoint: `GET /api/v1/vaults/:vaultId/stats`

Returns `{ vault_id, item_count, tag_count, relation_count }`.

### 7.21 Incremental sync (changes feed)

Intent: detect what changed since last sync without a full vault download.

Endpoint: `GET /api/v1/vaults/:vaultId/changes?since=<ISO timestamp>`

Returns the `vault_publications` where `updated_at > since`, oldest first. Paged since API 3.16.0: up to 1,000 a page by default (`page`, `per_page`), with `meta.total`; read the pages until you have `meta.total`.

### 7.22 Export vault

Intent: hand off a vault to local scripts, citation tooling, or another agent stage.

Endpoint: `GET /api/v1/vaults/:vaultId/export?format=json|bibtex`

Requires `vaults:export`. Returns attachment-like serialized output.

### 7.23 Read audit log

Intent: observe what operations were performed, by whom, and when.

Endpoints:
- `GET /api/v1/vaults/:vaultId/audit` — vault-scoped (API key auth)
- `GET /api/v1/audit` — all requests for key's owner (JWT management auth)

Query params: `?since=`, `?until=`, `?limit=` (default 50, max 200), `?page=`.

### 7.24 Enrich items from Semantic Scholar

Intent: fill in missing metadata (abstract, year, authors, venue, citation count) on existing vault items that have a DOI.

Requires: API key with `vaults:read`. Google Drive linkage not needed.

Endpoint: `POST /api/v1/semantic-scholar/doi-metadata` — body `{ doi }`. Returns `{ title, authors, year, journal, volume, issue, pages, doi, url, abstract, type }` from the first of CrossRef, OpenAlex and Semantic Scholar that has the DOI (API 2.19.0+), or `null` if none does.

Workflow:
1. Fetch vault items via API key (`GET /vaults/:vaultId/items` or `GET /vaults/:vaultId`).
2. For each item with a DOI and at least one blank enrichable field, call `POST /semantic-scholar/doi-metadata` with the API key.
3. Build a patch from only the fields that are currently blank on the item; skip items that are already complete.
4. Apply patch via `PATCH /vaults/:vaultId/items/:itemId` with API key.
5. Rate-limit: one request at a time. The server's Semantic Scholar key has one rate limit shared by every user; on `429 rate_limit_exceeded`, wait `retry_after_seconds`.

Skill expectation: support dry-run mode (report what would change without patching). CLI: `refhub enrich --vault <id> [--item <id>] [--dry-run] `.

### 7.25 Upload PDF to Google Drive

Intent: store a PDF in the user's linked Google Drive folder and record the asset URL against the underlying publication.

Requires: API key with `vaults:write` + Google Drive linked to the account through the web UI.

Endpoints:

- `POST /api/v1/vaults/:vaultId/items/:itemId/pdf/session` — create a resumable Google Drive upload session. This is the only way to upload PDF bytes a client already holds locally, at any file size.
- direct `PUT` of PDF bytes to the returned Google Drive `upload_url`.
- `POST /api/v1/vaults/:vaultId/items/:itemId/pdf/complete` — complete the item asset after Drive upload.

- use the vault item id in the route.
- `POST /api/v1/vaults/:vaultId/items/:itemId/pdf` no longer accepts raw `application/pdf` bytes — it only accepts a JSON `{ source_url }` body (the backend fetches the PDF server-side, e.g. using institutional-access cookies, so it is never subject to a client-payload size limit). A raw PDF body sent there returns structured `410 raw_pdf_upload_removed`; do not retry it there — use the resumable flow above instead.
- Browser/session JWT item PDF routes live under `/api/v1/google-drive/vaults/:vaultId/items/:itemId/pdf`, `/session`, and `/complete`; API-key agents must not call those `/google-drive/...` routes.
- Returns the stored asset record including the Drive URL.
- Errors: `404 publication_not_found` · `503 drive_not_linked` · `502 drive_upload_failed`.

Skill expectation: surface the Drive URL from the response (`data.driveUrl`) so the agent can record or display it immediately. It's also readable back afterward as `drive_pdf_url` on `GET /vaults/:vaultId`, `GET /vaults/:vaultId/items/:itemId`, and the refreshed row returned by `PATCH .../items/:itemId`. This corresponds to the frontend's `drive_pdf` field, which the frontend itself reads via a direct client-side join against `publication_pdf_assets` — the API's `drive_pdf_url` surfaces the same value for clients that don't have direct Supabase access. `driveUrl`/`drive_pdf_url` are deliberately distinct names from `pdf_url` (the publisher-hosted PDF link field on the publication) — they are unrelated fields. CLI: `refhub pdf upload --vault <vaultId> --item <itemId> --file <path.pdf>`. `publication_pdf_assets` canonical-row delete/insert behavior is an internal frontend/schema detail, not an agent API promise.

### 7.26 Semantic Scholar lookup and graph traversal

Intent: look up a paper's Semantic Scholar ID and explore the citation graph.

Requires: API key with `vaults:read`.

Endpoints:
- `POST /api/v1/semantic-scholar/lookup` — body `{ doi }` or `{ title }` → `paper_id`
- `POST /api/v1/semantic-scholar/recommendations` — body `{ paper_id, limit? }` → recommended papers
- `POST /api/v1/semantic-scholar/references` — body `{ paper_id, limit? }` → papers this paper cites
- `POST /api/v1/semantic-scholar/citations` — body `{ paper_id, limit? }` → papers citing this paper

Skill expectation: used as a discovery step before importing new references; agent should offer to add discovered papers to a vault.

### 7.27 Reading a publication's PDF(s)

Intent: fetch or summarize a publication's PDF content — distinguish the two independent PDF references a publication can carry.

| Field | Frontend label | What it is | How to read it |
|---|---|---|---|
| `pdf_url` | `publisher_pdf` | Plain external link (publisher site, arXiv, etc.), a normal text field on the item, readable via any `GET` | Fetch directly as a normal web resource. Access depends entirely on the publisher — may be paywalled or may not resolve to an actual PDF. |
| `driveUrl` (upload response, see 7.25) / `drive_pdf_url` (read routes) | `drive_pdf` | The file RefHub uploaded to the user's linked Google Drive | Returned immediately in the `pdf`/`pdf/complete` upload response as `driveUrl`, and readable back afterward as `drive_pdf_url` on `GET /vaults/:vaultId`, `GET /vaults/:vaultId/items/:itemId`, and the refreshed row from `PATCH .../items/:itemId`. |

The Drive URL is a Google Drive **view** link (`https://drive.google.com/file/d/<fileId>/view`) — fetching it returns an HTML viewer page, not PDF bytes. The contents come from the RefHub API instead: `GET /vaults/:vaultId/items/:itemId/pdf/content` (API 2.11.0+, `vaults:read`) downloads it: the route redirects to a link valid for one minute, which streams the PDF (follow redirects, e.g. `curl -L`). It's the caller's **own** copy, the file in their Drive whose link is `drive_pdf_url`; another member's PDF in a shared vault isn't available. No Google token is ever handed out. CLI: `refhub pdf download --vault <vaultId> --item <itemId> --output <path.pdf>`. Errors: `404 pdf_not_found` (no PDF of yours for the item), `409 google_drive_not_linked`, `413 pdf_too_large` (over 20 MB; `details.drive_pdf_url` links to it), `410 download_link_expired` (request it again).

Skill expectation: check `pdf_url` first and fetch it as a normal web resource for read/summarize requests. If only a Drive upload exists (no `pdf_url`), download it through the route or `refhub pdf download` and read the file. Never call Google's Drive API (`alt=media`) directly — the skill has no Google credentials and doesn't need them. `pdf_not_found` on a shared-vault item means the PDF is in another member's Drive.

### 7.28 Section CRUD

Intent: group a vault's items for display on its public Codex page.

Endpoints: `GET/POST /api/v1/vaults/:vaultId/sections`, `PATCH/DELETE /api/v1/vaults/:vaultId/sections/:sectionId`

List requires `vaults:read` + viewer. All writes require `vaults:admin` **and vault owner permission** — an editor share cannot manage sections even with an `vaults:admin`-scoped key, unlike most other `vaults:admin` operations which check ownership the same way. Create body: `{ name, description?, position? }` — `name` required, non-empty; `position` defaults to `0`. Update accepts any subset of `{ name, description, position }`; returns `404 section_not_found` if the section doesn't belong to this vault. Delete unfiles the section's items (`vault_publications.section_id` set to `null`) rather than deleting them, and returns `200 { data: { id } }`.

### 7.29 Scan for citation-based relationship suggestions

Intent: surface candidate relations between a vault's items from citation-graph data, without manual paper-by-paper lookup.

No dedicated endpoint — client-side orchestration on top of the Semantic Scholar lookup/references/citations routes (§7.26) and relation create (§7.18), the same pattern as enrichment (§7.24).

Workflow:
1. For each vault item with a DOI, `POST /semantic-scholar/lookup` to get its Semantic Scholar paper id
2. `POST /semantic-scholar/references` and `POST /semantic-scholar/citations` for that paper id
3. Match each returned paper against sibling items already in the vault: DOI match first, falling back to an exact, case-insensitive title match (mirrors the RefHub frontend's own relationship-suggestion matching)
4. For every new match, `POST /vaults/:vaultId/relations` with `relation_type: "cites"` — item → reference for a references match, matched paper → item for a citations match
5. Skip any pair that already has a relation between them (list relations first, or reuse a whole-vault read's `relations` array)
6. Rate-limit against Semantic Scholar the same way as enrichment

Skill expectation: support dry-run mode (report what would be created without writing). Only ever propose `relation_type: "cites"` — there is no basis in citation-graph data alone for `extends`/`contradicts`/etc.; those remain manual. CLI: `refhub relations scan --vault <id> [--item <id>] [--dry-run] [--limit <n>]`.

### 7.30 Inbox capture and triage

Intent: capture a paper the moment it's found, without stopping to decide which vault it belongs in — then triage the queue later.

Account-scoped, not vault-scoped: an inbox item belongs to no vault until `accept` files one. Every route below except `accept` ignores vault restrictions on the key entirely, since there's no vault to check yet.

Availability: live in the API since September 2026, and in `refhub-cli` 1.7.0+. An older CLI has no `inbox` command: suggest upgrading, or call the routes directly.

**Capture** — `POST /api/v1/inbox`, requires `vaults:write`
Body is one of:
- `{ source_type: "doi", source_ref: "<doi>" }`
- `{ source_type: "bibtex", source_ref: "<bibtex string>" }` — bulk, one inbox item created per BibTeX entry
- `{ source_type: "manual", parsed_fields: { title: "<title>" } }`

Response shape depends on `source_type`: a single object for `doi`/`manual`, an array for `bibtex`. BibTeX capture saves each entry on its own (API 2.10.0+): one that fails doesn't stop the others. The response is still `201` with the created items in `data`, plus a top-level `errors` array — `{ index, source_ref, error: { code, message } }` per failed entry, `index` being its position in the BibTeX — left out when every entry saved. Retry only the entries listed in `errors`, not the whole batch: there's no idempotency key, so resubmitting everything duplicates the ones already created. If no entry saves, the request fails as a single entry does.

**List** — `GET /api/v1/inbox?page=&limit=`, requires `vaults:read`
Returns only `pending` items, ordered by `sort_order` then `created_at`. Paginated: `limit` defaults to 50, max 200.

**Accept** — `POST /api/v1/inbox/:itemId/accept`, requires `vaults:write` + editor on `vault_id`
Body: `{ vault_id, tag_ids?: [] }`. Atomically creates the canonical publication, files a copy into the target vault, attaches any given tags, and marks the item `accepted`. Response: `{ data: { vault_publication_id, publication_id, item } }`, `item` being the filed paper, complete (API 3.16.0+). Tag attachment only keeps tags belonging to the target vault (or the caller's own personal tags) — a `tag_id` from a different vault is silently dropped, not an error. This is the one inbox action that creates permanent data — always confirm the target vault with the user before calling it, even when `suggested_vault_id` is set; treat that field only as a candidate to present, never as a decision already made. Vault restriction on the key IS enforced here, against `vault_id`.

**Reject** — `POST /api/v1/inbox/:itemId/reject`, requires `vaults:write`
Sets `status: "rejected"`. The row is preserved but stops appearing in `list`. No un-reject route exists — warn the user before proceeding.

**Merge** — `POST /api/v1/inbox/:itemId/merge`, requires `vaults:write`
Files the item as a duplicate of `duplicate_of_publication_id` rather than creating a new publication. Response: the whole inbox item (API 3.16.0+; before, `{ id, filed_publication_id }`). Fails with `409 no_duplicate_target` if the item has no detected duplicate. No un-merge route exists — warn the user before proceeding.

**Postpone** — `POST /api/v1/inbox/:itemId/postpone`, requires `vaults:write`
Moves the item to the back of the queue (`sort_order` past the current max). Harmless and reversible with another postpone, or by accepting/rejecting the item. Response: the whole inbox item, with its new `sort_order` (API 3.16.0+). Reject also answers with the whole item.

**Delete** — `DELETE /api/v1/inbox/:itemId`, requires `vaults:write`
Hard delete, regardless of the item's current status. No undo — warn the user before proceeding.

`accept`, `reject`, `merge`, and `postpone` all fail with `409 item_not_pending` if the item isn't currently `pending`.

Skill expectation: never accept/reject/merge/delete without explicit user confirmation — accept files real data, the other three discard it permanently; only postpone is harmless. CLI: `refhub inbox list` · `refhub inbox capture doi <doi>` · `refhub inbox capture bibtex (--bibtex <string> | --file <path>)` · `refhub inbox capture manual --title <title>` · `refhub inbox accept <itemId> --vault <id> [--tags <id,id>]` · `refhub inbox reject <itemId> --confirm` · `refhub inbox merge <itemId> --confirm` · `refhub inbox postpone <itemId>` · `refhub inbox delete <itemId> --confirm`.

## 8. Failure behavior

The skill should normalize failures into a predictable structure.

Categories:

- `auth_error` — missing API key, invalid key format, expired key, revoked key
- `permission_error` — missing scope, vault access denied, write access denied, wrong vault permission level
- `input_error` — invalid JSON, invalid item payload, invalid tag IDs, unsupported export format, unknown relation type; and since API 3.14.0–3.20.0 every route checks its input: `unknown_field` (a field the route doesn't take, named in `error.details.fields`), `invalid_<thing>_id` (a malformed id), or the field's own code with `details.fields`. Fix the named field rather than resending unchanged
- `not_found` — vault not found, item not found, tag not found, relation not found, route not found

Every surfaced error should keep:

- HTTP status when available
- RefHub error code when available
- human-readable message
- `request_id` when available

## 9. Authentication assumptions

The skill uses two credentials — use each for the right route category:

**API key** (`rhk_<publicId>_<secret>`) — all data routes (vaults, items, tags, relations, import, export, audit):
- created and revoked by the human owner through the RefHub UI
- may be scope-limited to any combination of `vaults:read`, `vaults:write`, `vaults:export`, `vaults:admin`
- may be vault-restricted to a subset of the owner's vaults

**Session JWT** (Supabase JWT) — management routes (Google Drive link management, key management):
- obtained by the human owner via Supabase Auth
- not scoped; grants full management access for the authenticated user
- sending an API key to a JWT-only route returns `401 refhub_api_key_not_supported`

For ordinary data workflows (vault reads, item writes, search, export) the skill requires only the API key. Enrichment and item-scoped PDF upload are API-key workflows; only account setup/admin remains JWT/browser-only.

## 10. Skill interface shape

Conceptual operations:

- `vaults.list` / `vaults.get` / `vaults.create` / `vaults.update` / `vaults.delete`
- `vaults.setVisibility`
- `vaults.shares.list` / `vaults.shares.add` / `vaults.shares.update` / `vaults.shares.remove`
- `items.add` / `items.update` / `items.delete` / `items.upsert` / `items.importPreview`
- `items.search` / `items.stats` / `items.changes`
- `import.doi` / `import.bibtex` / `import.url`
- `tags.list` / `tags.create` / `tags.update` / `tags.delete` / `tags.attach` / `tags.detach`
- `relations.list` / `relations.create` / `relations.update` / `relations.delete`
- `relations.scanSuggestions`
- `inbox.list` / `inbox.capture` / `inbox.accept` / `inbox.reject` / `inbox.merge` / `inbox.postpone` / `inbox.delete`
- `sections.list` / `sections.create` / `sections.update` / `sections.delete`
- `vaults.export`
- `audit.list`
- `enrichment.doiMetadata` / `enrichment.enrichVault` / `enrichment.enrichItem`
- `publications.uploadPdf`
- `scholar.lookup` / `scholar.recommendations` / `scholar.references` / `scholar.citations`

These names are stable enough for the spec and can later be mapped onto CLI verbs and MCP tools.

## 11. Data handling rules

- Treat RefHub as the system of record.
- Avoid hidden local state beyond transient request execution.
- Never infer missing IDs when the API requires explicit IDs.
- Do not silently create tags.
- Do not silently re-run bulk writes after ambiguous failure.
- Prefer idempotent read flows and explicit write confirmations.
- Vault and item deletes are permanent — warn before proceeding.
- Vault archiving is permanent — warn before proceeding. There is no unarchive.
- Section/featured item fields require vault owner permission — do not retry with the same key on `403 insufficient_vault_access`.
- Relationship-suggestion scanning only ever proposes `cites` relations; never treat its output as a substitute for a user's request for a different relation type.
- Inbox reject, merge, delete, and accept are all permanent — there is no un-reject/un-merge/un-accept. Warn before reject/merge/delete since they discard the item; accept doesn't need the same warning since it files real data rather than discarding it, but it is not reversible either. The atomic accept RPC is safe to retry (a retry after a network error won't double-file), which is a distinct property from reversibility. Postpone is the only inbox action that is actually reversible (with another postpone, or by accepting/rejecting).
- Never guess a target `vault_id` for inbox accept; confirm it with the user even when `suggested_vault_id` is present.

## 12. What exists now vs what is deferred

### Exists now (public API)

- API key management routes
- vault list / read / create / update / delete / archive / visibility / shares
- item add / update / delete / upsert / import-preview
- DOI, BibTeX, and URL import
- tag CRUD + attach/detach
- relation CRUD
- section CRUD (owner-only writes) and item section/featured curation (owner-only)
- citation-based relationship-suggestion scanning (client-side orchestration, `cites` relations only — no dedicated route)
- inbox capture and triage: `GET/POST /inbox`, `POST /inbox/:itemId/accept`, `/reject`, `/merge`, `/postpone`, `DELETE /inbox/:itemId` (account-scoped, API key)
- search, stats, and changes feed
- JSON and BibTeX export
- audit log read endpoints
- Semantic Scholar: `POST /semantic-scholar/doi-metadata`, `/lookup`, `/search`, `/recommendations`, `/related`, `/references`, `/citations`, `/cited-by` (API key)
- PDF upload to Google Drive: `POST /vaults/:vaultId/items/:itemId/pdf`, `/pdf/session`, and `/pdf/complete` (API key)
- Publication-level PDF upload (no vault, for library-only papers): `POST /publications/:publicationId/pdf/session` and `/complete` — session JWT only; an API key gets `401 refhub_api_key_not_supported`

### Deferred

- vault duplication/clone
- vault soft-delete
- item revision history and restore
- item move/copy between vaults
- webhooks and event delivery
- audit log viewer in the frontend

### Never (not deferred — permanent by design)

- vault unarchiving, under any name

## 13. Acceptance criteria

The skill implementation is acceptable when:

- every workflow maps directly to a current public API route
- unsupported workflows fail clearly with documented reasons
- outputs are structured enough for downstream agents
- the implementation does not require direct Supabase access
- the same operation names can be mirrored later by a CLI and MCP server


## API-key Semantic Scholar and PDF workflows (2026-06)

Normal agent runtime is API-key-only:

- Semantic Scholar: `POST /api/v1/semantic-scholar/lookup|doi-metadata|search|recommendations|related|references|citations|cited-by`; all require `vaults:read`. CLI: `refhub discover ...` and `refhub enrich --vault <id> [--item <id>] [--dry-run]`.
- Item PDF upload requires `vaults:write` and a Google Drive account already linked in the RefHub web UI. CLI: `refhub pdf upload --vault <vaultId> --item <itemId> --file <path.pdf>`.
- All API-key item PDF uploads use the resumable flow: `POST /api/v1/vaults/:vaultId/items/:itemId/pdf/session`, direct `PUT` of the PDF bytes to the returned Google Drive `upload_url`, then `POST /api/v1/vaults/:vaultId/items/:itemId/pdf/complete` — at any file size. `POST /api/v1/vaults/:vaultId/items/:itemId/pdf` itself only accepts a JSON `{ source_url }` body now; raw `application/pdf` bytes there return `410 raw_pdf_upload_removed`.
- Browser/session JWT item PDF routes live under `/api/v1/google-drive/vaults/:vaultId/items/:itemId/pdf`, `/session`, and `/complete`. API-key agents must not call those `/google-drive/...` routes.
- Publication-level PDF upload (`POST /publications/:publicationId/pdf/session` + `/complete`, for a library paper outside any vault) is a **session-JWT route** (every `/publications/*` path is): an API key gets `401 refhub_api_key_not_supported`. API-key agents upload through the item route instead.
- Google Drive connect/disconnect, API-key lifecycle, and global audit remain session-JWT/browser account-management flows.
- Search/list accepts canonical `per_page` and `tag`; backend also accepts compatibility aliases `limit` and `tag_id`. DOI filtering is supported.
