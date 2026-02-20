/**
 * Entry Point — Express Application
 *
 * Responsibilities:
 *   - Load environment variables
 *   - Configure middleware (CORS, JSON parsing, request logging)
 *   - Mount route modules
 *   - Register the global error handler
 *   - Start the HTTP server with graceful shutdown support
 *
 * Adding a new feature? Create a route file under routes/, a controller under
 * controllers/, and — if it has non-trivial logic — a service under services/.
 * Then mount it below with app.use().
 */

require("dotenv").config();

const express      = require("express");
const cors         = require("cors");

const pool         = require("./config/postgre");
const milvus       = require("./config/milvus");
const refundRoutes = require("./routes/refundRoutes");
const logger       = require("./middleware/logger");
const errorHandler = require("./middleware/errorHandler");

const PORT = process.env.PORT || 3000;
const app  = express();

// ─── Middleware ───────────────────────────────────────────────────────────────

app.use(cors({
  // TODO: restrict to specific client origins before going to production.
  origin:         "*",
  methods:        ["GET", "POST", "PUT", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

app.use(express.json());
app.use(logger);

// ─── Connectivity Probes ──────────────────────────────────────────────────────
// Quick liveness checks for both data stores — useful during deployment and
// local development, but not part of the public API contract.

app.get("/test-postgre", async (req, res, next) => {
  try {
    const result = await pool.query("SELECT NOW()");
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

app.get("/test-milvus", async (req, res, next) => {
  try {
    const collections = await milvus.showCollections();
    res.json(collections);
  } catch (err) {
    next(err);
  }
});

// ─── Routes ───────────────────────────────────────────────────────────────────

app.use("/", refundRoutes);

// ─── Fallback & Error Handling ────────────────────────────────────────────────

app.use((req, res) => res.status(404).json({ error: "Route not found" }));

// Error handler must be registered last so it catches errors from all routes.
app.use(errorHandler);

// ─── Server Startup & Graceful Shutdown ───────────────────────────────────────

const server = app.listen(PORT, () => {
  console.log(`[Server] Running on port ${PORT} (${process.env.NODE_ENV || "development"})`);
});

/**
 * Graceful shutdown — gives in-flight requests time to finish before closing
 * DB connections. Triggered by OS signals or a container orchestrator (e.g.
 * Kubernetes sends SIGTERM before force-killing the pod).
 */
function shutdown(signal) {
  console.log(`[Server] ${signal} received — shutting down gracefully`);

  server.close(async () => {
    try {
      await pool.end();
      console.log("[Server] PostgreSQL pool closed");
    } catch (err) {
      console.error("[Server] Error closing PostgreSQL pool:", err.message);
    }
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT",  () => shutdown("SIGINT"));
