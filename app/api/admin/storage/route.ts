import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

const SESSION_COOKIE = "admin_session";
const SESSION_VALUE = "authenticated";
const ALLOWED_BUCKET = "property-images";
const ALLOWED_FOLDERS = new Set([
  "thumbnails",
  "properties",
  "floors",
  "tours",
  "attachments",
]);

const createServiceRoleClient = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    return null;
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
};

const isAdminRequest = (request: NextRequest): boolean => {
  const session = request.cookies.get(SESSION_COOKIE);
  return session?.value === SESSION_VALUE;
};

const isAllowedFolder = (folder: string): boolean => ALLOWED_FOLDERS.has(folder);

const sanitizeFileName = (name: string): string => {
  const trimmed = name.trim();
  const safe = trimmed.replace(/[^a-zA-Z0-9._-]/g, "_");
  return safe || "upload.bin";
};

const isSafeStoragePath = (path: string): boolean => {
  const normalized = path.replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!normalized || normalized.includes("..")) {
    return false;
  }

  const firstSegment = normalized.split("/")[0];
  return isAllowedFolder(firstSegment);
};

const extractPathFromPublicUrl = (publicUrl: string, bucket: string): string | null => {
  try {
    const parsed = new URL(publicUrl);
    const marker = `/storage/v1/object/public/${bucket}/`;
    const markerIndex = parsed.pathname.indexOf(marker);

    if (markerIndex === -1) {
      return null;
    }

    return decodeURIComponent(parsed.pathname.slice(markerIndex + marker.length));
  } catch {
    return null;
  }
};

const normalizePaths = (bucket: string, values: unknown): string[] => {
  if (!Array.isArray(values)) {
    return [];
  }

  const normalized = values
    .map((value) => {
      if (typeof value !== "string") {
        return "";
      }

      const trimmed = value.trim();
      if (!trimmed) {
        return "";
      }

      if (/^https?:\/\//i.test(trimmed)) {
        return extractPathFromPublicUrl(trimmed, bucket) || "";
      }

      return decodeURIComponent(trimmed.replace(/\\/g, "/").replace(/^\/+/, ""));
    })
    .filter((value) => value.length > 0)
    .filter((value, index, self) => self.indexOf(value) === index)
    .filter((value) => isSafeStoragePath(value));

  return normalized;
};

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createServiceRoleClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Missing Supabase service role configuration" },
      { status: 500 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const bucket = String(formData.get("bucket") || "").trim();
  const folder = String(formData.get("folder") || "").trim();

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "File is required" }, { status: 400 });
  }

  if (bucket !== ALLOWED_BUCKET) {
    return NextResponse.json({ error: "Unsupported bucket" }, { status: 400 });
  }

  if (!isAllowedFolder(folder)) {
    return NextResponse.json({ error: "Unsupported folder" }, { status: 400 });
  }

  const safeName = sanitizeFileName(file.name || "upload.bin");
  const extension = safeName.includes(".") ? safeName.split(".").pop() : "bin";
  const filePath = `${folder}/${Date.now()}_${Math.random()
    .toString(36)
    .slice(2)}.${extension}`;

  const { error } = await supabase.storage
    .from(bucket)
    .upload(filePath, file, { upsert: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);

  return NextResponse.json({
    success: true,
    path: filePath,
    publicUrl: data.publicUrl,
  });
}

export async function DELETE(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createServiceRoleClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Missing Supabase service role configuration" },
      { status: 500 }
    );
  }

  const body = (await request.json().catch(() => null)) as
    | { bucket?: unknown; paths?: unknown }
    | null;

  const bucket = typeof body?.bucket === "string" ? body.bucket.trim() : "";
  if (bucket !== ALLOWED_BUCKET) {
    return NextResponse.json({ error: "Unsupported bucket" }, { status: 400 });
  }

  const paths = normalizePaths(bucket, body?.paths);
  if (paths.length === 0) {
    return NextResponse.json({ success: true, removed: 0 });
  }

  const { error } = await supabase.storage.from(bucket).remove(paths);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, removed: paths.length });
}
