import { authorizationServerMetadata } from "@/lib/mcp-gateway";

// Served at /.well-known/oauth-authorization-server (rewrite in next.config.ts).
export async function GET(req: Request) {
  return authorizationServerMetadata(req);
}
