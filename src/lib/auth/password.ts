import bcrypt from "bcryptjs";

// bcryptjs is pure JavaScript, so it runs on Vercel functions without native builds.
const COST = 10;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
