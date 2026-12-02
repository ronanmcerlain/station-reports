import { redirect } from "next/navigation";
import { currentUser } from "../src/supabase/server";

export default async function Home() {
  const { user, profile } = await currentUser().catch(() => ({ user: null, profile: null }));
  if (user) redirect(profile?.role === "silverstone" ? "/admin" : "/portal");
  // Not signed in: go to /login in the browser so a sign-in fragment (#access_token=…) is kept.
  return <script dangerouslySetInnerHTML={{ __html: 'location.replace("/login" + location.hash)' }} />;
}
