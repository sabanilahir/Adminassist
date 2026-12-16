import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const role = session.user.role;
    if (role === "USER") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let where: any = {};
    if (role === "PROJECT_MANAGER") {
      where = { projectManagerId: session.user.id };
    } else if (role === "PIC") {
      where = { pics: { some: { id: session.user.id } } };
    }

    const contracts = await prisma.contract.findMany({
      where,
      include: {
        customer: true,
        projectManager: { select: { id: true, name: true } },
        pics: { select: { id: true, name: true } },
        slaPolicy: true,
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(contracts);
  } catch (error) {
    console.error("Error fetching contracts:", error);
    return NextResponse.json({ error: "Gagal memuat kontrak" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (session.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden: Hanya Administrator yang dapat membuat kontrak." }, { status: 403 });
    }

    const body = await request.json();

    const {
      customerId,
      contractNumber,
      correctiveMandays,
      preventiveMandays,
      projectManagerId,
      picIds,
      slaPolicyId,
      documentUrls,
      contactName,
      contactEmail,
      contactPhone,
      startDate,
      endDate,
    } = body;

    if (!customerId) {
      return NextResponse.json(
        { error: "Customer ID wajib diisi." },
        { status: 400 }
      );
    }

    const newContract = await prisma.contract.create({
      data: {
        customer: { connect: { id: customerId } },
        contractNumber: contractNumber || null,
        correctiveMandays: correctiveMandays ? Number(correctiveMandays) : 0,
        preventiveMandays: preventiveMandays ? Number(preventiveMandays) : 0,
        documentUrls: Array.isArray(documentUrls) ? documentUrls : [],
        contactName: contactName || null,
        contactEmail: contactEmail || null,
        contactPhone: contactPhone || null,
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,

        projectManager: projectManagerId
          ? { connect: { id: projectManagerId } }
          : undefined,

        slaPolicy: slaPolicyId
          ? { connect: { id: slaPolicyId } }
          : undefined,

        pics: {
          connect: Array.isArray(picIds)
            ? picIds.map((id: string) => ({ id }))
            : [],
        },
      },
      include: {
        customer: true,
        projectManager: true,
        pics: true,
        slaPolicy: true,
      },
    });

    return NextResponse.json(newContract, { status: 201 });
  } catch (error: any) {
    console.error("Error creating contract:", error);
    return NextResponse.json(
      { error: error.message || "Gagal membuat kontrak baru." },
      { status: 500 }
    );
  }
}
