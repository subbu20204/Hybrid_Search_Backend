/**
 * PostgreSQL Seeder
 *
 * Populates all tables with demo data for local development and testing.
 * All writes are wrapped in a single transaction — either every insert
 * succeeds or the database is left unchanged.
 *
 * Usage:
 *   node config/postgre-seed.js
 *
 * WARNING: This script TRUNCATES all tables before inserting. Do not run
 * against a production database.
 *
 * Note on randomised rules:
 *   allow_opened_items and final_sale_items are randomised on each seed so
 *   that manual test runs exercise different decision paths. If you need
 *   fully deterministic seeds, replace Math.random() with fixed values.
 */

require("dotenv").config();

const pool = require("./postgre");

async function seedData() {
  // Acquire a dedicated client so we can wrap everything in one transaction.
  const client = await pool.connect();

  try {
    console.log("[Seed] Starting PostgreSQL seeding...");

    await client.query("BEGIN");

    // Truncate in reverse-dependency order so FK constraints are not violated.
    await client.query("TRUNCATE refund_requests         RESTART IDENTITY CASCADE");
    await client.query("TRUNCATE orders                  RESTART IDENTITY CASCADE");
    await client.query("TRUNCATE policy_structured_rules RESTART IDENTITY CASCADE");
    await client.query("TRUNCATE refund_policies         RESTART IDENTITY CASCADE");
    await client.query("TRUNCATE companies               RESTART IDENTITY CASCADE");

    // ── Companies ─────────────────────────────────────────────────────────────

    const { rows: companies } = await client.query(`
      INSERT INTO companies (name, category) VALUES
        ('TechNova',    'Electronics'),
        ('FashionHub',  'Apparel'),
        ('HomeComfort', 'Furniture'),
        ('ElectroCore', 'Electronics'),
        ('StyleLuxe',   'Apparel')
      RETURNING id
    `);
    const companyIds = companies.map((r) => r.id);

    // ── Refund Policies ───────────────────────────────────────────────────────

    const { rows: policies } = await client.query(
      `INSERT INTO refund_policies
         (company_id, return_window_days, restocking_fee_percent, free_return_shipping)
       VALUES
         ($1, 30, 15, true ),   -- TechNova
         ($2, 60,  0, true ),   -- FashionHub
         ($3, 14, 20, false),   -- HomeComfort
         ($4, 45, 10, true ),   -- ElectroCore
         ($5, 30,  5, true )    -- StyleLuxe
       RETURNING id`,
      [companyIds[0], companyIds[1], companyIds[2], companyIds[3], companyIds[4]]
    );

    // ── Structured Rules ──────────────────────────────────────────────────────

    for (const policy of policies) {
      // allow_opened_items and final_sale_items are randomised so test outcomes
      // vary between runs and exercise different decision-engine branches.
      const rules = [
        { key: "allow_opened_items",     value: Math.random() > 0.5 ? "true" : "false" },
        { key: "defective_override",     value: "true" },
        { key: "digital_non_refundable", value: "true" },
        { key: "final_sale_items",       value: Math.random() > 0.5 ? "true" : "false" },
        { key: "damages_refund",         value: "true" },
      ];

      for (const rule of rules) {
        await client.query(
          "INSERT INTO policy_structured_rules (policy_id, rule_key, rule_value) VALUES ($1, $2, $3)",
          [policy.id, rule.key, rule.value]
        );
      }
    }

    // ── Orders ────────────────────────────────────────────────────────────────

    const orders = [
      { orderId: "ORD-001", companyIdx: 0, date: "2025-12-01", category: "Laptop",     price: 1299.99 },
      { orderId: "ORD-002", companyIdx: 0, date: "2025-12-05", category: "Headphones", price:  199.99 },
      { orderId: "ORD-003", companyIdx: 1, date: "2025-11-20", category: "Dress",       price:   79.99 },
      { orderId: "ORD-004", companyIdx: 1, date: "2025-11-25", category: "Jacket",      price:  149.99 },
      { orderId: "ORD-005", companyIdx: 2, date: "2025-12-10", category: "Sofa",        price:  899.99 },
      { orderId: "ORD-006", companyIdx: 2, date: "2025-12-12", category: "Armchair",    price:  349.99 },
      { orderId: "ORD-007", companyIdx: 3, date: "2025-11-15", category: "Monitor",     price:  299.99 },
      { orderId: "ORD-008", companyIdx: 3, date: "2025-11-18", category: "Keyboard",    price:   89.99 },
      { orderId: "ORD-009", companyIdx: 4, date: "2025-12-08", category: "Shirt",       price:   45.99 },
      { orderId: "ORD-010", companyIdx: 4, date: "2025-12-09", category: "Pants",       price:   65.99 },
    ];

    for (const order of orders) {
      await client.query(
        `INSERT INTO orders (order_id, company_id, purchase_date, product_category, price)
         VALUES ($1, $2, $3::DATE, $4, $5)`,
        [order.orderId, companyIds[order.companyIdx], order.date, order.category, order.price]
      );
    }

    // ── Historical Refund Scenarios (audit log) ───────────────────────────────

    const scenarios = [
      { orderId: "ORD-001", reason: "Not as described",             condition: "unopened",  decision: "APPROVED", score: 0.95 },
      { orderId: "ORD-002", reason: "Defective - audio issues",     condition: "defective", decision: "APPROVED", score: 0.92 },
      { orderId: "ORD-003", reason: "Wrong size",                   condition: "unused",    decision: "APPROVED", score: 0.98 },
      { orderId: "ORD-004", reason: "Changed mind",                 condition: "worn",      decision: "PARTIAL",  score: 0.65 },
      { orderId: "ORD-005", reason: "Damaged on arrival",           condition: "damaged",   decision: "APPROVED", score: 0.99 },
      { orderId: "ORD-006", reason: "Missing cushion",              condition: "defective", decision: "APPROVED", score: 0.88 },
      { orderId: "ORD-007", reason: "Display issues after 2 weeks", condition: "defective", decision: "DENIED",   score: 0.40 },
      { orderId: "ORD-008", reason: "Compatibility issue",          condition: "unused",    decision: "DENIED",   score: 0.55 },
      { orderId: "ORD-009", reason: "Color faded after washing",    condition: "used",      decision: "PARTIAL",  score: 0.70 },
      { orderId: "ORD-010", reason: "Seam torn after 1 wear",       condition: "defective", decision: "APPROVED", score: 0.85 },
    ];

    for (const scenario of scenarios) {
      await client.query(
        `INSERT INTO refund_requests (order_id, reason, condition, decision, confidence_score)
         VALUES ($1, $2, $3, $4, $5)`,
        [scenario.orderId, scenario.reason, scenario.condition, scenario.decision, scenario.score]
      );
    }

    await client.query("COMMIT");
    console.log("[Seed] PostgreSQL seeding completed successfully");
    process.exit(0);
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[Seed] Failed — transaction rolled back:", err.message);
    process.exit(1);
  } finally {
    client.release();
  }
}

seedData();
