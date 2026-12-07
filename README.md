<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./.github/assets/appoint-dark.svg">
    <img src="./.github/assets/appoint.svg" alt="Appoint" width="260">
  </picture>
</p>

<p align="center">Self-hosted scheduling. Open source under the MIT license.</p>

<table align="center">
  <tr>
    <td align="center" width="260">
      <sub>Maintained by</sub><br><br>
      <a href="https://github.com/kreskejo">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="./.github/assets/kreskejo-dark.svg">
          <img src="./.github/assets/kreskejo.svg" alt="kreskejo GmbH" height="34">
        </picture>
      </a>
    </td>
    <td align="center" width="260">
      <sub>Sponsored by</sub><br><br>
      <a href="https://turingpoint.de">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="./.github/assets/turingpoint-dark.svg">
          <img src="./.github/assets/turingpoint.svg" alt="turingpoint GmbH" height="26">
        </picture>
      </a>
    </td>
  </tr>
</table>

# Appoint

Appoint is a self-hosted scheduling platform. It is maintained by kreskejo GmbH and sponsored by
[turingpoint GmbH](https://turingpoint.de).
People publish their availability, others book a slot, and the booking lands in the connected calendars.

Appoint is based on [Cal.diy](https://github.com/calcom/cal.diy) 6.2.0, the MIT-licensed community edition
of Cal.com (Copyright (c) 2020-present Cal.com, Inc., see [LICENSE](./LICENSE)).
It is an independent project and is not affiliated with, endorsed by or supported by Cal.com, Inc.

## What differs from Cal.diy 6.2.0

- Security fixes and bug fixes taken from open upstream pull requests, each one verified before it went in.
- Fixes from our own security review (access checks, SSRF hardening, an in-memory rate limiter that works
  without an external service).
- Rebranding, and no reporting back to Cal.com.

[PATCHES.md](./PATCHES.md) lists every change with its upstream pull request and original author.
[CHANGELOG.md](./CHANGELOG.md) summarises each release.

## Requirements

- Node.js 24
- Yarn 4 (through `corepack enable`)
- PostgreSQL 13 or newer

## Local development

```sh
git clone <repository-url> appoint
cd appoint
corepack enable
yarn
cp .env.example .env
```

Set at least these values in `.env`:

| Variable | How to create it |
| --- | --- |
| `DATABASE_URL` | connection string of your PostgreSQL database |
| `NEXTAUTH_SECRET` | `openssl rand -base64 32` |
| `CALENDSO_ENCRYPTION_KEY` | `openssl rand -base64 24` |
| `NEXT_PUBLIC_WEBAPP_URL` | base URL of the instance, `http://localhost:3000` locally |

Set these to your own values before you let other people use the instance:

| Variable | Meaning |
| --- | --- |
| `NEXT_PUBLIC_SUPPORT_MAIL_ADDRESS` | address your users see for support; the default is a placeholder |
| `NEXT_PUBLIC_WEBSITE_TERMS_URL`, `NEXT_PUBLIC_WEBSITE_PRIVACY_POLICY_URL` | your legal pages; the consent line on booking and sign-up pages only appears when both are set |
| `NEXT_PUBLIC_COMPANY_NAME` | name in the footer |
| `NEXT_PUBLIC_HELP_URL` | base URL of your own help pages; without it the app shows no help links |
| `NEXT_PUBLIC_ANALYTICS_ALLOWED_ORIGINS` | origins of self-hosted analytics (Plausible, Umami, Matomo, PostHog, Databuddy) whose script the booking pages may load; without it only the providers' own hosts are allowed |
| `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_LOGO`, `NEXT_PUBLIC_LOGO_DARK`, `NEXT_PUBLIC_LOGO_ICON` | product name and logos, if you want your own |

Then create the schema and start the app:

```sh
yarn workspace @calcom/prisma db-deploy
yarn dev
```

`yarn dx` does the same with a throwaway PostgreSQL in Docker and seeds test users.
The seeded accounts and their passwords are defined in `scripts/seed.ts`; never use them outside local development.

## Checks

```sh
yarn test          # unit tests (vitest, runs with TZ=UTC)
yarn type-check    # TypeScript, run this before every push; vitest does not type-check
yarn lint
```

`scripts/ci-local.sh` runs all of them with the dependency audit, and `scripts/ci-local.sh all` adds the
API tests and the browser tests (needs Docker). The checks run on your machine; GitHub Actions is
switched off for the repository.

## Deployment

`Dockerfile` and `docker-compose.yml` build and run the web app together with PostgreSQL and Redis.

- `NEXTAUTH_SECRET` and `CALENDSO_ENCRYPTION_KEY` are needed at build time **and** at run time, with the
  same values. Without build arguments the Dockerfile builds with a placeholder for both. The placeholder
  never reaches the final image, and the server does not start with it: in production it refuses to start
  when either value is empty, a placeholder (such as `secret`) or shorter than 32 characters.
- `docker-compose.yml` takes the database credentials from `.env` (`POSTGRES_USER`, `POSTGRES_PASSWORD`,
  `POSTGRES_DB`, `DATABASE_HOST`); there is no built-in password. `.env*` files are not part of the Docker
  build context. Containers receive their configuration through their environment (`env_file`).
- `NEXT_PUBLIC_WEBAPP_URL` is compiled into the static files. If the run-time value differs, the container
  rewrites the files on start, which delays the first start.
- The image `ghcr.io/kreskejo/appoint` takes the branding from the container's environment in the same way:
  `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_COMPANY_NAME`, `NEXT_PUBLIC_SUPPORT_MAIL_ADDRESS`,
  `NEXT_PUBLIC_WEBSITE_TERMS_URL`, `NEXT_PUBLIC_WEBSITE_PRIVACY_POLICY_URL`, `NEXT_PUBLIC_HELP_URL`,
  `NEXT_PUBLIC_LOGO`, `NEXT_PUBLIC_LOGO_DARK` and `NEXT_PUBLIC_LOGO_ICON`. A variable that is not set gets its
  default. The values must not contain `" ' \ ` $ < >`. The files are rewritten on the first start of a
  container, so create a new container after changing a value. An image you build with one of these as a
  build argument (as `docker-compose.yml` does) keeps that value; the other `NEXT_PUBLIC_*` variables are
  always fixed when the image is built.
- Behind a reverse proxy, make sure the proxy passes the client address on. The rate limits are per client address.
  The web app takes it from the last entry of `x-forwarded-for`, which the nearest proxy writes. With more
  than one proxy in front of it set `WEB_TRUST_PROXY_HOPS`, or name the header your proxy overwrites in
  `WEB_CLIENT_IP_HEADER` (`cf-connecting-ip`, `x-real-ip`). Headers a client can send itself are not trusted.
- Never build or run a public instance with `NEXT_PUBLIC_IS_E2E`. It is for the browser tests and switches
  off rate limiting and other protections; the server refuses to start with it unless the public URL is local.

## What else is in the repository

- `apps/api`: API v2 for external programs, a separate service (`calcom-api` in `docker-compose.yml`).
  It was reviewed for authorization flaws and was part of the audit of November 2026, but not in the
  depth the web app was; see "Known gaps" in [PATCHES.md](./PATCHES.md).
- `apps/docs`: the documentation site for self-hosting.
- `packages/embeds`: the embed for placing a booking page on another website.
- `packages/app-store`: the integrations (calendars, video, payments, CRM, analytics).
- `deploy/`, `app.json`, `Procfile`: installation scripts and platform deployment files.

## Configuration notes

- **Rate limiting** works out of the box with an in-memory limiter per process. Set `UNKEY_ROOT_KEY` to use
  [Unkey](https://unkey.com) instead, which is needed as soon as more than one instance runs.
- **Content Security Policy** is off by default. `CSP_POLICY="non-strict"` enables it for the login page and
  in report-only mode on other server-rendered pages.
- **Integrations** (Google, Microsoft, Zoom, Daily and others) need their own credentials.
  `.env.example` and `.env.appStore.example` name the variable for each one.
- **Requests to internal addresses**: webhooks, ICS feeds, CalDAV, Exchange and BTCPay connections and web
  push endpoints are refused when the host is, or resolves to, a private, loopback, link-local or otherwise
  non-public address. The check is made when the connection is opened, also after redirects. Set
  `SSRF_ALLOW_PRIVATE_NETWORKS=true` if you need such targets, for example a CalDAV or Exchange server or a
  webhook receiver in your own network. Cloud metadata addresses stay blocked.
- **API behind a proxy**: set `API_TRUST_PROXY` so the API rate limits by the real client address, and
  `API_ALLOWED_REDIRECT_ORIGINS` if other sites start OAuth flows through the API.
- **Connecting accounts through the API**: after the consent screen of Google, Microsoft, Zoom or Stripe
  the API sends the browser through the web app, which must be signed in as the user who started the
  connection. `WEB_APP_URL` of the API has to point at the web app, and both need the same
  `CALENDSO_ENCRYPTION_KEY`.
- **Video recordings**: set `CAL_VIDEO_RECORDING_TOKEN_SECRET`. Without it the key is derived from
  `CALENDSO_ENCRYPTION_KEY`.

## Contributing

Appoint continues Cal.diy as an independent project, and contributions are welcome.
See [CONTRIBUTING.md](./CONTRIBUTING.md) and the [Code of Conduct](./CODE_OF_CONDUCT.md).
Contributions are released under the MIT licence and every commit is signed off (DCO).
Contributions made here do not flow to Cal.diy or Cal.com.

## Security

See [SECURITY.md](./SECURITY.md). Please do not report issues in Appoint to Cal.com.

## License

MIT, see [LICENSE](./LICENSE). The copyright notice of Cal.com, Inc. must stay in place.
The licence covers the code. It does not grant rights to the name "Appoint" or to the logos of Appoint,
kreskejo GmbH and turingpoint GmbH; a fork that is distributed needs its own name and logo.
