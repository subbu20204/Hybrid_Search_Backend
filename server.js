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
  origin:         "*",
  methods:        ["GET", "POST", "PUT", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));
app.use(logger);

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
app.use(errorHandler);

// ─── Server Startup ───────────────────────────────────────

const server = app.listen(PORT, () => {
  console.log(`[Server] Running on port ${PORT} (${process.env.NODE_ENV || "development"})`);
});
