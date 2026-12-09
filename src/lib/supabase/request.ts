import { createClient as createJsClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { createClient as createCookieClient } from "@/lib/supabase/server";

// Eingeloggten Nutzer einer API-Anfrage ermitteln – für Web UND native App.
//  - Web:  Session-Cookie (wie bisher)
//  - App:  Header "Authorization: Bearer <Supabase-Access-Token>"
// Der zurückgegebene Client handelt mit den Rechten dieses Nutzers (RLS greift).
export async function getRequestUser(req: Request): Promise<{ user: User | null; supabase: SupabaseClient }> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";

  if (token) {
    const supabase = createJsClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await supabase.auth.getUser(token);
    return { user: error ? null : data.user, supabase };
  }

  const supabase = (await createCookieClient()) as unknown as SupabaseClient;
  const { data } = await supabase.auth.getUser();
  return { user: data.user, supabase };
}
