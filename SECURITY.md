# Security

Appoint is maintained by kreskejo GmbH. It is based on Cal.diy, but security issues in Appoint
must not be reported to Cal.com, Inc.

## Supported versions

Fixes go into the latest release. Older releases are not maintained.

## Reporting a vulnerability

Please report privately through "Report a vulnerability" in the Security tab of this repository
(https://github.com/kreskejo/appoint/security/advisories/new). There is no e-mail channel.
Do not open a public issue for a security problem.

Include what is needed to reproduce the issue: the affected version or commit, the steps or request,
and what an attacker gains.

## Scope

In scope is the code in this repository as it runs on a self-hosted instance.

Out of scope:

- Clickjacking on pages without sensitive actions
- Attacks that need a man-in-the-middle position or physical access to a device
- Findings that only affect a third-party integration's own service
- Denial of service by sheer request volume
