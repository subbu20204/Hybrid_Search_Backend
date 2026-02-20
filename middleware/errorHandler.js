/**
 * Global Express error-handling middleware.
 *
 * Register this AFTER all routes. The four-argument signature is how Express
 * identifies a middleware as an error handler.
 *
 * Usage:
 *   app.use(errorHandler);
 *
 * Any route or middleware can pass control here with next(err). In Express 5
 * (used by this project), async errors are forwarded automatically without
 * an explicit try/catch.
 */
const errorHandler = (err, req, res, _next) => {
  // Always log the full stack server-side for debugging.
  console.error(`[Error] ${req.method} ${req.path} — ${err.message}`, err.stack);

  const status = err.status || err.statusCode || 500;

  res.status(status).json({
    error: err.message || "Internal server error",
    // Stack trace is only included in development to avoid leaking internals.
    ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
  });
};

module.exports = errorHandler;
