import { token } from "@/lib/mcp-gateway";

// OAuth token endpoint for remote MCP agents (see lib/mcp-gateway.ts).
export async function POST(req: Request) {
  return token(req);
}
