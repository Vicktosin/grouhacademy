import { authorize } from "@/lib/mcp-gateway";

// OAuth sign-in page for remote MCP agents (see lib/mcp-gateway.ts).
export async function GET(req: Request) {
  return authorize(req, "SabiRole");
}

export async function POST(req: Request) {
  return authorize(req, "SabiRole");
}
