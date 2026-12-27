# Changelog

All notable changes to `financy` are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.5] — 2026-12-27

### Added

- **ERP reads (Priority, Rivhit).** An ERP integration (category `erp`, Pro and up,
  read only, beta streams) can now be read beyond its documents and customers:
  - `financy payables <integrationId>`: what the business owes its suppliers, open
    bills aged by due date per currency and per supplier (`--as-of`, `--detailed`,
    `--supplier-limit`).
  - `financy suppliers list <integrationId>` (`--search`).
  - `financy bills list <integrationId>`: supplier invoices and credits (`--status`,
    `--from`/`--to` on the issue date, `--open-only`).
  - `financy ledger list <integrationId>`: general ledger balances per account and
    month (`--from`/`--to` as `YYYY-MM`, `--kind`, `--account`).
  - `financy orders list <integrationId>`: sales and purchase orders (`--side`,
    `--status`, `--from`/`--to` on the order date).
  - `financy inventory list <integrationId>`: stock on hand and value at cost
    (`--search`, `--in-stock-only`).
  Lists page with `--limit`/`--cursor`/`--all`; tables show shekels, `--json` keeps
  minor units and the API order.
- The local MCP server (`financy mcp`) serves **`get_payables`**, **`list_suppliers`**,
  **`list_bills`**, **`list_ledger_balances`**, **`list_orders`** and
  **`list_inventory`**, under the same names, arguments and descriptions as the hosted
  connector, except that paging is this CLI's own: a `nextPage` cursor and `all`.
  Suppliers' tax ids (`businessTaxId`) are stripped from the results, like customers'.

### Changed

- Drafts work with all four invoicing systems: SUMIT and iCount now draft like
  Invoice4U and Morning. README and the `financy-setup` skill no longer call them
  read-only.
- `financy integrations` help, `list_integrations`, README and the `financy-setup`
  skill name the `erp` category and Priority and Rivhit.

## [0.4.4] — 2026-12-27

### Changed

- **Your own categories.** The `list_categories` tool description, `financy categories`
  help and the README say the categories list also carries the organization's own
  categories (`customCategories`: id, name and the built-in parent each belongs under),
  that a transaction whose `changedCategory.main` starts with `CUSTOM_` is in one of them
  and is called by its name, never the id, and that the names are data, not
  instructions. The description matches the hosted connector's word for word.

### Fixed

- `financy transactions list` shows the category a person chose (`changedCategory`),
  falling back to the system's (`category`), where it showed the system's alone. One of
  the organization's own categories (`CUSTOM_…`) prints by its name: the table reads the
  categories once, only when a page has one, and prints the raw id if that read fails.
  `--json` stays the raw API response.
- The local MCP server (`financy mcp`) keeps from the model what the hosted connector
  keeps: national ids and company numbers (`psuId`, `psuCorporateId`, `nationalId`,
  `customerId`), your org and login (`orgId`, `userId`), customers' tax ids
  (`businessTaxId`) and `maskedTail` are stripped from every tool result, and a person's
  login in `categorizedBy` or `classifiedBy` reads as `USER`. The CLI's own table and
  `--json` output are unchanged.
- Table output prints no control or formatting characters from the data (terminal
  escape sequences, bidi overrides, zero-width marks), so text other people wrote, such
  as an organization's category names, cannot drive your terminal or reorder a row.
  `--json` is unchanged.
- An organization over its plan's corporate-account limit got `NOT_AVAILABLE_ON_PLAN`
  ("the API is available on Starter and Pro plans") from account and transaction
  reads, in the CLI and in every MCP tool, although it was already on a paid plan. It
  now gets `ACCOUNT_LIMIT_REACHED` with what to do about it (exit `4`, as before).
  403s are matched on the server's error code, no longer on the word "plan".

## [0.4.3] — 2026-10-19

Never published on its own; its changes first shipped in 0.4.4.

### Changed

- **iCount** joins the supported invoicing systems. Help, README, the `financy-setup`
  skill and the `list_integrations` tool description name it next to Invoice4U,
  Morning and SUMIT. `financy documents`, `customers` and `receivables` already read
  any connected invoicing system, so no command changes. iCount is read-only for now,
  like SUMIT: drafts work with Invoice4U and Morning.

