import "server-only";
import { cookies } from "next/headers";

const COOKIE = "cited_visitor";

/**
 * Anonymous visitor id kept in an httpOnly cookie. Documents are scoped to it,
 * so visitors only ever see their own uploads plus the shared samples.
 */
export async function visitorId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(COOKIE)?.value;
  if (existing && /^[0-9a-f-]{36}$/.test(existing)) return existing;
  const id = crypto.randomUUID();
  jar.set(COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return id;
}
