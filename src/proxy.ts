import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("x-request-id", requestId);

  const path = request.nextUrl.pathname;
  if (path.startsWith("/api/") && path !== "/api/health") {
    console.log(JSON.stringify({
      timestamp: new Date().toISOString(),
      severity: "info",
      service: "atrina-baas",
      message: "api.request",
      requestId,
      method: request.method,
      path,
    }));
  }
  return response;
}

export const config = {
  matcher: "/api/:path*",
};
