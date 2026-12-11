import { registerClient } from "@/lib/mcp-gateway";

// OAuth dynamic client registration for remote MCP agents (see lib/mcp-gateway.ts).
export async function POST(req: Request) {
  return registerClient(req);
}
