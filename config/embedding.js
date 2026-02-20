/**
 * Embedding Model — Xenova/all-MiniLM-L6-v2
 *
 * Provides a single function to convert a text string into a 384-dimensional
 * float vector. The model is loaded lazily on first use to avoid blocking
 * application startup; expect ~50–100 MB download on the first cold call.
 *
 * Model settings:
 *   - Mean pooling     — averages all token vectors into one sentence vector
 *   - L2 normalisation — makes cosine similarity equivalent to a dot product,
 *                        which aligns with the L2 metric used in Milvus
 */

const { pipeline } = require("@xenova/transformers");

// Singleton — one pipeline instance is kept alive for the process lifetime.
let embeddingPipeline;

/**
 * Converts a text string into a 384-dimensional embedding vector.
 *
 * @param {string} text - The input sentence to embed.
 * @returns {Promise<number[]>} Flat array of 384 floats, ready for Milvus.
 * @throws Will re-throw any model loading or inference error.
 */
async function getEmbedding(text) {
  if (!embeddingPipeline) {
    console.log("[Embedding] Loading model (Xenova/all-MiniLM-L6-v2)...");
    embeddingPipeline = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
    console.log("[Embedding] Model ready");
  }

  const result = await embeddingPipeline(text, { pooling: "mean", normalize: true });
  return Array.from(result.data);
}

module.exports = { getEmbedding };
