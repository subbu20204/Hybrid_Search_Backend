/**
 * Endpoints:
 *   GET  /health    — liveness probe (no auth required)
 *   POST /evaluate  — evaluate a refund request
 */

const express = require("express");
const { evaluateRefund } = require("../controllers/refundController");
const validateEvaluateBody = require("../middleware/validateRefund");

const router = express.Router();

router.get("/health", (req, res) => res.json({ status: "ok" }));

router.post("/evaluate", validateEvaluateBody, evaluateRefund);

module.exports = router;
