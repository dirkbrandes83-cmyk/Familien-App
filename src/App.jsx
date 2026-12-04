import { DauerkartenGast } from './screens/Dauerkarten.jsx';
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, useTable, useHomeTables } from './data.js';
import { Icon, Toast } from './ui.jsx';
import { longLabel, today, addDays } from './lib/dates.js';
import Login, { NewPassword } from './screens/Login.jsx';
import Heute from './screens/Heute.jsx';
import Scan from './screens/Scan.jsx';
import EventSheet from './screens/EventSheet.jsx';

const TABS = [
  ['heute', 'Heute', 'home'],
  ['kalender', 'Kalender', 'cal'],
  ['listen', 'Listen', 'todo'],
  ['planen', 'Planen', 'balloon'],
  ['zuhause', 'Zuhause', 'house'],
];
const ARBEIT_TABS = [
  ['a-heute', 'Heute', 'home'],
  ['a-kalender', 'Kalender', 'cal'],
  ['a-aufgaben', 'Aufgaben', 'todo'],
  ['a-wissen', 'Wissen', 'form'],
];
// Frühere Arbeits-Reiter (vor dem Umbau auf vier) → neue Ziele
const ALT_ARBEIT = { 'a-todos': 'a-aufgaben', 'a-orga': 'a-aufgaben', 'a-klasse': 'a-aufgaben', 'a-stunden': 'a-kalender', 'a-notizen': 'a-wissen' };
const TAB_IDS = [...TABS, ...ARBEIT_TABS].map((t) => t[0]);
// Alte Ziele (vor dem Umbau) auf die neue Struktur abbilden
const ALT = {
  einkauf: ['listen', 'einkauf'], erinn: ['listen'],
  'zuhause:wochenende': ['planen', 'wochenende'], 'zuhause:essen': ['planen', 'essen'], 'erinn:geschenke': ['planen', 'geschenke'],
};
const merk = (key, def) => { try { return localStorage.getItem(key) || def; } catch { return def; } };

// Nach Bedarf laden: Arbeitsbereich, Station und weitere Bereiche sind eigene Pakete.
// Nach einem Update gibt es alte Pakete nicht mehr → einmal neu laden statt Fehler.
const nachladen = (loader) => loader().then((m) => { try { sessionStorage.removeItem('neu-geladen'); } catch { /* egal */ } return m; }).catch((e) => {
  try { if (!sessionStorage.getItem('neu-geladen')) { sessionStorage.setItem('neu-geladen', '1'); window.location.reload(); return new Promise(() => {}); } } catch { /* egal */ }
  throw e;
});
const arbeitMod = () => nachladen(() => import('./screens/ArbeitIndex.jsx'));
const ausArbeit = (name) => lazy(() => arbeitMod().then((m) => ({ default: m[name] })));
const ArbeitHeuteSeite = ausArbeit('ArbeitHeuteSeite');
const ArbeitKalenderSeite = ausArbeit('ArbeitKalenderSeite');
const AufgabenSeite = ausArbeit('AufgabenSeite');
const WissenSeite = ausArbeit('WissenSeite');
const TerminSheet = ausArbeit('TerminSheet');
const TodoSheet = ausArbeit('TodoSheet');
const ProtokollEditor = ausArbeit('ProtokollEditor');
const NotizEditor = ausArbeit('NotizEditor');
const Kalender = lazy(() => nachladen(() => import('./screens/Kalender.jsx')));
const Listen = lazy(() => nachladen(() => import('./screens/Erinnerungen.jsx')));
const Mehr = lazy(() => nachladen(() => import('./screens/Mehr.jsx')));
const Planen = lazy(() => nachladen(() => import('./screens/Planen.jsx')));
const Zuhause = lazy(() => nachladen(() => import('./screens/Zuhause.jsx')));
const IcsEinfuegen = lazy(() => nachladen(() => import('./screens/IcsEinfuegen.jsx')));
const Suche = lazy(() => nachladen(() => import('./screens/Suche.jsx')));
const Station = lazy(() => nachladen(() => import('./screens/station/Station.jsx')));
const Laden = () => <div className="empty" style={{ padding: 24 }}>Lädt …</div>;

