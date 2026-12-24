// Eltern legen das Konto eines Kindes an (E-Mail + Passwort, ohne Bestätigungsmail)
// oder ändern das Passwort. Nur für angemeldete Eltern (my_member).
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: eltern } = await user.rpc("my_member");
    if (!eltern) return json({ error: "Nur Eltern dürfen Kinder-Konten anlegen." }, 403);

    const { kind, email, passwort } = await req.json().catch(() => ({}));
    const mail = String(email ?? "").trim().toLowerCase();
    const pw = String(passwort ?? "");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return json({ error: "Bitte eine gültige E-Mail eingeben." }, 400);
    if (pw.length < 8) return json({ error: "Das Passwort braucht mindestens 8 Zeichen." }, 400);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: m } = await admin.from("members").select("id, kid, email").eq("id", kind).maybeSingle();
    if (!m || !m.kid) return json({ error: "Kein Kind mit dieser Kennung." }, 400);
    const { data: belegt } = await admin.from("members").select("id").ilike("email", mail).neq("id", kind);
    if (belegt?.length) return json({ error: "Diese E-Mail gehört schon jemand anderem in der Familie." }, 400);

    // Gibt es schon einen Benutzer mit dieser E-Mail? Dann nur Passwort setzen und bestätigen.
    let id: string | null = null;
    for (let page = 1; page <= 10 && !id; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      id = data.users.find((u: any) => u.email?.toLowerCase() === mail)?.id ?? null;
      if (data.users.length < 200) break;
    }
    if (id) {
      const { error } = await admin.auth.admin.updateUserById(id, { password: pw, email_confirm: true });
      if (error) throw error;
    } else {
      const { error } = await admin.auth.admin.createUser({ email: mail, password: pw, email_confirm: true });
      if (error) throw error;
    }
    const { error: e2 } = await admin.from("members").update({ email: mail }).eq("id", kind);
    if (e2) throw e2;
    return json({ ok: true, neu: !id });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
