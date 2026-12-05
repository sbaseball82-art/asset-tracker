# AGENTS.md — ASSET LOG PRO / asset-tracker

## Working agreement
ChatGPT owns product requirements, architecture, prioritization and verification; Codex is a coding and review partner. Either may implement a scoped change. GitHub issues, PRs, CI and repository docs are the shared record. Read CLAUDE.md (existing repository policy, not a requirement to use Claude) and docs/ASSET_LOG_PRO_SPEC.md before edits.

## Non-negotiable requirements
- iPhone-first PWA, Japanese UI, zero incremental operating cost. Do not introduce paid APIs, metered CI services, credentials or external infrastructure without owner approval.
- Preserve the existing data/price/slide/X generation pipelines and backward-compatible JSON contracts. Work on feature branches or a separately scoped Codex branch. No direct main writes, merges, Pages changes or production deploys without owner approval. Avoid simultaneous edits to the same files.
- Public output is explicitly allowlisted. Never persist private salary, net pay, bank balances, account details, trade logs, cost basis, encryption passwords or API keys in git, Actions logs/artifacts or third-party requests. Synthetic test data only for private inputs. Keep private calculations local and encrypted storage opt-in. The app is not an authentication boundary.
- Never fill missing prices, weights, distributions or dates with guesses or zero. Distinguish stale, unresolved, uncovered, intentionally excluded and verified values. Do not mix valuation dates or present modeled values as actual returns. Reconcile component totals and keep rounding explicit.
- Keep existing coverage policies and config thresholds (currently halt below 90%, warn below 95%); do not publish rankings when required data is missing. Never silently substitute a proxy.
- X drafts only; user manually reviews and posts. Existing text validation, source/date labels, estimate disclaimers and non-advice policy apply.
- Goal scenarios: 1/2/3 hundred million JPY, hypothetical assumptions. Cash, deposits, NISA, iDeCo and corporate DC without double-counting; income and take-home only. No paid AI dependency.

## Verify changes
From repo root (install declared dependencies in the test environment):
```sh
python -m pytest tests/ -q
python -m unittest discover -s tests -p 'test_asset_log_pro_*.py'
node --test tests/asset_log_pro_*.test.mjs
node --input-type=module --check < app/app.js
node --check app/sw.js
```
Build into a fresh directory:
```sh
python scripts/build_asset_log_pro.py --out /tmp/asset-log-pro-preview
python scripts/check_asset_log_pro_mobile.py --app /tmp/asset-log-pro-preview --out /tmp/asset-log-pro-mobile-evidence
```
Use the existing preview workflow (Ubuntu 24.04, Playwright WebKit and Chromium). It exercises five mobile viewport sizes plus Chromium; physical iOS installation, keyboard and clipboard must be separately verified. Never claim those were tested by emulation. Include exact commit, test results, failure logs, screenshot evidence, limitations and privacy impact in each PR. No passing by weakening assertions.

## Code review guidelines
- Flag any plausible financial misstatement caused by mixed as-of dates, unverified holdings, double counting, missing values disguised as zero, or non-reconciling sums.
- Flag any private data or secrets escaping the device boundary, including clipboard exports, logs, URLs, source maps, storage and build artifacts.
- Flag any regression to the existing pipelines, iPhone touch/layout, error recovery, or release safeguards; demand regression tests for changed behavior.

## Efficient agent workflow
- Start from one issue, inspect only relevant paths and changed files, reuse pure helpers and fixtures. Use a focused new session for each independent task; record durable decisions in the issue or specification instead of replaying long chats.
- Prefer ordinary deterministic scripts and CI for arithmetic, schema validation, and tests. Reserve stronger reasoning for architecture, privacy, financial correctness and release risks. Batch related edits and request independent Codex review after local checks, then re-review only changed code if needed.
- Independent agents may work on non-overlapping files in separate branches. One integration owner verifies exact commit, CI, review findings and public-only diff before deployment. Never auto-merge or spend paid credits without owner authorization; the application itself must not depend on ChatGPT/Codex availability.

## Next work
See the linked development issue(s) and PR #26. Treat CI success as a gate, not proof of real-device readiness. Keep each PR focused; review Codex's proposed diff before merging. Report unavailable capabilities and pending tests honestly.
