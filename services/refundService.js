/**
 * Refund Service - Main Orchestrator
 * 
 * Coordinates the refund evaluation workflow by delegating to specialized modules:
 *   1. orderRepository   — Fetch order, policy, and structured rules from PostgreSQL
 *   2. semanticSearch    — Build query text and search Milvus for relevant clauses
 *   3. decisionEngine    — Use LLM to fuse structured + semantic data into decisions
 *   4. auditService      — Persist evaluation outcomes to the audit log
 */

const { fetchOrderContext }         = require("./orderRepository");
const { buildQueryText, runSemanticSearch } = require("./semanticSearch");
const { evaluateRefund: applyDecisionRules } = require("./decisionEngine");
const { auditRequest }              = require("./auditService");

module.exports = {
  fetchOrderContext,
  buildQueryText,
  runSemanticSearch,
  applyDecisionRules,
  auditRequest,
};
