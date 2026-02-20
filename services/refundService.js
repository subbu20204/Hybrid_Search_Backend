/**
 * Refund Service
 *
 * Owns all business logic for evaluating refund requests.
 * The controller layer delegates here so it can stay focused on HTTP concerns
 * (parsing requests, sending responses) while this module handles data access
 * and decision-making.
 *
 * Decision flow:
 *   1. fetchOrderContext   — load order, policy, and structured rules from PostgreSQL
 *   2. buildQueryText      — compose a natural-language sentence that captures the request
 *   3. runSemanticSearch   — find the top-K most relevant policy clauses via Milvus
 *   4. applyDecisionRules  — deterministic rule engine (structured path)
 *   5. auditRequest        — persist the outcome for the audit log
 */

const pool             = require("../config/postgre");
const milvus           = require("../config/milvus");
const { getEmbedding } = require("../config/embedding");
const { DECISION, CONFIDENCE, SEARCH } = require("../config/constants");

// ─────────────────────────────────────────────────────────────────────────────
// Data Access
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Loads the full context needed to evaluate a refund request.
 *
 * Performs three sequential PostgreSQL queries:
 *   - order + company (single JOIN)
 *   - refund policy for the company
 *   - structured rules for that policy (key-value pairs)
 *
 * @param {string} orderId - The public order identifier (e.g. "ORD-001").
 * @returns {{ order, policy, rules }} Plain objects with camelCase-friendly keys.
 * @throws Will throw an Error with a descriptive message if the order or policy
 *         cannot be found, so the controller can translate it to the right status.
 */
async function fetchOrderContext(orderId) {
  const orderResult = await pool.query(
    `SELECT o.*, c.name AS company_name, c.category AS company_category
     FROM orders o
     JOIN companies c ON o.company_id = c.id
     WHERE o.order_id = $1`,
    [orderId]
  );

  if (orderResult.rows.length === 0) {
    const err = new Error("Order not found");
    err.status = 404;
    throw err;
  }

  const order = orderResult.rows[0];

  const policyResult = await pool.query(
    "SELECT * FROM refund_policies WHERE company_id = $1",
    [order.company_id]
  );

  if (policyResult.rows.length === 0) {
    const err = new Error("No refund policy found for this company");
    err.status = 404;
    throw err;
  }

  const policy = policyResult.rows[0];

  // Collapse the key-value rows into a plain object for easy rule lookups.
  const rulesResult = await pool.query(
    "SELECT rule_key, rule_value FROM policy_structured_rules WHERE policy_id = $1",
    [policy.id]
  );
  const rules = rulesResult.rows.reduce((map, row) => {
    map[row.rule_key] = row.rule_value;
    return map;
  }, {});

  return { order, policy, rules };
}

// ─────────────────────────────────────────────────────────────────────────────
// Semantic Search
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Builds the natural-language sentence used as the semantic search query.
 *
 * Phrasing the request as a full sentence dramatically improves cosine similarity
 * with the plain-English policy clauses stored in Milvus.
 *
 * @param {object} order          - Order row from PostgreSQL.
 * @param {string} condition      - Customer-reported item condition.
 * @param {string} reason         - Customer-provided return reason.
 * @param {number} daysSincePurchase
 * @returns {string}
 */
function buildQueryText(order, condition, reason, daysSincePurchase) {
  return (
    `Customer wants to return ${order.product_category} purchased ` +
    `${daysSincePurchase} days ago. Item condition: ${condition}. Reason: ${reason}.`
  );
}

/**
 * Searches Milvus for the top-K policy clauses most semantically similar to
 * the return request, scoped to a single company's policy.
 *
 * The collection must exist and have been indexed before this is called
 * (run config/milvus-seeder.js to populate it).
 *
 * @param {number} policyId      - The PostgreSQL policy.id to filter results.
 * @param {number[]} embedding   - 384-dimensional query vector.
 * @returns {Array<{ text: string, type: string, score: number }>}
 */
