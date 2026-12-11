/**
 * MCP gateway: serves this app's admin MCP tools over Streamable HTTP so
 * remote agents (Meta Muse, Claude.ai custom connectors, any MCP client in
 * the cloud) can use the same tools Claude Desktop gets over stdio.
 *
 * Endpoint: POST /api/mcp. Two ways to sign in, both tied to MCP_GATEWAY_KEY
 * (a secret of at least 32 characters, set in the deployment's environment):
 *
 *  1. Static bearer key: `Authorization: Bearer <MCP_GATEWAY_KEY>`.
 *  2. OAuth 2.1 (authorization code + PKCE, dynamic client registration):
 *     the client discovers /.well-known/oauth-protected-resource from the
 *     401, registers, and sends the user to /api/mcp/oauth/authorize, where
 *     they type MCP_GATEWAY_KEY once. The client then holds signed tokens.
 *
 * Everything is stateless (no tables): client ids, codes and tokens are
 * HMAC-signed with a key derived from MCP_GATEWAY_KEY, so changing
 * MCP_GATEWAY_KEY signs every connected agent out at once.
 *
 * This file is shared by grouhacademy-app and grouh-management; keep the two
 * copies identical.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

const ACCESS_TOKEN_TTL = 60 * 60 * 24; // 1 day
const REFRESH_TOKEN_TTL = 60 * 60 * 24 * 180; // 180 days
const CODE_TTL = 60 * 5; // 5 minutes
const SCOPE = "mcp";

export const MCP_PATH = "/api/mcp";

// ── Keys and signing ────────────────────────────────────────────────────────

function gatewayKey(): string | null {
  const key = process.env.MCP_GATEWAY_KEY?.trim();
  return key && key.length >= 32 ? key : null;
}

function now() {
  return Math.floor(Date.now() / 1000);
}

function signingKey(key: string) {
  return createHmac("sha256", key).update("mcp-gateway-signing-v1").digest();
}

type TokenType = "client" | "code" | "at" | "rt";
type Signed = { typ: TokenType; exp?: number; [k: string]: unknown };

function sign(payload: Signed, key: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = createHmac("sha256", signingKey(key)).update(body).digest("base64url");
  return `${body}.${mac}`;
}

function verify(token: string | null | undefined, typ: TokenType, key: string): Signed | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, mac] = parts;
  const expected = createHmac("sha256", signingKey(key)).update(body).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let payload: Signed;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (payload.typ !== typ) return null;
  if (typeof payload.exp === "number" && payload.exp < now()) return null;
  return payload;
}

function sameSecret(a: string, b: string) {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function origin(req: Request) {
  return new URL(req.url).origin;
}

function resourceMetadataUrl(req: Request) {
  return `${origin(req)}/.well-known/oauth-protected-resource${MCP_PATH}`;
}

function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

function oauthError(error: string, description: string, status = 400) {
  return jsonResponse({ error, error_description: description }, status);
}

function gatewayOff() {
  return jsonResponse(
    { error: "gateway_disabled", error_description: "Set MCP_GATEWAY_KEY (32+ characters) in the server environment to turn the MCP gateway on." },
    503,
  );
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Redirect URIs must be https, or http on this machine (local MCP clients). */
function isAllowedRedirectUri(uri: string) {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

function pkceChallenge(verifier: string) {
  return createHash("sha256").update(verifier).digest("base64url");
}

async function readParams(req: Request): Promise<URLSearchParams> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(body)) if (typeof v === "string") params.set(k, v);
    return params;
  }
  return new URLSearchParams(await req.text());
}

// ── MCP endpoint ────────────────────────────────────────────────────────────

/** Returns a 401/503 response, or null when the request may use the tools. */
function authenticate(req: Request): Response | null {
  const key = gatewayKey();
  if (!key) return gatewayOff();
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1].trim();
  if (token && (sameSecret(token, key) || verify(token, "at", key))) return null;
  return jsonResponse(
    { error: "invalid_token", error_description: "Sign in with OAuth or send Authorization: Bearer <MCP_GATEWAY_KEY>." },
    401,
    {
      "WWW-Authenticate": `Bearer realm="mcp", resource_metadata="${resourceMetadataUrl(req)}"${token ? ', error="invalid_token"' : ""}`,
    },
  );
}

/**
 * Handles one MCP request statelessly: a fresh server and transport per
 * request (serverless functions keep no sessions between requests).
 */
