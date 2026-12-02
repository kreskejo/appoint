Customizable UI components to integrate scheduling into your services.

## Users guide

### Support
Currently supports React 18, React 19, Next 14 and Next 15.

### Changelog 
Changelog can be viewed [here](https://github.com/calcom/cal.diy/blob/main/packages/platform/atoms/CHANGELOG.md).

### Versioning
1. We use semantic versioning meaning that all updates except major should be safe to update.
2. If there are breaking changes within a specific version it will be marked as `❗️Breaking change` in the changelog, so please check it out before updating.
3. Some of the versions are suffixed e.g. `1.0.102-framer` and are intended for isolated use cases, so you most probably
want to use version without any suffix e.g. `1.0.103`.

### Documentation 
Documentation on how to get started with platform solution is [here](https://cal.com/docs/platform/quickstart) and list of atoms can be viewed
[here](https://cal.com/docs/platform/atoms/cal-provider)

## Contributors guide

### Versioning
`@calcom/atoms` is not released from this repository. The package is marked `private`, and the [npm package](https://www.npmjs.com/package/@calcom/atoms) is published from [calcom/cal](https://github.com/calcom/cal), so you don't need to add a changeset or bump the version for atoms changes here.

### Testing
The example platform app that carried the end-to-end tests of the atoms is not part of this repository
any more (it could not be run without platform keys). Upstream keeps it in `packages/platform/examples/base`.