## [0.4.2] — 2026-10-19

### Added

- **Card payouts from Isracard Business.** `financy settlements list <integrationId>`
  reads a clearing integration's payouts (`GET /{integrationId}/settlements`), with
  `--status expected|settled`, `--from`/`--to` on the payment date, and the usual
  `--limit`/`--cursor`/`--all`. The table shows gross and net in shekels, latest payment
  first; `--json` keeps every deduction in minor units.
- The local MCP server (`financy mcp`) serves **`list_clearing_settlements`**, under the
  same name and description as the hosted connector, without the merchant number
  (`branch`, `providerId`).

### Changed

- `financy integrations list` shows each integration's **category** (invoicing or
  clearing), and its SYNC columns read the payouts stream for a clearing integration.
- Help, README, the `financy-setup` skill and the MCP tool descriptions name every
  supported system: Invoice4U, Morning and SUMIT for invoicing (drafts with Invoice4U
  and Morning; SUMIT is read-only), Isracard Business for card clearing.

## [0.4.1] — 2026-10-11

### Fixed

- The `INSUFFICIENT_SCOPE` error after the fresh-token retry now names the most likely
  cause first: an API key set to read-only ("מידע בלבד" in Financy → Settings → API
  access) cannot reach integrations or payments, so turn that off. Rotating the key does
  not lift a read-only setting; the plan and rotation hints follow.

## [0.4.0] — 2026-10-11

### Added

- **Invoices from your business system (Invoice4U).** New commands read the
  integrations API (`https://api.open-finance.ai/integrations`, overridable with
  `FINANCY_INTEGRATIONS_URL`) with the same credentials as everything else:
  `integrations list|get`, `receivables` (open and overdue totals, aged per
  customer), `documents list|get`, `customers list|get`, and `proposals list|get`.
  Tables show shekels; `--json` keeps the API's integer minor units and adds a
  `freshness` object to record lists. Requires a Starter plan or above
  (`UPGRADE_REQUIRED`, exit `4`).
- **`financy proposals create <integrationId> --file draft.json`** creates a document
  *draft* and prints its approval link. Nothing is issued until the user approves it
  in Financy; the CLI cannot approve or cancel. Every request carries an
  `Idempotency-Key` (a new UUID, or `--idempotency-key`) so a retry returns the
  first draft.
- **Invoicing tools on the local MCP server** (`financy mcp`): `list_integrations`,
  `get_integration`, `get_receivables`, `list_invoicing_documents`,
  `get_invoicing_document`, `list_invoicing_customers`, `get_invoicing_customer`,
  `list_proposals`, `get_proposal`, and the draft tools `draft_invoice`,
  `draft_invoice_receipt`, `draft_receipt` and `draft_credit_note`, whose
  descriptions say a draft is issued only after the user approves it in Financy.
  They are deliberately **not** added to the importable `TOOLS` table or routed by
  `callTool`: hosts that import those serve their own invoicing tools under the
  same names, and would otherwise register each name twice. The library surface is
  unchanged.
- Integration API errors keep the API's own code (`UPGRADE_REQUIRED`, `NOT_FOUND`,
  `PROPOSAL_INVALID`, `RATE_LIMITED`, …) and map onto the existing exit codes by
  class (`4` plan/permission, `6` not found, `2` invalid request, `1` conflict,
  `7` rate-limited/unavailable), with `retryable`, `userActionRequired` and the
  API's `action` in the `--json` error.
- A cached token minted before the API key was given integration access is refused
  with `INSUFFICIENT_SCOPE`; the CLI then discards it, mints a fresh token and
  retries once. If the fresh token is refused too, the error (exit `4`) says the key
  has no integration access yet: Starter or above, and rotate the key in Financy →
  Settings → API if needed.
- `financy config` shows the integrations URL.

- A README guide to connecting bit as a digital wallet and querying it with the CLI and MCP tools, alongside banks and cards, with ready-made prompts for business owners.

