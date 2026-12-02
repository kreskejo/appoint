# Platform libraries

The parts of the web app's code that API v2 uses, built into one package. API v2 takes the package from
this workspace (`workspace:*`); it is not published to npm and is marked private.

- `yarn workspace @calcom/platform-libraries build` builds it. `yarn workspace @calcom/api-v2 dev:build`
  does that together with the other platform packages.
- Build it again after a change to code it exports before you start or test the API.
