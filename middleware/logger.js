/**
 * Request Logger Middleware
 *
 * Logs each HTTP request on response completion with:
 *   [METHOD] /path  STATUS  NNNms
 *
 * Request bodies are logged for debugging but sensitive fields are masked
 * to avoid leaking credentials or PII in logs.
 *
 * Timing is measured from when the request enters this middleware to when
 * the response "finish" event fires (headers flushed + body sent).
 */

/** Fields whose values are replaced with "***" in logged request bodies. */
const SENSITIVE_KEYS = new Set(["password", "token", "secret", "authorization", "apiKey"]);

/**
 * Returns a shallow copy of obj with SENSITIVE_KEYS values masked.
 *
 * @param {object} obj
 * @returns {object}
 */
function sanitise(obj) {
  if (!obj || typeof obj !== "object") return obj;

  return Object.fromEntries(
    Object.entries(obj).map(([key, value]) =>
      SENSITIVE_KEYS.has(key.toLowerCase()) ? [key, "***"] : [key, value]
    )
  );
}

/**
 * Express middleware — attach to app before routes.
 */
const logger = (req, res, next) => {
  const start = Date.now();

  res.on("finish", () => {
    const duration = Date.now() - start;
    console.log(`[${req.method}] ${req.path}  ${res.statusCode}  ${duration}ms`);

    if (Object.keys(req.body || {}).length > 0) {
      console.log("  body:", JSON.stringify(sanitise(req.body), null, 2));
    }
  });

  next();
};

module.exports = logger;
