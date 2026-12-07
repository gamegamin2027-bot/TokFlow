import { NextResponse, type NextRequest } from "next/server";

/**
 * Donne à chaque appareil une identité stable (cookie `tf_v`), pour compter les
 * téléchargements par appareil et non par adresse IP : sur un réseau mobile, des
 * dizaines de personnes partagent la même adresse et se bloquaient entre elles.
 */
const COOKIE = "tf_v";

export function middleware(req: NextRequest) {
  const res = NextResponse.next();
  if (!req.cookies.get(COOKIE)) {
    res.cookies.set(COOKIE, crypto.randomUUID(), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|opengraph-image|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|xml|webmanifest)$).*)"],
};
