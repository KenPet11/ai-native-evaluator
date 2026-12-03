import { NextRequest, NextResponse } from "next/server";
import { apiGuard, validateAccessCode } from "@/lib/security";
import { parseBody, authRequestSchema } from "@/lib/schemas";

export async function POST(request: NextRequest) {
  // Rate limit auth endpoint aggressively to prevent access code brute forcing.
  // Skip origin check is NOT safe here — middleware handles it.
  const guard = await apiGuard(request, {
    rateLimitTier: "auth",
    requireAuth: false, // This IS the auth endpoint
  });
  if (!guard.allowed) return guard.response;

  const parsed = await parseBody(request, authRequestSchema);
  if (parsed instanceof Response) return parsed;

  const { accessCode } = parsed;

  // Use timing-safe comparison to prevent brute-force timing attacks.
  // validateAccessCode uses crypto.timingSafeEqual internally.
  const auth = validateAccessCode(
    new Request("http://localhost", {
      headers: { "x-access-code": accessCode },
    })
  );

  if (!auth.valid) {
    return NextResponse.json(
      { success: false, error: auth.error || "Invalid access code." },
      { status: 401, headers: guard.rateLimitHeaders }
    );
  }

  return NextResponse.json(
    { success: true, role: auth.role },
    { headers: guard.rateLimitHeaders }
  );
}
