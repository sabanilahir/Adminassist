import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canAccessTicket } from "@/lib/auth-guards";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.user.role === "USER") {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const { id } = await params;
    const allowed = await canAccessTicket(session.user, id);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { rootCause, resolution, reference } = await request.json();

    if (!rootCause || !resolution) {
      return NextResponse.json({ error: "Root cause and resolution are required" }, { status: 400 });
    }

    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

    const now = new Date();
    const autoCloseAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const slaBreached = ticket.dueDate ? now > ticket.dueDate : ticket.slaBreached;

    const updatedTicket = await prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.update({
        where: { id },
        data: {
          status: "RESOLVED",
          rootCause,
          resolution,
          reference: reference || null,
          resolvedAt: now,
          autoCloseAt,
          slaBreached,
        },
      });

      await tx.ticketActivity.create({
        data: {
          ticketId: id,
          userId: session.user.id,
          action: "STATUS_CHANGED",
          fromState: ticket.status,
          toState: "RESOLVED",
          note: `Tiket diselesaikan oleh ${session.user.name}`,
        },
      });

      return updated;
    });

    return NextResponse.json({ success: true, ticket: updatedTicket });
  } catch (error) {
    console.error("Error closing ticket:", error);
    return NextResponse.json({ error: "Failed to close ticket" }, { status: 500 });
  }
}
