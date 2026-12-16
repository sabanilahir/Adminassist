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

    const { id } = await params;
    const allowed = await canAccessTicket(session.user, id);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

    if (ticket.status !== "RESOLVED") {
      return NextResponse.json({ error: "Ticket must be resolved first" }, { status: 400 });
    }

    const updatedTicket = await prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.update({
        where: { id },
        data: {
          status: "CONFIRMED",
          confirmedAt: new Date(),
          confirmedById: session.user.id,
        },
      });

      await tx.ticketActivity.create({
        data: {
          ticketId: id,
          userId: session.user.id,
          action: "CUSTOMER_CONFIRMED",
          fromState: "RESOLVED",
          toState: "CONFIRMED",
          note: `Penyelesaian tiket dikonfirmasi oleh ${session.user.name}`,
        },
      });

      return updated;
    });

    return NextResponse.json({ success: true, ticket: updatedTicket });
  } catch (error) {
    console.error("Error confirming ticket:", error);
    return NextResponse.json({ error: "Failed to confirm ticket" }, { status: 500 });
  }
}
