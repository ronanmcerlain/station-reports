import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

/**
 * Keeps the Supabase session fresh and protects pages:
 *  - /admin and /api/admin: Silverstone staff only
 *  - /portal: any signed-in user
 */
export async function middleware(req: NextRequest, ev: NextFetchEvent) {
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await sb.auth.getUser();
  // Presence for the Users page: record activity (the database writes at most once a minute per user).
  if (user) ev.waitUntil(Promise.resolve(sb.rpc("touch_last_seen")).then(() => undefined, () => undefined));
  const path = req.nextUrl.pathname;
  const isApi = path.startsWith("/api/");
  const needsAdmin = path.startsWith("/admin") || path.startsWith("/api/admin");
  const needsUser = needsAdmin || path.startsWith("/portal") || path.startsWith("/station") || path.startsWith("/report");
  if (!needsUser) return res;

  const deny = (status: number, msg: string) => {
    if (isApi) return NextResponse.json({ error: msg }, { status });
    const url = req.nextUrl.clone();
    url.pathname = user ? "/portal" : "/login";
    url.search = user ? "" : `?next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  };
  if (!user) return deny(401, "Sign in required.");
  if (needsAdmin) {
    const { data } = await sb.from("profiles").select("role").eq("user_id", user.id).maybeSingle();
    if (data?.role !== "silverstone") return deny(403, "Silverstone staff only.");
  }
  return res;
}

export const config = { matcher: ["/admin/:path*", "/api/admin/:path*", "/portal/:path*", "/station/:path*", "/report/:path*", "/api/station/:path*", "/login", "/auth/:path*"] };