// „Was ist neu?“ – einmal pro Version und Gerät
const NEU_VERSION = '2026-12-04';
const NEU = [
  ['all', '🔍 Suche über alles: Lupe oben antippen'],
  ['all', '⚡ Schnellerer Start: Bereiche laden erst, wenn du sie öffnest'],
  ['all', '🙈 Bereiche ausblenden: Mehr › Bereiche ein- und ausblenden'],
  ['arbeit', '🗂 Arbeit hat jetzt 4 Reiter: Heute, Kalender (mit Stunden), Aufgaben (To-dos, Fristen, Klasse), Wissen (Notizen, Protokolle, Themen)'],
];
function NeuKarte({ arbeitDa }) {
  const [zu, setZu] = useState(() => { try { return localStorage.getItem('neu-gesehen') === NEU_VERSION; } catch { return true; } });
  if (zu) return null;
  const weg = () => { setZu(true); try { localStorage.setItem('neu-gesehen', NEU_VERSION); } catch { /* egal */ } };
  return (
    <section className="card tight neu-karte">
      <div className="card-head" style={{ padding: '10px 0 4px' }}>
        <div className="card-title">Was ist neu?</div>
        <button className="icon-btn" aria-label="Hinweis schließen" onClick={weg}><Icon name="x" size={16} /></button>
      </div>
      {NEU.filter(([f]) => f === 'all' || arbeitDa).map(([, t]) => <div key={t} className="small ar-zeile">{t}</div>)}
      <button className="btn ghost small" style={{ margin: '8px 0 10px' }} onClick={weg}>Verstanden</button>
    </section>
  );
}

const DK_TOKEN = new URLSearchParams(location.search).get('dk');

export default function App() {
  if (DK_TOKEN) return <DauerkartenGast token={DK_TOKEN} />;
  return <AppMitLogin />;
}

