import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSecuritySettings, normalizeSecuritySettings } from "@/lib/security-settings";

export async function GET() {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const settings = await getSecuritySettings();
    return NextResponse.json(settings);
  } catch (error) {
    console.error("Error fetching security settings:", error);
    return NextResponse.json({ error: "Gagal memuat konfigurasi keamanan" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await auth();
    if (!session || session.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden: Hanya Administrator yang dapat mengubah kebijakan sesi." }, { status: 403 });
    }

    const body = await request.json();
    const normalized = normalizeSecuritySettings({
      sessionIdleTimeoutMinutes: body.sessionIdleTimeoutMinutes,
      sessionWarningMinutes: body.sessionWarningMinutes,
      sessionMaxHours: body.sessionMaxHours,
    });

    await prisma.appSetting.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        sessionIdleTimeoutMinutes: normalized.sessionIdleTimeoutMinutes,
        sessionWarningMinutes: normalized.sessionWarningMinutes,
        sessionMaxHours: normalized.sessionMaxHours,
      },
      update: {
        sessionIdleTimeoutMinutes: normalized.sessionIdleTimeoutMinutes,
        sessionWarningMinutes: normalized.sessionWarningMinutes,
        sessionMaxHours: normalized.sessionMaxHours,
      },
    });

    return NextResponse.json({
      success: true,
      settings: normalized,
    });
  } catch (error) {
    console.error("Error updating security settings:", error);
    return NextResponse.json({ error: "Gagal menyimpan konfigurasi keamanan" }, { status: 500 });
  }
}
