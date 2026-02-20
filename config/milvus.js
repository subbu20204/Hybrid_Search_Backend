/**
 * Milvus Client — Zilliz Cloud (managed Milvus)
 *
 * Exports a singleton MilvusClient connected to the Zilliz cluster defined
 * in environment variables. SSL is always enabled because Zilliz Cloud
 * endpoints are TLS-only.
 *
 * Required environment variables (set in .env):
 *   MILVUS_ADDRESS   — host:port, e.g. "your-cluster.zillizcloud.com:19530"
 *   MILVUS_USERNAME  — cluster username
 *   MILVUS_PASSWORD  — cluster password
 *
 * All callers (seeder, service) import this module to share one connection.
 */

require("dotenv").config();

const { MilvusClient } = require("@zilliz/milvus2-sdk-node");

const client = new MilvusClient({
  address:  process.env.MILVUS_ADDRESS,
  username: process.env.MILVUS_USERNAME,
  password: process.env.MILVUS_PASSWORD,
  ssl:      true,
});

module.exports = client;
