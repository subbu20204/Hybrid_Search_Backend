/**
 * Logs each HTTP request on response completion with:
 *   [METHOD] /path  STATUS  NNNms
 *
 * Timing is measured from when the request enters this middleware to when
 * the response "finish" event fires (headers flushed + body sent).
 */

const logger = (req, res, next) => {
  const start = Date.now();

  res.on("finish", () => {
    const duration = Date.now() - start;
    console.log(`[${req.method}] ${req.path}  ${res.statusCode}  ${duration}ms`);

    if (Object.keys(req.body || {}).length > 0) {
      console.log("  body:", JSON.stringify(req.body, null, 2));
    }
  });

  next();
};

module.exports = logger;
