# Changelog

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
