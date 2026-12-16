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
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const allowed = await canAccessTicket(session.user, id);
    if (!allowed) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const { content, isInternal } = await request.json();

    if (!content || content.trim().length === 0) {
      return NextResponse.json(
        { error: "Comment cannot be empty" },
        { status: 400 }
      );
    }

    // Check ticket exists
    const ticket = await prisma.ticket.findUnique({
      where: { id },
    });

    if (!ticket) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    // Users can only comment on their own tickets
    if (session.user.role === "USER" && ticket.userId !== session.user.id) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    // Only agents/admins can add internal notes
    if (isInternal && session.user.role === "USER") {
      return NextResponse.json(
        { error: "Only agents can add internal notes" },
        { status: 403 }
      );
    }

    const comment = await prisma.comment.create({
      data: {
        content: content.trim(),
        isInternal: isInternal || false,
        ticketId: id,
        userId: session.user.id,
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
    });

    // Update ticket status to REPLIED only on public staff reply when awaiting action
    if (!isInternal && session.user.role !== "USER" && ["NEW", "OPEN", "WAITING_REPLY"].includes(ticket.status)) {
      await prisma.ticket.update({
        where: { id },
        data: { status: "REPLIED" },
      });
    }

    await prisma.ticketActivity.create({
      data: {
        ticketId: id,
        userId: session.user.id,
        action: isInternal ? "INTERNAL_NOTE_ADDED" : "COMMENT_ADDED",
        note: isInternal
          ? `Catatan internal ditambahkan oleh ${session.user.name}`
          : `Balasan publik ditambahkan oleh ${session.user.name}`,
      },
    });

    return NextResponse.json({ success: true, comment }, { status: 201 });
  } catch (error) {
    console.error("Error creating comment:", error);
    return NextResponse.json(
      { error: "Failed to create comment" },
      { status: 500 }
    );
  }
}
