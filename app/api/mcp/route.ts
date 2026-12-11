import { handleMcpRequest } from "@/lib/mcp-gateway";
import { getPrisma } from "@/lib/prisma";
import { createServer } from "@/mcp-server/tools";

// MCP gateway: the SabiRole admin tools (the same ones Claude Desktop gets
// over stdio) for remote agents such as Meta Muse. See lib/mcp-gateway.ts.
export const maxDuration = 60;

function handle(req: Request) {
  return handleMcpRequest(req, () => createServer(getPrisma()));
}

export async function POST(req: Request) {
  return handle(req);
}

export async function GET(req: Request) {
  return handle(req);
}

export async function DELETE(req: Request) {
  return handle(req);
}
