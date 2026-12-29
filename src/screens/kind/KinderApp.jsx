// Eigene Handy-App für ein Kind mit eigenem Konto (zuerst: Emil).
// Rechte wie die Station: lesen, abhaken, Wünsche eintragen – nichts löschen, keine Elterndaten ändern.
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { supabase, run, useTable, useHomeTables, learnedSections } from '../../data.js';
import { Icon, Check, Toast, Sheet } from '../../ui.jsx';
import { addDays, expand, hm, longLabel, shortLabel, today, titelAm } from '../../lib/dates.js';
import { lessonsFor, schoolDay, istSchultag, naechsterSchultag, tagName, schulfrei, fachFarbe } from '../../lib/stundenplan.js';
import { upcomingTests } from '../../lib/tests.js';
import { sectionOf } from '../../lib/shop.js';
import { packList } from '../common.jsx';
import { choresToday, toggleChore } from '../Zuhause.jsx';
import { togglePack } from '../station/teile.jsx';
import { fuerKind } from '../station/Kind.jsx';
import { pushEinschalten, supported, standalone } from '../Mitteilungen.jsx';

const Teller = lazy(() => import('./Teller.jsx'));
const TABS = [['tag', 'Mein Tag', 'sun'], ['packen', 'Packen', 'bag'], ['teller', 'Teller', 'pyramid'], ['wuensche', 'Wünsche', 'heart'], ['ich', 'Ich', 'menu']];

