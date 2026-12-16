import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { storage } from "@/lib/storage";
import path from "path";

const ALLOWED_EXTENSIONS = new Set([".pdf", ".docx", ".xlsx", ".png", ".jpg", ".jpeg", ".webp", ".zip"]);
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/zip",
  "application/x-zip-compressed",
]);
const MAX_FILE_SIZE = 10 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (session.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden: Hanya Administrator yang dapat mengunggah dokumen kontrak." }, { status: 403 });
    }

    const formData = await request.formData();
    const entries = [...formData.getAll("files"), ...formData.getAll("file")];
    const validFiles = entries.filter(
      (f): f is File => f !== null && typeof f === "object" && "name" in f && "size" in f && f.size > 0
    );

    if (validFiles.length === 0) {
      return NextResponse.json({ error: "Tidak ada file valid yang diunggah." }, { status: 400 });
    }

    const uploadedUrls: string[] = [];

    for (const file of validFiles) {
      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json({ error: `Ukuran file '${file.name}' melebihi batas maksimal 10 MB.` }, { status: 413 });
      }
      const ext = path.extname(file.name).toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        return NextResponse.json({ error: `Ekstensi file '${ext}' tidak diizinkan.` }, { status: 400 });
      }
      if (file.type && !ALLOWED_MIME_TYPES.has(file.type)) {
        return NextResponse.json({ error: `Tipe file '${file.type}' tidak didukung.` }, { status: 400 });
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const result = await storage.uploadFile(buffer, file.name, file.type || "application/octet-stream");
      uploadedUrls.push(result.url);
    }

    return NextResponse.json({
      success: true,
      urls: uploadedUrls,
      url: uploadedUrls[0],
    });
  } catch (error) {
    console.error("Contract Upload Error:", error);
    return NextResponse.json({ error: "Terjadi kesalahan internal pada server saat upload." }, { status: 500 });
  }
}
