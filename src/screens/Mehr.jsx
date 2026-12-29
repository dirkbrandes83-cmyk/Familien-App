import { useEffect, useState } from 'react';
import { supabase, run, useTable } from '../data.js';
import { Icon, ChipPick, Check } from '../ui.jsx';
import { parseIcs, isCurrent } from '../lib/ics.js';
import { shortLabel, hm, today } from '../lib/dates.js';
import { Pyramide } from './kind/Teller.jsx';
import { summen, bausteine, zahl, ZIEL_GESAMT } from '../lib/teller.js';
import Mitteilungen from './Mitteilungen.jsx';
import { FarbWahl, ABO_FARBEN, ausgeblendet, setzeAusgeblendet, BEREICHE_WAHL } from './common.jsx';
import Widget from './Widget.jsx';
import CheckIn, { checkinSunday } from './CheckIn.jsx';
import { shortLabel as sl } from '../lib/dates.js';

export default function Mehr({ ctx }) {
  const [page, setPage] = useState(null);
  if (page === 'klender') return <KlenderUmzug ctx={ctx} onBack={() => setPage(null)} />;
  if (page === 'abos') return <Abos ctx={ctx} onBack={() => setPage(null)} />;
  if (page === 'push') return <Mitteilungen ctx={ctx} onBack={() => setPage(null)} />;
  if (page === 'widget') return <Widget ctx={ctx} onBack={() => setPage(null)} />;
  if (page === 'bereiche') return <Bereiche ctx={ctx} onBack={() => setPage(null)} />;
  const backup = async () => {
    const tables = ['events', 'shopping_items', 'frequent_items', 'pack_rules', 'pack_items', 'todo_inbox', 'buy_items', 'meals', 'recipes', 'chores', 'cleaning_areas', 'cleaning_notes', 'laundry_log', 'caregivers', 'care_needs', 'care_asks', 'calendar_subscriptions', 'settings', 'custom_lists', 'custom_list_items'];
    const out = { exportiert: new Date().toISOString() };
    for (const t of tables) out[t] = (await supabase.from(t).select('*')).data;
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `familien-app-sicherung-${ctx.day}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <>
      <section className="card tight">
        <button className="row" style={{ minHeight: 60 }} onClick={() => setPage('push')}>
          <span className="row-main"><span style={{ fontWeight: 700 }}>Mitteilungen</span><span className="sub">Morgens, abends und bei neuen Einträgen</span></span>
          <Icon name="chev" size={18} />
        </button>
        <button className="row" style={{ minHeight: 60 }} onClick={() => setPage('bereiche')}>
          <span className="row-main"><span style={{ fontWeight: 700 }}>Bereiche ein- und ausblenden</span><span className="sub">Was du nicht brauchst, verschwindet aus Listen und Planen</span></span>
          <Icon name="chev" size={18} />
        </button>
        <button className="row" style={{ minHeight: 60 }} onClick={() => setPage('widget')}>
          <span className="row-main"><span style={{ fontWeight: 700 }}>Widgets, Kurzbefehle und Watch</span><span className="sub">Schnell eintragen und scannen · „Heute“-Widget · Watch</span></span>
          <Icon name="chev" size={18} />
        </button>
        <button className="row" style={{ minHeight: 60 }} onClick={() => setPage('abos')}>
          <span className="row-main"><span style={{ fontWeight: 700 }}>Kalender-Abgleich</span><span className="sub">{ctx.data.subs.rows.length ? ctx.data.subs.rows.map((x) => x.name).join(', ') : 'z. B. Kalender.digital (Schule)'}</span></span>
          <Icon name="chev" size={18} />
        </button>
        <button className="row" style={{ minHeight: 60 }} onClick={backup}>
          <span className="row-main"><span style={{ fontWeight: 700 }}>Sicherung herunterladen</span><span className="sub">Alle Termine und Listen als Datei</span></span>
          <Icon name="upload" size={18} style={{ transform: 'rotate(180deg)' }} />
        </button>
        <button className="row" style={{ minHeight: 60 }} onClick={() => setPage('klender')}>
          <span className="row-main"><span style={{ fontWeight: 700 }}>Von Klender umziehen</span><span className="sub">Export-Link oder .ics-Datei</span></span>
          <Icon name="chev" size={18} />
        </button>
      </section>
      <KinderKonten ctx={ctx} />
      <section className="card">
        <div className="card-title">Familien-Station (iPad)</div>
        <div className="sub">Auf dem iPad diese Seite öffnen und mit <b>station.brandes@example.org</b> und dem Station-Passwort anmelden. Die Station darf eintragen und abhaken, aber nichts löschen und keine Termine ändern. Abmelden: lange auf die Uhr drücken.</div>
      </section>
      <section className="card">
        <div className="card-title">Auf den Home-Bildschirm</div>
        <div className="sub">In Safari unten auf „Teilen“ tippen, dann „Zum Home-Bildschirm“. Danach öffnet sich die App wie eine normale App.</div>
      </section>
      <section className="card">
        <div className="sub">Angemeldet als {ctx.me.name}</div>
        <button className="btn ghost" onClick={() => supabase.auth.signOut()}>Abmelden</button>
      </section>
    </>
  );
}

function KlenderUmzug({ ctx, onBack }) {
  const [parsed, setParsed] = useState(null);
  const [map, setMap] = useState({});
  const [onlyFuture, setOnlyFuture] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');

  const [link, setLink] = useState(() => localStorage.getItem('klenderLink') || '');
  const [fetching, setFetching] = useState(false);

  const load = async (file) => {
    setErr(''); setResult(null);
    if (!file) return;
    applyText(await file.text());
  };
  const loadLink = async (e) => {
    e.preventDefault();
    setErr(''); setResult(null);
    if (!link.trim()) return;
    setFetching(true);
    const { data, error } = await supabase.functions.invoke('ics-holen', { body: { url: link.trim() } });
    setFetching(false);
    if (error) {
      let msg = 'Konnte den Link nicht laden.';
      try { msg = (await error.context.json()).error || msg; } catch { /* Standardtext */ }
      setErr(msg);
      return;
    }
    localStorage.setItem('klenderLink', link.trim());
    applyText(data.text);
  };
  const applyText = (text) => {
    if (!/BEGIN:VCALENDAR/i.test(text)) { setErr('Das ist keine Kalender-Datei (.ics).'); return; }
    const p = parseIcs(text);
    setParsed(p);
    // Gruppen automatisch zuordnen, wenn der Name passt
    const groups = [...new Set(p.events.flatMap((e) => e.groups))];
    const m = {};
    for (const g of groups) {
      const hit = ctx.members.find((x) => g.toLowerCase().includes(x.name.toLowerCase()));
      m[g] = hit ? hit.id : 'all';
    }
    setMap(m);
  };

  const existing = new Set(ctx.data.events.rows.map((e) => e.ext_uid).filter(Boolean));
  const sig = (e) => `${e.title.toLowerCase()}|${e.start_date}|${hm(e.from_time)}`;
  const existingSig = new Set(ctx.data.events.rows.map(sig));
  const list = parsed ? parsed.events.filter((e) => !onlyFuture || isCurrent(e, ctx.day)) : [];
  const dupes = list.filter((e) => (e.ext_uid && existing.has(e.ext_uid)) || existingSig.has(sig(e)));
  const fresh = list.filter((e) => !dupes.includes(e));
  const groups = Object.keys(map);

  const whoOf = (e) => {
    const ids = [...new Set(e.groups.map((g) => map[g]).filter(Boolean))];
    // Eine konkrete Person schlägt den allgemeinen Kalendernamen ("Familie" → Alle)
    const specific = ids.filter((id) => id !== 'all');
    return specific.length ? specific : ['all'];
  };

  const doImport = async () => {
    setBusy(true);
    const rows = fresh.map(({ groups: _g, ...e }) => ({ ...e, who: whoOf({ groups: _g }), created_by: ctx.me.id }));
    let n = 0;
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200);
      const ok = await run(supabase.from('events').upsert(chunk, { onConflict: 'ext_uid', ignoreDuplicates: true }), (m) => setErr(m));
      if (!ok) break;
      n += chunk.length;
    }
    setBusy(false);
    setResult(n);
    if (n) ctx.say(`${n} ${n === 1 ? 'Termin' : 'Termine'} übernommen`);
  };

  const opts = [{ id: 'all', label: 'Alle', color: '#0F766E', bg: '#CCFBF1' }, ...ctx.members.map((m) => ({ id: m.id, label: m.name, color: m.color, bg: m.bg }))];

  return (
    <>
      <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={onBack}><Icon name="left" size={16} />Zurück</button>
      <section className="card">
        <div className="card-title">Von Klender umziehen</div>
        <div className="sub">In Klender den Export-Link (.ics oder webcal://) kopieren und hier einfügen. Danach prüfen, wem die Klender-Kalender gehören, und übernehmen.</div>
        <form className="field" onSubmit={loadLink}>
          <label htmlFor="klenderLink" className="sr">Klender-Link</label>
          <input id="klenderLink" className="input" type="url" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false}
            value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://… oder webcal://…" />
          <button className="btn" disabled={fetching || !link.trim()}>{fetching ? 'Lade …' : 'Termine vom Link holen'}</button>
        </form>
        {err && <div className="err" role="alert">{err}</div>}
        <div className="small">Ihr könnt den Link in den zwei Wochen Parallelbetrieb jederzeit erneut holen: Schon übernommene Termine werden übersprungen, nur Neues kommt dazu.</div>
        <label className="btn ghost small" style={{ position: 'relative', alignSelf: 'flex-start' }}>
          <Icon name="upload" size={16} />Oder Datei auswählen
          <input type="file" accept=".ics,text/calendar" onChange={(e) => load(e.target.files[0])} style={{ position: 'absolute', inset: 0, opacity: 0 }} />
        </label>
      </section>

      {parsed && result === null && (
        <>
          <section className="card">
            <div className="card-title">{list.length} {list.length === 1 ? 'Termin' : 'Termine'} gefunden</div>
            <div className="sub">{fresh.length} neu · {dupes.length} schon vorhanden (werden übersprungen)</div>
            <button className="row" onClick={() => setOnlyFuture(!onlyFuture)} aria-pressed={onlyFuture}>
              <Check on={onlyFuture} />
              <span className="row-main"><span>Nur aktuelle Termine</span><span className="small">Vergangene einmalige Termine weglassen; Geburtstage und Serien bleiben</span></span>
            </button>
            {parsed.warnings.length > 0 && <div className="small">{parsed.warnings.slice(0, 5).map((w) => <div key={w}>{w}</div>)}{parsed.warnings.length > 5 && <div>… und {parsed.warnings.length - 5} weitere</div>}</div>}
          </section>

          {groups.length > 0 && (
            <section className="card">
              <div className="card-title">Wem gehört was?</div>
              <div className="small">So hießen die Kalender oder Personen in Klender.</div>
              {groups.map((g) => (
                <div key={g} className="field" style={{ borderTop: '1px solid #F0EBE3', paddingTop: 8 }}>
                  <span>„{g}“ · {(() => { const n = list.filter((e) => e.groups.includes(g)).length; return `${n} ${n === 1 ? 'Termin' : 'Termine'}`; })()}</span>
                  <ChipPick options={opts} value={map[g]} onPick={(id) => setMap({ ...map, [g]: id })} />
                </div>
              ))}
            </section>
          )}

          <section className="card tight">
            <div className="label" style={{ padding: '10px 0 4px' }}>Vorschau</div>
            {fresh.slice(0, 12).map((e, i) => (
              <div key={i} className="row">
                <span className="time" style={{ fontSize: 12 }}>{shortLabel(e.start_date)}</span>
                <span className="row-main">
                  <span className="row-title">{e.title}</span>
                  <span className="small">{e.all_day ? 'ganztags' : hm(e.from_time)}{e.rep !== 'keine' ? ` · ${e.rep}` : ''} · {whoOf(e).map((id) => (id === 'all' ? 'Alle' : ctx.member(id)?.name)).join(', ')}</span>
                </span>
              </div>
            ))}
            {fresh.length > 12 && <div className="small" style={{ padding: '6px 0 10px' }}>… und {fresh.length - 12} weitere</div>}
          </section>

          <button className="btn" onClick={doImport} disabled={busy || fresh.length === 0}>{busy ? 'Übernehme …' : `${fresh.length} ${fresh.length === 1 ? 'Termin' : 'Termine'} übernehmen`}</button>
        </>
      )}

      {result !== null && (
        <section className="card">
          <div className="card-title">Fertig</div>
          <div className="sub">{result} {result === 1 ? 'Termin ist' : 'Termine sind'} jetzt im Kalender. Führt Klender noch zwei Wochen zum Vergleich weiter – neue Termine aber nur noch hier eintragen.</div>
          <button className="btn ghost" onClick={() => ctx.go('kalender')}>Zum Kalender</button>
        </section>
      )}
    </>
  );
}

// Gegenrichtung: die eigenen Termine der App als abonnierbarer Kalender (Apple Kalender → Klender)
function FeedLink({ ctx }) {
  const [tokens, setTokens] = useState([]);
  const load = async () => {
    const { data } = await supabase.from('widget_tokens').select('*').eq('scope', 'kalender').order('created_at');
    setTokens(data || []);
  };
  useEffect(() => { load(); }, []);
  const make = async () => {
    const res = await run(supabase.from('widget_tokens').insert({ member_id: ctx.me.id, label: `Kalender-Abo ${ctx.me.name}`, scope: 'kalender' }).select('token').single(), ctx.fail);
    if (res) load();
  };
  const del = async (t) => { await run(supabase.from('widget_tokens').delete().eq('token', t.token), ctx.fail); load(); };
  const host = import.meta.env.VITE_SUPABASE_URL.replace(/^https?:\/\//, '');
  const link = (t) => `webcal://${host}/functions/v1/kalender-feed?t=${t.token}`;
  const copy = async (t) => { try { await navigator.clipboard.writeText(link(t).replace('webcal://', 'https://')); ctx.say('Link kopiert'); } catch { ctx.fail('Kopieren ging nicht'); } };
  return (
    <section className="card">
      <div className="card-title">Familien-App → Klender und iPhone-Kalender</div>
      <div className="small">Eure Termine aus der App als Kalender-Abo. Einmal in Apple Kalender abonnieren – dann kann Klender sie anzeigen, wenn dort Termine aus anderen Kalendern eingeblendet sind (Kalender „Familien-App“ auswählen). Aktualisierung etwa stündlich.</div>
      {tokens.map((t) => (
        <div key={t.token} style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid #F0EBE3', paddingTop: 10 }}>
          <div className="small">{t.label}{t.last_used ? ` · zuletzt abgerufen ${new Date(t.last_used).toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ' · noch nicht abgerufen'}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <a className="btn" href={link(t)} style={{ flex: 1 }}>In Kalender abonnieren</a>
            <button className="btn ghost" style={{ width: 'auto' }} onClick={() => copy(t)}>Link kopieren</button>
            <button className="icon-btn" aria-label="Link sperren" onClick={() => del(t)}><Icon name="trash" size={18} /></button>
          </div>
        </div>
      ))}
      {tokens.length === 0 && <button className="btn" onClick={make}>Abo-Link erstellen</button>}
    </section>
  );
}

function Abos({ ctx, onBack }) {
  const [f, setF] = useState({ name: 'Kalender.digital (Schule)', url: '', who: ['dirk'] });
  const [busy, setBusy] = useState(null);
  const subs = ctx.data.subs.rows.filter((x) => !x.arbeit_von); // Dienstkalender stehen im Arbeitsbereich
  const opts = [{ id: 'all', label: 'Alle', color: '#0F766E', bg: '#CCFBF1' }, ...ctx.members.map((m) => ({ id: m.id, label: m.name, color: m.color, bg: m.bg }))];
  const sync = async (id) => {
    setBusy(id);
    const { data, error } = await supabase.functions.invoke('abo-sync', { body: { sub_id: id } });
    setBusy(null);
    if (error) { ctx.fail('Abgleich fehlgeschlagen'); return; }
    const r = Object.values(data?.ergebnis || {})[0];
    if (r?.fehler) ctx.fail(r.fehler);
    else if (r) ctx.say(`Abgeglichen: ${r.neu} neu, ${r.geaendert} geändert, ${r.entfernt} entfernt`);
  };
  const add = async (e) => {
    e.preventDefault();
    if (!f.name.trim() || !/^(https?|webcal):\/\//i.test(f.url.trim())) { ctx.fail('Bitte einen Link mit https:// oder webcal:// einfügen'); return; }
    const res = await run(supabase.from('calendar_subscriptions').insert({ name: f.name.trim(), url: f.url.trim(), who: f.who, farbe: ABO_FARBEN.find((c) => !ctx.data.subs.rows.some((r) => r.farbe === c)) ?? null }).select('id').single(), ctx.fail);
    if (res) { setF({ name: '', url: '', who: ['all'] }); await sync(res.id); }
  };
  const pickWho = (id) => {
    if (id === 'all') return setF({ ...f, who: ['all'] });
    const cur = f.who.filter((w) => w !== 'all');
    const next = cur.includes(id) ? cur.filter((w) => w !== id) : [...cur, id];
    setF({ ...f, who: next.length ? next : ['all'] });
  };
  const setFarbe = async (x, c) => {
    ctx.data.subs.local((rows) => rows.map((r) => (r.id === x.id ? { ...r, farbe: c } : r)));
    if (!await run(supabase.from('calendar_subscriptions').update({ farbe: c }).eq('id', x.id), ctx.fail)) ctx.data.subs.reload();
  };
  const fmt = (t) => (t ? new Date(t).toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'noch nie');
  return (
    <>
      <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={onBack}><Icon name="left" size={16} />Zurück</button>
      <FeedLink ctx={ctx} />
      <section className="card">
        <div className="card-title">Kalender-Abos</div>
        <div className="sub">Termine aus Abos sind nur lesbar und werden stündlich aktualisiert. Mit der Farbe erkennst du sie im Kalender. Neue Termine erscheinen im Kalender unter „Neue Termine prüfen“ – mit der Frage nach Kinderbetreuung.</div>
      </section>
      {subs.map((x) => (
        <section key={x.id} className="card">
          <div className="card-head">
            <span className="row-main"><span style={{ fontWeight: 700 }}>{x.name}</span><span className="small">{x.who.includes('all') ? 'Alle' : x.who.map((w) => ctx.member(w)?.name).join(', ')} · zuletzt {fmt(x.last_sync)}</span></span>
            {!x.active && <span className="tag">pausiert</span>}
          </div>
          {x.last_error && <div className="err">Fehler: {x.last_error}</div>}
          <FarbWahl value={x.farbe} onPick={(c) => setFarbe(x, c)} />
          <div className="chips">
            <button className="btn small" disabled={busy === x.id || !x.active} onClick={() => sync(x.id)}>{busy === x.id ? 'Gleiche ab …' : 'Jetzt abgleichen'}</button>
            <button className="btn ghost small" onClick={() => run(supabase.from('calendar_subscriptions').update({ active: !x.active }).eq('id', x.id), ctx.fail)}>{x.active ? 'Pausieren' : 'Fortsetzen'}</button>
            <button className="btn ghost small" style={{ color: '#B91C1C' }} onClick={async () => { if (window.confirm(`Abo „${x.name}“ und seine Termine entfernen?`)) await run(supabase.from('calendar_subscriptions').delete().eq('id', x.id), ctx.fail); }}>Entfernen</button>
          </div>
        </section>
      ))}
      <form className="card" onSubmit={add}>
        <div className="card-title">Neues Abo</div>
        <label className="field"><span>Name</span><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} /></label>
        <label className="field"><span>Abo-Link (.ics oder webcal://)</span>
          <input className="input" type="url" inputMode="url" autoCapitalize="off" spellCheck={false} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://… oder webcal://…" />
        </label>
        <div className="field"><span>Wem gehören die Termine?</span><ChipPick multi options={opts} value={f.who} onPick={pickWho} /></div>
        <button className="btn" disabled={!f.url.trim() || !f.name.trim()}>Abo hinzufügen und abgleichen</button>
        <div className="small">Bei Kalender.digital findest du den Abo-Link in den Kalender-Einstellungen unter „Abonnieren“ bzw. „iCal-Link“.</div>
      </form>
    </>
  );
}

const FACE = { 1: '😢', 2: '😕', 3: '😐', 4: '🙂', 5: '😄' };
export function CheckinVerlauf({ ctx, onBack }) {
  const [open, setOpen] = useState(false);
  const list = [...ctx.data.checkins.rows].sort((a, b) => b.sonntag.localeCompare(a.sonntag));
  const cur = list.find((r) => r.sonntag === checkinSunday(ctx.day));
  return (
    <>
      {onBack && <button className="btn ghost" onClick={onBack} style={{ alignSelf: 'flex-start' }}><Icon name="left" size={18} />Zurück</button>}
      <section className="card">
        <div className="card-title">☀️ Sonntags-Check-in</div>
        <div className="small">Am besten sonntags gemeinsam am Familien-iPad – dort erscheint der Knopf oben rechts. Hier geht es auch.</div>
        <button className="btn" onClick={() => setOpen(true)}>{cur?.fertig ? 'Check-in ansehen / ergänzen' : 'Check-in starten'}</button>
      </section>
      {list.map((c) => (
        <section key={c.sonntag} className="card" style={{ gap: 6 }}>
          <div className="card-head"><b>Sonntag, {sl(c.sonntag)}</b>{!c.fertig && <span className="small">nicht abgeschlossen</span>}</div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {Object.entries(c.stimmung || {}).map(([id, v]) => <span key={id}><b style={{ color: ctx.member(id)?.color }}>{ctx.member(id)?.name}</b> {FACE[v]}</span>)}
          </div>
          {Object.entries(c.schoenstes || {}).filter(([, t]) => t).map(([id, t]) => <div key={id} className="small">✨ {ctx.member(id)?.name}: {t}</div>)}
          {(c.danke || []).map((t, i) => <div key={i} className="small">💛 {ctx.member(t.von)?.name} → {ctx.member(t.an)?.name}{t.text ? `: ${t.text}` : ''}</div>)}
          {c.vorhaben && <div className="small">🎯 {c.vorhaben}</div>}
        </section>
      ))}
      {open && <CheckIn ctx={ctx} onClose={() => setOpen(false)} />}
    </>
  );
}

function Bereiche({ onBack }) {
  const [aus, setAus] = useState(() => ausgeblendet());
  const toggle = (id) => { const n = new Set(aus); if (n.has(id)) n.delete(id); else n.add(id); setAus(n); setzeAusgeblendet(n); };
  return (
    <>
      <button className="btn ghost small" onClick={onBack} style={{ alignSelf: 'flex-start' }}><Icon name="left" size={16} />Zurück</button>
      <section className="card">
        <div className="card-title">Bereiche ein- und ausblenden</div>
        <div className="sub">Gilt für dieses Gerät. Ausgeblendetes bleibt gespeichert und ist sofort wieder da, wenn du es einschaltest.</div>
        {['Listen', 'Planen'].map((g) => (
          <div key={g} className="field"><span>{g}</span>
            {BEREICHE_WAHL.filter((b) => b[2] === g).map(([id, label]) => (
              <label key={id} className="toggle-row">
                <span style={{ fontWeight: 600 }}>{label}</span>
                <input type="checkbox" checked={!aus.has(id)} onChange={() => toggle(id)} style={{ width: 24, height: 24 }} />
              </label>
            ))}
          </div>
        ))}
      </section>
    </>
  );
}

// Eigenes Handy für ein Kind: Eltern legen E-Mail und Passwort fest – ohne Bestätigungsmail
function KinderKonten({ ctx }) {
  const kids = ctx.members.filter((m) => m.kid);
  const [f, setF] = useState(() => Object.fromEntries(kids.map((k) => [k.id, { email: k.email || '', pw: '' }])));
  const [busy, setBusy] = useState(null);
  const [zeigen, setZeigen] = useState(false);
  const set = (id, p) => setF((x) => ({ ...x, [id]: { ...x[id], ...p } }));
  const speichern = async (k) => {
    setBusy(k.id);
    const { email, pw } = f[k.id];
    const { data, error } = await supabase.functions.invoke('kind-konto', { body: { kind: k.id, email: email.trim(), passwort: pw } });
    setBusy(null);
    let msg = data?.error;
    if (error) { try { msg = (await error.context.json()).error; } catch { msg = msg || 'Hat nicht geklappt.'; } }
    if (msg) { ctx.fail(msg); return; }
    set(k.id, { pw: '' });
    ctx.say(`${k.name} kann sich jetzt mit ${email.trim()} und dem Passwort anmelden`);
  };
  return (
    <section className="card">
      <div className="card-title">Eigenes Handy für die Kinder</div>
      <div className="sub">E-Mail und Passwort hier festlegen – keine Bestätigungsmail nötig. Dann auf dem Handy des Kindes die App öffnen und mit diesen Daten <b>anmelden</b>. Das Kind sieht nur seine eigene App: Mein Tag, Packen, Wünsche, abends eine Erinnerung. Es darf abhaken und Wünsche schicken, aber nichts löschen und nichts von euch Eltern sehen oder ändern.</div>
      {kids.map((k) => (
        <div key={k.id} className="kd-konto">
          <b>{k.name}{k.email ? <span className="small"> · hat ein Konto</span> : null}</b>
          <input className="input" type="email" autoComplete="off" value={f[k.id]?.email || ''} onChange={(e) => set(k.id, { email: e.target.value })} placeholder={`E-Mail von ${k.name}`} aria-label={`E-Mail von ${k.name}`} />
          <div className="add-row">
            <input className="input" type={zeigen ? 'text' : 'password'} autoComplete="new-password" value={f[k.id]?.pw || ''} onChange={(e) => set(k.id, { pw: e.target.value })} placeholder={k.email ? 'Neues Passwort (mind. 8 Zeichen)' : 'Passwort (mind. 8 Zeichen)'} aria-label={`Passwort für ${k.name}`} />
            <button className="btn" disabled={busy === k.id || !(f[k.id]?.email || '').includes('@') || (f[k.id]?.pw || '').length < 8} onClick={() => speichern(k)}>{busy === k.id ? '…' : k.email ? 'Ändern' : 'Anlegen'}</button>
          </div>
        </div>
      ))}
      <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={zeigen} onChange={(e) => setZeigen(e.target.checked)} />Passwort beim Tippen zeigen</label>
      <TellerGeteilt kids={kids} />
    </section>
  );
}

// „Mein Teller“ der Kinder – nur sichtbar, wenn das Kind ihn teilt (RLS)
function TellerGeteilt({ kids }) {
  const frei = useTable('teller_freigabe', (r) => r.member_id);
  const teller = useTable('teller');
  const geteilt = kids.filter((k) => frei.rows.some((r) => r.member_id === k.id && r.teilen));
  if (!geteilt.length) return null;
  const tag = today();
  return geteilt.map((k) => {
    const n = summen(teller.rows.filter((r) => r.member_id === k.id), tag);
    return (
      <div key={k.id} className="kd-konto tl-eltern">
        <Pyramide n={n} klein />
        <span><b>Teller von {k.name} heute</b><br /><span className="small">{zahl(bausteine(n))} von {ZIEL_GESAMT} Bausteinen · {k.name} teilt ihn mit euch</span></span>
      </div>
    );
  });
}
