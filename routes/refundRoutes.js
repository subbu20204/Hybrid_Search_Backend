/**
 * Refund Routes
 *
 * Mounts all public API endpoints for the refund evaluation system.
 * Input validation is applied before the controller so that the controller
 * can trust the shape of req.body.
 *
 * Endpoints:
 *   GET  /health    — liveness probe (no auth required)
 *   POST /evaluate  — evaluate a refund request
 *   GET  /requests  — fetch the N most recent audit log entries
 */

const express = require("express");
const { evaluateRefund, getRefundRequests } = require("../controllers/refundController");

const router = express.Router();

// ─────────────────────────────────────────────────────────────────────────────
// Input Validation Middleware
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Validates the POST /evaluate request body.
 * Checks field presence, types, and basic range constraints.
 * Returns 400 with a descriptive message on the first failed check.
 */
function validateEvaluateBody(req, res, next) {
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

// ─────────────────────────────────────────────────────────────────────────────
// Routes
// ─────────────────────────────────────────────────────────────────────────────

// Simple liveness check — used by load balancers and deployment health checks.
router.get("/health", (req, res) => res.json({ status: "ok" }));

router.post("/evaluate", validateEvaluateBody, evaluateRefund);
router.get("/requests",  getRefundRequests);

module.exports = router;