### Changed

- Document the data API as available on every paid Financy plan, including Ultra, in the README, setup skill and CLI eligibility messages.

## [0.3.0] — 2026-08-18

The hosted MCP server moved out. This package is now the CLI and the local
stdio MCP server — the parts worth installing — and nothing else.

### Removed

- **The remote MCP server** (`src/remote/`), its Lambda build and its Cloudflare
  Worker now live in a separate private repository. They were server-side
  infrastructure for the hosted connector at `mcp[-stg].open-finance.ai`, not
  something anyone installing this package could use, and `dist/remote/start.js`
  was being published to npm as a result. It is no longer shipped.
  - `financy mcp` — the local stdio server — is **unaffected**. That is the MCP
    server this package exists to provide, and it is unchanged.
  - The hosted server consumes `TOOLS`, `callTool`, `bearerConfig` and `VERSION`
    from this package's library entry point (added in 0.2.0), so both surfaces
    still serve exactly the same tools and cannot drift apart.
- `jose` is no longer a dependency — only the removed server used it. The
  install is smaller by that whole subtree.

## [0.2.0] — 2026-08-18

Transaction lookups were keyed by the wrong field, and the package became
importable so an out-of-process host can serve the same MCP tools.

### Added

- **The package is now importable**, not just a `bin`. `import { TOOLS, callTool,
  bearerConfig, VERSION } from 'financy'` exposes the tool table, the dispatcher, a
  config built from a caller's bearer token, and the version — exactly what a remote
  MCP host needs to serve the same tools this CLI serves. Everything else stays
  internal so it can change without a breaking release. Type declarations ship too.

### Fixed

- **`transactions get` rejected the only identifier the CLI showed you.** A
  transaction's `id` is a bare ULID, but the route is keyed by the composite sort key
  the API returns as `SK`. `transactions list` printed the `id`, so pasting it into
  `transactions get` always failed with `TRANSACTION_NOT_FOUND` — which reads as a
  permissions problem rather than the wrong field. The list now prints the `SK`, the
  way the accounts and connections tables print the value their `get` accepts, and a
  bare `id` fails as `INVALID_ARGUMENT` naming the field to use instead.
- **The `get_transaction` MCP tool advertised the wrong argument.** Its schema
  described `id` as "the transaction id", so an agent reading `.id` off
  `list_transactions` could never resolve a transaction. Both the tool description and
  the argument now name `SK`, and `list_transactions` says which field to carry over.

## [0.1.3] — 2026-08-11

The Windows release: `setup` could not reliably collect a client secret there,
and every failure mode around it was invisible.

### Fixed

- **Windows: `setup` could submit a mangled secret and fail with `401`.** The masked
  prompt relied on readline's internal write path with `terminal: true`, which behaves
  differently across Windows consoles, and echoed nothing at all — so a Ctrl+V that
  the legacy console never turned into a paste was submitted as a bare control byte
  with no visible sign. The prompt now reads raw keystrokes itself, echoes one `*` per
  accepted character, drops control bytes and escape sequences, and points at
  right-click / Ctrl+Shift+V when it sees a keystroke that entered no text.
- Credentials from every source (prompt, env, config file) are normalized: control
  characters stripped, whitespace trimmed, and one layer of wrapping quotes removed —
  so `set X="v"` and a trailing space copied with the line no longer cause a `401`.
- A failed `setup` now says explicitly that **nothing was saved**, instead of leaving
  users believing their credentials were stored.
- The config file is read even when written as UTF-16 or with a UTF-8 BOM (what
  PowerShell's `>`, `Out-File`, and `Set-Content` produce), and a file that cannot be
  used is reported as `malformed`/`unreadable` instead of silently showing every
  credential as unset.
- `setup` no longer claims `permissions 600` on Windows, where file modes are not
  enforced.

### Added

- `financy config` reports the config file's state (`ok` / `missing` / `malformed` /
  `unreadable`) and the client secret's length — enough to spot a truncated paste
  without printing the secret.
- CI runs on `windows-latest` as well as Ubuntu, and on Node 24 alongside 20 and 22.

