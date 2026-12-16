import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { storage } from "@/lib/storage";
import { canAccessTicket } from "@/lib/auth-guards";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path: pathSegments } = await params;
    const fileKey = pathSegments.join("/");

    if (!fileKey) {
      return NextResponse.json({ error: "File key is required" }, { status: 400 });
    }

    // Izinkan akses publik hanya untuk aset logo/branding sistem
    const isPublicAsset =
      fileKey.startsWith("branding-") ||
      fileKey.startsWith("logo-") ||
      fileKey.includes("branding/") ||
      fileKey.includes("logo/");

    const session = await auth();
    if (!session && !isPublicAsset) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session && !isPublicAsset && session.user.role !== "ADMIN" && session.user.role !== "ADMIN_TICKET") {
      const fileUrl = `/api/files/${fileKey}`;

      // Check ticket attachment access
      const linkedTicket = await prisma.ticket.findFirst({
        where: { attachments: { has: fileUrl } },
        select: { id: true },
      });

      if (linkedTicket) {
        const allowed = await canAccessTicket(session.user, linkedTicket.id);
        if (!allowed) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      } else {
        // Check contract document access
        const linkedContract = await prisma.contract.findFirst({
          where: { documentUrls: { has: fileUrl } },
          select: {
            projectManagerId: true,
            pics: { select: { id: true } },
          },
        });
        if (linkedContract) {
          const isPm = linkedContract.projectManagerId === session.user.id;
          const isPic = linkedContract.pics.some((p) => p.id === session.user.id);
          if (!isPm && !isPic) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
          }
        }
      }
    }

    const { buffer, mimeType } = await storage.getFile(fileKey);

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": buffer.length.toString(),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error: any) {
    console.error("Error serving file:", error);
    return NextResponse.json(
      { error: "File not found or inaccessible" },
      { status: 404 }
    );
  }
}
