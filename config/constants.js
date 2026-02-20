/**
 * Application-wide constants.
 *
 * Centralising magic values here means tuning search parameters,
 * decision thresholds, or audit limits requires a single-file change
 * rather than a grep through business logic.
 */

/** Possible outcomes for a refund evaluation. */
const DECISION = Object.freeze({
  APPROVED: "APPROVED",
  DENIED:   "DENIED",
  PARTIAL:  "PARTIAL",
});

/**
 * Confidence scores assigned to each decision path.
 * Higher values indicate stronger deterministic certainty (e.g. an expired
 * window is almost always correct); lower values reflect ambiguity.
 */
const CONFIDENCE = Object.freeze({
  WINDOW_EXPIRED:  0.95, // hard cutoff — return period has passed
  DEFECTIVE:       0.98, // defective/damaged goods → nearly always approved
  ORIGINAL_COND:   0.90, // unopened/unused within window
  OPENED_ALLOWED:  0.75, // opened item accepted with restocking fee
  OPENED_DENIED:   0.85, // opened item rejected by policy
  DEFAULT:         0.80, // standard approval fallback
});

/**
 * Milvus IVF_FLAT vector-search parameters.
 *
 * TOP_K   – number of nearest-neighbour clauses to retrieve per query.
 * NPROBE  – cells inspected during search; higher → better recall, more latency.
 * NLIST   – partition count used when building the IVF_FLAT index.
 */
const SEARCH = Object.freeze({
  TOP_K:  5,
  NPROBE: 10,
  NLIST:  128,
});

/** Maximum rows returned by the GET /requests audit endpoint. */
const AUDIT_LIMIT = 50;

module.exports = { DECISION, CONFIDENCE, SEARCH, AUDIT_LIMIT };
