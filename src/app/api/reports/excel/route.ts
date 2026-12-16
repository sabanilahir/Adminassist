import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { exportTicketsToExcel } from "@/lib/excel-export";
import { buildTicketScopeWhere } from "@/lib/auth-guards";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (session.user.role === "USER") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = request.nextUrl;
    const contractId = searchParams.get("contractId");
    const month = searchParams.get("month"); // YYYY-MM

    const scopeWhere = buildTicketScopeWhere(session.user);
    const andConditions: any[] = [];
    if (Object.keys(scopeWhere).length > 0) {
      andConditions.push(scopeWhere);
    }
    if (contractId && contractId !== "all") {
      andConditions.push({ contractId });
    }
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const [y, m] = month.split("-").map(Number);
      const start = new Date(Date.UTC(y, m - 1, 1));
      const end = new Date(Date.UTC(y, m, 1));
      andConditions.push({
        OR: [
          { resolvedAt: { gte: start, lt: end } },
          { resolvedAt: null, createdAt: { gte: start, lt: end } },
        ],
      });
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : {};

    const tickets = await prisma.ticket.findMany({
      where,
      include: {
        user: { select: { name: true, email: true } },
        assignedTo: { select: { name: true } },
        category: { select: { name: true } },
        customer: { select: { name: true, company: true } },
        contract: { select: { contractNumber: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const exportData = tickets.map((t) => ({
      ...t,
      agent: t.assignedTo,
    }));

    const buffer = await exportTicketsToExcel(exportData);
    const filename = `tickets-report-${month || new Date().toISOString().split("T")[0]}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("Error exporting Excel:", error);
    return NextResponse.json({ error: "Failed to export Excel" }, { status: 500 });
  }
}
