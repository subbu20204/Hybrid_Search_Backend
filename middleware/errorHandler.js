const errorHandler = (err, req, res, _next) => {
  console.error(`[Error] ${req.method} ${req.path} — ${err.message}`, err.stack);

  const status = err.status || err.statusCode || 500;

  res.status(status).json({
    error: err.message || "Internal server error",
    ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
  });
};

module.exports = errorHandler;
