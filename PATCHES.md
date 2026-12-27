# Patches on top of Cal.diy 6.2.0

Appoint starts from Cal.diy at upstream commit `ae027bb70e` (v6.2.0). This file lists every change made on top of it.
It names the original authors of the upstream pull requests the changes were taken from.

## Taken from upstream pull requests

84 changes. Each one was verified before it went in (failing test first, or reproduced on a running instance).

| Date | Change | Upstream PR | Original author |
| --- | --- | --- | --- |
| 2026-11-23 | Fail closed on cron and task routes when no secret is configured | [#29654](https://github.com/calcom/cal.diy/pull/29654) | Jan Kahmen |
| 2026-11-23 | Replace allow-all permission stubs with real membership checks | [#30253](https://github.com/calcom/cal.diy/pull/30253) | WEYERSK |
| 2026-11-23 | Escape analytics app data substituted into inline booking-page scripts | [#29878](https://github.com/calcom/cal.diy/pull/29878) | Jan Kahmen |
| 2026-11-23 | Reject cross-origin mutations of /api/availability/calendar (CSRF) | [#30628](https://github.com/calcom/cal.diy/pull/30628) | Jan Kahmen |
| 2026-11-23 | Enforce signed OAuth state for all app installs | [#30628](https://github.com/calcom/cal.diy/pull/30628) | Jan Kahmen |
| 2026-11-23 | Verify team membership when deleting team credentials | [#30628](https://github.com/calcom/cal.diy/pull/30628) | meadow-kun |
| 2026-11-23 | Harden credential-key merge in updateAppCredentials | [#30570](https://github.com/calcom/cal.diy/pull/30570) | Jan Kahmen |
| 2026-11-23 | Verify booking email codes against the full address, not the base | [#30294](https://github.com/calcom/cal.diy/pull/30294) | Akay |
| 2026-11-23 | Serialize initial admin setup to prevent concurrent admin creation | [#29749](https://github.com/calcom/cal.diy/pull/29749) | Alisherkhan032 |
| 2026-11-23 | Neutralize CSV formula injection in exports | [#30350](https://github.com/calcom/cal.diy/pull/30350) | GauravPatil2515 |
| 2026-11-23 | Enforce the max rolling-window limit for API bookings | [#29741](https://github.com/calcom/cal.diy/pull/29741) | apoorva-01 |
| 2026-11-23 | Redact snake_case OAuth tokens in logs | [#30243](https://github.com/calcom/cal.diy/pull/30243) | Jan Kahmen |
| 2026-11-23 | Split array IP headers on comma in parseIpFromHeaders | [#30238](https://github.com/calcom/cal.diy/pull/30238) | Jan Kahmen |
| 2026-11-23 | Compare incoming webhook secrets and signatures in constant time | [#30101](https://github.com/calcom/cal.diy/pull/30101) | Jan Kahmen |
| 2026-11-23 | Insert titles and names literally into Jitsi and Nextcloud room names | [#30569](https://github.com/calcom/cal.diy/pull/30569) | Cintu07 |
| 2026-11-23 | Bump transitive dependencies with security advisories | [#30467](https://github.com/calcom/cal.diy/pull/30467) | Jan Kahmen |
| 2026-11-23 | Bump uuid to 11.1.1 (GHSA-w5hq-g745-h8pq) | [#30465](https://github.com/calcom/cal.diy/pull/30465) | Jan Kahmen |
| 2026-11-23 | Bump nodemailer to 10.1.4 for security advisories | [#30482](https://github.com/calcom/cal.diy/pull/30482) | Jan Kahmen |
| 2026-11-23 | Bump sharp to 0.35.5 for security advisories | [#30472](https://github.com/calcom/cal.diy/pull/30472) | Jan Kahmen |
| 2026-11-23 | Bump HTML-sanitization libraries and postcss for security advisories | [#30471](https://github.com/calcom/cal.diy/pull/30471) | Jan Kahmen |
| 2026-11-23 | Stop mutating shared Intl options in parseDateTimeWithTimeZone | [#30513](https://github.com/calcom/cal.diy/pull/30513) | praveen-kumary |
| 2026-11-23 | Build working hours from wall-clock time on DST transition days | [#30398](https://github.com/calcom/cal.diy/pull/30398) | ARINDAM PRADHAN |
| 2026-11-23 | Compare date overrides in UTC regardless of server timezone | [#30285](https://github.com/calcom/cal.diy/pull/30285) | Mauro Garcia |
| 2026-11-23 | Parse all-day holiday dates as UTC to avoid off-by-one on positive-offset servers | [#29667](https://github.com/calcom/cal.diy/pull/29667) | greymoth |
| 2026-11-23 | Check duration limits in the organizer time zone | [#30267](https://github.com/calcom/cal.diy/pull/30267) | Raphael Fakhri |
| 2026-11-24 | Add random entropy to booking UID to avoid same-millisecond collisions | [#30379](https://github.com/calcom/cal.diy/pull/30379) | GauravPatil2515 |
| 2026-11-24 | Return 409 Conflict for Prisma P2002 unique-constraint violations | [#29351](https://github.com/calcom/cal.diy/pull/29351) | Yarchik |
| 2026-11-24 | Accept equal interval limits regardless of key order | [#30286](https://github.com/calcom/cal.diy/pull/30286) | andrewwbuilds |
| 2026-11-24 | Apply requires-confirmation notice threshold at its exact boundary | [#30537](https://github.com/calcom/cal.diy/pull/30537) | Sanket Mistry |
| 2026-11-24 | Keep earlier recurring occurrences' triggers when cancelling subsequent ones | [#30263](https://github.com/calcom/cal.diy/pull/30263) | Raphael Fakhri |
| 2026-11-24 | test(bookings): cancel-subsequent only cleans up the cancelled occurrences' triggers | [#30263](https://github.com/calcom/cal.diy/pull/30263) | Raphael Fakhri |
| 2026-11-24 | Don't fail or double-clean a seated attendee reschedule when old-booking cleanup fails | [#30543](https://github.com/calcom/cal.diy/pull/30543) | Sanket Mistry |
| 2026-11-24 | Keep delegationCredentialId and thirdPartyRecurringEventId on rescheduled booking references | [#30449](https://github.com/calcom/cal.diy/pull/30449) | YUVARAJ M |
| 2026-11-24 | Expand the slots pre-fetch booking window by the event buffer | [#30318](https://github.com/calcom/cal.diy/pull/30318) | Ritesh |
| 2026-11-24 | Anchor CalDAV recurring-event expansion to DTSTART | [#30197](https://github.com/calcom/cal.diy/pull/30197) | PINYO PATTANAWASANPORN |
| 2026-11-24 | Respect attendee PARTSTAT when computing CalDAV availability | [#29415](https://github.com/calcom/cal.diy/pull/29415) | Sandeep Singh |
| 2026-11-24 | Convert ICS-feed events using each event's own zone and offset | [#30614](https://github.com/calcom/cal.diy/pull/30614) | cgmuniz |
| 2026-11-24 | Cover events before the year's first DST transition in generated VTIMEZONE | [#30291](https://github.com/calcom/cal.diy/pull/30291) | Scofari Vladimir |
| 2026-11-24 | Fall back to dateRanges when a host's oooExcludedDateRanges is undefined | [#30431](https://github.com/calcom/cal.diy/pull/30431) | Mahmoud Ghazy |
| 2026-11-24 | Await OOO_CREATED webhooks and log their failures | [#30527](https://github.com/calcom/cal.diy/pull/30527) | Jeonghun Mun |
| 2026-11-24 | Schedule and cancel no-show tasks per subscriber | [#30313](https://github.com/calcom/cal.diy/pull/30313) | smit153 |
| 2026-11-24 | Don't re-select default overlay calendars when the last one is unchecked | [#30408](https://github.com/calcom/cal.diy/pull/30408) | SachinyadavAug20 |
| 2026-11-24 | Shift overlay busy times per event instant across DST boundaries | [#30422](https://github.com/calcom/cal.diy/pull/30422) | Mahmoud Ghazy |
| 2026-11-24 | Keep user availability when an external calendar fetch fails | [#30611](https://github.com/calcom/cal.diy/pull/30611) | Raksha Narware |
| 2026-11-24 | URI-encode event title and description in add-to-calendar links | [#30289](https://github.com/calcom/cal.diy/pull/30289) | Siddharth |
| 2026-11-24 | Stop isPrismaObj from treating null as an object | [#30583](https://github.com/calcom/cal.diy/pull/30583) | Aditya Kumar |
| 2026-11-24 | Accept Unicode letters for the password upper/lowercase requirement | [#27764](https://github.com/calcom/cal.diy/pull/27764) | Romit |
| 2026-11-24 | Parse space-separated OAuth scopes on the authorize page | [#30358](https://github.com/calcom/cal.diy/pull/30358) | Totopo27 |
| 2026-11-24 | Respect maxLength in truncateOnWord and handle text without spaces | [#30150](https://github.com/calcom/cal.diy/pull/30150) | Ming |
| 2026-11-24 | Match non-ASCII host names when updating event titles | [#30619](https://github.com/calcom/cal.diy/pull/30619) | ULLAS-7 |
| 2026-11-24 | Respect the layout query param on initial Booker load and keep search on overlay login | [#30401](https://github.com/calcom/cal.diy/pull/30401) | Shafikul Islam Tanbir |
| 2026-11-24 | Don't truncate merged busy ranges in the weekly view | [#30420](https://github.com/calcom/cal.diy/pull/30420) | Mahmoud Ghazy |
| 2026-11-24 | Show the booking opening date when a booking range starts in the future | [#30573](https://github.com/calcom/cal.diy/pull/30573) | subhadeepsamantaXchitkara |
| 2026-11-24 | Suppress non-BAA ad trackers on HIPAA-protected event types | [#30325](https://github.com/calcom/cal.diy/pull/30325) | ibrahim halil |
| 2026-11-24 | Let SSO users with 2FA finish login after the identity provider step | [#30544](https://github.com/calcom/cal.diy/pull/30544) | Sanket Mistry |
| 2026-11-24 | Render data-table separator rows as a spanning table cell | [#30329](https://github.com/calcom/cal.diy/pull/30329) | Shanto |
| 2026-11-24 | Lowercase email on profile update | [#30341](https://github.com/calcom/cal.diy/pull/30341) | Adarsh |
| 2026-11-24 | Forward attendee phone number to the booking success redirect | not recorded | Sahitya Chandra |
| 2026-11-24 | Validate WhatsApp location links against real wa.me formats | [#30174](https://github.com/calcom/cal.diy/pull/30174) | TassioSales |
| 2026-11-24 | Send number and boolean embed config values to the iframe | [#30159](https://github.com/calcom/cal.diy/pull/30159) | Tyagiquamar |
| 2026-11-24 | Pass numeric image sizes to Satori in the OG image renderer | [#30436](https://github.com/calcom/cal.diy/pull/30436) | Meet |
| 2026-11-24 | Resolve overlapping out-of-office entries in a stable order | [#30259](https://github.com/calcom/cal.diy/pull/30259) | Mauro Garcia |
| 2026-11-24 | Use the travel timezone for a 23:59 date override end | [#30128](https://github.com/calcom/cal.diy/pull/30128) | bookingminds |
| 2026-11-24 | Compare the real end of a full-day busy time against now in round-robin | [#30523](https://github.com/calcom/cal.diy/pull/30523) | Suyash Bhattarai |
| 2026-11-24 | Fix the weekday index range check in weekdayToWeekIndex | [#29723](https://github.com/calcom/cal.diy/pull/29723) | aditramdas |
| 2026-11-24 | Require team membership to update a wrong-assignment report | [#30282](https://github.com/calcom/cal.diy/pull/30282) | Aditya |
| 2026-11-24 | Show the sample URL unescaped in the invalid location link error | [#30512](https://github.com/calcom/cal.diy/pull/30512) | cgmuniz |
| 2026-11-24 | Accept bare hostnames in ALLOWED_HOSTNAMES and RESERVED_SUBDOMAINS | [#30377](https://github.com/calcom/cal.diy/pull/30377) | Anurag-S1ngh |
| 2026-11-24 | Strip every non-digit when building the SMS placeholder email | [#30584](https://github.com/calcom/cal.diy/pull/30584) | Aditya Kumar |
| 2026-11-24 | Use WCAG relative luminance in checkWCAGContrastColor | [#30233](https://github.com/calcom/cal.diy/pull/30233) | kwy404 |
| 2026-11-24 | Drop the leading zero for half- and quarter-hour timezone offsets too | [#30589](https://github.com/calcom/cal.diy/pull/30589) | Sanket Mistry |
| 2026-11-24 | Detect a 12-hour locale through Intl resolvedOptions().hour12 | [#30201](https://github.com/calcom/cal.diy/pull/30201) | Gaurav Kumar |
| 2026-11-24 | Render the disabled-app email for event type apps | [#30585](https://github.com/calcom/cal.diy/pull/30585) | farisbasha |
| 2026-11-24 | Clip multi-day events to the day when laying out the weekly view | [#30411](https://github.com/calcom/cal.diy/pull/30411) | OKAN TIKTAS |
| 2026-11-24 | Sync the theme of a reused embed modal | [#30290](https://github.com/calcom/cal.diy/pull/30290) | Scofari Vladimir |
| 2026-11-24 | Use a custom event name as the booking confirmation email subject | [#29666](https://github.com/calcom/cal.diy/pull/29666) | wasimat404 |
| 2026-11-24 | Check team admin rights for team webhooks | [#30223](https://github.com/calcom/cal.diy/pull/30223) | Jan Kahmen |
| 2026-11-24 | Bound outbound webhook and ICS feed requests with a timeout | [#30626](https://github.com/calcom/cal.diy/pull/30626) | Prince Jain |
| 2026-11-24 | Keep repeated query params when redirecting to a dynamic group page | [#28688](https://github.com/calcom/cal.diy/pull/28688) | Akash Santra |
| 2026-11-24 | Return 404 for an unknown rescheduleUid on booking pages | [#30437](https://github.com/calcom/cal.diy/pull/30437) | Meet |
| 2026-11-24 | Raise the body limit for event type updates and explain oversized saves | [#30563](https://github.com/calcom/cal.diy/pull/30563) | Parth Saarthi Chhikara |
| 2026-11-24 | Let the booker return to the current month after the auto-advance | [#29402](https://github.com/calcom/cal.diy/pull/29402) | Sandeep Singh |
| 2026-11-24 | Show the saved title in the event type update toast | [#30301](https://github.com/calcom/cal.diy/pull/30301) | Wojciech Czechowski |
| 2026-11-24 | Check booking access before charging a no-show fee | [#26287](https://github.com/calcom/cal.diy/pull/26287) | Pedro Castro |

## Own changes

29 changes by turingpoint: rebranding, CI, and fixes from our own review.

| Date | Change | Author |
| --- | --- | --- |
| 2026-11-23 | Rebrand to Appoint and turingpoint | Jan Kahmen |
| 2026-11-23 | Replace inherited CI with a minimal workflow | Jan Kahmen |
| 2026-11-23 | Finish rebrand and stop reporting to Cal.com | Jan Kahmen |
| 2026-11-23 | Update footer test for turingpoint links | Jan Kahmen |
| 2026-11-23 | Make the product name and logos configurable | Jan Kahmen |
| 2026-11-23 | Bump Next.js to 16.4.6 for the flagged security advisory | Jan Kahmen |
| 2026-09-17 | tp: turbo im prune-Schritt auf 2.7.1 pinnen (Build-Fix) | Jan Oberbeckmann |
| 2026-09-23 | tp: Absender aller Kunden-Mails auf EMAIL_FROM_NAME | Jan Oberbeckmann |
| 2026-09-23 | tp: Absender der letzten 4 attendee-Templates auf EMAIL_FROM_NAME | Jan Oberbeckmann |
| 2026-10-05 | tp: imageUtils switch typ-weit — sharp 0.35 kennt avif/jpg nicht mehr in FormatEnum | Jan Oberbeckmann |
| 2026-10-14 | tp: Magic-Link-Login (NextAuth email provider) abschalten — umgeht Passwort + 2FA | Jan Oberbeckmann |
| 2026-11-02 | tp: Runtime-Image — node 22, slim runner + apt-get upgrade, npm 11 global, Dev-/Seed-/Codegen-Pakete raus | Jan Oberbeckmann |
| 2026-11-02 | tp: resolutions — Security-Pins (Runde 5) + tsdav-2.0.3-Patch, auf Upstream f972feefa | Jan Oberbeckmann |
| 2026-11-02 | tp: npm/npx aus dem Runtime-Image — start.sh ruft node_modules/.bin direkt | Jan Oberbeckmann |
| 2026-11-02 | tp: sendVerificationRequest — Typ-Cast für nodemailer 10 (eigene Typen), Laufzeit unverändert | Jan Oberbeckmann |
| 2026-11-02 | tp: Dockerfile — Seed/Codegen-Löschung trifft auch das oberste node_modules (find ./node_modules …) | Jan Oberbeckmann |
| 2026-11-23 | tp: next.config — staticPageGenerationTimeout 300 s (Build auf 4-vCPU-Runner-VM) | Jan Oberbeckmann |
| 2026-11-24 | tp: Dockerfile — Branding-Build-Args COMPANY_NAME, SUPPORT_MAIL_ADDRESS, APP_NAME | Jan Oberbeckmann |
| 2026-11-24 | tp: Dockerfile — Logo-Build-Args (NEXT_PUBLIC_LOGO, _DARK, _ICON) | Jan Oberbeckmann |
| 2026-11-24 | Build: CSRF route test uses NextRequest so next build type-checks | Jan Oberbeckmann |
| 2026-11-24 | Reject OAuth callbacks without a signed state in the remaining apps | Jan Kahmen |
| 2026-11-24 | Bound and speed up CalDAV recurring-event expansion | Jan Kahmen |
| 2026-11-24 | Fix type errors in the HIPAA tracker filter and the Unicode password rule | Jan Kahmen |
| 2026-11-24 | Restrict Cal Video recordings and meeting information to the booking's hosts | Jan Kahmen |
| 2026-11-24 | Stop signing recording links with a built-in default secret | Jan Kahmen |
| 2026-11-24 | Check ICS feed URLs against the SSRF rules before fetching them | Jan Kahmen |
| 2026-11-24 | Check the CalDAV server URL against the SSRF rules on setup | Jan Kahmen |
| 2026-11-24 | Rate-limit in process memory when Unkey is not configured | Jan Kahmen |
| 2026-11-24 | Make the in-memory rate limiter compile for the es5 target | Jan Kahmen |

## Changes for Appoint 1.0.0

Made by kreskejo GmbH on the way from the patched Cal.diy to the first Appoint release.

**Project**

- Renamed to Appoint, with neutral defaults for company name, support address, legal links and logos.
- Removed what tied a self-hosted instance to Cal.com: the Cal.com sign-up form, the licence and coupon
  administration calls, redirects to the Cal.com console, fonts and images loaded from cal.com, and help links
  to cal.com (help links now appear only when `NEXT_PUBLIC_HELP_URL` is set).
- CI with dependency audit, lint, unit tests, type-check, browser tests and API tests.
- Contribution rules of our own: contributions are MIT-licensed and every commit is signed off (Developer
  Certificate of Origin), which CI checks on pull requests. The Cal.com changeset release setup and the
  permission document that described features outside this edition are gone.
- Removed leftovers nothing reaches any more: the root scripts for workspaces that do not exist (website,
  console, AI, Swagger) and for Infisical, the development proxy in `apps/api` that forwarded to the
  former API v1, six scripts in `scripts/` nothing calls, the configuration of the unused-translation
  check that pointed at a missing directory, and the environment variables no code reads (24 in
  `.env.example`, 77 in `turbo.json`, one in `app.json`). A `.env` that still sets them keeps working.
- Removed the parts of Cal.com's own business that remained in the web app: the referral programme
  (`/refer`, its token route and navigation entry, the sign-up tracking that only ran on cal.com, the
  proxy path to api.dub.co), the organisation upgrade page (`/upgrade`), the feedback procedure and
  the two helpers that sent feedback to Formbricks without any caller, and the unused Retell request
  helper with its test settings. In-app Formbricks surveys, the Dub link shortener and the Dub and
  Retell AI apps in the app store are unchanged. Gone with them: @dub/analytics, @dub/embed-core,
  @dub/embed-react, retell-sdk, @formbricks/api, passport-jwt, c8 and i18n-unused.
- Removed 126 source files that nothing imports, in the web app and in the packages `features`, `trpc`,
  `lib`, `app-store` and `emails`: components, hooks, helpers, input schemas and containers left over
  from teams, organisations, onboarding of members and billing. Found with knip and confirmed one by
  one by searching the whole repository for the file's name; the API and the platform packages were
  searched but not cleaned.
- Removed 1765 of the 4711 translation keys, from all 44 languages and from the translation lock file
  (63 000 lines). A key stayed when its name appears anywhere in the source, when it is the plural form
  of such a key, when it starts or ends with a piece some code assembles keys from, or when it is a
  single word. What went described teams, organisations, workflows, routing forms, billing and other
  features outside this edition. A key that code builds in a way this search did not see would now show
  as its raw name; none was found in the unit tests.
- The checks on GitHub ran for the first time and four of their jobs failed for reasons of their own.
  49 test files did not load on a fresh install: prismock, the in-memory database of the tests, loads
  `.prisma/client/default`, which Prisma 7 no longer generates, and it only ever worked where an older
  install had left the file behind. The tests now put a stub in its place
  (`packages/testing/src/lib/__mocks__/prismaClientStub.cjs`). In the workflow, the encryption key of
  the browser tests had 33 characters instead of 32, which broke the two tests that set up two-factor
  sign-in; the type check of the integrations called a compiler the package does not have; and the
  Docker job ran out of disk, so it now removes preinstalled tools it does not use first.
- Removed 21 dependencies no file in the repository names, 39 packages less in the lockfile: from the
  web app `backblaze-b2`, `micro`, `openid-client`, `react-phone-number-input`, `module-alias`,
  `autoprefixer`, `dotenv-cli`, `env-cmd`, `@vercel/og` and two type packages; `@vercel/og` from `lib`,
  `p-limit` from `features`, `node-schedule` from the Zapier and Make integrations,
  `@webbtc/webln-types` from Alby, `@radix-ui/react-portal` from `ui` and `autoprefixer` from the embed.
  The web app's social image route took its types from `satori`, which only came along with
  `@vercel/og`; it is now a dependency in its own right. knip named 174 candidates, most of them used
  through configuration, style sheets or scripts; the API and the platform packages were left alone.
- Removed 142 declarations nothing uses, 1570 lines in 88 files of the web app and of the packages
  `features`, `lib`, `trpc`, `prisma`, `app-store`, `emails` and `ui`: exported functions, schemas,
  types and constants whose name appears exactly once in the repository, namely where they are
  declared, and the imports and local types only they needed. knip reported 915 unused exports; the
  others are used inside their own file or share their name with something else and stayed.
- The end-to-end tests of the API allow 30 seconds for a test or a setup step instead of jest's five.
  On the first complete run on GitHub one suite of 43 did not get its application and fixtures built
  in time, and its 73 tests failed for that reason alone.
- The checks run on the developer's machine, not on GitHub: `scripts/ci-local.sh` runs the stages of
  the workflow (audit, lint, types, unit tests, and with `all` the API and browser tests, for which it
  starts a database, Redis and a mail catcher in Docker and removes them again). It passes its
  settings in the environment and never writes `.env`. A test runner gets two to four processes and a stage
  70 % of the machine's memory: with one process per processor the first complete run took the machine
  down. GitHub Actions is switched off for the
  repository; the workflow file stays for the day it is wanted.
- Three unit tests failed now and then for reasons that had nothing to do with what they test. The
  embed starts a timer that reads `document` every 50 ms; it outlived the test file's document and
  failed the whole run, so the test stops it at its end. The test for a calendar series ical.js cannot
  expand ran into the five seconds a lookup may take when the machine was busy; its clock now stands
  still. The comparison of native dates with dayjs no longer asserts which one is faster.
- Removed 33 files of the API and of the platform packages that nothing imports: modules, guards,
  decorators, input and output classes and test fixtures left over from teams, organisations and
  managed users. Found with knip and confirmed by searching the whole repository for each file's name.
- Migration `20261129120000_drop_unused_billing_dsync_and_denormalized_tables` drops ten tables no code
  reads or writes: `TeamBilling`, `OrganizationBilling`, `OrganizationOnboarding`,
  `ManagedOrganization`, `MonthlyProration`, `SeatChangeLog`, `DSyncData`, `DSyncTeamGroupMapping`,
  `CalAiPhoneNumber` and `BookingDenormalized`, with the five enums only they used. **Their rows are
  lost** when an existing Cal.diy database is brought to this version. `BookingDenormalized` was a copy
  of the bookings for the removed insights, kept current by six triggers on `Booking`, `EventType` and
  `users`; the triggers, their eight functions and the view `BookingTimeStatusDenormalized` go with
  it, so a booking no longer writes a second row nobody reads. `AttributeToUser` keeps its two
  directory sync columns, without the foreign keys.
- Migration `20261129130000_drop_unused_attribute_sync_notes_and_cache_tables` drops seven more tables
  no code reads or writes: `IntegrationAttributeSync`, `AttributeSyncRule`,
  `AttributeSyncFieldMapping`, `BookingInternalNote`, `RolePermission`, `CalendarCache` and
  `WatchlistEventAudit`, and the view `BookingTimeStatus`. **Their rows are lost** as well. The only
  code that named any of them was one lookup of credentials that selected the attribute sync of each
  credential and never used it.
- Removed 48 more declarations nothing uses, 14 of them in the API, by the same rule as before (the
  name appears only where it is declared), and from the API the dependencies `@sentry/node` (which
  `@sentry/nestjs` brings itself), `source-map-support` and `ts-loader`, which no file or script names.
- Went through the tests that were switched off. Twelve run again: eleven unit tests and one
  end-to-end test of the API passed as soon as they were enabled. 37 unit tests were removed, with two
  test files that held nothing else: they tested teams and round robin, which this edition does not
  have, or referred to code that is gone. Two stay skipped with a note, because their failure may be a
  defect: a recurring booking goes through although its second slot is taken, and the test for a
  yearly booking limit misses a mail. The browser tests and the API test that were enabled on trial
  failed and are skipped as before; the other skips wait for Stripe, Google or Daily credentials.
- Lint: the rules `useImportExtensions` and `noUnresolvedImports` are off. The first asked for file
  extensions in 3372 imports, which the bundler-style module resolution of this repository does not
  use; the second cannot follow the workspace aliases, and the compiler checks the same thing.
  Unused imports were removed from 115 files.
- `jotai` is back on 2.20.3. Nothing here imports it; it is there for `@daily-co/daily-react`, which
  asks for version 2.
- Looked into the tests that stayed skipped. The two unit tests that might have shown a defect did
  not: the test for the yearly booking limit used a matcher that cannot compare objects, and it passes
  with the right one; the test that expected a recurring booking to fail when its second date is taken
  contradicted the service, which checks the first date only on purpose, and was removed. Seven
  browser tests run again: the four for booking limits per day, week, month and year (the reschedule
  link was looked for in markup that has changed, and the check of the following month ran after a
  step that removes a booking), signing out through the menu (stale test id), removing one of several
  locations and sending the verification link again (both raced with the page or the mail). Removed
  the tests for the conferencing app Around, which is not in the app store, and for a booking page on
  an organisation's domain. Two tests of the profile's e-mail verification stay skipped: they fail
  for reasons not yet found.

**Web app**

- A session update can no longer change which user the session token stands for (account takeover).
- The success redirect URL of an event type, the exit URL of a video call and the redirect URI of an OAuth
  client are checked for their scheme when saved and again before the browser follows them. They used to
  accept `javascript:` URLs, which ran as script in the application for whoever booked or approved.
- Analytics apps on the public booking page: values put into the inline script were already escaped, but
  the address of the script itself came unchecked from a field of the event type (Plausible, Umami,
  Databuddy, Matomo, and the API host of PostHog). Any signed-in user could have every visitor of their
  booking page run a script of their choice in the application, with a `data:` URL or simply their own
  host. These fields now accept only the provider's origin or one listed in
  `NEXT_PUBLIC_ANALYTICS_ALLOWED_ORIGINS`, when the event type is saved and again when the page renders.
  Self-hosted analytics therefore need that setting.
- Requests to private and loopback addresses are refused by default (`SSRF_ALLOW_PRIVATE_NETWORKS`), and
  webhook targets are checked at the moment of sending, not only when saved.
- Refusals reach the client as 401, 403 or 404. Several used to arrive as server errors with internal text.
- The event type update takes only the fields of its schema.
- One call to a server procedure may carry at most 50 000 list elements (`TRPC_MAX_INPUT_ARRAY_ITEMS`) and
  is refused before any schema runs. zod below 4.6.6 builds one issue per failing element without a cap
  (GHSA-mrhx-c7xc-m3w5): a 1 MB body of failing elements cost 144 MB and 1.3 s here, 4 MB cost 549 MB.
- CalDAV: when the server's `calendar-multiget` returns no object for a booking, the event is read directly
  from its address. Without this a cancelled or rescheduled booking kept its event in the host's calendar
  (seen with Stalwart), where it went on blocking the slot. Covered by unit tests against a simulated
  server, not against a real one.

**Dependencies**

- Removed 20 packages nothing uses and three empty type stubs, pinned the two that followed `latest`.
- Raised 195 direct dependencies to the newest release of their major version that was at least two
  weeks old. Held back where the newer release broke types or behaviour: react-select, react-hook-form,
  @tanstack/react-query, @nestjs/throttler, city-timezones and a few more.
- zod 4.6.7 instead of zod 3, which closes GHSA-mrhx-c7xc-m3w5 in the application, with
  react-hook-form 7.91 and @hookform/resolvers 5 (the old resolver does not read zod 4 errors, forms
  would have stopped showing validation messages). Behaviour that zod 4 changes was pinned to what it was:
  a default inside an optional field was never applied by zod 3 and is not applied now. What does change
  is the wording of zod's own messages ("Invalid input: expected string, received undefined" where it
  said "Required").
- tRPC 11.28 instead of the beta of version 11 the project was pinned to, with @tanstack/react-query
  5.107. The data transformer moved from the client into its links.
- React 19.3 instead of React 18, which Next.js 16 only supports as deprecated. With it react-select
  5.10, framer-motion 12, cmdk 1.1, kbar 1.0, react-inlinesvg 4.6 and @base-ui/react 1.9. The command
  menu's items were unclickable under cmdk 1 until their disabled style looked at the attribute's value.
- Prisma 7.10 instead of 6. The connection URLs moved from `schema.prisma` to
  `packages/prisma/prisma.config.ts`, which also loads `.env` (the Prisma CLI no longer does), and the
  container start script passes that file to `prisma migrate deploy`. prismock, the in-memory database of
  the tests, is redirected to the entry point Prisma 7 kept.
- API v2 on NestJS 11 (Express 5) and Sentry 11 instead of NestJS 10 and Sentry 9. Express 5 leaves
  the body of a request without one undefined and does not parse `ids[]=1` into an array by default; both
  are set back to what the API documents. NestJS 12 was left out: the Redis storage of the rate limiter
  is not released for it yet.
- jose 6, bcryptjs 3 and otplib 13. otplib 13 is a rewrite, so the two-factor and e-mail code checks in
  `packages/lib/totp.ts` are rewritten on it and tested against the RFC 6238 vectors. The authenticator
  entry is issued under the app's name instead of "Cal". cookie stays at 1.1: version 2 only ships
  through `exports`, which the TypeScript module resolution in use ("node") cannot read.
- Test and build tooling on current major versions: Jest 30, Vitest 5, Vite 8, jsdom 31, msw 3, Biome 2.6
  and others. The stricter runners found tests that did not await their promise assertions and mocks
  written inside single tests although they apply to the whole file; both are corrected. Biome found
  three malformed class names in the web app.
- The remaining runtime libraries on current versions, among them zustand 5, short-uuid 6, uuid 14,
  jimp 1, queue 7, svix 2, superjson 2, ical.js 2, node-ical 0.27, next-themes 0.4 and lucide 1. What
  that changed in the code:
  - ical.js 2 reads the trailing Z of a time string as UTC. The ICS feed service started the iteration
    over a recurring event from such a string, so every occurrence was taken as UTC and was an hour off
    after a daylight-saving change. The iteration now starts in the event's own zone.
  - svix 2 only checks the signature of a webhook and no longer returns the payload; the Alby webhook
    reads the body itself after the check. A changed body and a wrong signature are still refused.
  - zustand 5 no longer takes a comparison function in its plain hooks. The stores use the variants
    from `zustand/traditional`, which keep the earlier behaviour.
  - uuid, raw-body, queue, entities, svix and superjson ship as ES modules only. The platform libraries
    compile them into their bundle, because the API's tests load that bundle through Jest. The API
    itself creates ids with Node's `randomUUID` and no longer depends on uuid; for next-auth, which
    requires uuid, the API tests use a stand-in (`apps/api/v2/test/shims/uuid.cjs`).
  - lucide 1 dropped its brand icons. Of `github` and `trello` only the second was in use, for the
    preview tab of the embed dialog; it shows `layout-dashboard` now.
- The editor and the date pickers on current versions: Lexical 0.53 (from 0.9), react-day-picker 10 (from
  8) and date-fns 4.
  - Lexical now writes formatted text with two tags (`<b><strong>`). Turned into Markdown that gave
    `****bold****` and would have started to store italics, which the conversion leaves out on purpose.
    `normalizeEditorHtml` drops the added tags, so what is stored stays what it was. The custom variable
    node got the `importJSON` method the new version asks for.
  - `Calendar` is rewritten on the new markup of react-day-picker and keeps its own interface
    (`fromDate`, `toDate`, `initialFocus`) and the button names the browser tests use. The new version
    keeps a selection of its own unless it is given an `onSelect`; without that it showed another range
    than the one chosen. A test covers this now.
  - A second date picker in the web app was not used anywhere. It is removed together with
    react-calendar, react-date-picker and their styles. react-error-boundary, which only came along with
    the old Lexical, is a declared dependency now.
  - @nestjs/swagger in the platform types follows the API to version 11.
- Clients of integrations on current versions: SAML Jackson 26, googleapis 190 with @googleapis/calendar,
  /admin and /oauth2, google-auth-library 11, @sendgrid/client 8, retell-sdk 6, dub 0.75,
  ews-javascript-api 0.15, the SOQL parser 8 and @formbricks/js 5. They compile and pass the unit tests
  without a change to the code; none of them was run against the service it talks to (see "Known gaps").
  The avatar lookup at sign-up used node-fetch without declaring it and uses the built-in `fetch` now.
- TypeScript 6.0.3 (from 5.9). Version 6 changes several defaults and warns about options that stop
  working in 7, so the settings are cleaned up instead of silencing the warnings:
  - `baseUrl` is gone from all 16 configurations; path mappings are written relative to their file.
    Imports that only worked through `baseUrl` (`app/…` in the web app, `test/…` in the API) have a
    mapping of their own; four browser test files that imported `playwright/…` and meant their own
    folder use relative paths.
  - No configuration targets ES5 any more. They target ES2021, which keeps the old treatment of class
    fields (ES2022 would change what the compiler writes for the API's data classes).
  - The CommonJS packages of the platform resolve modules like the rest (`bundler`).
  - `rootDir` is stated wherever files are written, so the layout of the build output is unchanged
    (checked for the API, the embeds and the tRPC types). `types: ["*"]` keeps loading the installed
    type packages, which version 6 no longer does on its own.
  - `@calcom/platform-libraries` lists `types` first in its export map, and the API maps the package to
    its source like its sub-paths.
- dayjs 1.11.23 (from 1.11.4) and libphonenumber-js 1.13.16, each with its patch carried over. The new
  dayjs parses about six times faster; a test that demanded dayjs to be five times slower than the
  native `Date` was adjusted. Four patch files that no longer patched anything are removed.
- No component is defined inside another component any more (about 30 places). React treats such a
  component as a new one on every render of its parent, rebuilds it and drops its state. The dialog for
  marking attendees as no-show lost the boxes ticked so far that way; it is defined on its own now. The
  others became render functions or moved to the top of their file; two sets of react-select components
  that need props are memoised. Biome reports new cases as errors again, test files excepted.
- Playwright 1.65 (from 1.57) for the browser tests, and the documentation app on Next 16 and
  TypeScript 6 like the rest.
- The Docker image builds again. Since the tooling update a clean install failed, in the image and in any
  fresh checkout, while all checks stayed green because they ran on a machine that still had the built
  files of an earlier install:
  - `packages/prisma/.env` was a symlink to the `.env` of the root, which the image does not have; the
    newer turbo stops at a link that points nowhere. The link is gone and `prisma.config.ts` loads the
    file itself, from its own folder or from the root.
  - `@calcom/platform-enums` imported a type from `@calcom/platform-types`, which imports the enums.
    Older TypeScript fell back to the sources; with the current resolution each needed the other one
    built first. The type is spelled out in the enums package, and `post-install` now runs in the order
    of the declared dependencies (`^post-install`).
  - The Dockerfile used a fixed older turbo for `turbo prune`; it uses the version of the repository.
    When an install script fails, the build log now shows its output.
  CI builds the image up to and including the install (the new `deps` stage of the Dockerfile), and
  `packages/platform/buildIntegrity.test.ts` checks the three causes directly. The whole image was built
  and started against an empty database by hand; CI does not build it, it needs about 27 GB of disk.
- The two example apps (`example-apps/credential-sync` and `packages/platform/examples/base`) are removed,
  with the guide that only set the second one up. They were not shipped, could not be started without
  platform keys and were the last places on Next 15 and Prisma 6.
- The QR code app encodes the booking address before it hands it to the QR service. Unencoded, everything
  after the first `&` of the address was taken as a parameter of the service and was missing in the code.
- A guest who cancels a seat no longer gets "not found" for a cancellation that went through. The seat
  and the attendee were deleted side by side, and deleting the attendee removes the seat with it; when
  that was first, the other delete found nothing (10 of 300 tries against the test database), the request
  ended with 404 and the e-mails and webhooks of the cancellation were not sent. Both are now deleted in
  order in one transaction. This was behind one of the browser tests that failed now and then.
- tsdav 2.5.0 instead of the patched 2.0.3. The new version places the `expand` element where the patch
  put it, so the patch is gone. `packages/lib/CalendarService.live.test.ts` runs the calendar service
  against a real CalDAV server (list, book, busy times of a recurring series, move, remove) and is skipped
  unless a server is named. It passed against Stalwart 1.2.1 with the patched 2.0.3 and with 2.5.0, and
  fails with the unpatched 2.0.3. tsdav 2.5 uses the `fetch` of Node instead of cross-fetch.
- CI writes a software bill of materials (CycloneDX 1.6, JSON) for the web app and for the API and keeps
  both as build artifacts.
- A browser test covers GHSA-vgj7-76cw-h6f8 (a tracking id written into the inline script of an analytics
  app): four values that would leave the string arrive in the script as plain text, and the test first
  shows that the same value does run when the script is built without the escaping.
- TypeScript resolves modules the way bundlers do (`moduleResolution: "bundler"`) instead of the old
  Node way, which could not read packages that ship through `exports` only. The four small packages the
  API loads as CommonJS keep their own setting. With it: cookie 2, i18next 27 and react-i18next 18.
- The timezone select builds its option list itself (`packages/lib/timezoneOptions.ts`) and no longer
  depends on react-timezone-select. The library's newer versions merge all zones that share an offset
  and show a chosen zone as another city with the same offset. A zone the timezone data does not know is
  left out instead of taking the page down, and city-timezones could go to 1.3.
- The migration `20250502154530900_add_login_overlay` is back to its upstream text. It had been edited
  during the rename, which changes its checksum for databases that already applied it.

**API v2**

- The event type update of the atoms endpoints rejects unknown fields (it allowed writing any column,
  including relations, which led to administrator rights).
- Google Calendar events by id, the default schedule, booking locations and verified e-mail addresses are
  checked against the calling user.
- A reschedule acts as the host only when the request is authenticated as the host. Naming the host's
  e-mail address is not enough.
- OAuth callbacks redirect only to the web app or to an origin listed in `API_ALLOWED_REDIRECT_ORIGINS`, and
  the `state` of the connect flows is sealed.
- The callbacks of the connect flows (calendar, conferencing, Stripe) are tied to the browser that started
  the flow. The API has no session with the browser that returns from the provider, so it could not tell
  whether the person who gave consent there was the one who started the flow: someone could start a flow
  for their own account, pass the provider's address on, and have the other person's calendar connected to
  their account. A callback now first sends the browser to the web app (`/api/oauth/connect-confirm`) with a
  sealed ticket, the web app answers with a sealed statement of who is signed in, and the callback goes on
  only when that user owns the access token the flow was started with. The provider's code does not travel
  in the clear on the way. Installations whose users never sign in to the web app (managed users of a
  platform client) cannot pass and can set `API_OAUTH_SKIP_SESSION_BINDING=1`; the gap is then open for them.
- Third-party OAuth tokens are held to the scopes the user granted, expired access and refresh tokens no
  longer identify a user, and `@MembershipRoles` is enforced on the OAuth client routes.
- Public routes are rate limited by client address (`API_TRUST_PROXY`), not by headers the caller chooses.
- The API builds and its end-to-end suite runs again.

**Platform packages**

- The booker atom follows a success redirect only to http(s) URLs and honours `preventEventTypeRedirect`
  for recurring bookings too.
- Images and fallback URLs no longer point at app.cal.com.
- A first-time visitor could see the slot they had just chosen as "no longer available", with the
  confirm button disabled. The server tells a browser's own reservation from other people's by the `uid`
  cookie, and the first reservation is what sets it. A schedule request that was under way without the
  cookie saw the fresh reservation as someone else's and left the slot out. After the reservation that
  gave it the cookie, the booking page now gives up a schedule request that is still under way and asks
  again. This was the cause of the browser test "Book on column layout" failing now and then: 2 of 100 runs
  in the afternoon, 8 of 24 in the evening under Node 24, 0 of 120 with the correction. Why the rate
  differed between the two measurements was not examined.
- `yarn lint` also runs the linter over the whole repository and fails on errors; before, only the
  packages with a lint script of their own were checked. The 24 errors this showed are gone: the custom
  Tailwind variants use `@custom-variant`, the generated `packages/platform/atoms/globals.css` is left
  out, a `switch` case got its `break`, and imports across package borders were replaced or, in one
  inherited place, marked.
- Packages with advisories were raised where a corrected version at least two weeks old fits the range of
  what depends on them: hono, @hono/node-server, node-forge, fast-uri, ip-address, fflate, moment, mermaid,
  postcss-selector-parser, @babel/core, diff, baseline-browser-mapping, @ungap/structured-clone and others.
  `yarn npm audit` went from 71 entries to 34, and to 32 with two more pins: @opentelemetry/core 2.8.0
  for the copy that @boxyhq/metrics brings (the SAML library's metrics export; an export to a local
  collector was run before and after over HTTP, and after over gRPC) and fflate 0.7.5 for satori (a preview image rendered with a WOFF
  font is identical before and after).
- GitHub Actions `checkout`, `setup-node` and `upload-artifact` 7 instead of 4. Version 4 runs on Node 20,
  which the runners are retiring. None of the changes in versions 5 to 7 touches an option the workflow
  sets; the workflow itself has not run with them yet.
- Node.js 24 instead of 22 in the images, in CI and in the type definitions. Node 22 leaves maintenance in
  spring 2027. All test suites ran under 24.22.3. Both images were built with it and started against an
  empty database: all migrations apply, the API answers its health check, the web app refuses a
  placeholder or short secret and otherwise serves the setup wizard. The web app was started on the
  runtime base (slim, without npm) with the runtime stage's clean-up applied, but from mounts of the
  build stage: the build machine had no room for the copy that makes the final image.
- htmlparser2 10.1.0 for the API's tests instead of 8.0.2. It is the newest version Jest can load;
  11 and 12 ship as ES modules only. The application itself uses 12 through sanitize-html.
- Switching on two-factor authentication ends every other session of the account, so a session someone
  opened with the password alone does not outlive it. The browser that switched it on gets a new session
  cookie and stays signed in (`packages/features/auth/lib/endOtherUserSessions.ts`). Run against a
  running instance with two sessions of one user.
- API keys are rate limited per owner: all keys of a user, or of a team, share one counter. A counter
  per key was no limit, since a user can create any number of keys. A key that was given limits of its
  own in the database keeps its own counter. Whoever runs several integrations on separate keys now
  shares 120 requests a minute between them (`RATE_LIMIT_DEFAULT_LIMIT_API_KEY`).
- An integration test of the booking list still created users without a confirmed address and failed
  since the audit: attendee bookings are only shown for a confirmed address. The test confirms the
  addresses and checks the unconfirmed case as well.
- Checked against a running instance after the audit: a two-factor secret and backup codes stored in
  the old CBC form still sign in, and a used backup code is written back in the new form.
- Tests for the tRPC routers `viewer/auth` (unit) and `viewer/apiKeys` (against the database: a key is only
  read, changed or deleted for its owner, and team keys need an admin). CI runs both.
- A booking is refused again while the host's calendar cannot be read. The change "Keep user availability
  when an external calendar fetch fails" (taken on 2026-11-24) also applied when a booking was accepted: a
  time that looked free here but was taken in the unreachable calendar got booked a second time. Slots are
  still shown from the known bookings in that case; the booking itself now answers that nobody is
  available. Whoever prefers bookings to go through blind can remove the check on `mode` in
  `getUserAvailability`.
- The database integration tests (`*.integration-test.ts`, 17 files) run in CI. They were never part of it,
  and four of them failed: two needed users from the seed, one created bookings without a uid and counted
  tasks of other tests, and one showed the calendar behaviour described in the entry above.
- The seed scripts take their UUIDs from Node. short-uuid 6 no longer exports `uuid`, so `yarn db-seed`
  stopped with an error after the update; the scripts are not covered by the type check.
- The API is compiled against the ES2023 library types. Until now Node's own type package supplied
  `Array.prototype.at` and similar; the one for Node 24 no longer does.

- Schedule updates preserve weekly hours and dated overrides independently. An empty list clears only the supplied group.
- Reschedule requests save cancellation and a delivery task together. The booking dialog reports pending delivery, and the task worker retries failed calendar, mail and webhook steps.
- When an organizer merges two seated bookings, both rows are locked before counting seats. Moving attendees and cancelling the source now commit together.
- Recurrences keep local time across clock changes, and calendar downloads use the booking's existing calendar UID and meeting location.
- An out-of-office entry without a forwarding target can overlap a colleague's redirect to that user.
- Three points the audit of November 2026 had left open are closed:
  - The rolling booking window ("the next N bookable days") is checked when a booking is created. Before,
    only the slot list respected it, and a booking request could name any date up to the 61-day cap. The
    booking now asks the slot service which days before the requested one are bookable and refuses a start
    after the Nth of them. Event types with another kind of window are not affected; for a rolling window
    the booking costs one more availability lookup.
  - A hidden event type that has private links is booked through those links only. Its direct address
    answers 404 and a booking without a valid link is refused, so the expiry date and the usage limit of the
    links can no longer be bypassed. The owner and the hosts can still open and book it, and existing
    bookings can still be moved. A hidden event type without private links and a listed one with links
    behave as before.
  - The permissions of a platform OAuth client now cover the webhook, calendar and conferencing routes of
    the API. No permission of their own exists for them, so the nearest existing ones are used: `APPS_READ`
    and `APPS_WRITE` for calendars, selected and destination calendars and conferencing apps, `BOOKING_READ`
    for a user's webhooks (a webhook hands booking data to an address of the caller's choice), and
    `EVENT_TYPE_READ` or `EVENT_TYPE_WRITE` together with `BOOKING_READ` for the webhooks of an event type.
    API keys and signed-in users are not affected. An OAuth client that used these routes without the
    permission gets 403 until the permission is added to it.
- The Docker image switches off the usage reporting of Turborepo (`TURBO_TELEMETRY_DISABLED`). The web app is
  started through it, and it reported to its maker on every start.
- Release rehearsal behind a reverse proxy: the image built from this tree ran behind nginx, which appends
  to `x-forwarded-for`. The 598 migrations applied to an empty PostgreSQL 16, the run-time address replaced
  the one compiled in, set-up, sign-in, slot list, booking and the booking mails worked through the proxy,
  and the login limit held against requests that forged `x-forwarded-for`. The rolling window and the rule
  for hidden event types answered as described above. No public instance and no provider account took part.
- The self-hosting documentation no longer sends readers to Cal.com for sales, sign-up and support, and no
  longer speaks in Cal.com's name. The API reference no longer links to guides on cal.com and its examples
  use neutral addresses. The scripts that published `@calcom/platform-libraries` to npm are removed and the
  package is marked private; the API takes it from the workspace.

## Changes for Appoint 1.0.1

Made by kreskejo GmbH after the 1.0.0 release.

- The six-digit code that proves an e-mail address is derived with HMAC-SHA256, keyed with
  `CALENDSO_ENCRYPTION_KEY` (`packages/lib/emailVerificationSecret.ts`). Cal.diy took the MD5 digest of the
  address followed by the key. A missing key is now an error where it used to give a code that followed
  from the address alone. Codes sent before the update stop working; they last 15 minutes.
- The Exchange calendar with NTLM sign-in checks the certificate of the server. Cal.diy switched the check
  off for this connection, so someone on the network path could read the user name and password. A server
  whose certificate comes from an internal authority needs `NODE_EXTRA_CA_CERTS`.
- Dependencies raised for advisories published around the 1.0.0 release: `cross-spawn` 6.0.10 and 7.1.2
  (CVE-2026-137199), `websocket-driver` 0.8.3 (CVE-2026-140004), `ws` 7.5.14 and 8.23.1 (CVE-2026-140009),
  `tar` 8.0.5 (used by `node-gyp` during installation), `minimatch` 11.0.10 and `dompurify` 3.5.1
  (GHSA-hrxw-jjj6-2g2j). Apart from `dompurify` they arrive through build tools, the test environment and
  the Salesforce client; the audit of `scripts/ci-local.sh` is clean again.
- The test for the weekly duration limit in `apps/web/test/lib/getSchedule.test.ts` runs at a fixed date.
  It used the real date and failed from Wednesday to Saturday, when the days it looked at crossed into the
  next week.
- The published image takes its branding from the container's environment. `NEXT_PUBLIC_APP_NAME`,
  `NEXT_PUBLIC_COMPANY_NAME`, `NEXT_PUBLIC_SUPPORT_MAIL_ADDRESS`, `NEXT_PUBLIC_WEBSITE_TERMS_URL`,
  `NEXT_PUBLIC_WEBSITE_PRIVACY_POLICY_URL`, `NEXT_PUBLIC_HELP_URL` and the three `NEXT_PUBLIC_LOGO*` variables
  were fixed when the image was built, so the image of 1.0.0 showed "Appoint" and "kreskejo GmbH" and no
  legal links whatever the container was given. Without build arguments the `Dockerfile` now builds with a
  placeholder for each of them, and `scripts/start.sh` replaces the placeholders on start the way it
  already replaced the address: with the value of the environment, or with the default when the variable
  is not set (an unset link becomes empty and stays hidden). `scripts/replace-placeholder.sh` has a strict
  mode for this that allows an empty value and refuses `" ' \ ` $ < >` and control characters, because the
  value is written into JavaScript, JSON and HTML as it is. A build argument still fixes a value in the
  image, so `docker-compose.yml` builds as before.

## Changes for Appoint 1.0.2

- Cancelling or rescheduling a booking removes or updates the event in a CalDAV calendar again. tsdav 2.5
  throws `Collection query failed: 404` when the `calendar-multiget` reports the requested object as not
  found, and that is the answer of every calendar of the account that does not hold the event (Stalwart
  answers so). `getEventsByUID` asked the calendars one by one and stopped at the first such answer, so the
  direct read of the object never ran and the event stayed in the calendar. It now treats the error as "not
  in this calendar" and reads the object directly; other multiget failures fall back to the direct read
  too and are logged as a warning. Tests in `packages/lib/CalendarService.directRead.test.ts`.
- `turbo.json` passes the runtime settings that came with the security work to the web app:
  `SSRF_ALLOW_PRIVATE_NETWORKS`, `TRPC_MAX_INPUT_ARRAY_ITEMS`, `TRPC_MAX_BATCH_SIZE`, `WEB_TRUST_PROXY_HOPS`,
  `WEB_CLIENT_IP_HEADER`, `API_MAX_REQUEST_BODY_BYTES` and `ALLOW_E2E_FLAG_IN_PRODUCTION`. The image starts
  the app through `turbo run start`, which runs in strict mode and hands a task only the variables
  `turbo.json` names, so setting them on the container had no effect. A CalDAV server in the operator's own
  network stayed blocked although `SSRF_ALLOW_PRIVATE_NETWORKS=true` was set.
- The web and documentation apps use Next.js 16.5.1. The bundle analyzer and third-party integrations
  move with it. The API and platform types use NestJS 11.2.12. The API declared `qs` 6.17.1 but the
  root resolution forced 6.16.1. Both now specify 6.17.2.
- Updated tsdav to 2.5.2, sharp to 0.35.6, Nodemailer to 10.6.7 and Axios to 1.22.0. The lockfile
  also brings `ws` to 7.5.15 and 8.23.2, `tar` to 8.1.8 and the 10.x and 11.x versions of
  `minimatch` to 10.2.6 and 11.0.13.
- Vitest, its UI and coverage provider use 5.1.2. The workspace and the Docker build both use
  Turborepo 2.11.14.
- Nextra's documentation layout separates `children` from its theme settings before validating them.
  The schema still required `children`, so prerendering failed. A Yarn patch for `nextra-theme-docs`
  4.6.1 omits that field when validating the settings. The layout renders the children separately.

## Changes for Appoint 1.0.3

- Updated 121 direct dependencies across the workspace. The web app, documentation, bundle analyzer
  and Next.js integrations use 16.5.3. NestJS core uses 11.2.14. The Redis storage adapter still
  requires NestJS 11 or earlier.
- The API uses googleapis 191.0.0. Google clients that accept google-auth-library 11 now share
  11.4.1 so they agree on the OAuth client type. The Dub 0.75.1 SDK calls the lead identifier
  `customerExternalId`. The app passes the same identifier or email address as before.
- The four tRPC packages use 11.28.5 to match the React Query adapter. The Unkey client stays at
  2.1.4 because version 3 limits windows to 24 hours and Appoint uses a 30-day SMS window.
  Kysely stays on the CommonJS-compatible 0.28 line and moves to 0.28.21.
- Updated Yarn to 4.19.0, Turborepo to 2.11.17, Biome to 2.6.11 and Playwright to 1.66.1.
  The phone number library patch applies to libphonenumber-js 1.13.19.
- Regenerated the 154 icons with lucide-static 1.94.0. The icon generator now sends only the
  TypeScript manifest to Biome. Biome rejected the generated SVG and stopped the web build.
- The web Dockerfile no longer runs a separate Turborepo prune whose output went unused.
  The runtime files come from the build tree after removing caches, API sources and development
  tools. The final image still starts from the slim Node.js 24 base.

## Changes for Appoint 1.0.4

- Updated 56 direct dependencies across the workspace. The web app and authentication package
  now use [Nodemailer 10.6.11](https://github.com/nodemailer/nodemailer/releases/tag/v10.6.11).
  This includes the address parsing changes in
  [10.6.9](https://github.com/nodemailer/nodemailer/releases/tag/v10.6.9). The move to 11,
  which also changes how SMTP options are interpreted, is separate.
- Updated [DOMPurify to 3.5.2](https://github.com/cure53/DOMPurify/releases/tag/3.5.2)
  and [markdown-it to 15.2.1](https://github.com/markdown-it/markdown-it/blob/15.2.1/CHANGELOG.md).
  The lockfile uses [ws 7.5.16](https://github.com/websockets/ws/releases/tag/7.5.16) and
  [8.23.4](https://github.com/websockets/ws/releases/tag/8.23.4), including the range
  `^8.23.0` that previously resolved to 8.23.2. Updated socket.io-parser to 4.2.8.
- CalDAV uses [tsdav 2.5.3](https://github.com/natelindev/tsdav/releases/tag/v2.5.3).
  The live test now selects a destination calendar when creating the event and checks the updated
  event URL. It used to write the booking to every calendar but expect a single update.
  Booking and email packages use short-uuid 7.0.1. NestJS stays on the 11.x line with
  11.2.15. Prisma CLI, Client and PostgreSQL adapter stay together on 7.10.1.
- The tRPC packages move together to [11.28.6](https://github.com/trpc/trpc/releases/tag/v11.28.6).
  The existing React Query adapter is deprecated upstream and receives bug fixes only.
  Switching to the TanStack adapter requires a separate migration.
- Updated Biome to 2.6.12, Vite to 8.4.6, webpack to 5.114.4, tar to 8.2.1 and
  the 11.x versions of minimatch to 11.0.27.

## Security audit, November 2026

A full audit of the web app, the API and the integrations (every route, procedure and outbound request, tested
against a running instance) and the fixes for what it found. Each fix has a test unless noted.

**Accounts and sessions**

- Password reset links were predictable. Their only secret was the row id, a cuid, which Prisma builds from
  `Math.random`: after six reset mails to accounts of their own, an attacker could compute the link of any
  other account and set its password. The link now carries 32 random bytes and the database stores only their
  SHA-256 (migration `20261127120000_reset_token_hash_and_session_invalidation`). Links mailed before the
  update stop working.
- Encryption with `CALENDSO_ENCRYPTION_KEY` was AES-256-CBC without integrity protection, and `/api/link`
  told a caller whether the padding of a token was valid. That let anyone decrypt stored values (for example
  a 2FA secret obtained through another flaw) and forge accept and reject links. New values are written with
  AES-256-GCM under a derived key; stored values in the old form are still read. Values that arrive with a
  request are accepted in the new form only, every failure answers alike, and the links expire. Accept and
  reject links in mails sent before the update stop working. The web app and the API must be updated
  together: the old code cannot read values written by the new one.
- The client address for rate limits was taken from headers any client can send (`cf-connecting-ip`,
  `x-forwarded-for`). It is now the entry the nearest proxy wrote (`WEB_TRUST_PROXY_HOPS`, or a header named
  in `WEB_CLIENT_IP_HEADER`). The login limit counts per e-mail address and client address, so nobody can
  lock an account by knowing its address, and the in-memory limiter no longer drops counters that are in use.
- An account whose e-mail address was never confirmed saw every booking in which that address is an
  attendee. It needs a confirmed address now.
- An administrator without two-factor authentication was only restricted in the browser. The server applies
  the rule to every request; the administrator created by the setup wizard may finish the wizard while it is
  the only account.
- An e-mail change could be confirmed with any token of the old address, a sign-up token could be used
  again, and any verification token passed as an invitation. Changing the address of a password account
  needs the current password on the server. A password reset or change ends the other sessions.
- Private links are random instead of derived from the user id and the time.

**Booking**

- The answer to a booking carried the host's one-time approval token, and a repeated request returned the
  host's whole user row, with the encrypted 2FA secret and backup codes, and other people's pending
  bookings. All answers of the booking routes are reduced to what the booker's page reads. The approval link
  only works for a host of the booking and not while a payment is outstanding.
- `rescheduleUid` was bound to nothing. "Rescheduling" a throwaway booking onto another event type skipped
  approval, payment, e-mail verification and limits, carried the paid state along, and made the server use
  the calendar connection of the other booking's host. The original booking must belong to the same event
  type and can be rescheduled once; calendar and video connections are only loaded for the people the event
  belongs to.
- Seats: the references of all seats were handed to every attendee or visitor, who could then read and
  cancel other people's seats. A seat could be moved into a full slot, and an attendee could be attached to
  any booking by its uid.
- The recurring fields of a booking request were honoured on any event type, where they switched the
  availability check off for every date but the first; they are refused outside recurring event types, and
  a series cannot be longer than the event type allows. The client chose the id of the series, which let a
  host approve bookings of another host; the server creates it now.
- Enforced on the server now, not only in the pages: "no rescheduling", usage and expiry of private links,
  the e-mail verification requirement regardless of letter case, the locations an event type offers.
  Internal switches of the booking and cancel requests are no longer taken from the client.
- A negative quantity in a priced field lowered the amount to pay.
- A cancelled or rejected booking could be approved again; a host's no-show flag and a rating could be set
  by anyone who knew the booking's uid, at any time.

**One request could stall the server**

- Slot lookups over any date range and any number of users (now 366 days, 30 users), `i18n.get` with a
  path as locale (it walked the file system), slot reservations over any range, a guest list of any length
  (now 30, it sent a mail to each), request bodies of any size on the app routes (now 1 MB), any number of
  calls in one tRPC request (now 25), avatars with any pixel count, calendar feeds and CalDAV calendars with
  any number of recurrences.
- Quadratic or cubic pattern matching on the booking location (the Whereby link pattern), the attendee
  name, the description, the event name template, the profile text and the mail renderer. The patterns are
  replaced and the inputs bounded.

**Script injection and cross-site requests**

- A checkbox label on the booking form was rendered unsanitised when the sanitiser returned nothing, so any
  user could run script in the session of whoever opened their booking page.
- `/api/integrations/intercom/get` wrote a query parameter into an inline script, without a session and
  although the app was disabled. Disabled apps answer 404 on the integration routes now.
- The embed preview compared the embedding page by prefix and took instructions from any window, which led
  to script in the application's origin. Origins are compared exactly; the booking page takes instructions
  from its embedder only, style values pass an allow-list, and events go to the embedder instead of `*`.
  The deprecated embed events no longer carry attendees and answers.
- tRPC accepted `multipart/form-data` from other sites, and the integration routes and the API accepted
  cookie-authenticated writes from anywhere (the session cookie is `SameSite=None` for the embed). Writes
  need JSON and the application's own origin. Signed-in pages can no longer be framed.
- Mail and calendar text: attendee names are encoded in ICS files, booker notes are passed as text, a
  location typed by the booker is not labelled as the meeting link.

**Access between users**

- An event type could be moved into any team and given any user as host, through the web app and through
  the API (`teamId`, `hosts`, `users`, `parentId`, `profileId`). The earlier fix checked field names only.
- Other users' booking titles through `availability.user`, the owner's metadata through the public event
  routes, team webhook secrets for plain members, team data through `apps.locationOptions`, other users'
  schedules and payment connections through an event type.

**API v2**

- The secret of a platform OAuth client was returned to plain members, and the secret authenticated as the
  organization's owner on every route. It is returned to owners and admins only and accepted on the routes
  the reference documents it for.
- A team API key made an ordinary team count as an organization, which let a team admin create an OAuth
  client and act as the team's owner. A refresh token could be redeemed without the client secret.
- Seat references in the first version of the booking route, slot reservations of any length without a
  credential, locked accounts, API keys on the day they expired, cookie-authenticated writes from other
  sites, and tokens, passwords and client secrets in the log.
- The round-robin check of slot reservations was a stub that always passed; it is the real check now.

**Requests to internal addresses**

- The check ran on the name before the request and the request resolved the name again, so a name that
  changed its answer, or a redirect, reached internal addresses. Outbound requests to addresses a user
  chooses now go through `packages/lib/ssrfSafeFetch.ts`, which resolves once, checks every address and
  connects to exactly those. Exchange, BTCPay, web push and the preview images had no check at all; CalDAV
  followed the server's redirects and addresses unchecked.
- The Zoho Calendar callback sent the instance's client secret to a host named in the request; Nextcloud
  Talk and Alby handed client secrets to the browser.

**Payments and integrations**

- PayPal marked a booking paid when the order was approved, before the money was captured. The HitPay
  return address could cancel a paid booking. The Alby webhook settled payments of other payment apps.
  The Stripe return address redirected anywhere. None of these was run against the provider.

**Operation**

- The server refuses to start in production with an empty, placeholder or short `NEXTAUTH_SECRET` or
  `CALENDSO_ENCRYPTION_KEY`, and with `NEXT_PUBLIC_IS_E2E` set on a public address. `app.json` no longer
  ships a key, the API image no longer contains `.env`, `docker-compose.yml` has no built-in database
  password, and `scripts/replace-placeholder.sh` escapes the values it inserts.

## Known gaps

- `apps/api` (API v2) was reviewed for authorization flaws once and the findings were fixed. It has not had the
  depth of review the web app had. Its end-to-end suite runs (523 tests pass, 30 are skipped); the calendar
  connect tests in it need Google credentials and are skipped without them. The sealed OAuth state and the
  tie between a callback and the signed-in browser are covered by unit tests and by an end-to-end test
  that stops short of the provider (a dry run); no flow was completed with a real provider account.
- Left open by the audit of November 2026:
  - On paid events with seats, every seat after the first is confirmed before it is paid. Closing this needs
    a seat that waits for its payment, a rule for when it lapses, and a decision whether it holds capacity.
  - On a recurring event type only the first date of a series is checked for availability, as before: a
    series is booked even when a later date is taken (the existing tests require this). Whoever books can
    therefore place the later dates of a series freely.
  - The API still takes the deprecated `meetingUrl` and a plain string as `location` from any caller, as
    its reference documents; a booker can put a link of their own into the booking that way.
  - An event type without any location still takes free text as location.
  - Platform OAuth clients have no permission of their own for webhooks, calendars and conferencing; those
    routes are checked against the nearest existing permissions (see "Changes for Appoint 1.0.0"). The
    Stripe connect routes and the verified-resources routes of the API are not covered by a permission.
  - Signing out ends the session of that browser only; there is no "sign out everywhere". A session
    that was invalidated (password change or reset, two-factor authentication switched on) is refused up
    to 30 seconds late, because each server process keeps sessions for that long, and next-auth's own
    `/api/auth/session` still names the user for such a token although every data request is refused.
  - The web app learns the client address from `x-forwarded-for` only. Behind a reverse proxy that is the
    entry the proxy wrote; an instance that is reachable without a proxy still takes whatever the client
    sends, so its rate limits can be evaded there. Run the web app behind a proxy.
  - The session cookie stays `SameSite=None` because the embedded booking page needs it; the origin checks
    are what stops cross-site requests. Installing an app through a link from another site is recognised by
    a header that Safari before 16.4 does not send.
  - An unpaid seat aside, the payment fixes (PayPal, HitPay, Alby, Stripe) and the fixes in the Exchange,
    CalDAV, BTCPay, Zoho, Lark and Salesforce integrations are covered by tests with a simulated provider
    only.
- `packages/platform/atoms` does not pass a TypeScript check on its own (inherited; its build does not run
  one), and it is not part of CI.
- Two round-robin reschedule tests are skipped. Round-robin needs team event types, which this edition
  cannot create, so their expected e-mails could not be confirmed.
- Appoint has no help site. The in-app help links are hidden unless `NEXT_PUBLIC_HELP_URL` points to one, and
  the API reference describes the booking fields without a guide to go with it.
- `yarn npm audit` still lists 32 entries. Most are notices that a package is no longer maintained. One
  is rated high: zod below 4.6.6 as a dependency of the documentation theme, the Trigger CLI and jimp. The
  first two do not run with the application. jimp does (it resizes uploaded avatars) and uses zod 3 only
  to check the options our own code passes to it, not data from a request. The fix exists for zod 4 only,
  so the version cannot be forced. The other advisories without a fitting corrected version:
  @hono/node-server and esbuild (Trigger CLI, a development tool), glob and minimatch (test and build
  tools) and katex (documentation app). The Trigger SDK, a dependency of the application, is not
  affected by any advisory: it uses @opentelemetry/core 2.8.0, and its prom-client entry is a notice that
  the package was renamed. The @opentelemetry/core 2.5.1 that an earlier version of this list ascribed
  to it came with @boxyhq/metrics, which only exports metrics and never registers the baggage propagator
  the advisory is about; it is pinned to 2.8.0 all the same.
  Stripe and the clients of other integrations are one or more major versions behind.
- Held back on purpose:
  - ics stays at 2.44. Version 3 writes invitations in another form (quoted parameters, other line
    folding, extra headers) and throws when an event has no description. Our code edits these texts
    afterwards for CalDAV and timezones, and how calendar clients read the new form could not be checked.
    A patch adds the missing type entry to its export map.
  - next-i18next stays at 15; version 16 is a rewrite with another interface.
  - stripe, @stripe/stripe-js and @stripe/react-stripe-js stay. The current server library only knows the
    2026 version of the Stripe API, the code is written for the one of 2020, and stripe-js no longer has
    `redirectToCheckout`. That changes the requests and answers of the payment flow and needs a Stripe
    test account to try out.
  - @hubspot/api-client stays at 6: version 14 has another interface for the OAuth tokens and for the
    search, and the code reads a contact id out of the wording of an error message. @tryvital/vital-node
    stays at 1: version 3 is a new client. Both need an account with the service.
  - TypeScript stays at 6: version 7 is a native program without the programming interface that
    ts-jest, ts-node and the NestJS CLI build on (ts-jest asks for a version below 7).
  - ink, ink-select-input, ink-text-input and meow in the app store CLI stay, with React 18 for ink 3.
    Their current versions ship as ES modules only; the CLI runs as CommonJS through ts-node and writes
    the list of apps at every install.
  - tslog stays at 4.11. Version 5 is a redesign with another log format and grouped settings; its
    author names 4.11 as the place to stay until one wants the new functions.
  - kysely stays at 0.28. Version 0.29 ships as an ES module only, the API is CommonJS.
  - @tanstack/react-table stays at 8 and next-seo at 6; their next versions are rewrites with another
    interface.
  - @getalby/sdk and @getalby/lightning-tools stay; their new versions have another interface and
    cannot be checked without an Alby account. The same holds for @stripe/react-stripe-js.
- The updated clients of integrations (Google, SAML, SendGrid, Retell, Dub, Exchange Web Services,
  Salesforce's SOQL parser, Formbricks) are only covered by the type check and the unit tests. Nobody has
  connected a real account to them since the update.
- A full run of the browser tests sometimes ended with one or two failures in changing tests. Two of
  them are explained and corrected: "Should cancel with seats" hit the race in the seat cancellation
  described above, and "Second attendee reschedule" signed in with an address the tests running beside it
  also booked for and then opened one of their bookings. "Book on column layout" hit the reservation
  cookie race described above. "change booking page theme to dark" read the class of the page once, right
  after loading, and now waits for it (1 failure in 100 runs before, none in 80 after; the cause is taken
  from reading the test, the failure itself was not looked at in a recording).
- CalDAV has been tested with Stalwart 1.2.1 and with a local Radicale 3.9.4 server. The Radicale
  run covered tsdav 2.5.3 with one and two calendars. Other server implementations remain untested.
- The tag manager app (GTM) runs whatever its container holds, and the owner of an event type chooses the
  container. That is the purpose of a tag manager, and it gives a signed-in user the same reach the
  script-address fields did. An instance whose users are not all trusted should not enable that app.
- Upstream fixes that need external accounts to verify (payments, Google, other integrations) were not taken.