export async function handleMcpRequest(req: Request, createServer: () => McpServer): Promise<Response> {
  const denied = authenticate(req);
  if (denied) return denied;
  if (req.method === "GET" || req.method === "DELETE") {
    // No server-initiated streams or sessions in stateless mode.
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }
  const server = createServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(req);
}

// ── OAuth discovery ─────────────────────────────────────────────────────────

/** RFC 9728 protected resource metadata. */
export function protectedResourceMetadata(req: Request) {
  const base = origin(req);
  return jsonResponse({
    resource: `${base}${MCP_PATH}`,
    authorization_servers: [base],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
  });
}

/** RFC 8414 authorization server metadata. */
export function authorizationServerMetadata(req: Request) {
  const base = origin(req);
  return jsonResponse({
    issuer: base,
    authorization_endpoint: `${base}${MCP_PATH}/oauth/authorize`,
    token_endpoint: `${base}${MCP_PATH}/oauth/token`,
    registration_endpoint: `${base}${MCP_PATH}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    scopes_supported: [SCOPE],
  });
}

// ── Dynamic client registration (RFC 7591) ──────────────────────────────────

export async function registerClient(req: Request) {
  const key = gatewayKey();
  if (!key) return gatewayOff();
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return oauthError("invalid_client_metadata", "Send the client metadata as JSON.");
  const redirectUris = body.redirect_uris;
  if (
    !Array.isArray(redirectUris) ||
    redirectUris.length === 0 ||
    redirectUris.length > 10 ||
    !redirectUris.every((u) => typeof u === "string" && isAllowedRedirectUri(u))
  ) {
    return oauthError("invalid_redirect_uri", "redirect_uris must be https URLs (or http://localhost).");
  }
  const clientName = typeof body.client_name === "string" ? body.client_name.slice(0, 100) : "MCP client";
  const clientId = sign({ typ: "client", ru: redirectUris, n: clientName }, key);
  return jsonResponse(
    {
      client_id: clientId,
      client_id_issued_at: now(),
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPE,
    },
    201,
  );
}

// ── Authorization endpoint ──────────────────────────────────────────────────

type AuthorizeRequest = {
  clientId: string;
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
};

/** Validates the request. Errors here are shown on the page, never redirected. */
function parseAuthorize(params: URLSearchParams, key: string): AuthorizeRequest | string {
  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  if (!clientId) return "Missing client_id.";
  if (!redirectUri || !isAllowedRedirectUri(redirectUri)) return "Missing or invalid redirect_uri.";
  // Registered clients may only use their registered redirect URIs. Other
  // client ids (clients that skip registration) may use any https URI; the
  // page shows where the sign-in will go before the key is typed.
  const client = verify(clientId, "client", key);
  if (client && !(client.ru as string[]).includes(redirectUri)) return "redirect_uri is not registered for this client.";
  if (params.get("response_type") !== "code") return "response_type must be code.";
  const codeChallenge = params.get("code_challenge");
  if (!codeChallenge || params.get("code_challenge_method") !== "S256") return "PKCE with code_challenge_method=S256 is required.";
  return {
    clientId,
    clientName: client ? String(client.n) : "An MCP client",
    redirectUri,
    codeChallenge,
    state: params.get("state"),
  };
}

function page(appName: string, inner: string, status = 200, extraHead = "") {
  return new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Connect an agent · ${escapeHtml(appName)}</title>${extraHead}
<style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#f4f6f8;color:#1a202c;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px}
main{background:#fff;max-width:440px;width:100%;padding:28px;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.08)}
h1{font-size:20px;margin:0 0 12px}p{line-height:1.5;margin:0 0 12px}code{background:#edf2f7;padding:1px 4px;border-radius:4px;word-break:break-all}
label{display:block;font-weight:600;margin:16px 0 6px}input[type=password]{width:100%;box-sizing:border-box;padding:10px;font-size:15px;border:1px solid #cbd5e0;border-radius:8px}
button,.btn{display:inline-block;margin-top:16px;background:#1a365d;color:#fff;border:0;padding:11px 18px;font-size:15px;border-radius:8px;cursor:pointer;text-decoration:none}
.err{color:#c53030;font-weight:600}.muted{color:#4a5568;font-size:14px}</style></head><body><main>${inner}</main></body></html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}

function authorizeForm(appName: string, a: AuthorizeRequest, params: URLSearchParams, error?: string) {
  const host = new URL(a.redirectUri).host;
  const hidden = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "scope", "resource"]
    .filter((k) => params.get(k) !== null)
    .map((k) => `<input type="hidden" name="${k}" value="${escapeHtml(params.get(k)!)}">`)
    .join("");
  return page(
    appName,
    `<h1>Connect an agent to ${escapeHtml(appName)}</h1>
<p><strong>${escapeHtml(a.clientName)}</strong> wants to use the ${escapeHtml(appName)} admin tools. It will be able to read and change data, as you can.</p>
<p class="muted">After you sign in you will be sent to <code>${escapeHtml(host)}</code>. Continue only if you started this connection.</p>
${error ? `<p class="err">${escapeHtml(error)}</p>` : ""}
<form method="post">${hidden}
<label for="key">Gateway key</label>
<input id="key" name="gateway_key" type="password" autocomplete="off" required autofocus>
<button type="submit">Allow access</button></form>`,
    error ? 401 : 200,
  );
}

export async function authorize(req: Request, appName: string) {
  const key = gatewayKey();
  if (!key) return gatewayOff();
  const params = req.method === "POST" ? await readParams(req) : new URL(req.url).searchParams;
  const parsed = parseAuthorize(params, key);
  if (typeof parsed === "string") return page(appName, `<h1>Can't connect</h1><p class="err">${escapeHtml(parsed)}</p>`, 400);

  if (req.method !== "POST") return authorizeForm(appName, parsed, params);

  const typed = params.get("gateway_key")?.trim() ?? "";
  if (!typed || !sameSecret(typed, key)) return authorizeForm(appName, parsed, params, "That key is not right.");

  const code = sign(
    { typ: "code", cid: parsed.clientId, ru: parsed.redirectUri, cc: parsed.codeChallenge, exp: now() + CODE_TTL },
    key,
  );
  const target = new URL(parsed.redirectUri);
  target.searchParams.set("code", code);
  if (parsed.state !== null) target.searchParams.set("state", parsed.state);
  target.searchParams.set("iss", origin(req));
  const href = escapeHtml(target.toString());
  // Sent on with a page rather than a 302: the site's CSP (form-action
  // 'self') would block a form post that redirects to another site.
  return page(
    appName,
    `<h1>Connected</h1><p>Returning you to the agent…</p><p><a class="btn" href="${href}">Continue</a></p>`,
    200,
    `<meta http-equiv="refresh" content="0;url=${href}">`,
  );
}

// ── Token endpoint ──────────────────────────────────────────────────────────

function issueTokens(clientId: string, key: string) {
  return jsonResponse({
    access_token: sign({ typ: "at", cid: clientId, exp: now() + ACCESS_TOKEN_TTL }, key),
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL,
    refresh_token: sign({ typ: "rt", cid: clientId, exp: now() + REFRESH_TOKEN_TTL }, key),
    scope: SCOPE,
  });
}

export async function token(req: Request) {
  const key = gatewayKey();
  if (!key) return gatewayOff();
  const params = await readParams(req);

  // client_id may also come in HTTP Basic auth (client_secret_basic).
  let clientId = params.get("client_id");
  const basic = /^Basic\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!clientId && basic) {
    const decoded = Buffer.from(basic[1], "base64").toString("utf8");
    clientId = decodeURIComponent(decoded.split(":")[0] ?? "");
  }

  const grant = params.get("grant_type");
  if (grant === "authorization_code") {
    const code = verify(params.get("code"), "code", key);
    if (!code) return oauthError("invalid_grant", "The code is invalid or has expired.");
    if (clientId && clientId !== code.cid) return oauthError("invalid_grant", "The code was issued to another client.");
    const redirectUri = params.get("redirect_uri");
    if (redirectUri && redirectUri !== code.ru) return oauthError("invalid_grant", "redirect_uri does not match.");
    const verifier = params.get("code_verifier");
    if (!verifier || pkceChallenge(verifier) !== code.cc) return oauthError("invalid_grant", "PKCE verification failed.");
    return issueTokens(String(code.cid), key);
  }

  if (grant === "refresh_token") {
    const refresh = verify(params.get("refresh_token"), "rt", key);
    if (!refresh) return oauthError("invalid_grant", "The refresh token is invalid or has expired.");
    if (clientId && clientId !== refresh.cid) return oauthError("invalid_grant", "The refresh token was issued to another client.");
    return issueTokens(String(refresh.cid), key);
  }

  return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
}
