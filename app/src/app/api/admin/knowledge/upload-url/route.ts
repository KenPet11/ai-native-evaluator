import { NextRequest } from "next/server";
import { apiGuard } from "@/lib/security";
import { getSupabase, isSupabaseConfigured, KNOWLEDGE_UPLOADS_BUCKET } from "@/lib/supabase";
import { randomUUID } from "crypto";

/**
 * POST /api/admin/knowledge/upload-url
 *
 * Generates a signed upload URL for Supabase Storage so the client can
 * upload files directly — bypassing Vercel's 4.5MB body size limit.
 *
 * Body: { fileName: string, contentType: string }
 * Returns: { signedUrl: string, storagePath: string }
 */
export async function POST(request: NextRequest) {
  try {
    const guard = await apiGuard(request, {
      rateLimitTier: "default",
      requireAuth: true,
      requiredRole: "admin",
    });
    if (!guard.allowed) return guard.response;

    if (!isSupabaseConfigured()) {
      return Response.json({ error: "Storage not configured" }, { status: 503 });
    }

    const { fileName } = await request.json();
    if (!fileName) {
      return Response.json({ error: "fileName is required" }, { status: 400 });
    }

    const supabase = getSupabase();

    // Generate a unique path to avoid collisions
    const ext = fileName.split(".").pop() || "bin";
    const storagePath = `${randomUUID()}.${ext}`;

    const { data, error } = await supabase.storage
      .from(KNOWLEDGE_UPLOADS_BUCKET)
      .createSignedUploadUrl(storagePath);

    if (error) {
      console.error("[knowledge/upload-url] Failed to create signed URL:", error.message);
      return Response.json(
        { error: `Storage error: ${error.message}` },
        { status: 500 }
      );
    }

    return Response.json({
      signedUrl: data.signedUrl,
      storagePath,
      token: data.token,
    });
  } catch (err) {
    console.error("[knowledge/upload-url] Error:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to generate upload URL" },
      { status: 500 }
    );
  }
}
