const milvus = require("../config/milvus");
const { SEARCH } = require("../config/constants");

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

module.exports = {
  buildQueryText,
  runSemanticSearch,
};
