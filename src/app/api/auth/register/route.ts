import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createUser, generateJWT } from "@/lib/auth";
import { query } from "@/lib/database";

const registerSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  name: z.string().min(1).max(120).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = registerSchema.parse(await request.json());
    const email = body.email.trim().toLowerCase();

    const existing = await query("SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1", [email]);
    if (existing.rows.length > 0) {
      return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
    }

    const user = await createUser(email, body.password, body.name?.trim());
    const token = generateJWT({ id: user.id, email: user.email, name: user.name });

    return NextResponse.json(
      {
        success: true,
        data: {
          user: { id: user.id, email: user.email, name: user.name },
          token,
        },
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const errObj = error as { errors?: Array<{ message?: string }>; message?: string };
    if (errObj.errors) {
      return NextResponse.json(
        { error: errObj.errors[0]?.message || "Invalid registration details" },
        { status: 400 }
      );
    }
    console.error("Register error:", error);
    return NextResponse.json({ error: "Unable to create account" }, { status: 500 });
  }
}
