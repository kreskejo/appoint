# Contributing to Appoint

Appoint is an independent open-source project maintained by kreskejo GmbH and sponsored by turingpoint GmbH.
It continues Cal.diy 6.2.0, the MIT community edition of Cal.com. Contributions made here do not flow to
Cal.diy or Cal.com.

Bug fixes, tests, documentation and features are all welcome. For a larger feature, open an issue first so
the direction can be agreed before you write the code.

## Setting up

Follow "Local development" in the [README](./README.md). You need Node.js 24, Yarn 4 through
`corepack enable`, and PostgreSQL.

## Before you open a pull request

```sh
yarn type-check    # TypeScript; the unit tests do not type-check
yarn lint
yarn test          # unit tests
```

`scripts/ci-local.sh` runs these together with the dependency audit, and `scripts/ci-local.sh all` adds
the API tests and the browser tests; for those it starts a database, Redis and a mail catcher in Docker.
The checks are not run on GitHub at present, so run them yourself before you open the pull request.

- A bug fix comes with a test that fails without the fix.
- Keep a pull request to one concern. Split refactoring from behaviour changes.
- Change the database only through a new migration. Do not edit a migration that already exists: Prisma
  stores its checksum. A test compares all migrations with `packages/prisma/migration-checksums.json`; add
  the checksum of your new migration there.
- New integrations follow the [app store guide](./packages/app-store/CONTRIBUTING.md).
- If you take a fix from an upstream pull request, name the pull request and its author in
  [PATCHES.md](./PATCHES.md).

## Pull requests

Say what the change does, why, and how you tested it. Reference the issue with `Fixes #123` if there is
one. Allow edits from maintainers so small corrections do not need another round.

## Naming

- Repository classes end in `Repository` and carry their technology as a prefix: `PrismaAppRepository.ts`.
- Service classes end in `Service` and are named for what they do: `HashedLinkService.ts`.
- The file is named exactly like the class it exports. New files do not use dot suffixes such as
  `.service.ts`; `.test.ts`, `.spec.ts` and `.types.ts` remain.

## Licence of your contribution and sign-off

Appoint is released under the [MIT licence](./LICENSE). By contributing you agree that your contribution
is released under the same licence.

Every commit must be signed off. With the sign-off you certify the
[Developer Certificate of Origin 1.1](https://developercertificate.org/): that you wrote the change or
otherwise have the right to submit it under the project's licence. Add the line with `git commit -s`:

```
Signed-off-by: Your Name <you@example.com>
```

Use your real name and an address you can be reached at. Pull requests that contain commits without
this line are not merged; `scripts/check-dco.sh <base> <head>` tells you whether one is missing. If you contribute as part of your job, make sure your employer allows it.

## Security issues

Do not open a public issue or pull request for a vulnerability. See [SECURITY.md](./SECURITY.md).

## Conduct

The [Code of Conduct](./CODE_OF_CONDUCT.md) applies to all project spaces.
