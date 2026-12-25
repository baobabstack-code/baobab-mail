import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { query } from "./database";
import type { User } from "./database";
import { isSuperAdminEmail } from "./superadmin";

function getJwtSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new Error("NEXTAUTH_SECRET is not configured");
  }
  return secret;
}

export class AccountSuspendedError extends Error {
  constructor(
    message = "Your account has been suspended by platform administration. Please contact support@baobabmail.dev."
  ) {
    super(message);
    this.name = "AccountSuspendedError";
  }
}

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  impersonatedBy?: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function generateJWT(
  user: AuthUser,
  options?: { expiresIn?: jwt.SignOptions["expiresIn"]; impersonatedBy?: string }
): string {
  const payload: Record<string, unknown> = {
    id: user.id,
    email: user.email,
    name: user.name,
  };
  if (options?.impersonatedBy || user.impersonatedBy) {
    payload.impersonatedBy = options?.impersonatedBy || user.impersonatedBy;
  }
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: "HS256",
    expiresIn: options?.expiresIn ?? "7d",
  });
}

export function verifyJWT(token: string): AuthUser | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: ["HS256"],
    }) as { id?: string; email?: string; name?: string; impersonatedBy?: string };
    if (!decoded?.id || !decoded?.email) return null;
    return {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name,
      ...(decoded.impersonatedBy ? { impersonatedBy: decoded.impersonatedBy } : {}),
    };
  } catch {
    return null;
  }
}

export async function createUser(
  email: string,
  password: string,
  name?: string
): Promise<User> {
  const passwordHash = await hashPassword(password);

  try {
    const result = await query(
      `INSERT INTO users (email, password_hash, name) 
       VALUES ($1, $2, $3) 
       RETURNING *`,
      [email, passwordHash, name]
    );

    if (result.rows.length === 0) {
      throw new Error("Failed to create user");
    }

    return result.rows[0];
  } catch (error: unknown) {
    const errorObj = error as { message?: string };
    throw new Error(`Failed to create user: ${errorObj.message}`);
  }
}

export async function authenticateUser(
  email: string,
  password: string
): Promise<AuthUser | null> {
  try {
    const result = await query("SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1", [
      email.trim(),
    ]);

    if (result.rows.length === 0) {
      return null;
    }

    const user = result.rows[0];
    const isValid = await verifyPassword(password, user.password_hash);
    if (!isValid) {
      return null;
    }

    if (user.is_suspended && !isSuperAdminEmail(user.email)) {
      throw new AccountSuspendedError();
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
    };
  } catch (error) {
    if (error instanceof AccountSuspendedError) {
      throw error;
    }
    console.error("Authentication error:", error);
    return null;
  }
}

export async function getUserById(id: string): Promise<AuthUser | null> {
  try {
    const result = await query(
      "SELECT id, email, name FROM users WHERE id = $1 LIMIT 1",
      [id]
    );

    if (result.rows.length === 0) {
      return null;
    }

    return result.rows[0];
  } catch (error) {
    console.error("Get user by ID error:", error);
    return null;
  }
}

export async function initializeDefaultUser(): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    console.warn(
      "ADMIN_EMAIL and ADMIN_PASSWORD not set. Skipping default user creation."
    );
    return;
  }

  try {
    // Check if user already exists
    const result = await query(
      "SELECT id FROM users WHERE email = $1 LIMIT 1",
      [adminEmail]
    );

    if (result.rows.length > 0) {
      console.log("Default admin user already exists");
      return;
    }

    await createUser(adminEmail, adminPassword, "Admin");
    console.log("Default admin user created successfully");
  } catch (error) {
    console.error("Failed to create default admin user:", error);
  }
}
