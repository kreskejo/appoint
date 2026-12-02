

/**
 * Policy that determines how feature opt-in states are evaluated.
 *
 * - `permissive`: User opt-in can activate the feature; any explicit enable above is sufficient;
 *   disables only win if ALL teams disable.
 * - `strict`: User opt-in alone is not enough; requires explicit enable from org/team;
 *   ANY explicit disable blocks.
 */
export type OptInFeaturePolicy = "permissive" | "strict";

/**
 * Scope that determines at which levels a feature can be configured.
 *
 * - `org`: Feature can be configured at the organization level
 * - `team`: Feature can be configured at the team level
 * - `user`: Feature can be configured at the user level
 */
export type OptInFeatureScope = "org" | "team" | "user";

