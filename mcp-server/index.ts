/**
 * SabiRole Admin MCP server: stdio entry for Claude Desktop.
 * The tools live in ./tools.ts; the same tools are served over HTTP for remote
 * agents (Meta Muse etc.) at /api/mcp, see app/api/mcp/route.ts.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { PrismaPg } from "@prisma/adapter-pg";
import * as dotenv from "dotenv";
import * as path from "path";
import { PrismaClient } from "../generated/prisma/client";
import { createServer } from "./tools";

dotenv.config({ path: path.resolve(__dirname, "../.env.local") });

// One small pool per MCP process (Claude Desktop starts more than one), shared
// with the lib/* helpers via the same global getPrisma() uses, so each process
// holds at most 3 pooler connections instead of two default pools of 10.
const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
  max: 3,
  connectionTimeoutMillis: 15_000,
  idleTimeoutMillis: 30_000,
});
const db = new PrismaClient({ adapter });
globalThis.__grouhPrismaClient = db;

async function main() {
  const transport = new StdioServerTransport();
  await createServer(db).connect(transport);
}

main().catch((err) => {
  console.error("SabiRole MCP server fatal error:", err);
  process.exit(1);
});
