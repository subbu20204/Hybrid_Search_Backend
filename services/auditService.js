const pool = require("../config/postgre");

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
  auditRequest,
};
