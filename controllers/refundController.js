/**
 * Refund Controller
 *
 * Handles HTTP concerns only — parsing the request, delegating to the
 * refund service, and shaping the response. Business logic lives in
 * services/refundService.js so it can be tested independently.
 *
 * Endpoints:
 *   POST /evaluate  — evaluate a refund request
 *   GET  /requests  — fetch the audit log (latest N evaluations)
 */

const pool = require("../config/postgre");
const { AUDIT_LIMIT }    = require("../config/constants");
const { getEmbedding }   = require("../config/embedding");
const {
  fetchOrderContext,
  buildQueryText,
  runSemanticSearch,
  applyDecisionRules,
  auditRequest,
} = require("../services/refundService");

// ─────────────────────────────────────────────────────────────────────────────
// POST /evaluate
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Evaluates whether a refund request should be approved, denied, or partially
 * approved, following a two-path hybrid search approach:
 *   - Structured path  (PostgreSQL rules)  → produces the decision
 *   - Semantic path    (Milvus embeddings) → surfaces supporting policy clauses
 *
 * Request body:
 *   orderId           {string}  — e.g. "ORD-001"
 *   reason            {string}  — customer's stated return reason
 *   condition         {string}  — item condition: unopened | unused | opened | used | defective | damaged
 *   daysSincePurchase {number}  — integer, days elapsed since purchase
 */
const evaluateRefund = async (req, res, next) => {
  try {
    const { orderId, reason, condition, daysSincePurchase } = req.body;

    // Basic presence check — type/range validation is handled by the route middleware.
    if (!orderId || !reason || !condition || daysSincePurchase === undefined) {
      return res.status(400).json({
        error: "Missing required fields: orderId, reason, condition, daysSincePurchase",
      });
    }

    // Step A — load order, policy, and structured rules from PostgreSQL.
    const { order, policy, rules } = await fetchOrderContext(orderId);

    // Step B/C — build natural-language query and embed it (384-dim vector).
    const queryText      = buildQueryText(order, condition, reason, daysSincePurchase);
    const queryEmbedding = await getEmbedding(queryText);

    // Step D — find top-K policy clauses most semantically similar to this request.
    const matchingClauses = await runSemanticSearch(policy.id, queryEmbedding);

    // Step E — apply structured decision rules in priority order.
    const { decision, confidence, reasons } = applyDecisionRules(
      policy, rules, condition, reason, daysSincePurchase
    );

    // Step F — persist outcome to the audit log.
    await auditRequest(orderId, reason, condition, decision, confidence);

    console.log(`[Evaluate] ${orderId} → ${decision} (${confidence})`);

    res.json({
      decision,
      confidence,
      explanation:     reasons.join(". "),
      semanticContext: matchingClauses.map((c) => c.text).join(" | "),
      matchingClauses,
      policyDetails: {
        returnWindowDays:     policy.return_window_days,
        restockingFeePercent: policy.restocking_fee_percent,
        freeReturnShipping:   policy.free_return_shipping,
      },
      orderDetails: {
        orderId:          order.order_id,
        company:          order.company_name,
        product:          order.product_category,
        price:            parseFloat(order.price),
        daysSincePurchase,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /requests
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns the most recent refund evaluations for audit dashboards.
 * Results are ordered newest-first and capped at AUDIT_LIMIT rows.
 */
const getRefundRequests = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT rr.*, o.product_category, o.price, c.name AS company_name
       FROM refund_requests rr
       JOIN orders o    ON rr.order_id  = o.order_id
       JOIN companies c ON o.company_id = c.id
       ORDER BY rr.created_at DESC
       LIMIT $1`,
      [AUDIT_LIMIT]
    );

    res.json({
      count:    result.rows.length,
      requests: result.rows,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { evaluateRefund, getRefundRequests };
