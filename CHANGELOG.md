# Changelog

## 1.0.4 (2026-12-27)

- Updated Nodemailer to 10.6.11. The mail library now rejects more malformed recipient
  addresses. Check saved addresses if delivery fails after the upgrade.
- Updated DOMPurify to 3.5.2, markdown-it to 15.2.1 and both ws release lines to 7.5.16 and
  8.23.4. These releases include upstream security fixes.
- CalDAV now uses tsdav 2.5.3, which improves discovery on cPanel servers and handling of
  calendar listings that include the collection itself.
- The API uses NestJS 11.2.15 and Axios 1.23.0. The web app stays on Next.js 16.5.3.

**Upgrading from 1.0.3 requires no database migrations.** See the
[patch notes](./PATCHES.md#changes-for-appoint-104) for details.

## 1.0.3 (2026-12-18)

- The web app and documentation use **Next.js 16.5.3**, including the
  [security fixes in 16.5.2](https://github.com/vercel/next.js/releases/tag/v16.5.2).
  The API uses NestJS 11.2.14.
- Updated the Google and Dub clients. Appoint now sends Dub the customer identifier under
  the new field name. The existing email fallback still applies.
- The web image build uses less temporary disk space. It reuses the installed packages while
  preparing the runtime files and skips an unused copy of the workspace.
- Builds from source use the bundled Yarn 4.19.0 with Node.js 24.

**Upgrading from 1.0.2 requires no database migrations.** See the
[patch notes](./PATCHES.md#changes-for-appoint-103) for dependency details.

## 1.0.2 (2026-12-15)

- Cancelling or rescheduling a booking now removes or updates the event even when the **CalDAV account
  has several calendars**. Since 1.0.0, an event could stay in the calendar if the first calendar
  Appoint checked did not contain it.
- **Turborepo now passes seven settings to the web app** at startup. These are `SSRF_ALLOW_PRIVATE_NETWORKS`,
  `TRPC_MAX_INPUT_ARRAY_ITEMS`, `TRPC_MAX_BATCH_SIZE`, `WEB_TRUST_PROXY_HOPS`, `WEB_CLIENT_IP_HEADER`,
  `API_MAX_REQUEST_BODY_BYTES` and `ALLOW_E2E_FLAG_IN_PRODUCTION`.
- The web app uses Next.js 16.5.1 and the API uses NestJS 11.2.12. This release also updates tsdav
  to 2.5.2, Nodemailer to 10.6.7 and sharp to 0.35.6. The API and the rest of the workspace now use
  the same version of `qs` (6.17.2).
- The documentation build generates all pages and the search index again. A validation error in
  the Nextra layout previously stopped the build.

**Upgrading from 1.0.1 requires no database migrations.** Check the seven settings above before
recreating the container. Values you supplied earlier now take effect.

## 1.0.1 (2026-12-07)

- **Dependencies:** updates for security advisories: `cross-spawn` 6.0.10 and 7.1.2 (CVE-2026-137199),
  `websocket-driver` 0.8.3 (CVE-2026-140004), `ws` 7.5.14 and 8.23.1 (CVE-2026-140009), `tar` 8.0.5,
  `minimatch` 11.0.10 and `dompurify` 3.5.1. The image is rebuilt on the current Debian packages.
- **Branding at start:** the image takes `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_COMPANY_NAME`,
  `NEXT_PUBLIC_SUPPORT_MAIL_ADDRESS`, `NEXT_PUBLIC_WEBSITE_TERMS_URL`, `NEXT_PUBLIC_WEBSITE_PRIVACY_POLICY_URL`,
  `NEXT_PUBLIC_HELP_URL` and the `NEXT_PUBLIC_LOGO*` variables from the container's environment, as it already
  did with `NEXT_PUBLIC_WEBAPP_URL`. Building your own image for a name or legal links is no longer needed.
- **Cryptography:** e-mail verification codes are derived with HMAC-SHA256 instead of MD5, and the
  Exchange calendar with NTLM sign-in checks the server's certificate. An Exchange server with a certificate
  from an internal authority needs `NODE_EXTRA_CA_CERTS`.

## 1.0.0 (2026-12-02)

The first release of Appoint. It continues Cal.diy 6.2.0; [PATCHES.md](./PATCHES.md) lists every change
with its source.

- **Security:** fixes from a review of the web app and the API, among them an account takeover through
  the session update, writable columns in the event type update of the API, script URLs accepted as
  redirect targets, and requests to internal addresses.
- **Security audit:** an audit of every route, procedure and outbound request, with fixes for what it
  found: predictable password reset links, unauthenticated encryption with a padding oracle, booking answers
  that carried the host's approval token and user row, reschedules that skipped approval and payment, script
  injection on the booking form and in the embed, cross-site requests, requests to internal addresses, and
  single requests that stalled the server. See "Security audit, November 2026" in PATCHES.md. The update
  invalidates earlier password-reset, booking-approval and e-mail-change links. Request fresh links after
  upgrading. Update the web app and API v2 together.
- **Booking rules:** the rolling booking window is enforced when a booking is created, and a hidden event
  type with private links can only be booked through those links.
- **API:** the permissions of platform OAuth clients now apply to the webhook, calendar and conferencing
  routes. A client that uses them needs `APPS_READ`/`APPS_WRITE` or `BOOKING_READ`; without them it gets 403.
- **Database upgrade:** two cleanup migrations permanently remove 17 tables and two views, including
  booking internal notes, legacy billing records and the denormalized booking copy. Back up existing
  installations and rehearse restoring them before upgrading. [Upgrade and recovery guide](deploy/README.md)
- **Fixes:** bug fixes taken from open upstream pull requests, each verified before it went in, and a fix
  for CalDAV events that stayed in the calendar after a booking was cancelled or rescheduled.
- **Independence:** renamed to Appoint with neutral defaults, no reporting to Cal.com, no assets or help
  links loaded from cal.com.
- **Operation:** rate limiting works without an external service, the Docker image builds from this
  repository, `scripts/ci-local.sh` runs the audit, lint, type-check, unit, browser and API tests on the
  developer's machine (GitHub Actions is switched off).
- **Dependencies:** unused packages removed, the rest raised within their major versions.
