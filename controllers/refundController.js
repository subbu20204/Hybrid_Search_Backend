const { getEmbedding }   = require("../config/embedding");
const {
  fetchOrderContext,
  buildQueryText,
  runSemanticSearch,
  applyDecisionRules,
  auditRequest,
} = require("../services/refundService");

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

    if (!orderId || !reason || !condition || daysSincePurchase === undefined) {
      return res.status(400).json({
        error: "Missing required fields: orderId, reason, condition, daysSincePurchase",
      });
    }

    const { order, policy, rules } = await fetchOrderContext(orderId);

    const queryText      = buildQueryText(order, condition, reason, daysSincePurchase);
    const queryEmbedding = await getEmbedding(queryText);

    const matchingClauses = await runSemanticSearch(policy.id, queryEmbedding);

    const { decision, confidence, reasons } = await applyDecisionRules(
      policy, rules, condition, reason, daysSincePurchase, matchingClauses);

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

module.exports = { evaluateRefund };