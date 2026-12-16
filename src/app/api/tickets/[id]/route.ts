import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canAccessTicket } from "@/lib/auth-guards";
import { notifyPicClaimed, notifyStatusChanged, notifyPicAssigned } from "@/lib/ticket-notifications";

export async function GET(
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

    const isEndUser = session.user.role === "USER";

    const ticket = await prisma.ticket.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
        category: { select: { id: true, name: true } },
        customer: {
          select: { id: true, customerCode: true, name: true, company: true },
        },
        contract: {
          select: {
            id: true,
            contractNumber: true,
            pics: { select: { id: true, name: true, email: true } },
            projectManager: { select: { id: true, name: true } },
          },
        },
        comments: {
          where: isEndUser ? { isInternal: false } : undefined,
          include: {
            user: { select: { id: true, name: true, email: true, role: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        activities: {
          include: {
            user: { select: { id: true, name: true, role: true } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(ticket);
  } catch (error) {
    console.error("Error Fetching Ticket Detail:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.user.role === "USER") return NextResponse.json({ error: "Access denied" }, { status: 403 });

    const { id } = await params;
    const allowed = await canAccessTicket(session.user, id);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();

    const existingTicket = await prisma.ticket.findUnique({ where: { id } });
    if (!existingTicket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

    const updateData: any = {};
    if (body.status) updateData.status = body.status;
    if (body.priority && session.user.role !== "PIC") updateData.priority = body.priority;
    if (body.reportedAt !== undefined) updateData.reportedAt = body.reportedAt ? new Date(body.reportedAt) : null;
    if (body.reporterName !== undefined) updateData.reporterName = body.reporterName;

    if (body.categoryId !== undefined) {
      updateData.category = body.categoryId
        ? { connect: { id: body.categoryId } }
        : { disconnect: true };
    }

    // PIC hanya bisa meng-claim dirinya sendiri saat unassigned; PM/ADMIN dapat meng-assign bebas
    if (body.assignedToId !== undefined) {
      const canAssign =
        session.user.role === "ADMIN" ||
        session.user.role === "PROJECT_MANAGER" ||
        (session.user.role === "PIC" && !existingTicket.assignedToId && body.assignedToId === session.user.id);

      if (canAssign) {
        updateData.assignedTo = body.assignedToId
          ? { connect: { id: body.assignedToId } }
          : { disconnect: true };
      }
    }

    if (body.rootCause !== undefined) updateData.rootCause = body.rootCause;
    if (body.resolution !== undefined) updateData.resolution = body.resolution;
    if (body.reference !== undefined) updateData.reference = body.reference;

    if (body.mandaysSpent !== undefined) updateData.mandaysSpent = parseFloat(body.mandaysSpent) || 0;
    if (body.mandaysType !== undefined) updateData.mandaysType = body.mandaysType;
    if (body.mandaysCategory !== undefined) updateData.mandaysCategory = body.mandaysCategory;

    const targetStatus = body.status || existingTicket.status;
    const now = new Date();

    if (targetStatus === "RESOLVED") {
      const finalRootCause = body.rootCause !== undefined ? body.rootCause : existingTicket.rootCause;
      const finalResolution = body.resolution !== undefined ? body.resolution : existingTicket.resolution;
      const finalMandays = body.mandaysSpent !== undefined ? body.mandaysSpent : existingTicket.mandaysSpent;
      const finalCategory = body.mandaysCategory !== undefined ? body.mandaysCategory : existingTicket.mandaysCategory;

      if (!finalRootCause || !finalResolution || finalRootCause.trim() === "" || finalResolution.trim() === "") {
        return NextResponse.json(
          { error: "Root Cause Analysis dan Resolution wajib diisi sebelum menyelesaikan tiket." },
          { status: 400 }
        );
      }

      if (finalMandays === undefined || finalMandays <= 0) {
        return NextResponse.json(
          { error: "Lama pekerjaan (Mandays/Jam) wajib diisi dan bernilai lebih dari 0." },
          { status: 400 }
        );
      }

      if (!finalCategory) {
        return NextResponse.json(
          { error: "Jenis mandays (Corrective / Preventive) wajib dipilih." },
          { status: 400 }
        );
      }

      if (existingTicket.status !== "RESOLVED") {
        updateData.resolvedAt = now;
        updateData.autoCloseAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
        if (existingTicket.dueDate && now > existingTicket.dueDate) {
          updateData.slaBreached = true;
        }
      }
    } else if (existingTicket.status === "RESOLVED" && targetStatus !== "CONFIRMED" && targetStatus !== "CLOSED") {
      // Reopening from RESOLVED: clear autoCloseAt and resolvedAt
      updateData.resolvedAt = null;
      updateData.autoCloseAt = null;
    }

    const isPicClaim =
      Boolean(body.assignedToId) &&
      !existingTicket.assignedToId &&
      session.user.role === "PIC";

    // Update ticket + record TicketActivity + adjust contract mandays atomically
    const ticket = await prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.update({
        where: { id },
        data: updateData,
      });

      if (isPicClaim) {
        await tx.ticketActivity.create({
          data: {
            ticketId: id,
            userId: session.user.id,
            action: "TICKET_CLAIMED",
            fromState: existingTicket.status,
            toState: updated.status,
            note: `Tiket diklaim oleh PIC: ${session.user.name}`,
          },
        });
      } else if (body.status && body.status !== existingTicket.status) {
        await tx.ticketActivity.create({
          data: {
            ticketId: id,
            userId: session.user.id,
            action: "STATUS_CHANGED",
            fromState: existingTicket.status,
            toState: body.status,
            note: `Status diubah dari ${existingTicket.status} menjadi ${body.status} oleh ${session.user.name}`,
          },
        });
      } else {
        await tx.ticketActivity.create({
          data: {
            ticketId: id,
            userId: session.user.id,
            action: "TICKET_UPDATED",
            note: `Detail tiket diperbarui oleh ${session.user.name}`,
          },
        });
      }

      // Sinkronisasi akumulasi mandays kontrak
      if (updated.contractId) {
        const wasResolved = existingTicket.status === "RESOLVED";
        const isNowResolvedOrClosed =
          targetStatus === "RESOLVED" || targetStatus === "CONFIRMED" || targetStatus === "CLOSED";

        const oldSpentValue = wasResolved ? existingTicket.mandaysSpent || 0 : 0;
        const oldMandaysInUnit = existingTicket.mandaysType === "HOURS" ? oldSpentValue / 8 : oldSpentValue;
        const oldCategory = existingTicket.mandaysCategory || "CORRECTIVE";

        const newSpentValue = updated.mandaysSpent || 0;
        const newMandaysInUnit = updated.mandaysType === "HOURS" ? newSpentValue / 8 : newSpentValue;
        const newCategory = updated.mandaysCategory || "CORRECTIVE";

        if (targetStatus === "RESOLVED") {
          if (wasResolved && oldCategory === newCategory) {
            const diff = newMandaysInUnit - oldMandaysInUnit;
            if (diff !== 0) {
              await tx.contract.update({
                where: { id: updated.contractId },
                data:
                  newCategory === "CORRECTIVE"
                    ? { usedCorrective: { increment: diff } }
                    : { usedPreventive: { increment: diff } },
              });
            }
          } else {
            if (wasResolved && oldMandaysInUnit > 0) {
              await tx.contract.update({
                where: { id: updated.contractId },
                data:
                  oldCategory === "CORRECTIVE"
                    ? { usedCorrective: { decrement: oldMandaysInUnit } }
                    : { usedPreventive: { decrement: oldMandaysInUnit } },
              });
            }
            if (newMandaysInUnit > 0) {
              await tx.contract.update({
                where: { id: updated.contractId },
                data:
                  newCategory === "CORRECTIVE"
                    ? { usedCorrective: { increment: newMandaysInUnit } }
                    : { usedPreventive: { increment: newMandaysInUnit } },
              });
            }
          }
        } else if (wasResolved && !isNowResolvedOrClosed && oldMandaysInUnit > 0) {
          // Rollback mandays jika tiket RESOLVED dibuka ulang ke status aktif
          await tx.contract.update({
            where: { id: updated.contractId },
            data:
              oldCategory === "CORRECTIVE"
                ? { usedCorrective: { decrement: oldMandaysInUnit } }
                : { usedPreventive: { decrement: oldMandaysInUnit } },
          });
        }
      }

      return updated;
    });

    // Email notifications (fire-and-forget)
    if (isPicClaim) {
      notifyPicClaimed(id, session.user.name ?? "", session.user.email ?? "").catch(console.error);
    }
    if (body.status && body.status !== existingTicket.status) {
      notifyStatusChanged(id, existingTicket.status, body.status).catch(console.error);
    }
    if (
      body.assignedToId &&
      body.assignedToId !== existingTicket.assignedToId &&
      session.user.role === "PROJECT_MANAGER"
    ) {
      notifyPicAssigned(id, body.assignedToId).catch(console.error);
    }

    return NextResponse.json({ success: true, ticket });
  } catch (error) {
    console.error("Error Updating Ticket:", error);
    return NextResponse.json({ error: "Failed to update" }, { status: 500 });
  }
}
