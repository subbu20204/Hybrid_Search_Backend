/**
 * Milvus Seeder — policy_clauses Collection
 *
 * Run once (or after re-seeding PostgreSQL) to populate the Milvus vector
 * collection with embeddings for each refund policy clause.
 *
 * Usage:
 *   node config/milvus-seeder.js
 *
 * What it does:
 *   1. Drops the existing "policy_clauses" collection (clean re-seed).
 *   2. Creates the collection with the schema below.
 *   3. Fetches all refund policies from PostgreSQL.
 *   4. For each policy, builds four plain-English clauses and embeds them
 *      using the Xenova/all-MiniLM-L6-v2 model (384 dimensions).
 *   5. Inserts every clause into Milvus.
 *   6. Flushes writes and creates an IVF_FLAT index for fast ANN search.
 *
 * Collection schema:
 *   clause_id   Int64 PK   — monotonically increasing integer
 *   policy_id   Int64      — FK to PostgreSQL refund_policies.id
 *   clause_type VarChar    — "return_window" | "restocking_fee" |
 *                            "return_shipping" | "defective_items"
 *   embedding   FloatVector(384) — sentence embedding
 *   raw_text    VarChar    — human-readable clause text
 */

require("dotenv").config();

const pool             = require("../config/postgre");
const milvus           = require("../config/milvus");
const { getEmbedding } = require("../config/embedding");
const { DataType }     = require("@zilliz/milvus2-sdk-node");
const { SEARCH }       = require("../config/constants");

// ─────────────────────────────────────────────────────────────────────────────
// Clause Builder
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Converts a policy row into four plain-English clauses.
 *
 * Phrasing policies as natural language (rather than storing raw numbers)
 * dramatically improves semantic similarity when a customer's return request
 * is compared against these clauses at query time.
 *
 * To add a new clause type, append an object here and re-run the seeder.
 *
 * @param {object} policy - Row from the refund_policies table.
 * @returns {Array<{ clause_type: string, raw_text: string }>}
 */
function buildClauses(policy) {
  return [
    {
      clause_type: "return_window",
      raw_text:    `Items can be returned within ${policy.return_window_days} days.`,
    },
    {
      clause_type: "restocking_fee",
      raw_text:    `Restocking fee is ${policy.restocking_fee_percent} percent.`,
    },
    {
      clause_type: "return_shipping",
      raw_text:    policy.free_return_shipping
        ? "Free return shipping is available."
        : "Return shipping is not free.",
    },
    {
      clause_type: "defective_items",
      raw_text:    "Defective products are eligible for refund.",
    },
  ];
}

// ─────────────────────────────────────────────────────────────────────────────
// Seeder
// ─────────────────────────────────────────────────────────────────────────────

async function seedMilvus() {
  try {
    console.log("[Seed] Starting Milvus seeding...");

    // Drop-recreate ensures the schema stays in sync after policy changes.
    const existing = await milvus.showCollections();
    if (existing.collection_names.includes("policy_clauses")) {
      await milvus.dropCollection({ collection_name: "policy_clauses" });
      console.log("[Seed] Dropped existing policy_clauses collection");
    }

    await milvus.createCollection({
      collection_name: "policy_clauses",
      fields: [
        { name: "clause_id",   data_type: DataType.Int64,       is_primary_key: true, autoID: false },
        { name: "policy_id",   data_type: DataType.Int64 },
        { name: "clause_type", data_type: DataType.VarChar,     max_length: 100 },
        { name: "embedding",   data_type: DataType.FloatVector, dim: 384 },
        { name: "raw_text",    data_type: DataType.VarChar,     max_length: 500 },
      ],
    });

    const { rows: policies } = await pool.query("SELECT * FROM refund_policies");
    console.log(`[Seed] ${policies.length} policies retrieved from PostgreSQL`);

    let clauseId = 1;

    for (const policy of policies) {
      for (const clause of buildClauses(policy)) {
        const embedding = await getEmbedding(clause.raw_text);

        await milvus.insert({
          collection_name: "policy_clauses",
          data: [{
            clause_id:   clauseId,
            policy_id:   policy.id,
            clause_type: clause.clause_type,
            embedding,
            raw_text:    clause.raw_text,
          }],
        });

        console.log(`[Seed] Inserted clause_id=${clauseId} [${clause.clause_type}] policy_id=${policy.id}`);
        clauseId++;
      }
    }

    // Flush ensures all inserts are persisted before building the index.
    await milvus.flush({ collection_names: ["policy_clauses"] });

    // IVF_FLAT partitions the vector space into nlist cells.
    // nlist=128 is the recommended minimum for small-to-medium collections.
    // Increase nlist if the collection grows beyond ~1 M vectors.
    await milvus.createIndex({
      collection_name: "policy_clauses",
      field_name:      "embedding",
      index_type:      "IVF_FLAT",
      metric_type:     "L2",
      params:          { nlist: SEARCH.NLIST },
    });

    console.log(`[Seed] Done — ${clauseId - 1} clauses inserted and indexed`);
    await pool.end();
    process.exit(0);
  } catch (err) {
    console.error("[Seed] Failed:", err.message);
    process.exit(1);
  }
}

seedMilvus();