async function runSemanticSearch(policyId, embedding) {
  // Load the collection into memory if it is currently on disk.
  await milvus.loadCollection({ collection_name: "policy_clauses" });

  const result = await milvus.search({
    collection_name: "policy_clauses",
    data:            [embedding],
    // Integer equality filter — policyId comes from a trusted DB query, not user input.
    filter:          `policy_id == ${Number(policyId)}`,
    limit:           SEARCH.TOP_K,
    output_fields:   ["raw_text", "clause_type", "policy_id"],
    params:          { nprobe: SEARCH.NPROBE },
  });

  return result.results.map((r) => ({
    text:  r.raw_text,
    type:  r.clause_type,
    score: r.score,
  }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Decision Engine
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Applies structured refund rules in priority order and returns the outcome.
 *
 * Rules are evaluated top-down; the first matching rule wins and
 * subsequent rules are skipped. Adding a new rule means inserting
 * it at the appropriate priority position.
 *
 * Priority order:
 *   1. Return window expired      → DENIED  (hard cutoff)
 *   2. Defective / damaged        → APPROVED (if defective_override enabled)
 *   3. Unopened / unused          → APPROVED
 *   4. Opened / used              → PARTIAL or DENIED depending on policy flag
 *   5. Default                    → APPROVED
 *
 * @param {object} policy           - Row from refund_policies.
 * @param {object} rules            - Key-value object from policy_structured_rules.
 * @param {string} condition        - Item condition reported by the customer.
 * @param {string} reason           - Return reason provided by the customer.
 * @param {number} daysSincePurchase
 * @returns {{ decision: string, confidence: number, reasons: string[] }}
 */
function applyDecisionRules(policy, rules, condition, reason, daysSincePurchase) {
  let decision   = "PENDING";
  let confidence = 0;
  const reasons  = [];

  const lowerReason = reason.toLowerCase();

  if (daysSincePurchase > policy.return_window_days) {
    // Hard cutoff — takes precedence over every other rule.
    decision   = DECISION.DENIED;
    confidence = CONFIDENCE.WINDOW_EXPIRED;
    reasons.push(
      `Return window expired (${daysSincePurchase} days > ${policy.return_window_days}-day limit)`
    );
  } else if (
    condition === "defective" ||
    lowerReason.includes("defective") ||
    lowerReason.includes("damaged")
  ) {
    if (rules.defective_override === "true") {
      decision   = DECISION.APPROVED;
      confidence = CONFIDENCE.DEFECTIVE;
      reasons.push("Defective or damaged products are eligible for a full refund");
    }
  } else if (condition === "unopened" || condition === "unused") {
    decision   = DECISION.APPROVED;
    confidence = CONFIDENCE.ORIGINAL_COND;
    reasons.push("Item is in original condition and within the return window");

    if (policy.restocking_fee_percent > 0) {
      reasons.push(`A ${policy.restocking_fee_percent}% restocking fee applies`);
    }
  } else if (condition === "opened" || condition === "used") {
    if (rules.allow_opened_items === "true") {
      decision   = DECISION.PARTIAL;
      confidence = CONFIDENCE.OPENED_ALLOWED;
      reasons.push("Opened items are accepted under this policy with a restocking fee");
      reasons.push(`Restocking fee: ${policy.restocking_fee_percent}%`);
    } else {
      decision   = DECISION.DENIED;
      confidence = CONFIDENCE.OPENED_DENIED;
      reasons.push("Opened items are not eligible for return under this policy");
    }
  } else {
    // No specific rule matched — fall back to standard approval.
    decision   = DECISION.APPROVED;
    confidence = CONFIDENCE.DEFAULT;
    reasons.push("Return approved within standard policy guidelines");
  }

  // Append shipping note for approved/partial outcomes.
  if (policy.free_return_shipping && decision !== DECISION.DENIED) {
    reasons.push("Free return shipping is available");
  }

  return { decision, confidence, reasons };
}

// ─────────────────────────────────────────────────────────────────────────────
// Audit
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Persists the refund evaluation outcome to the audit log table.
 *
 * @param {string} orderId
 * @param {string} reason
 * @param {string} condition
 * @param {string} decision
 * @param {number} confidence
 */
async function auditRequest(orderId, reason, condition, decision, confidence) {
  await pool.query(
    `INSERT INTO refund_requests (order_id, reason, condition, decision, confidence_score, created_at)
     VALUES ($1, $2, $3, $4, $5, NOW())`,
    [orderId, reason, condition, decision, confidence]
  );
}

module.exports = {
  fetchOrderContext,
  buildQueryText,
  runSemanticSearch,
  applyDecisionRules,
  auditRequest,
};
