// KI-Hilfe für Besprechungsprotokolle: Stichpunkte oder ein Foto (Flipchart, Tafel, Mitschrift)
// werden zu TOPs mit Schlagworten, Beschlüssen und Aufgaben. Nur für angemeldete Familienmitglieder.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const MODEL = "claude-sonnet-5-5";
const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

const PROMPT = (o: { datum: string; titel: string; tags: string[]; leute: string[] }) => `Du strukturierst ein Besprechungsprotokoll einer Lehrkraft (Oberschule in Bremen, Jahrgangsleitung).
Besprechung: ${o.titel || "unbekannt"} am ${o.datum}.
Bereits benutzte Schlagworte (bevorzuge diese, exakt gleich geschrieben): ${o.tags.length ? o.tags.join(", ") : "keine"}.
Bekannte Kürzel von Teilnehmenden: ${o.leute.length ? o.leute.join(", ") : "keine"}. „ich“ ist die protokollierende Lehrkraft.

Gib NUR ein JSON-Objekt zurück, ohne weiteren Text:
{
  "tops": [
    {
      "titel": "kurzer Titel des Tagesordnungspunkts",
      "notizen": "Stichpunkte zur Diskussion, knapp, mit Zeilenumbrüchen",
      "schlagworte": ["1–3 Schlagworte, kurz, ohne #"],
      "beschluesse": ["was beschlossen wurde, je ein Satz"],
      "aufgaben": [{"text": "was zu tun ist", "wer": "Kürzel oder \\"ich\\" oder null", "frist": "YYYY-MM-DD oder null"}],
      "vertagt": false
    }
  ]
}
Regeln:
- Nichts erfinden. Was nicht im Material steht, weglassen; leere Listen sind erlaubt.
- Beschlüsse nur, wenn etwas ausdrücklich entschieden oder vereinbart wurde.
- Aufgaben nur mit klarer Handlung. Datumsangaben ohne Jahr: nächstes passendes Datum ab ${o.datum}.
- „vertagt“: true, wenn der Punkt verschoben/nicht abgeschlossen wurde.
- Schlagworte deutsch, Großschreibung wie im Wort üblich (z. B. Lernzeit, Theo+, Jg6, Elternarbeit).`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: me } = await user.rpc("my_member");
    if (!me) return json({ error: "Nur für die Familie." }, 403);
    const k = Deno.env.get("ANTHROPIC_API_KEY")?.trim();
    if (!k) return json({ error: "KI ist nicht eingerichtet." }, 503);
    const body = await req.json().catch(() => ({}));
    const opts = { datum: String(body.datum ?? "").slice(0, 10), titel: String(body.titel ?? "").slice(0, 160), tags: (Array.isArray(body.tags) ? body.tags : []).slice(0, 80).map(String), leute: (Array.isArray(body.leute) ? body.leute : []).slice(0, 40).map(String) };
    const content: any[] = [];
    if (body.data) {
      const type = String(body.media_type ?? "image/jpeg");
      const data = String(body.data).replace(/\s+/g, "");
      if (!TYPES.includes(type) || data.length < 100) return json({ error: "Kein Bild angekommen." }, 400);
      if (data.length > 11_000_000) return json({ error: "Das Bild ist zu groß." }, 413);
      content.push(type === "application/pdf" ? { type: "document", source: { type: "base64", media_type: type, data } } : { type: "image", source: { type: "base64", media_type: type, data } });
      content.push({ type: "text", text: "Das Material ist ein Foto/Dokument (z. B. Flipchart, Tafel, handschriftliche Mitschrift). Lies es vollständig ab.\n\n" + PROMPT(opts) });
    } else {
      const text = String(body.text ?? "").trim().slice(0, 30000);
      if (!text) return json({ error: "Kein Text angekommen." }, 400);
      content.push({ type: "text", text: `${PROMPT(opts)}\n\nMaterial (Stichpunkte/Diktat):\n"""\n${text}\n"""` });
    }
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": k, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 4000, messages: [{ role: "user", content }] }),
      signal: AbortSignal.timeout(110000),
    });
    if (!res.ok) return json({ error: `Die KI hat nicht geantwortet (${res.status}).` }, 502);
    const out = await res.json();
    const t = (out.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
    const m = t.match(/\{[\s\S]*\}/);
    if (!m) return json({ error: "Nichts Verwertbares gefunden." }, 422);
    const p = JSON.parse(m[0]);
    const arr = (a: unknown) => (Array.isArray(a) ? a : []);
    const tops = arr(p.tops).slice(0, 40).map((x: any) => ({
      titel: String(x.titel ?? "").slice(0, 200),
      notizen: String(x.notizen ?? "").slice(0, 10000),
      schlagworte: arr(x.schlagworte).map((s: any) => String(s).replace(/^#/, "").trim()).filter(Boolean).slice(0, 5),
      beschluesse: arr(x.beschluesse).map((s: any) => String(s).slice(0, 1000)).filter(Boolean),
      aufgaben: arr(x.aufgaben).map((a: any) => ({ text: String(a.text ?? "").slice(0, 300), wer: a.wer ? String(a.wer).slice(0, 20) : null, frist: /^\d{4}-\d{2}-\d{2}$/.test(String(a.frist)) ? a.frist : null })).filter((a: any) => a.text),
      vertagt: !!x.vertagt,
    }));
    return json({ ok: true, tops });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).name === "TimeoutError" ? "Die KI hat zu lange gebraucht." : "Hat nicht geklappt." }, 500);
  }
});