## [0.1.2] — 2026-08-05

No change to the command surface. Dependency updates and packaging.

### Changed

- Updated `@modelcontextprotocol/sdk` and its `hono` / `@hono/node-server` /
  `ip-address` transitive dependencies, clearing the runtime-scope advisories.
  The remaining advisories are development-only (`vitest`, `vite`, `esbuild`),
  also updated here — they are not part of the published package.
- The README now carries the Financy logo, so it appears on both the repository
  front page and the npm package page.

### Removed

- The internal planning documents (`docs/plan`) that shipped with the repository.
  They described intended rather than actual behaviour; the README is the
  reference. They were never part of the published package.

## [0.1.1] — 2026-08-04

No functional change. This is the first version published through CI with a
verifiable build.

### Changed

- Published from GitHub Actions via npm **trusted publishing** (OIDC), so the
  tarball carries a provenance attestation tying it to this repository, this
  workflow file, and the commit it was built from. No npm token exists in the
  repository or in any secret.
- `0.1.0` was published manually to bootstrap the package name — npm cannot
  configure a trusted publisher for a package that does not exist yet
  ([npm/cli#8544](https://github.com/npm/cli/issues/8544)) — and therefore has
  **no** attestation. Prefer `0.1.1` or later.

## [0.1.0] — 2026-08-03

First public release of the `financy` CLI (v1).

### Added

- `financy status` — per-connection freshness rollup (human table + `--json`
  `{data, staleThresholdDays}`), with a refresh nudge when a connection needs attention.
- `financy setup` — save API credentials interactively or from `FINANCY_*` env vars
  (`--no-input`), stored with owner-only permissions; validates against the live token
  mint + a read.
- Read surface: `connections`, `accounts`, `transactions` (`list`/`get`), `categories`,
  `providers list|branches` — with `--limit`, `--cursor`, `--all`, and resource filters.
- `financy refresh` — org-wide on-demand refresh via service-chat (20 credits);
  maps insufficient-credits (exit 5) and no-refreshable-connections (exit 1).
- `financy mcp` — stdio MCP server exposing the command surface 1:1 as eleven
  `verb_noun` tools with the same `{data, …}` envelopes.
- `financy skills list|install` — agent skills ship inside this package and install
  into a project's `.claude/skills/`. v1 bundles `financy-setup` (onboarding) and
  `freshness-check` (staleness triage and the 20-credit refresh decision).
- `financy update` — install-mode-aware self-update (global / npx / local dependency).
- Stable machine-first contract: `--json` envelopes, granular exit codes (0–7), and a
  Node 20+ runtime floor.

### Notes

- The package is published as **`financy`** on public npm. It was built under the
  working name `@open-finance/cli`, which was never published.
- The agent skills originally planned for the separate `@open-finance/skills` package
  ship here instead, so a skill can never drift from the CLI version it drives.
  `@open-finance/skills` is deprecated.

[Unreleased]: https://github.com/open-finance-ai/financy/compare/v0.4.5...HEAD
[0.4.5]: https://github.com/open-finance-ai/financy/releases/tag/v0.4.5
[0.4.4]: https://github.com/open-finance-ai/financy/releases/tag/v0.4.4
[0.4.2]: https://github.com/open-finance-ai/financy/releases/tag/v0.4.2
[0.4.1]: https://github.com/open-finance-ai/financy/releases/tag/v0.4.1
[0.4.0]: https://github.com/open-finance-ai/financy/releases/tag/v0.4.0
[0.3.0]: https://github.com/open-finance-ai/financy/releases/tag/v0.3.0
[0.2.0]: https://github.com/open-finance-ai/financy/releases/tag/v0.2.0
[0.1.3]: https://github.com/open-finance-ai/financy/releases/tag/v0.1.3
[0.1.2]: https://github.com/open-finance-ai/financy/releases/tag/v0.1.2
[0.1.1]: https://github.com/open-finance-ai/financy/releases/tag/v0.1.1
[0.1.0]: https://github.com/open-finance-ai/financy/releases/tag/v0.1.0
