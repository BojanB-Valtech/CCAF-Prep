/**
 * Domain 5 — Context Management & Reliability.
 * File numbers match exam task statements. 5.2, 5.4 and 5.5 are `.md` —
 * judgment/policy material with no API behavior to observe — so only the
 * three `.ts` files re-export here.
 */
export * from "./01-context-preservation.js"; // 5.1 case facts, trimming, position effects, provenance metadata
export * from "./03-error-propagation.js";     // 5.3 structured error context, coordinator recovery
export * from "./06-provenance-synthesis.js";  // 5.6 claim-source mappings, conflict annotation, temporal dates
