import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Role, UserType } from "@prisma/client";
import bcrypt from "bcryptjs";

const VALID_ROLES = new Set<string>(["USER", "PIC", "PROJECT_MANAGER", "ADMIN", "ADMIN_TICKET"]);
const VALID_USER_TYPES = new Set<string>(["INTERNAL", "MICROSOFT_365"]);

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    if (session.user.role !== "ADMIN" && session.user.id !== id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        userType: true,
        createdAt: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json(user);
  } catch (error) {
    console.error("Error fetching user:", error);
    return NextResponse.json({ error: "Gagal memuat data user" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (session.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden: Hanya Administrator yang dapat mengubah data user." }, { status: 403 });
    }

    const { id } = await context.params;
    const body = await request.json();
    const { name, email, role, userType, password } = body;

    const updateData: any = {};
    if (name !== undefined) updateData.name = String(name).trim();
    if (email !== undefined) updateData.email = String(email).trim().toLowerCase();
    if (role !== undefined) {
      if (!VALID_ROLES.has(role)) {
        return NextResponse.json({ error: "Role tidak valid" }, { status: 400 });
      }
      updateData.role = role as Role;
    }
    if (userType !== undefined) {
      if (!VALID_USER_TYPES.has(userType)) {
        return NextResponse.json({ error: "Tipe user tidak valid" }, { status: 400 });
      }
      updateData.userType = userType as UserType;
    }

    if (password && String(password).trim() !== "") {
      if (String(password).trim().length < 6) {
        return NextResponse.json({ error: "Password minimal 6 karakter" }, { status: 400 });
      }
      updateData.password = await bcrypt.hash(String(password), 10);
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        userType: true,
        createdAt: true,
      },
    });

    return NextResponse.json(updatedUser);
  } catch (error: any) {
    console.error("Error updating user:", error);
    if (error.code === "P2002") {
      return NextResponse.json({ error: "Email sudah digunakan user lain" }, { status: 400 });
    }
    return NextResponse.json({ error: "Gagal mengupdate user" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (session.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden: Hanya Administrator yang dapat menghapus user." }, { status: 403 });
    }

    const { id } = await context.params;
    if (id === session.user.id) {
      return NextResponse.json({ error: "Anda tidak dapat menghapus akun Anda sendiri." }, { status: 400 });
    }

    await prisma.user.delete({
      where: { id },
    });

    return NextResponse.json({ message: "User berhasil dihapus" }, { status: 200 });
  } catch (error) {
    console.error("Error deleting user:", error);
    return NextResponse.json({ error: "Gagal menghapus user" }, { status: 500 });
  }
}
