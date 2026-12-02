import { redirect } from "next/navigation";
import { currentUser } from "../src/supabase/server";

export default async function Home() {
  const { user, profile } = await currentUser().catch(() => ({ user: null, profile: null }));
  redirect(!user ? "/login" : profile?.role === "silverstone" ? "/admin" : "/portal");
}
