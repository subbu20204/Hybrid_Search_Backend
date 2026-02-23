const pool = require("../config/postgre");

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
  // Get order context
  const orderResult = await pool.query(
    `SELECT orders.*, companies.name AS company_name, companies.category AS company_category
     FROM orders
     JOIN companies ON orders.company_id = companies.id
     WHERE orders.order_id = $1`,
    [orderId]
  );

  if (orderResult.rows.length === 0) {
    const err = new Error("Order not found");
    err.status = 404;
    throw err;
  }

  const order = orderResult.rows[0];

  // Get policies context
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

  // Get policy structured rules
  const rulesResult = await pool.query(
    "SELECT rule_key, rule_value FROM policy_structured_rules WHERE policy_id = $1",
    [policy.id]
  );
  const rules = rulesResult.rows.reduce((arr, row) => {
    arr[row.rule_key] = row.rule_value;
    return arr;
  }, {});

  return { order, policy, rules };
}

module.exports = {
  fetchOrderContext,
};
