# Exceptional financial cycles — Beta 1.6.3

## Architecture and compatibility

Audited base: `main` f151baf70efc3ab27e0d030beedab598237d2453. Ledger is a buildless PWA; Personal uses `flowfi.public.v27` (schema 2), Couple uses authenticated Supabase entities, membership policies, revision-controlled operations and a scoped local cache. No financial records or owner backups were read during this work. A verified Git bundle of the original repository was created before changes.

`ledger-cycles.js` is the canonical date-only calendar. `settings.cycleExceptions` records the exceptional **start of the next labelled cycle**, for example `{"2027-01":"2026-12-20"}`. The preceding cycle ends the day before. The boundary after that remains normal unless separately configured. Valid starts fall strictly inside the preceding normal cycle; boundaries remain contiguous, disjoint and nonempty. The existing base-day range (1–28) is retained.

With base day 28:

| Label | Actual start | Actual end |
| --- | --- | --- |
| December 2026 | 2026-11-28 | 2026-12-19 |
| January 2027 | 2026-12-20 | 2027-01-27 |
| February 2027 | 2027-01-28 | 2027-02-27 |

Personal period totals, charts, comparison periods, budgets, dates in export, selected-cycle entry defaults and recurring plans use these boundaries. Couple defaults remain calendar months (base day 1), with its own independently shared exceptions and budget filtering. No exception means the original calendar behavior.

No transaction is moved or rewritten. Actual dates decide period membership. Account reconciliation, accumulated balance, principal/interest history and transaction identities are unchanged when boundaries change. Annual statistics retain **calendar-year** accounting: income on 20 December belongs to financial January but calendar year 2026. Saving goals and budgets remain configured once per labelled cycle; no income, opening balance or savings transfer is synthesized.

## Recurrences and loans

Each actual calendar-month due date is enumerated within the effective cycle (zero, one or two occurrences). New occurrence identities and `recurringDueDate` use the due date, independent of cycle label. Legacy monthly IDs, `recurringCycle`, manual matches and old `skippedCycles` are recognized conservatively. New deletions use `skippedDates`; Undo restores both the transaction and prior skip metadata. Editing the actual transaction date retains its original occurrence receipt.

A long January with a due day of 20 contains **20 December and 20 January**. Those are two actual monthly payments, not a duplicated payment. The shortened December contains none. Rules for salary/income never run automatically. Existing review/paused/cancelled-rule protections remain. Linked loan payments apply in chronological due-date order, using the existing monthly duplicate and history guards; correction/reversion does not amortize them again.

## Persistence and security

Personal works without login and stores the calendar in its existing full backup. Optional private sync reuses a Ledger identity; opt-in is scoped to project and user. Only `cycle_start_day` and `exceptions` are uploaded, never accounts, amounts, transactions or notes. On focus/online/pageshow, clean opted-in devices download new settings, dirty devices use revision comparison. Conflicts preserve local and remote versions and require an explicit choice in the sync panel. Changing identity does not reuse another user's opt-in. Late async responses revalidate the identity and local snapshot before application.

New additive migrations:

- `20261203223050_exceptional_cycle_preferences.sql`
- `20261203224514_cycle_conflict_http_status.sql`

Tables: `ledger_cycle_preferences` (owner only) and `ledger_couple_cycle_preferences` (active members of that space). All tables have RLS; anonymous clients have no access; no service-role key is shipped. `ledger_private.cycle_owner` checks the existing real-session predicate so signed tokens lose access after logout/recovery. The save RPC is SECURITY INVOKER, derives the Personal owner from Auth, and uses compare-and-swap revisions. Triggers reject unversioned changes and owner/space reassignment. Domain conflicts return **HTTP 409 / PT409**, avoiding retry behavior associated with PostgreSQL serialization errors returned as HTTP 500. The initial hosted concurrency test exposed this and the second migration corrected it.

