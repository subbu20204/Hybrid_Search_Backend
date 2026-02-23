require("dotenv").config();

const { MilvusClient } = require("@zilliz/milvus2-sdk-node");

const client = new MilvusClient({
  address:  process.env.MILVUS_ADDRESS,
  username: process.env.MILVUS_USERNAME,
  password: process.env.MILVUS_PASSWORD,
  ssl:      true,
});

module.exports = client;
