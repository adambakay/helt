import crypto from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { isOpenDemo } from "@/lib/auth";
import { createBaselineMcpServer } from "@/lib/mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Api-Key, Accept, Mcp-Session-Id",
};

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function isAuthorized(req: Request): boolean {
  const expected = process.env.MCP_API_KEY?.trim();
  if (!expected) return isOpenDemo();

  const auth = req.headers.get("authorization");
  if (auth && auth.startsWith("Bearer ") && safeEqual(auth.slice(7).trim(), expected)) {
    return true;
  }

  const headerKey = req.headers.get("x-api-key")?.trim();
  if (headerKey && safeEqual(headerKey, expected)) {
    return true;
  }

  try {
    const url = new URL(req.url);
    const queryKey = (url.searchParams.get("key") ?? url.searchParams.get("token"))?.trim();
    if (queryKey && safeEqual(queryKey, expected)) {
      return true;
    }
  } catch {
    // ignore malformed URL
  }

  return false;
}

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

async function handleMcpRequest(req: Request): Promise<Response> {
  if (!isAuthorized(req)) {
    return withCors(
      new Response(JSON.stringify({ error: "Unauthorized. Provide Bearer MCP_API_KEY." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
  }

  const server = createBaselineMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);
  const response = await transport.handleRequest(req);
  return withCors(response);
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: Request) {
  return handleMcpRequest(req);
}

export async function GET(req: Request) {
  return handleMcpRequest(req);
}

export async function DELETE(req: Request) {
  return handleMcpRequest(req);
}
