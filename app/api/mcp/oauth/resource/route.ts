import { protectedResourceMetadata } from "@/lib/mcp-gateway";

// Served at /.well-known/oauth-protected-resource (rewrite in next.config.ts).
export async function GET(req: Request) {
  return protectedResourceMetadata(req);
}
