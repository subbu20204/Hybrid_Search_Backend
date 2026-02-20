/**
 * PostgreSQL Connection Pool & Schema Bootstrap
 *
 * Exports a singleton pg.Pool connected to the Neon serverless PostgreSQL
 * database defined in DATABASE_URL.
 *
 * On module load, init() runs CREATE TABLE IF NOT EXISTS for each table.
 * This is idempotent — safe to execute on every process start.
 *
 * Schema overview:
 *   companies               — company_id, name, category
 *   refund_policies         — per-company return window, fees, shipping flag
 *   policy_structured_rules — flexible key-value flags per policy
 *   orders                  — order records linked to companies
 *   refund_requests         — audit log of every evaluation outcome
 *
 * Required environment variable:
 *   DATABASE_URL — full Neon connection string (includes password)
 */

const { Pool } = require("pg");
require("dotenv").config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Neon uses a managed TLS certificate; no local CA bundle is needed.
  ssl: { rejectUnauthorized: false },
});

// ─────────────────────────────────────────────────────────────────────────────
// Schema Initialisation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Creates all application tables if they do not already exist.
 * Called automatically when this module is first required.
 */
async function init() {
  try {
    // Parent tables first — children reference them via FK constraints.

    await pool.query(`
      CREATE TABLE IF NOT EXISTS companies (
        id       SERIAL PRIMARY KEY,
        name     TEXT NOT NULL,
        category TEXT
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS refund_policies (
        id                     SERIAL PRIMARY KEY,
        company_id             INT REFERENCES companies(id),
        return_window_days     INT,
        restocking_fee_percent INT,
        free_return_shipping   BOOLEAN,
        created_at             TIMESTAMP DEFAULT NOW()
      )
    `);

    // Key-value pairs allow new rule flags to be added without schema migrations.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS policy_structured_rules (
        id         SERIAL PRIMARY KEY,
        policy_id  INT REFERENCES refund_policies(id),
        rule_key   TEXT,
        rule_value TEXT
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id               SERIAL PRIMARY KEY,
        order_id         TEXT UNIQUE,
        company_id       INT REFERENCES companies(id),
        purchase_date    DATE,
        product_category TEXT,
        price            NUMERIC(10,2)
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS refund_requests (
        id               SERIAL PRIMARY KEY,
        order_id         TEXT,
        reason           TEXT,
        condition        TEXT,
        decision         TEXT,
        confidence_score FLOAT,
        created_at       TIMESTAMP DEFAULT NOW()
      )
    `);

    console.log("[PostgreSQL] Schema ready");
  } catch (err) {
    // Schema failures are fatal — the app cannot operate without its tables.
    console.error("[PostgreSQL] Schema init failed:", err.message);
    process.exit(1);
  }
}

init();

module.exports = pool;