function AppMitLogin() {
  const [session, setSession] = useState(undefined);
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((ev, s) => {
      if (ev === 'PASSWORD_RECOVERY') setRecovery(true);
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return null;
  if (recovery && session) return <NewPassword onDone={() => setRecovery(false)} />;
  if (!session) return <Login />;
  return <Family session={session} />;
}

function Family({ session }) {
  const members = useTable('members');
  const email = session.user.email?.toLowerCase();
  const me = members.rows.find((m) => m.email?.toLowerCase() === email);
  const [station, setStation] = useState(null);
  useEffect(() => {
    supabase.rpc('is_station').then(({ data }) => setStation(data === true));
  }, []);

  if (!members.loaded || station === null) return null;
  const sorted = [...members.rows].sort((a, b) => a.sort - b.sort);
  if (station) return <Suspense fallback={<Laden />}><Station members={sorted} reloadMembers={members.reload} /></Suspense>;
  if (!me) {
    return (
      <div className="login"><div className="card">
        <div className="card-title">Kein Zugang</div>
        <div className="sub">Die Adresse {session.user.email} gehört nicht zur Familie.</div>
        <button className="btn ghost" onClick={() => supabase.auth.signOut()}>Abmelden</button>
      </div></div>
    );
  }
  return <Shell me={me} members={sorted} />;
}

function Shell({ me, members }) {
  const [tab, setTab] = useState(() => { const t0 = sessionStorage.getItem('tab'); const t = ALT_ARBEIT[t0] || t0; return TAB_IDS.includes(t) ? t : 'heute'; });
  const [liSeg, setLiSegRaw] = useState(() => merk('listen-seg', 'einkauf'));
  const setLiSeg = (v) => { setLiSegRaw(v); try { localStorage.setItem('listen-seg', v); } catch { /* egal */ } };
  const [plSeg, setPlSeg] = useState('wochenende');
  const [plus, setPlus] = useState(false);
  // Zentrale Trennung: Privat (Familie) oder Arbeit (nur ich) – pro Gerät gemerkt
  const [modus, setModusRaw] = useState(() => merk('modus', 'privat'));
  const [ics, setIcs] = useState(false);
  const [protokoll, setProtokoll] = useState(null);
  const [notiz, setNotiz] = useState(null);
  const [suche, setSuche] = useState(false);
  const [termin, setTermin] = useState(null);
  const [arbeitSheet, setArbeitSheet] = useState(null); // 'termin' | 'todo'
  const [zhSeg, setZhSeg] = useState('aemtchen');
  const [calSeg, setCalSeg] = useState('termine');
  const [mehr, setMehr] = useState(false);
  const [toast, setToast] = useState(null);
  const [eventEdit, setEventEdit] = useState(null); // { ev } | { preset }
  const [scan, setScan] = useState(false);
  const [day, setDay] = useState(today());

  // Datum aktuell halten (App bleibt auf dem Handy lange offen)
  useEffect(() => {
    const t = setInterval(() => setDay(today()), 60000);
    const onVis = () => setDay(today());
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  useEffect(() => { sessionStorage.setItem('tab', tab); window.scrollTo(0, 0); }, [tab]);

  // Arbeitsdaten erst laden, wenn der Arbeitsmodus einmal geöffnet wurde (spart Ladezeit, v. a. für Catrin)
  const [arbeitAn, setArbeitAn] = useState(() => merk('modus', 'privat') === 'arbeit');
  useEffect(() => { if (modus === 'arbeit') setArbeitAn(true); }, [modus]);
  const data = {
    events: useTable('events'),
    shop: useTable('shopping_items'),
    freq: useTable('frequent_items'),
    rules: useTable('pack_rules'),
    packItems: useTable('pack_items'),
    checks: useTable('pack_checks'),
    inbox: useTable('todo_inbox'),
    buy: useTable('buy_items'),
    gifts: useTable('gift_ideas'),
    workTodos: useTable('work_todos', null, arbeitAn),
    scans: useTable('scan_inbox'),
    workEvents: useTable('work_events'),
    workStunden: useTable('work_stunden', null, arbeitAn),
    workFristen: useTable('work_fristen', null, arbeitAn),
    workProtokolle: useTable('work_protokolle', null, arbeitAn),
    workThemen: useTable('work_themen', null, arbeitAn),
    workRegeln: useTable('work_regeln', null, arbeitAn),
    workKursnotizen: useTable('work_kursnotizen', null, arbeitAn),
    workAenderungen: useTable('work_aenderungen', null, arbeitAn),
    workTops: useTable('work_tops', null, arbeitAn),
    workNotizen: useTable('work_notizen', null, arbeitAn),
    workBeschluesse: useTable('work_beschluesse', null, arbeitAn),
    workTopAufgaben: useTable('work_top_aufgaben', null, arbeitAn),
    workKlassen: useTable('work_klassen', null, arbeitAn),
    workSchueler: useTable('work_schueler', null, arbeitAn),
    workRuecklauf: useTable('work_ruecklauf', null, arbeitAn),
    workRuecklaufStatus: useTable('work_ruecklauf_status', (r) => `${r.ruecklauf_id}|${r.schueler_id}`, arbeitAn),
    ...useHomeTables(),
  };

  const say = useCallback((text, undo) => setToast({ text, undo, k: Math.random() }), []);
  const fail = useCallback((msg) => setToast({ text: `Nicht gespeichert: ${msg}` }), []);

  const ctx = useMemo(() => ({
    me, members, data, day, say, fail,
    isDirk: me.id === 'dirk',
    member: (id) => members.find((m) => m.id === id),
    kids: members.filter((m) => m.kid),
    openEvent: (ev, preset) => setEventEdit({ ev, preset }),
    openScan: () => setScan(true),
    openProtokoll: (x) => setProtokoll(x),
    openNotiz: (x) => setNotiz(x),
    go: (t0, seg0) => {
      const [t, seg] = ALT[`${t0}:${seg0}`] || (ALT[t0] ? [ALT[t0][0], seg0 || ALT[t0][1]] : [t0, seg0]);
      setMehr(false); setPlus(false); setTab(ALT_ARBEIT[t] || t);
      if (seg && t === 'listen') setLiSeg(seg);
      if (seg && t === 'planen') setPlSeg(seg);
      if (seg && t === 'zuhause') setZhSeg(seg);
      if (seg && t === 'kalender') setCalSeg(seg);
    },
   
  }), [me, members, day, say, fail, ...Object.values(data).map((d) => d.rows)]);

  const openShop = data.shop.rows.filter((r) => !r.done).length;
  const openInbox = data.inbox.rows.filter((r) => !r.done_at && (!r.owner || r.owner === me.id)).length;
  const openBuy = data.buy.rows.filter((r) => !r.done).length;
  const toReview = data.events.rows.filter((e) => e.review).length;
  const titles = { heute: `Hallo ${me.name}`, kalender: 'Kalender', listen: 'Listen', planen: 'Planen', zuhause: 'Zuhause', 'a-heute': 'Arbeit', 'a-kalender': 'Termine', 'a-aufgaben': 'Aufgaben', 'a-wissen': 'Wissen' };
  const darfArbeit = !me.kid;
  const arbeit = darfArbeit && modus === 'arbeit';
  const tabs = arbeit ? ARBEIT_TABS : TABS;
  const aktiv = tabs.some((t) => t[0] === tab) ? tab : tabs[0][0];
  const setModus = (m) => {
    setModusRaw(m); try { localStorage.setItem('modus', m); } catch { /* egal */ }
    setMehr(false); setPlus(false); setTab(m === 'arbeit' ? 'a-heute' : 'heute');
  };

  return (
    <div className={`app${arbeit ? ' modus-arbeit' : ''}`}>
      <header className="head">
        <div className="head-row">
          <div>
            <div className="date">{longLabel(day)}</div>
            <h1>{mehr ? 'Mehr' : titles[aktiv]}</h1>
          </div>
          {darfArbeit && !mehr && (
            <div className="modus" role="group" aria-label="Bereich wählen">
              <button className={!arbeit ? 'on' : ''} aria-pressed={!arbeit} aria-label="Privat" onClick={() => setModus('privat')}><Icon name="house" size={18} /></button>
              <button className={arbeit ? 'on' : ''} aria-pressed={arbeit} aria-label="Arbeit" onClick={() => setModus('arbeit')}><Icon name="briefcase" size={18} /></button>
            </div>
          )}
          {!mehr && <button className="icon-btn such-btn" aria-label="Suchen" onClick={() => { setPlus(false); setSuche(true); }}><Icon name="search" size={20} /></button>}
          {!mehr && (
            <button className="icon-btn plus-btn" aria-label="Eintragen" aria-expanded={plus} onClick={() => setPlus(!plus)}><Icon name={plus ? 'x' : 'plus'} /></button>
          )}
          <button className="me-btn" onClick={() => setMehr(!mehr)} aria-label="Mehr: Einstellungen und Konto" aria-expanded={mehr}>
            <span className="avatar" style={{ background: me.bg, color: me.color }} aria-hidden="true">{me.name[0]}</span>
            <Icon name={mehr ? 'x' : 'menu'} />
          </button>
        </div>
        {plus && !mehr && (
          <div className="plus-menu" role="menu">
            {(arbeit ? [['cal', 'Termin Arbeit', () => setArbeitSheet('termin')], ['todo', 'To-do Arbeit', () => setArbeitSheet('todo')], ['pencil', 'Notiz', () => setNotiz({})], ['copy', 'Kalender-Datei einfügen', () => setIcs(true)]] : [['cal', 'Termin', () => ctx.openEvent(null, { start_date: day })],
              ['cart', 'Einkauf', () => ctx.go('listen', 'einkauf')],
              ['todo', 'To-do', () => ctx.go('listen', 'vereinbaren')],
              ['bag', 'Besorgen', () => ctx.go('listen', 'besorgen')],
              ['form', 'Elternbrief scannen', () => ctx.openScan()], ['copy', 'Kalender-Datei einfügen', () => setIcs(true)]]).map(([ic, l, fn]) => (
              <button key={l} role="menuitem" className="plus-item" onClick={() => { setPlus(false); fn(); }}><Icon name={ic} size={18} />{l}</button>
            ))}
          </div>
        )}
      </header>

      <main className="main">
        {!mehr && (aktiv === 'heute' || aktiv === 'a-heute') && <NeuKarte arbeitDa={darfArbeit} />}
        <Suspense fallback={<Laden />}>
        {mehr ? <Mehr ctx={ctx} onClose={() => setMehr(false)} />
          : aktiv === 'a-heute' ? <ArbeitHeuteSeite ctx={ctx} />
          : aktiv === 'a-kalender' ? <ArbeitKalenderSeite ctx={ctx} />
          : aktiv === 'a-aufgaben' ? <AufgabenSeite ctx={ctx} />
          : aktiv === 'a-wissen' ? <WissenSeite ctx={ctx} />
          : aktiv === 'heute' ? <Heute ctx={ctx} />
          : aktiv === 'kalender' ? <Kalender ctx={ctx} seg={calSeg} setSeg={setCalSeg} />
          : aktiv === 'zuhause' ? <Zuhause ctx={ctx} seg={zhSeg} setSeg={setZhSeg} />
          : aktiv === 'planen' ? <Planen ctx={ctx} seg={plSeg} setSeg={setPlSeg} />
          : <Listen ctx={ctx} seg={liSeg} setSeg={setLiSeg} />}
        </Suspense>
      </main>
      <Suspense fallback={null}>
      {notiz && <NotizEditor key={notiz.n?.id || 'neu'} ctx={ctx} init={notiz} onClose={() => setNotiz(null)} />}
      {protokoll && <ProtokollEditor key={protokoll.p?.id || 'neu'} ctx={ctx} init={protokoll} onClose={() => setProtokoll(null)} />}
      {suche && <Suche ctx={ctx} arbeit={arbeit} onClose={() => setSuche(false)} oeffneArbeit={(art, ev) => setTermin({ ev })} />}
      {ics && <IcsEinfuegen ctx={ctx} arbeit={arbeit} onClose={() => setIcs(false)} />}
      {arbeitSheet === 'termin' && <TerminSheet ctx={ctx} ev={{ start_date: day }} onClose={() => setArbeitSheet(null)} />}
      {arbeitSheet === 'todo' && <TodoSheet ctx={ctx} t={{}} onClose={() => setArbeitSheet(null)} />}
      {termin && <TerminSheet ctx={ctx} ev={termin.ev} datum={termin.ev.start_date} onClose={() => setTermin(null)} />}
      </Suspense>

      <nav className="tabs" aria-label="Bereiche">
        <div className="tabs-inner">
          {tabs.map(([id, label, icon]) => {
            const n = id === 'listen' ? openShop + openInbox + openBuy : id === 'kalender' ? toReview
              : id === 'a-aufgaben' ? data.workTodos.rows.filter((t) => !t.done_at && ((t.am && t.am <= day) || (t.due && t.due <= day))).length + data.workFristen.rows.filter((x) => !x.erledigt_at && x.datum <= addDays(day, 3)).length : 0;
            return (
              <button key={id} className={`tab${aktiv === id && !mehr ? ' on' : ''}`} aria-current={aktiv === id && !mehr ? 'page' : undefined}
                onClick={() => { setMehr(false); setPlus(false); setTab(id); }}>
                <Icon name={icon} size={24} />
                {label}
                {n > 0 && <span className="dot" aria-label={`${n} offen`}>{n}</span>}
              </button>
            );
          })}
        </div>
      </nav>

      {eventEdit && <EventSheet ctx={ctx} ev={eventEdit.ev} preset={eventEdit.preset} onClose={() => setEventEdit(null)} />}
      {scan && <Scan ctx={ctx} onClose={() => setScan(false)} />}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
