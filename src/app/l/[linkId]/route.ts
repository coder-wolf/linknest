import { NextRequest, NextResponse } from "next/server";
import { trackClick } from "@/lib/analytics";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ linkId: string }> },
) {
  const { linkId } = await params;
  if (!linkId || linkId.length > 64) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  const ip = clientIp(request.headers);
  const limiter = await rateLimit(`click:${ip}`, 120, 60_000);
  if (!limiter.ok) {
    return new NextResponse("Too many requests", {
      status: 429,
      headers: { "Retry-After": String(limiter.retryAfter) },
    });
  }

  const linkLimiter = await rateLimit(`click-link:${linkId}`, 3000, 60_000);
  if (!linkLimiter.ok) {
    return new NextResponse("Too many requests", {
      status: 429,
      headers: { "Retry-After": String(linkLimiter.retryAfter) },
    });
  }

  const url = await trackClick({
    linkId,
    referrer: request.headers.get("referer"),
    userAgent: request.headers.get("user-agent"),
    ip,
    appHost: request.nextUrl.host,
  });

  if (!url) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.redirect(url, 302);
}