Shared configuration is included in the existing member-scoped cache and full shared export; restore validates and confirms it, then uses a fresh revision. Old backups without it remain compatible. Couple refreshes settings before editing, on the existing authenticated refresh/render path and via scoped Realtime updates. Offline views use the existing membership-valid cache. **Changing/restoring shared boundaries requires an online authenticated server response**; offline configuration changes are not silently queued. Personal edits remain local while offline; opted-in sync retries on return/focus. Sync can be disconnected without disabling Personal.

Future schedules are stored boundaries, not background jobs: the date partition already knows what happens on the selected date, even if the application was closed. There is no cron, paid service or Work task.

## Usage

1. Open the cycle selector in Personal, select the cycle to close, and choose **Cerrar ciclo anticipadamente / gestionar**.
2. Select the next labelled cycle and its first date. For the requested example choose **2027-01**, **2026-12-20**.
3. Read the preview of the closing, next and following cycle; confirm. Future dates appear as **Programado**; dates already reached as **Aplicado**.
4. Return to this panel to **Corregir**, **Cancelar** a schedule or **Revertir** an applied boundary. Every change requires confirmation and only changes grouping by date.
5. Personal sync is optional under **Sincronización privada opcional**: authenticate through the existing Ledger identity flow, return to Personal and choose explicitly whether to use the cloud calendar or upload the local calendar. Both partners' Personal calendars remain private and independent.
6. In Couple use its own **Cerrar ciclo anticipadamente / gestionar** button. This edits the shared calendar only.

## Verification

- `npm ci --ignore-scripts`; `npm test` includes all existing privacy/financial/UI/Supabase/PWA tests plus `test:cycles`.
- Core property tests: date partition across base days 1/15/28, consecutive exceptions, year changes, exact 19/20 boundaries, normal February, leap-day clamping, invalid boundaries and reversal.
- Actual app/JSDOM: two due dates; legacy IDs; linked loan amortization; salary classification; stable accumulated balance and transaction list; backup restore; date-specific delete/Undo; native modal confirmation/correction/reversal; failed local save rollback.
- PostgreSQL/PGlite: owner isolation, spoofed IDs, private vs shared, outsider, anonymous, simultaneous revisions, direct unversioned writes, invalid dates, membership revocation, closed-space read-only access and expired sessions.
- Actual Supabase HTTPS test: three fictitious identities, private persistence/isolation, invitation, two-member shared read, simultaneous writes (one success / one PT409), outsider denial, leave revocation and logged-out-token replay denial. Sessions were ended and the fictitious space closed. No owner credentials or real financial records were used. Explicit run: `COUPLE_E2E_URL=... COUPLE_E2E_PUBLIC_KEY=... COUPLE_E2E_ALLOW_MUTATIONS=fictional-only node scripts/cycle-exceptions-hosted.test.mjs`.
- Cloud controller tests: explicit opt-in, dates-only payload, upload/download, conflict retention, identity switch and delayed-response rejection.
- Browser CI exercises the native exception modal in desktop/mobile layouts in Chromium and automated WebKit, plus offline assets and actual old-worker upgrade/rollback. This is not a physical iPhone test. Manual iPhone check: update/reopen installed PWA; open cycle panel; verify preview, date picker, no focus zoom, confirm, reopen, revert.

The local image has a Chromium launcher but lacks the browser binary, so real browser validation runs on GitHub Actions. No claim of local Chromium or physical iPhone validation is made.

Supabase was paused on arrival and was restored without changing its plan. Post-migration security advisors reported no new warnings; existing five intentionally callable Couple SECURITY DEFINER RPC warnings and disabled leaked-password protection were left unchanged. No paid services were enabled.

## Release and recovery

The PWA worker cache is bumped and includes both new calendar scripts. GitHub CI runs the existing regression suite and Chromium/WebKit before merge; main then verifies exact deployed HTML/worker and public UI. Old financial storage keys and backup schema are unchanged. Revert the release commit for a code rollback; do not drop preference tables or erase financial state. Existing settings objects preserve the extra field under the old normalizer, although the old app will display the old calendar until upgraded. Existing CI also exercises a safe old-worker upgrade/rollback on fictitious same-origin storage. A user can reverse an exception directly instead of rolling back the application.