export default function KinderApp({ me, members }) {
  const [tab, setTab] = useState(() => { try { return sessionStorage.getItem('kind-tab') || 'tag'; } catch { return 'tag'; } });
  const [day, setDay] = useState(today());
  const [toast, setToast] = useState(null);
  const data = {
    events: useTable('events'),
    shop: useTable('shopping_items'),
    rules: useTable('pack_rules'),
    packItems: useTable('pack_items'),
    checks: useTable('pack_checks'),
    inbox: useTable('todo_inbox'),
    buy: useTable('buy_items'),
    ...useHomeTables(),
  };
  const say = useCallback((text) => setToast({ text, k: Math.random() }), []);
  const sagMitUndo = useCallback((text, undo) => setToast({ text, undo, k: Math.random() }), []);
  const fail = useCallback((m) => setToast({ text: `Nicht gespeichert: ${m}` }), []);
  const ctx = { me, members, kids: members.filter((m) => m.kid), data, day, say, sagMitUndo, fail, member: (id) => members.find((m) => m.id === id) };
  useEffect(() => { const t = setInterval(() => setDay(today()), 60000); return () => clearInterval(t); }, []);
  useEffect(() => { try { sessionStorage.setItem('kind-tab', tab); } catch { /* egal */ } }, [tab]);
  // Kleine Feier beim letzten Haken (kommt aus den Station-Bausteinen)
  useEffect(() => { const f = (e) => say(`🎉 ${e.detail}`); window.addEventListener('feiern', f); return () => window.removeEventListener('feiern', f); }, [say]);

  const titel = { tag: `Hi ${me.name}`, packen: 'Packen', teller: 'Mein Teller', wuensche: 'Wünsche', ich: me.name }[tab];
  return (
    <div className="app kind-app" style={{ '--teal': me.color, '--kind-bg': me.bg }}>
      <header className="head">
        <div className="head-row">
          <div className="head-titel"><h1>{titel}</h1><div className="date">{longLabel(day)}</div></div>
          <span className="avatar" style={{ background: me.bg, color: me.color, width: 36, height: 36, borderRadius: 18, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }} aria-hidden="true">{me.tier || me.name[0]}</span>
        </div>
      </header>
      <main className="main">
        {tab === 'tag' && <MeinTag ctx={ctx} />}
        {tab === 'packen' && <Packen ctx={ctx} />}
        {tab === 'teller' && <Suspense fallback={<div className="sub">Lädt …</div>}><Teller ctx={ctx} /></Suspense>}
        {tab === 'wuensche' && <Wuensche ctx={ctx} />}
        {tab === 'ich' && <Ich ctx={ctx} />}
      </main>
      <nav className="tabs" aria-label="Bereiche">
        <div className="tabs-inner">
          {TABS.map(([id, l, ic]) => (
            <button key={id} className={`tab${tab === id ? ' on' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
              <Icon name={ic} size={24} /><span>{l}</span>
            </button>
          ))}
        </div>
      </nav>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

const meine = (ctx, ev) => (ev.who || []).includes(ctx.me.id) || (ev.who || []).includes('all');

function Zeile({ zeit, titel, sub, farbe }) {
  return (
    <div className="row" style={{ minHeight: 44 }}>
      <span className="kd-zeit" style={farbe ? { color: farbe } : undefined}>{zeit}</span>
      <span className="row-main"><span className="row-title">{titel}</span>{sub && <span className="small">{sub}</span>}</span>
    </div>
  );
}

function MeinTag({ ctx }) {
  const jetzt = new Date();
  const schule = istSchultag(ctx.day);
  // Stundenplan: heute bis 15 Uhr, danach der nächste Schultag
  const ttTag = schule && jetzt.getHours() < 15 ? ctx.day : naechsterSchultag(ctx.day);
  const tt = ctx.data.timetables.rows.find((r) => r.kid === ctx.me.id);
  const stunden = lessonsFor(tt, schoolDay(ttTag)).filter((l) => l.fach);
  const occ = expand(ctx.data.events.rows.filter((e) => meine(ctx, e)), ctx.day, addDays(ctx.day, 1));
  const heute = occ.filter((o) => o.date === ctx.day && o.ev.kind !== 'test');
  const morgen = occ.filter((o) => o.date !== ctx.day && o.ev.kind !== 'test');
  const aemter = choresToday(ctx, ctx.day).filter((c) => c.who === ctx.me.id);
  const extra = fuerKind(ctx, ctx.me.id);
  const tests = upcomingTests(ctx.data.events.rows, ctx.day, 14, ctx.me.id);
  const minNow = jetzt.getHours() * 60 + jetzt.getMinutes();
  const m = (t) => { const [h, mi] = String(t).split(':').map(Number); return h * 60 + mi; };
  const naechstes = heute.find((o) => !o.ev.all_day && o.ev.from_time && m(o.ev.from_time) >= minNow);
  const zeit = (ev) => (ev.all_day ? (ev.kind === 'geburtstag' ? '🎂' : 'ganzt.') : hm(ev.from_time));
  const [termin, setTermin] = useState(null);
  const eigene = ctx.data.events.rows.filter((e) => e.created_by === ctx.me.id && e.src === 'station' && e.start_date >= ctx.day)
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || String(a.from_time || '').localeCompare(String(b.from_time || '')));
  return (
    <>
      <button className="btn kd-neu" onClick={() => setTermin({})}><Icon name="plus" size={20} />Termin eintragen</button>
      {naechstes && (
        <section className="card kd-next">
          <span className="small">Als Nächstes · {hm(naechstes.ev.from_time)} Uhr</span>
          <b style={{ fontSize: 20 }}>{titelAm(naechstes.ev, naechstes.date)}</b>
        </section>
      )}
      <section className="card tight">
        <div className="h-label" style={{ padding: '12px 0 4px' }}>Heute</div>
        {!heute.length && !aemter.length && !extra.length && <div className="empty" style={{ padding: '4px 0 12px' }}>{schulfrei(ctx.day) ? `${schulfrei(ctx.day)} – nichts eingetragen.` : 'Nichts weiter eingetragen.'}</div>}
        {heute.map((o) => <Zeile key={o.ev.id} zeit={zeit(o.ev)} titel={titelAm(o.ev, o.date)} sub={!o.ev.all_day && o.ev.to_time ? `bis ${hm(o.ev.to_time)}` : null} />)}
        {aemter.map((c) => (
          <button key={c.id} className="row" onClick={() => toggleChore(ctx, c, ctx.day, c.done)} aria-pressed={c.done}>
            <Check on={c.done} />
            <span className="row-main"><span className={`row-title${c.done ? ' done' : ''}`}>{c.title}</span><span className="small">Ämtchen</span></span>
          </button>
        ))}
        {extra.map((x) => <Zeile key={x.id} zeit="!" farbe="var(--warn)" titel={x.text} sub={x.due ? `bis ${shortLabel(x.due)}` : null} />)}
      </section>
      <section className="card tight">
        <div className="h-label" style={{ padding: '12px 0 4px' }}>Stundenplan · {tagName(ctx.day, ttTag)}</div>
        {!tt ? <div className="empty" style={{ padding: '4px 0 12px' }}>Noch kein Stundenplan eingetragen.</div>
          : !stunden.length ? <div className="empty" style={{ padding: '4px 0 12px' }}>Kein Unterricht eingetragen.</div>
          : stunden.map((l) => <Zeile key={l.n} zeit={l.von} titel={l.fach} farbe={fachFarbe(l.fach)[1]} />)}
        {stunden.length > 0 && <div className="small" style={{ padding: '4px 0 12px' }}>Schluss um {stunden[stunden.length - 1].bis} Uhr</div>}
      </section>
      {tests.length > 0 && (
        <section className="card tight">
          <div className="h-label" style={{ padding: '12px 0 4px' }}>Tests</div>
          {tests.map((o) => <Zeile key={o.ev.id + o.date} zeit={o.date === ctx.day ? 'heute' : o.date === addDays(ctx.day, 1) ? 'morgen' : shortLabel(o.date)} farbe={o.date <= addDays(ctx.day, 2) ? 'var(--red)' : undefined} titel={o.ev.title} />)}
        </section>
      )}
      {morgen.length > 0 && (
        <section className="card tight">
          <div className="h-label" style={{ padding: '12px 0 4px' }}>Morgen</div>
          {morgen.map((o) => <Zeile key={o.ev.id + o.date} zeit={zeit(o.ev)} titel={titelAm(o.ev, o.date)} />)}
        </section>
      )}
      {eigene.length > 0 && (
        <section className="card tight">
          <div className="h-label" style={{ padding: '12px 0 4px' }}>Von dir eingetragen</div>
          {eigene.map((e) => (
            <button key={e.id} className="row" onClick={() => setTermin(e)}>
              <span className="kd-zeit">{shortLabel(e.start_date)}</span>
              <span className="row-main"><span className="row-title">{e.kind === 'test' ? '✏️ ' : ''}{e.title}</span><span className="small">{e.all_day ? 'ganztags' : `${hm(e.from_time)}${e.to_time ? ` – ${hm(e.to_time)}` : ''}`}{(e.who || []).includes('all') ? ' · Familie' : ''}</span></span>
              <Icon name="pencil" size={16} />
            </button>
          ))}
        </section>
      )}
      {termin && <KindTermin ctx={ctx} ev={termin} onClose={() => setTermin(null)} />}
    </>
  );
}

function Packen({ ctx }) {
  const schule = istSchultag(ctx.day);
  const naechster = naechsterSchultag(ctx.day);
  const [welcher, setWelcher] = useState(() => (schule && new Date().getHours() < 15 ? 'h' : 'm'));
  const date = welcher === 'h' && schule ? ctx.day : naechster;
  const { items, notes } = packList(ctx, ctx.me.id, date);
  const offen = items.filter((i) => !i.done);
  const [neu, setNeu] = useState('');
  const dazu = async (e) => {
    e.preventDefault();
    if (!neu.trim()) return;
    const ok = await run(supabase.from('pack_items').insert({ kid: ctx.me.id, on_date: date, art: 'mit', text: neu.trim().slice(0, 80), by_who: ctx.me.id }), ctx.fail);
    if (ok) { setNeu(''); ctx.data.packItems.reload(); }
  };
  // Urlaub: nur die eigenen Sachen aus laufenden Reisen
  const reisen = ctx.data.reisen.rows.filter((r) => !r.archiviert && (!r.end_date || r.end_date >= ctx.day));
  const urlaub = ctx.data.urlaubPack.rows.filter((i) => i.wer === ctx.me.id);
  const urlaubHaken = async (i) => {
    const fertig = i.status !== 'eingepackt';
    const patch = { status: fertig ? 'eingepackt' : 'einpacken', gepackt: fertig ? i.menge || 0 : 0 };
    ctx.data.urlaubPack.local((rows) => rows.map((x) => (x.id === i.id ? { ...x, ...patch } : x)));
    if (!await run(supabase.from('urlaub_pack').update(patch).eq('id', i.id), ctx.fail)) ctx.data.urlaubPack.reload();
  };
  // Zähler wie bei den Eltern: Stück für Stück packen, bei voll → eingepackt
  const zaehlen = async (i, d) => {
    const g = Math.max(0, Math.min(i.menge, (i.gepackt || 0) + d));
    const patch = { gepackt: g, status: g >= i.menge ? 'eingepackt' : i.status === 'eingepackt' ? 'einpacken' : i.status };
    ctx.data.urlaubPack.local((rows) => rows.map((x) => (x.id === i.id ? { ...x, ...patch } : x)));
    if (!await run(supabase.from('urlaub_pack').update(patch).eq('id', i.id), ctx.fail)) ctx.data.urlaubPack.reload();
  };
  return (
    <>
      <section className="card tight">
        <div className="kd-packkopf">
          <div className="h-label">Schultasche</div>
          {schule && (
            <div className="seg" role="group" aria-label="Für welchen Tag">
              <button className={date === ctx.day ? 'on' : ''} aria-pressed={date === ctx.day} onClick={() => setWelcher('h')}>Heute</button>
              <button className={date !== ctx.day ? 'on' : ''} aria-pressed={date !== ctx.day} onClick={() => setWelcher('m')}>{tagName(ctx.day, naechster)}</button>
            </div>
          )}
        </div>
        {!schule && <div className="small" style={{ paddingBottom: 6 }}>{schulfrei(ctx.day) || 'Wochenende'} – du packst schon für <b>{tagName(ctx.day, naechster)}</b>.</div>}
        {notes.map((n) => <div key={n.id} className="kd-hinweis">{n.text}</div>)}
        {items.length === 0 && <div className="empty" style={{ padding: '4px 0 12px' }}>Nichts einzupacken.</div>}
        {items.map((it) => (
          <button key={it.key} className="row" onClick={() => togglePack(ctx, ctx.me.id, date, it, offen.length === 1)} aria-pressed={it.done}>
            <Check on={it.done} /><span className="row-main"><span className={`row-title${it.done ? ' done' : ''}`}>{it.text}</span></span>
          </button>
        ))}
        {items.length > 0 && <div className="small" style={{ padding: '6px 0 10px' }}>{offen.length ? `${items.length - offen.length} von ${items.length} eingepackt` : '✓ Alles eingepackt'}</div>}
        <form className="add-row" onSubmit={dazu} style={{ paddingBottom: 12 }}>
          <input className="input" value={neu} onChange={(e) => setNeu(e.target.value)} placeholder="Noch was mitnehmen?" maxLength={80} aria-label="Etwas zum Mitnehmen" />
          <button className="btn" disabled={!neu.trim()} aria-label="Dazu"><Icon name="plus" /></button>
        </form>
      </section>
      {reisen.map((r) => {
        const liste = urlaub.filter((i) => i.reise_id === r.id);
        if (!liste.length) return null;
        const fertig = liste.filter((i) => i.status === 'eingepackt').length;
        return (
          <section key={r.id} className="card tight">
            <div className="h-label" style={{ padding: '12px 0 4px' }}><Icon name="suitcase" size={16} /> {r.name} · {fertig}/{liste.length}</div>
            {liste.sort((a, b) => (a.status === 'eingepackt') - (b.status === 'eingepackt') || a.sort - b.sort).map((i) => (
              <div key={i.id} className="row ur-zeile" style={{ padding: 0 }}>
                <button className="row-check" onClick={() => urlaubHaken(i)} aria-pressed={i.status === 'eingepackt'} aria-label={`${i.text} ${i.status === 'eingepackt' ? 'wieder auspacken' : 'eingepackt'}`}><Check on={i.status === 'eingepackt'} /></button>
                <span className="row-main"><span className={`row-title${i.status === 'eingepackt' ? ' done' : ''}`}>{i.text}</span>{i.status === 'besorgen' && <span className="small" style={{ color: 'var(--warn)' }}>muss noch besorgt werden</span>}</span>
                {i.menge > 1 && (
                  <span className={`ur-zaehler${i.gepackt >= i.menge ? ' voll' : i.gepackt > 0 ? ' teil' : ''}`}>
                    <button type="button" aria-label={`${i.text}: eins weniger gepackt`} disabled={!i.gepackt} onClick={() => zaehlen(i, -1)}>−</button>
                    <span className="ur-zahl" aria-label={`${i.gepackt || 0} von ${i.menge} gepackt`}>{i.gepackt || 0}/{i.menge}</span>
                    <button type="button" aria-label={`${i.text}: eins mehr gepackt`} disabled={i.gepackt >= i.menge} onClick={() => zaehlen(i, 1)}>+</button>
                  </span>
                )}
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
}

function Wuensche({ ctx }) {
  const [art, setArt] = useState('essen');
  const [text, setText] = useState('');
  const ARTEN = [['essen', 'Essen', 'fork', 'Was möchtest du essen?'], ['idee', 'Freizeit', 'balloon', 'Was wollen wir mal machen?'], ['einkauf', 'Einkauf', 'cart', 'Was ist alle?'], ['besorgen', 'Brauche ich', 'bag', 'Was brauchst du (z. B. Hefte)?']];
  const senden = async (e) => {
    e.preventDefault();
    const t = text.trim().slice(0, 120);
    if (!t) return;
    const me = ctx.me.id;
    let ok;
    if (art === 'essen') {
      const row = await run(supabase.from('meal_wishes').insert({ who: me, title: t }).select('id').single(), ctx.fail);
      ok = !!row;
      if (row?.id) supabase.functions.invoke('mitteilungen', { body: { art: 'wunsch', id: row.id } }).catch(() => {});
    } else if (art === 'idee') ok = await run(supabase.from('ideas').insert({ title: t, wo: 'draussen', dauer: 'halb', kosten: 0, auto: false, by_who: me }), ctx.fail);
    else if (art === 'einkauf') ok = await run(supabase.from('shopping_items').insert({ name: t, section: sectionOf(t, learnedSections(ctx.data)), added_by: ctx.me.name }), ctx.fail);
    else ok = await run(supabase.from('buy_items').insert({ typ: 'sonstiges', art: t, for_who: me, by_who: me }), ctx.fail);
    if (ok) { setText(''); ctx.say({ essen: 'Essenswunsch ist angekommen', idee: 'Idee liegt in der Ideenkiste', einkauf: 'Steht auf der Einkaufsliste', besorgen: 'Mama und Papa sehen es unter „Besorgen“' }[art]); ctx.data.wishes?.reload?.(); }
  };
  const meineWuensche = (ctx.data.wishes?.rows || []).filter((w) => w.who === ctx.me.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 5);
  const aktiv = ARTEN.find((a) => a[0] === art);
  return (
    <>
      <div className="kd-arten" role="group" aria-label="Art des Wunsches">
        {ARTEN.map(([id, l, ic]) => (
          <button key={id} type="button" className={`kd-art${art === id ? ' on' : ''}`} aria-pressed={art === id} onClick={() => setArt(id)}><Icon name={ic} size={22} />{l}</button>
        ))}
      </div>
      <form className="card kd-wunsch" onSubmit={senden}>
        <label className="field"><span>{aktiv[3]}</span>
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={120} enterKeyHint="send" />
        </label>
        <button className="btn" disabled={!text.trim()}>Abschicken</button>
      </form>
      {meineWuensche.length > 0 && (
        <section className="card tight">
          <div className="h-label" style={{ padding: '12px 0 4px' }}>Deine letzten Essenswünsche</div>
          {meineWuensche.map((w) => <Zeile key={w.id} zeit="🍽" titel={w.title} sub={w.created_at ? shortLabel(String(w.created_at).slice(0, 10)) : null} />)}
        </section>
      )}
    </>
  );
}

function Ich({ ctx }) {
  const [an, setAn] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!supported()) { setAn(false); return; }
    navigator.serviceWorker.getRegistration().then(async (reg) => setAn(!!(await reg?.pushManager.getSubscription()))).catch(() => setAn(false));
  }, []);
  const einschalten = async () => {
    setMsg('');
    try { await pushEinschalten(ctx); setAn(true); setMsg('Ab jetzt kommt abends eine Erinnerung, was morgen ansteht.'); } catch (e) { setMsg(e.message); }
  };
  const probe = async () => {
    const { data, error } = await supabase.functions.invoke('mitteilungen', { body: { art: 'test' } });
    setMsg(error ? 'Probe ging nicht.' : data?.gesendet ? 'Probe geschickt – kam sie an?' : 'Kein Gerät gefunden.');
  };
  return (
    <>
      <section className="card">
        <div className="card-title">Erinnerungen</div>
        <div className="sub">Jeden Abend um 19 Uhr: was morgen ansteht, was in die Tasche muss und deine Ämtchen.</div>
        {!supported() || !standalone()
          ? <div className="small">Dafür die App zuerst zum Home-Bildschirm hinzufügen: in Safari auf „Teilen“ → „Zum Home-Bildschirm“. Dann die App dort öffnen.</div>
          : an ? <button className="btn ghost" onClick={probe}>Probe schicken</button>
          : <button className="btn" onClick={einschalten}>Erinnerungen einschalten</button>}
        {msg && <div className="small">{msg}</div>}
      </section>
      <section className="card">
        <div className="card-title">Was du hier darfst</div>
        <div className="sub">Abhaken, packen, eigene Termine eintragen, deinen Teller führen und Wünsche schicken. Deinen Teller siehst nur du – außer du teilst ihn.</div>
      </section>
      <button className="btn ghost" onClick={() => { if (window.confirm('Abmelden?')) supabase.auth.signOut(); }}>Abmelden</button>
    </>
  );
}

// Termin selbst eintragen (oder eigenen Termin ändern/löschen)
function KindTermin({ ctx, ev, onClose }) {
  const neu = !ev.id;
  const [f, setF] = useState({
    title: ev.title || '', test: ev.kind === 'test', date: ev.start_date || '', von: ev.from_time ? hm(ev.from_time) : '', bis: ev.to_time ? hm(ev.to_time) : '',
    familie: (ev.who || []).includes('all'), note: ev.note || '',
  });
  const [busy, setBusy] = useState(false);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const ok = f.title.trim() && f.date && f.date >= ctx.day && (!f.bis || (f.von && f.bis > f.von));
  const speichern = async () => {
    if (!ok || busy) return;
    setBusy(true);
    const row = {
      title: f.title.trim().slice(0, 120), kind: f.test ? 'test' : 'termin', who: f.familie ? ['all'] : [ctx.me.id],
      start_date: f.date, all_day: f.test || !f.von, from_time: !f.test && f.von ? f.von : null, to_time: !f.test && f.von && f.bis ? f.bis : null,
      note: f.note.trim().slice(0, 500), src: 'station', created_by: ctx.me.id, rep: 'keine', review: false,
    };
    const res = neu ? await run(supabase.from('events').insert(row), ctx.fail) : await run(supabase.from('events').update(row).eq('id', ev.id), ctx.fail);
    setBusy(false);
    if (res) { ctx.data.events.reload(); ctx.say(f.test ? `${row.title} eingetragen – viel Erfolg!` : `${row.title} steht im Kalender`); onClose(); }
  };
  const loeschen = async () => {
    if (!window.confirm(`„${ev.title}“ löschen?`)) return;
    if (await run(supabase.from('events').delete().eq('id', ev.id), ctx.fail)) { ctx.data.events.reload(); ctx.say('Gelöscht'); onClose(); }
  };
  return (
    <Sheet title={neu ? 'Termin eintragen' : 'Termin ändern'} onClose={onClose}>
      <div className="seg" role="group" aria-label="Art">
        <button className={!f.test ? 'on' : ''} aria-pressed={!f.test} onClick={() => set({ test: false })}>Termin</button>
        <button className={f.test ? 'on' : ''} aria-pressed={f.test} onClick={() => set({ test: true })}>Test / Arbeit</button>
      </div>
      <label className="field"><span>{f.test ? 'Fach und Thema' : 'Was?'}</span>
        <input className="input" value={f.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} placeholder={f.test ? 'z. B. Mathe – Brüche' : 'z. B. Kino mit Paul'} autoFocus={neu} />
      </label>
      <label className="field"><span>Wann?</span>
        <input className="input" type="date" value={f.date} min={ctx.day} onChange={(e) => set({ date: e.target.value })} />
      </label>
      {!f.test && (
        <div className="two">
          <label className="field"><span>Von (optional)</span><input className="input" type="time" value={f.von} onChange={(e) => set({ von: e.target.value })} /></label>
          <label className="field"><span>Bis (optional)</span><input className="input" type="time" value={f.bis} disabled={!f.von} onChange={(e) => set({ bis: e.target.value })} /></label>
        </div>
      )}
      <label className="field"><span>Notiz (optional)</span>
        <input className="input" value={f.note} maxLength={500} onChange={(e) => set({ note: e.target.value })} placeholder="z. B. Treffpunkt, was mitbringen" />
      </label>
      {!f.test && (
        <label className="toggle-row">
          <span><span style={{ fontWeight: 600 }}>Für die ganze Familie</span><span className="small" style={{ display: 'block' }}>Sonst steht nur dein Name dran</span></span>
          <input type="checkbox" checked={f.familie} onChange={(e) => set({ familie: e.target.checked })} />
        </label>
      )}
      {f.date && f.date < ctx.day && <div className="small" style={{ color: 'var(--red)' }}>Termine in der Vergangenheit gehen nicht.</div>}
      <button className="btn" disabled={!ok || busy} onClick={speichern}>{neu ? 'Eintragen' : 'Speichern'}</button>
      {!neu && <button className="ein-del" onClick={loeschen}><Icon name="trash" size={16} />Löschen</button>}
      <div className="small">Mama und Papa sehen den Termin im Familienkalender.</div>
    </Sheet>
  );
}
