/**
 * Validates the POST /evaluate request body.
 * Checks field presence, types, and basic range constraints.
 * Returns 400 with a descriptive message on the first failed check.
 */

function validateEvaluateBody(req, res, next) {
  if (!req.body) {
    return res.status(400).json({ error: "Request body is required" });
  }

  const { orderId, reason, condition, daysSincePurchase } = req.body;

  if (typeof orderId !== "string" || !orderId.trim()) {
    return res.status(400).json({ error: "orderId must be a non-empty string" });
  }

  if (typeof reason !== "string" || !reason.trim()) {
    return res.status(400).json({ error: "reason must be a non-empty string" });
  }

  if (typeof condition !== "string" || !condition.trim()) {
    return res.status(400).json({ error: "condition must be a non-empty string" });
  }

  if (typeof daysSincePurchase !== "number" || !Number.isFinite(daysSincePurchase) || daysSincePurchase < 0) {
    return res.status(400).json({ error: "daysSincePurchase must be a non-negative number" });
  }

  next();
}

module.exports = validateEvaluateBody;
