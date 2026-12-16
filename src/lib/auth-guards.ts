import { prisma } from "@/lib/prisma";
import { Role } from "@prisma/client";

export interface SessionUserContext {
  id: string;
  role: Role | string;
}

export const STAFF_ROLES = new Set<string>(["ADMIN", "ADMIN_TICKET", "PROJECT_MANAGER", "PIC"]);
export const TICKET_MANAGER_ROLES = new Set<string>(["ADMIN", "ADMIN_TICKET"]);

/**
 * Return true if the role belongs to internal support/management staff.
 */
export function isStaffRole(role?: string | null): boolean {
  return Boolean(role && STAFF_ROLES.has(role));
}

/**
 * Build a Prisma `where` clause that restricts Ticket queries to what the user is authorized to see.
 */
export function buildTicketScopeWhere(user: SessionUserContext): Record<string, any> {
  const role = user.role;
  if (role === "ADMIN" || role === "ADMIN_TICKET") {
    return {};
  }
  if (role === "PROJECT_MANAGER") {
    return {
      contract: { projectManagerId: user.id },
    };
  }
  if (role === "PIC") {
    return {
      OR: [
        { assignedToId: user.id },
        {
          assignedToId: null,
          contract: { pics: { some: { id: user.id } } },
        },
      ],
    };
  }
  // USER (reporter)
  return { userId: user.id };
}

/**
 * Check whether the authenticated user has read access to a specific ticket.
 */
export async function canAccessTicket(
  user: SessionUserContext,
  ticketId: string
): Promise<boolean> {
  if (user.role === "ADMIN" || user.role === "ADMIN_TICKET") {
    return true;
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      userId: true,
      assignedToId: true,
      contract: {
        select: {
          projectManagerId: true,
          pics: { select: { id: true } },
        },
      },
    },
  });

  if (!ticket) return false;

  if (user.role === "USER") {
    return ticket.userId === user.id;
  }

  if (user.role === "PROJECT_MANAGER") {
    return ticket.contract?.projectManagerId === user.id;
  }

  if (user.role === "PIC") {
    if (ticket.assignedToId === user.id) return true;
    const isContractPic = ticket.contract?.pics?.some((p) => p.id === user.id) ?? false;
    // PIC can access unassigned tickets in their contract pool or tickets assigned to them
    return isContractPic && !ticket.assignedToId;
  }

  return false;
}
