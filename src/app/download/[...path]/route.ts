import { NextRequest } from "next/server";
import { readFile, stat } from "fs/promises";
import path from "path";

const ROOT = path.resolve(process.cwd(), "download");

const MIME_BY_EXT: Record<string, string> = {
  ".kt": "text/plain; charset=utf-8",
  ".kts": "text/plain; charset=utf-8",
  ".swift": "text/plain; charset=utf-8",
  ".dart": "text/plain; charset=utf-8",
  ".ts": "text/plain; charset=utf-8",
  ".js": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8",
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await params;
  if (!Array.isArray(segments) || segments.length === 0) {
    return new Response("Not found", { status: 404 });
  }
  if (segments.some((segment) => !/^[A-Za-z0-9._-]+$/.test(segment) || segment === "." || segment === "..")) {
    return new Response("Not found", { status: 404 });
  }

  const target = path.resolve(ROOT, ...segments);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const info = await stat(target);
    if (!info.isFile()) return new Response("Not found", { status: 404 });
    const data = await readFile(target);
    const ext = path.extname(target).toLowerCase();
    const fileName = path.basename(target).replace(/["\\]/g, "_");
    return new Response(new Uint8Array(data), {
      headers: {
        "content-type": MIME_BY_EXT[ext] ?? "application/octet-stream",
        "content-length": String(data.length),
        "content-disposition": `attachment; filename="${fileName}"`,
        "cache-control": "public, max-age=3600",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
