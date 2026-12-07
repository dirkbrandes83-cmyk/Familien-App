import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase, run } from '../data.js';
import { Icon, Check, Sheet, Seg } from '../ui.jsx';
import { shortLabel, longLabel } from '../lib/dates.js';
import { fileToPayload } from './Scan.jsx';
import { themaZuTop } from '../lib/arbeit.js';

// Besprechungsprotokolle mit TOPs, Schlagworten, Beschlüssen und Aufgaben.
// Vertagte TOPs und offene Aufgaben anderer kommen in der nächsten Sitzung derselben Art wieder.

export const ARTEN = { team: 'Teamsitzung', esl: 'ESL', sonst: 'Sonstige' };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`.replace(/\./g, ''));
const ICH = 'ich';
const FARBEN = [['#DBEAFE', '#1D4ED8'], ['#DCFCE7', '#15803D'], ['#FEF9C3', '#854D0E'], ['#FCE7F3', '#BE185D'], ['#EDE9FE', '#6D28D9'], ['#CFFAFE', '#0E7490'], ['#FFE4E6', '#BE123C'], ['#E0E7FF', '#4338CA'], ['#F1F5F9', '#334155']];
export function tagFarbe(t) {
  let h = 0;
  for (const c of String(t).toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return FARBEN[h % FARBEN.length];
}
export function Tag({ t, onClick, aktiv, klein }) {
  const [bg, fg] = tagFarbe(t);
  const Comp = onClick ? 'button' : 'span';
  return <Comp type={onClick ? 'button' : undefined} className={`tag${klein ? ' klein' : ''}${aktiv ? ' aktiv' : ''}`} style={{ background: bg, color: fg }} onClick={onClick} aria-pressed={onClick ? !!aktiv : undefined}>#{t}</Comp>;
}
const kuerzelListe = (s) => String(s || '').split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
const datumKurz = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.` : '');

// Alle bisher benutzten Schlagworte (Schreibweise wie zuerst benutzt) mit Anzahl
export function alleTags(ctx) {
  const m = new Map();
  for (const t of ctx.data.workTops.rows) for (const s of t.schlagworte || []) {
    const k = s.toLowerCase();
    const x = m.get(k) || { name: s, n: 0 };
    x.n++; m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'de'));
}
const neuerTop = (p = {}) => ({ id: uuid(), titel: '', notizen: '', schlagworte: [], status: 'offen', vertagt_von: null, beschluesse: [], aufgaben: [], offen: true, ...p });

/* ---------- Bereich unter Orga → Protokolle ---------- */

export function ProtokollBereich({ ctx }) {
  const [seg, setSeg] = useState(() => { try { return sessionStorage.getItem('prot-seg') || 'sitzungen'; } catch { return 'sitzungen'; } });
  const pick = (s) => { setSeg(s); try { sessionStorage.setItem('prot-seg', s); } catch { /* egal */ } };
  const offeneAufgaben = ctx.data.workTopAufgaben.rows.filter((a) => !a.erledigt_at && (a.wer || ICH) !== ICH).length;
  return (
    <>
      <div className="li-seg"><Seg label="Protokolle" value={seg} onPick={pick} options={[
        ['sitzungen', 'Sitzungen', 'Sitzungen'],
        ['tags', 'Schlagworte', 'Nach Schlagworten'],
        ['beschluesse', 'Beschlüsse', 'Beschluss-Register'],
        ['aufgaben', <span key="a">Aufgaben{offeneAufgaben ? <small className="sp-n">{offeneAufgaben}</small> : null}</span>, 'Aufgaben und Nachhalten'],
      ]} /></div>
      {seg === 'sitzungen' && <Sitzungen ctx={ctx} />}
      {seg === 'tags' && <NachSchlagwort ctx={ctx} />}
      {seg === 'beschluesse' && <Beschluesse ctx={ctx} />}
      {seg === 'aufgaben' && <Aufgaben ctx={ctx} />}
    </>
  );
}

function Sitzungen({ ctx }) {
  const [suche, setSuche] = useState('');
  const [art, setArt] = useState(null);
  const tops = ctx.data.workTops.rows;
  const rows = [...ctx.data.workProtokolle.rows].sort((a, b) => b.datum.localeCompare(a.datum) || b.created_at.localeCompare(a.created_at));
  const q = suche.trim().toLowerCase();
  const list = rows.filter((p) => (!art || (p.art || 'sonst') === art) && (!q || [p.titel, p.teilnehmer, p.text, ...tops.filter((t) => t.protokoll_id === p.id).flatMap((t) => [t.titel, t.notizen, ...(t.schlagworte || [])])].join(' ').toLowerCase().includes(q)));
  return (
    <section className="card tight">
      <div className="card-head" style={{ padding: '10px 0 6px' }}>
        <div className="card-title">Sitzungen</div>
        <button className="icon-btn" aria-label="Neues Protokoll" onClick={() => ctx.openProtokoll({ neu: {} })}><Icon name="plus" size={18} /></button>
      </div>
      <div className="chips" style={{ marginBottom: 6 }}>
        {[[null, 'Alle'], ['team', 'Team'], ['esl', 'ESL'], ['sonst', 'Sonstige']].map(([k, l]) => <button key={l} className={`chip${art === k ? ' on' : ''}`} onClick={() => setArt(k)}>{l}</button>)}
      </div>
      {rows.length > 3 && <input className="input" style={{ marginBottom: 6 }} value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Suchen in Titeln, TOPs, Notizen …" aria-label="Protokolle durchsuchen" />}
      {rows.length === 0 && <div className="empty" style={{ padding: '8px 0 12px' }}>Noch keine Protokolle. Mit + anlegen – oder im Termin einer Teamsitzung/ESL.</div>}
      {list.map((p) => {
        const pt = tops.filter((t) => t.protokoll_id === p.id);
        const tags = [...new Set(pt.flatMap((t) => t.schlagworte || []))];
        const vertagt = pt.filter((t) => t.status === 'vertagt').length;
        return (
          <button key={p.id} className="row prot-row" onClick={() => ctx.openProtokoll({ p })}>
            <span className="time" style={{ width: 52 }}>{datumKurz(p.datum)}</span>
            <span className="row-main">
              <span className="row-title">{p.titel}</span>
              <span className="small">{[p.art && ARTEN[p.art], pt.length ? `${pt.length} TOPs` : p.text ? 'Freitext' : null, vertagt && `${vertagt} vertagt`].filter(Boolean).join(' · ')}</span>
              {tags.length > 0 && <span className="tag-reihe">{tags.slice(0, 6).map((t) => <Tag key={t} t={t} klein />)}</span>}
            </span>
          </button>
        );
      })}
      <div style={{ height: 6 }} />
    </section>
  );
}

function NachSchlagwort({ ctx }) {
  const tags = alleTags(ctx);
  const [wahl, setWahl] = useState(null);
  const [filter, setFilter] = useState('');
  const prot = (id) => ctx.data.workProtokolle.rows.find((p) => p.id === id);
  const tops = wahl ? ctx.data.workTops.rows.filter((t) => (t.schlagworte || []).some((s) => s.toLowerCase() === wahl.toLowerCase()))
    .map((t) => ({ t, p: prot(t.protokoll_id) })).filter((x) => x.p).sort((a, b) => b.p.datum.localeCompare(a.p.datum) || a.t.sort - b.t.sort) : [];
  const sichtbar = tags.filter((x) => !filter.trim() || x.name.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <>
      <section className="card tight">
        <div className="card-title" style={{ padding: '12px 0 6px' }}>Schlagworte</div>
        {tags.length === 0 && <div className="empty" style={{ padding: '4px 0 12px' }}>Noch keine. Vergib im Protokoll Schlagworte an die TOPs.</div>}
        {tags.length > 12 && <input className="input" style={{ marginBottom: 8 }} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Schlagwort suchen …" aria-label="Schlagwort suchen" />}
        <div className="tag-wolke">{sichtbar.map((x) => (
          <button key={x.name} type="button" className={`tag gross${wahl === x.name ? ' aktiv' : ''}`} style={{ background: tagFarbe(x.name)[0], color: tagFarbe(x.name)[1] }} onClick={() => setWahl(wahl === x.name ? null : x.name)} aria-pressed={wahl === x.name}>#{x.name} <b>{x.n}</b></button>
        ))}</div>
        <div style={{ height: 10 }} />
      </section>
      {wahl && (
        <section className="card tight">
          <div className="card-title" style={{ padding: '12px 0 6px' }}><Tag t={wahl} /> <span className="small">Verlauf · {tops.length} TOPs</span></div>
          {tops.map(({ t, p }) => {
            const bs = ctx.data.workBeschluesse.rows.filter((b) => b.top_id === t.id);
            return (
              <button key={t.id} className="verlauf" onClick={() => ctx.openProtokoll({ p })}>
                <span className="verlauf-datum">{datumKurz(p.datum)}<small>{p.datum.slice(0, 4)}</small></span>
                <span className="verlauf-inhalt">
                  <span className="small">{p.titel}</span>
                  <b>{t.titel || 'Ohne Titel'}{t.status === 'vertagt' ? ' · vertagt' : ''}</b>
                  {t.notizen && <span className="small verlauf-text">{t.notizen}</span>}
                  {bs.map((b) => <span key={b.id} className="small beschluss-zeile">✔ {b.text}</span>)}
                </span>
              </button>
            );
          })}
        </section>
      )}
    </>
  );
}

function Beschluesse({ ctx }) {
  const [tag, setTag] = useState(null);
  const [suche, setSuche] = useState('');
  const tops = new Map(ctx.data.workTops.rows.map((t) => [t.id, t]));
  const prots = new Map(ctx.data.workProtokolle.rows.map((p) => [p.id, p]));
  const q = suche.trim().toLowerCase();
  const list = ctx.data.workBeschluesse.rows.map((b) => ({ b, t: tops.get(b.top_id), p: prots.get(b.protokoll_id) })).filter((x) => x.t && x.p)
    .filter((x) => !tag || (x.t.schlagworte || []).some((s) => s.toLowerCase() === tag.toLowerCase()))
    .filter((x) => !q || `${x.b.text} ${x.t.titel} ${x.p.titel}`.toLowerCase().includes(q))
    .sort((a, b) => b.p.datum.localeCompare(a.p.datum));
  const genutzt = [...new Set(ctx.data.workBeschluesse.rows.flatMap((b) => tops.get(b.top_id)?.schlagworte || []))].sort((a, b) => a.localeCompare(b, 'de'));
  let monat = '';
  return (
    <section className="card tight">
      <div className="card-title" style={{ padding: '12px 0 6px' }}>Beschluss-Register</div>
      {genutzt.length > 0 && <div className="tag-wolke" style={{ marginBottom: 8 }}>{genutzt.map((t) => <Tag key={t} t={t} aktiv={tag === t} onClick={() => setTag(tag === t ? null : t)} />)}</div>}
      <input className="input" style={{ marginBottom: 6 }} value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Beschlüsse durchsuchen …" aria-label="Beschlüsse durchsuchen" />
      {list.length === 0 && <div className="empty" style={{ padding: '8px 0 12px' }}>{ctx.data.workBeschluesse.rows.length ? 'Nichts gefunden.' : 'Noch keine Beschlüsse protokolliert.'}</div>}
      {list.map(({ b, t, p }) => {
        const m = p.datum.slice(0, 7);
        const kopf = m !== monat ? (monat = m) : null;
        return (
          <div key={b.id}>
            {kopf && <div className="h-label" style={{ padding: '10px 0 2px' }}>{new Date(`${m}-15`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</div>}
            <button className="row beschluss" onClick={() => ctx.openProtokoll({ p })}>
              <span className="row-main">
                <span className="row-title">{b.text}</span>
                <span className="small">{datumKurz(p.datum)} · {p.titel} · {t.titel}</span>
                {(t.schlagworte || []).length > 0 && <span className="tag-reihe">{t.schlagworte.map((s) => <Tag key={s} t={s} klein />)}</span>}
              </span>
            </button>
          </div>
        );
      })}
      <div style={{ height: 6 }} />
    </section>
  );
}

async function aufgabeErledigt(ctx, a) {
  const v = a.erledigt_at ? null : new Date().toISOString();
  ctx.data.workTopAufgaben.local((rows) => rows.map((x) => (x.id === a.id ? { ...x, erledigt_at: v } : x)));
  if (!await run(supabase.from('work_top_aufgaben').update({ erledigt_at: v }).eq('id', a.id), ctx.fail)) ctx.data.workTopAufgaben.reload();
  if (a.todo_id) { await run(supabase.from('work_todos').update({ done_at: v }).eq('id', a.todo_id), ctx.fail); ctx.data.workTodos.reload(); }
}
function AufgabeZeile({ ctx, a, mitQuelle = true }) {
  const p = ctx.data.workProtokolle.rows.find((x) => x.id === a.protokoll_id);
  const todo = a.todo_id && ctx.data.workTodos.rows.find((t) => t.id === a.todo_id);
  const erledigt = !!(a.erledigt_at || todo?.done_at);
  const ueber = !erledigt && a.frist && a.frist < ctx.day;
  return (
    <div className="row" style={{ minHeight: 46 }}>
      <button className="row-check" aria-label={`${a.text} erledigt`} onClick={() => aufgabeErledigt(ctx, { ...a, erledigt_at: erledigt ? a.erledigt_at || todo?.done_at : null })}><Check on={erledigt} /></button>
      <span className="row-main">
        <span className="row-title" style={{ textDecoration: erledigt ? 'line-through' : undefined }}>{a.text}</span>
        <span className="small" style={ueber ? { color: '#B91C1C' } : undefined}>{[a.wer && a.wer !== ICH ? a.wer : 'ich', a.frist && `bis ${datumKurz(a.frist)}`, mitQuelle && p && `${p.titel} ${datumKurz(p.datum)}`].filter(Boolean).join(' · ')}</span>
      </span>
    </div>
  );
}

function Aufgaben({ ctx }) {
  const [alte, setAlte] = useState(false);
  const all = ctx.data.workTopAufgaben.rows;
  const offenFremd = all.filter((a) => !a.erledigt_at && (a.wer || ICH) !== ICH).sort((a, b) => String(a.frist || '9').localeCompare(String(b.frist || '9')));
  const meine = all.filter((a) => (a.wer || ICH) === ICH && !a.erledigt_at && !(a.todo_id && ctx.data.workTodos.rows.find((t) => t.id === a.todo_id)?.done_at));
  const erledigt = all.filter((a) => a.erledigt_at).sort((a, b) => b.erledigt_at.localeCompare(a.erledigt_at)).slice(0, 15);
  const nachWer = {};
  for (const a of offenFremd) (nachWer[a.wer] ||= []).push(a);
  return (
    <>
      <section className="card tight">
        <div className="card-title" style={{ padding: '12px 0 2px' }}>Nachhalten</div>
        <div className="small" style={{ paddingBottom: 6 }}>Aufgaben anderer aus den Protokollen – erscheinen auch in der nächsten Sitzung.</div>
        {offenFremd.length === 0 && <div className="empty" style={{ padding: '4px 0 12px' }}>Nichts offen.</div>}
        {Object.entries(nachWer).sort((a, b) => a[0].localeCompare(b[0], 'de')).map(([wer, l]) => (
          <div key={wer}>
            <div className="h-label" style={{ padding: '8px 0 0' }}>{wer} · {l.length}</div>
            {l.map((a) => <AufgabeZeile key={a.id} ctx={ctx} a={a} />)}
          </div>
        ))}
        <div style={{ height: 6 }} />
      </section>
      <section className="card tight">
        <div className="card-title" style={{ padding: '12px 0 2px' }}>Meine Aufgaben aus Protokollen</div>
        <div className="small" style={{ paddingBottom: 6 }}>Stehen auch in deinen To-dos.</div>
        {meine.length === 0 && <div className="empty" style={{ padding: '4px 0 12px' }}>Alles erledigt.</div>}
        {meine.map((a) => <AufgabeZeile key={a.id} ctx={ctx} a={a} />)}
        {erledigt.length > 0 && <button className="btn ghost small" style={{ margin: '6px 0 10px' }} onClick={() => setAlte(!alte)}>{alte ? 'Erledigte ausblenden' : `Zuletzt erledigt (${erledigt.length})`}</button>}
        {alte && erledigt.map((a) => <AufgabeZeile key={a.id} ctx={ctx} a={a} />)}
      </section>
    </>
  );
}

/* ---------- Schlagwort-Eingabe ---------- */

export function TagEingabe({ tags, setTags, vorschlag }) {
  const [t, setT] = useState('');
  const add = (roh) => {
    const x = String(roh).replace(/^#/, '').trim().slice(0, 40);
    if (!x) return;
    const bekannt = vorschlag.find((v) => v.toLowerCase() === x.toLowerCase());
    const name = bekannt || x;
    if (!tags.some((s) => s.toLowerCase() === name.toLowerCase())) setTags([...tags, name]);
    setT('');
  };
  const q = t.replace(/^#/, '').trim().toLowerCase();
  const passend = q ? vorschlag.filter((v) => v.toLowerCase().includes(q) && !tags.some((s) => s.toLowerCase() === v.toLowerCase())).slice(0, 6) : [];
  const haeufig = !q ? vorschlag.filter((v) => !tags.some((s) => s.toLowerCase() === v.toLowerCase())).slice(0, 5) : [];
  return (
    <div className="tag-eingabe">
      <div className="tag-reihe">
        {tags.map((s) => <span key={s} className="tag" style={{ background: tagFarbe(s)[0], color: tagFarbe(s)[1] }}>#{s}<button type="button" aria-label={`${s} entfernen`} onClick={() => setTags(tags.filter((x) => x !== s))}>×</button></span>)}
        <input className="tag-input" value={t} onChange={(e) => { const v = e.target.value; if (/[,\s]$/.test(v) && v.trim()) add(v.slice(0, -1)); else setT(v); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (passend[0] && q && !passend.some((p) => p.toLowerCase() === q)) add(passend[0]); else add(t); } if (e.key === 'Backspace' && !t && tags.length) setTags(tags.slice(0, -1)); }}
          onBlur={() => t.trim() && add(t)} placeholder={tags.length ? '+' : '#Schlagwort'} aria-label="Schlagwort hinzufügen" autoCapitalize="off" />
      </div>
      {(passend.length > 0 || haeufig.length > 0) && <div className="tag-vorschlag">{(passend.length ? passend : haeufig).map((v) => <button key={v} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(v)} className="tag klein" style={{ background: tagFarbe(v)[0], color: tagFarbe(v)[1] }}>+#{v}</button>)}</div>}
    </div>
  );
}

/* ---------- Editor ---------- */

function ausDb(ctx, p) {
  const tops = ctx.data.workTops.rows.filter((t) => t.protokoll_id === p.id).sort((a, b) => a.sort - b.sort);
  return tops.map((t) => ({
    ...t, offen: false,
    beschluesse: ctx.data.workBeschluesse.rows.filter((b) => b.top_id === t.id).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((b) => ({ id: b.id, text: b.text })),
    aufgaben: ctx.data.workTopAufgaben.rows.filter((a) => a.top_id === t.id).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((a) => ({ id: a.id, text: a.text, wer: a.wer || ICH, frist: a.frist || '', todo_id: a.todo_id, erledigt_at: a.erledigt_at })),
  }));
}

export function ProtokollEditor({ ctx, init, onClose }) {
  const vorhanden = init.p;
  const n = init.neu || {};
  const [kopf, setKopf] = useState(() => vorhanden
    ? { id: vorhanden.id, titel: vorhanden.titel, datum: vorhanden.datum, art: vorhanden.art || 'sonst', termin_id: vorhanden.termin_id, termin_am: vorhanden.termin_am, teilnehmer: vorhanden.teilnehmer || '', abwesend: vorhanden.abwesend || '', protokollant: vorhanden.protokollant || '', text: vorhanden.text || '' }
    : { id: uuid(), titel: n.titel || '', datum: n.datum || ctx.day, art: n.art || 'sonst', termin_id: n.termin_id || null, termin_am: n.termin_am || null, teilnehmer: '', abwesend: '', protokollant: ICH, text: '' });
  const [tops, setTops] = useState(() => {
    if (vorhanden) return ausDb(ctx, vorhanden);
    return (n.themen || []).map((th) => neuerTop({ ...themaZuTop(th.text), notizen: th.notiz || '', thema_id: th.id, offen: false }));
  });
  const [dirty, setDirty] = useState(!vorhanden && (n.themen || []).length > 0);
  const [busy, setBusy] = useState(false);
  const [ki, setKi] = useState({ offen: false, text: '', laeuft: false, fehler: '' });
  const [exp, setExp] = useState(false);
  const fotoRef = useRef(null);
  const neu = !vorhanden;

  const k = (p) => { setKopf((x) => ({ ...x, ...p })); setDirty(true); };
  const setTop = (id, p) => { setTops((l) => l.map((t) => (t.id === id ? { ...t, ...(typeof p === 'function' ? p(t) : p) } : t))); setDirty(true); };
  const tagVorschlag = useMemo(() => alleTags(ctx).map((x) => x.name), [ctx.data.workTops.rows]);  

  // Bekannte Kürzel aus früheren Protokollen
  const bekannte = useMemo(() => {
    const m = new Map();
    for (const p of ctx.data.workProtokolle.rows) for (const x of [...kuerzelListe(p.teilnehmer), ...kuerzelListe(p.abwesend)]) m.set(x, (m.get(x) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  }, [ctx.data.workProtokolle.rows]);
  const da = kuerzelListe(kopf.teilnehmer), weg = kuerzelListe(kopf.abwesend);
  const leute = [...new Set([...da, ...weg, ...bekannte])].slice(0, 30);
  const [neuK, setNeuK] = useState('');
  const kuerzelTap = (x) => {
    // neutral → anwesend → abwesend → neutral
    if (da.includes(x)) k({ teilnehmer: da.filter((y) => y !== x).join(', '), abwesend: [...weg, x].join(', ') });
    else if (weg.includes(x)) k({ abwesend: weg.filter((y) => y !== x).join(', ') });
    else k({ teilnehmer: [...da, x].join(', ') });
  };

  // Wiedervorlage: vertagte TOPs und offene Aufgaben anderer aus früheren Sitzungen derselben Art
  const frueher = ctx.data.workProtokolle.rows.filter((p) => p.id !== kopf.id && (p.art || 'sonst') === kopf.art && kopf.art !== 'sonst' && p.datum <= kopf.datum);
  const frueherIds = new Set(frueher.map((p) => p.id));
  const schonUebernommen = new Set([...ctx.data.workTops.rows.map((t) => t.vertagt_von), ...tops.map((t) => t.vertagt_von)].filter(Boolean));
  const vertagte = ctx.data.workTops.rows.filter((t) => frueherIds.has(t.protokoll_id) && t.status === 'vertagt' && !schonUebernommen.has(t.id));
  const nachhalten = ctx.data.workTopAufgaben.rows.filter((a) => frueherIds.has(a.protokoll_id) && !a.erledigt_at && (a.wer || ICH) !== ICH);
  const uebernehmen = (t) => { setTops((l) => [...l, neuerTop({ titel: t.titel, notizen: t.notizen ? `(vertagt vom ${datumKurz(ctx.data.workProtokolle.rows.find((p) => p.id === t.protokoll_id)?.datum)})\n${t.notizen}` : '', schlagworte: t.schlagworte || [], vertagt_von: t.id, offen: false })]); setDirty(true); };

  const [sortieren, setSortieren] = useState(false);
  const verschieben = (i, d) => { setTops((l) => { const c = [...l]; const j = i + d; if (j < 0 || j >= c.length) return c; [c[i], c[j]] = [c[j], c[i]]; return c; }); setDirty(true); };

  const speichern = async () => {
    if (!kopf.titel.trim()) { ctx.fail('Bitte einen Titel eingeben.'); return false; }
    setBusy(true);
    try {
      const pRow = { id: kopf.id, owner: ctx.me.id, titel: kopf.titel.trim().slice(0, 160), datum: kopf.datum || ctx.day, art: kopf.art, termin_id: kopf.termin_id, termin_am: kopf.termin_am, teilnehmer: kopf.teilnehmer.trim() || null, abwesend: kopf.abwesend.trim() || null, protokollant: kopf.protokollant || null, text: kopf.text, updated_at: new Date().toISOString() };
      if (!await run(supabase.from('work_protokolle').upsert(pRow), ctx.fail)) return false;
      const topRows = tops.map((t, i) => ({ id: t.id, owner: ctx.me.id, protokoll_id: kopf.id, sort: i, titel: t.titel.trim().slice(0, 200), notizen: t.notizen.slice(0, 10000), schlagworte: t.schlagworte, status: t.status, vertagt_von: t.vertagt_von }));
      const ids = topRows.map((t) => t.id);
      const alt = ctx.data.workTops.rows.filter((t) => t.protokoll_id === kopf.id && !ids.includes(t.id)).map((t) => t.id);
      if (alt.length && !await run(supabase.from('work_tops').delete().in('id', alt), ctx.fail)) return false;
      if (topRows.length && !await run(supabase.from('work_tops').upsert(topRows), ctx.fail)) return false;
      // Beschlüsse
      const bRows = tops.flatMap((t) => t.beschluesse.filter((b) => b.text.trim()).map((b) => ({ id: b.id, owner: ctx.me.id, protokoll_id: kopf.id, top_id: t.id, text: b.text.trim().slice(0, 1000) })));
      const bIds = bRows.map((b) => b.id);
      const bAlt = ctx.data.workBeschluesse.rows.filter((b) => b.protokoll_id === kopf.id && !bIds.includes(b.id)).map((b) => b.id);
      if (bAlt.length) await run(supabase.from('work_beschluesse').delete().in('id', bAlt), ctx.fail);
      if (bRows.length && !await run(supabase.from('work_beschluesse').upsert(bRows), ctx.fail)) return false;
      // Aufgaben – eigene werden To-dos
      const aRows = [];
      const neueTodos = [];
      for (const t of tops) for (const a of t.aufgaben.filter((x) => x.text.trim())) {
        const wer = (a.wer || ICH).trim() || ICH;
        let todo = a.todo_id || null;
        if (wer === ICH && !todo) {
          todo = uuid();
          neueTodos.push({ id: todo, owner: ctx.me.id, title: a.text.trim().slice(0, 160), due: a.frist || null, protokoll_id: kopf.id, note: `Aus: ${kopf.titel.trim()} (${datumKurz(kopf.datum)}) · ${t.titel}`.slice(0, 1000) });
        }
        aRows.push({ id: a.id, owner: ctx.me.id, protokoll_id: kopf.id, top_id: t.id, text: a.text.trim().slice(0, 300), wer, frist: a.frist || null, todo_id: todo, erledigt_at: a.erledigt_at || null });
      }
      if (neueTodos.length && !await run(supabase.from('work_todos').insert(neueTodos), ctx.fail)) return false;
      const aIds = aRows.map((a) => a.id);
      const aAlt = ctx.data.workTopAufgaben.rows.filter((a) => a.protokoll_id === kopf.id && !aIds.includes(a.id)).map((a) => a.id);
      if (aAlt.length) await run(supabase.from('work_top_aufgaben').delete().in('id', aAlt), ctx.fail);
      if (aRows.length && !await run(supabase.from('work_top_aufgaben').upsert(aRows), ctx.fail)) return false;
      // Themen aus der Themenliste: besprochen (außer vertagt)
      const themen = tops.filter((t) => t.thema_id && t.status !== 'vertagt').map((t) => t.thema_id);
      if (themen.length) await run(supabase.from('work_themen').update({ besprochen_at: new Date().toISOString(), ...(kopf.termin_id ? { termin_id: kopf.termin_id, termin_am: kopf.termin_am } : {}) }).in('id', themen).is('besprochen_at', null), ctx.fail);
      ['workProtokolle', 'workTops', 'workBeschluesse', 'workTopAufgaben', 'workTodos', 'workThemen'].forEach((x) => ctx.data[x].reload());
      setDirty(false);
      ctx.say('Protokoll gespeichert');
      return true;
    } finally { setBusy(false); }
  };
  const schliessen = () => { if (dirty && !window.confirm('Änderungen verwerfen?')) return; onClose(); };
  const loeschen = async () => {
    if (!window.confirm(`Protokoll „${kopf.titel}“ mit allen TOPs löschen? Angelegte To-dos bleiben.`)) return;
    if (await run(supabase.from('work_protokolle').delete().eq('id', kopf.id), ctx.fail)) { ['workProtokolle', 'workTops', 'workBeschluesse', 'workTopAufgaben'].forEach((x) => ctx.data[x].reload()); onClose(); }
  };

  // KI
  const kiAnwenden = (res) => {
    const neueTops = (res.tops || []).map((x) => neuerTop({
      titel: x.titel, notizen: x.notizen, offen: false,
      schlagworte: x.schlagworte.map((s) => tagVorschlag.find((v) => v.toLowerCase() === s.toLowerCase()) || s),
      status: x.vertagt ? 'vertagt' : 'offen',
      beschluesse: x.beschluesse.map((b) => ({ id: uuid(), text: b })),
      aufgaben: x.aufgaben.map((a) => ({ id: uuid(), text: a.text, wer: a.wer && a.wer.toLowerCase() !== 'ich' ? a.wer : ICH, frist: a.frist || '' })),
    }));
    if (!neueTops.length) { setKi((s) => ({ ...s, laeuft: false, fehler: 'Die KI hat keine TOPs gefunden.' })); return; }
    setTops((l) => [...l.filter((t) => t.titel.trim() || t.notizen.trim() || t.beschluesse.length || t.aufgaben.length), ...neueTops]);
    setDirty(true);
    setKi({ offen: false, text: '', laeuft: false, fehler: '' });
    ctx.say(`${neueTops.length} TOPs übernommen – bitte prüfen`);
  };
  const kiRufen = async (body) => {
    setKi((s) => ({ ...s, laeuft: true, fehler: '' }));
    const { data, error } = await supabase.functions.invoke('protokoll-ki', { body: { ...body, datum: kopf.datum, titel: kopf.titel, tags: tagVorschlag, leute } });
    if (error || !data?.ok) {
      let msg = data?.error || 'Die KI hat nicht geantwortet.';
      try { msg = (await error?.context?.json())?.error || msg; } catch { /* Standardtext */ }
      setKi((s) => ({ ...s, laeuft: false, fehler: msg }));
      return;
    }
    kiAnwenden(data);
  };
  const kiFoto = async (f) => {
    if (!f) return;
    try { const payload = await fileToPayload(f); await kiRufen(payload); } catch (e) { setKi((s) => ({ ...s, laeuft: false, fehler: e.message })); }
  };

  const exportText = () => protokollText(kopf, tops, ctx.me.name);

  return (
    <Sheet title={neu ? 'Neues Protokoll' : kopf.titel || 'Protokoll'} onClose={schliessen}
      actions={<>
        <button className="btn" disabled={busy || !kopf.titel.trim()} onClick={async () => { if (await speichern()) onClose(); }}>{busy ? 'Speichere …' : 'Speichern'}</button>
        <button className="btn ghost" onClick={() => setExp(!exp)}><Icon name="upload" size={16} />Teilen / Export</button>
        {!neu && <button className="ein-del" onClick={loeschen}><Icon name="trash" size={16} />Löschen</button>}
      </>}>
      {exp && <ExportBox ctx={ctx} text={exportText()} kopf={kopf} tops={tops} />}

      <label className="field"><span>Besprechung</span>
        <input className="input" value={kopf.titel} onChange={(e) => k({ titel: e.target.value })} maxLength={160} placeholder="z. B. Jahrgangsteam 6" autoFocus={neu && !kopf.titel} />
      </label>
      <div className="two">
        <label className="field"><span>Datum</span><input className="input" type="date" value={kopf.datum} onChange={(e) => k({ datum: e.target.value })} /></label>
        <div className="field"><span>Art</span>
          <div className="chips">{Object.entries(ARTEN).map(([a, l]) => <button key={a} type="button" className={`chip${kopf.art === a ? ' on' : ''}`} onClick={() => k({ art: a })}>{l}</button>)}</div>
        </div>
      </div>
      {kopf.termin_id && <div className="small">🔗 Verknüpft mit dem Termin am {shortLabel(kopf.termin_am || kopf.datum)}</div>}

      <div className="field"><span>Teilnehmende <small className="small">(Tippen: anwesend → abwesend → –)</small></span>
        <div className="chips">
          {leute.map((x) => <button key={x} type="button" className={`chip kz${da.includes(x) ? ' on' : ''}${weg.includes(x) ? ' weg' : ''}`} onClick={() => kuerzelTap(x)}>{x}</button>)}
          <form className="kz-neu" onSubmit={(e) => { e.preventDefault(); const x = neuK.trim().slice(0, 12); if (x && !da.includes(x)) k({ teilnehmer: [...da, x].join(', ') }); setNeuK(''); }}>
            <input className="input" value={neuK} onChange={(e) => setNeuK(e.target.value)} placeholder="+ Kürzel" aria-label="Kürzel hinzufügen" autoCapitalize="characters" />
          </form>
        </div>
        {(da.length > 0 || weg.length > 0) && <div className="small" style={{ marginTop: 4 }}>{da.length} anwesend{weg.length ? ` · abwesend: ${weg.join(', ')}` : ''}</div>}
      </div>
      <div className="field"><span>Protokoll führt</span>
        <div className="chips">{[ICH, ...da].map((x) => <button key={x} type="button" className={`chip${kopf.protokollant === x ? ' on' : ''}`} onClick={() => k({ protokollant: x })}>{x}</button>)}</div>
      </div>

      {(vertagte.length > 0 || nachhalten.length > 0) && (
        <div className="wv-box">
          <div className="h-label">Wiedervorlage · frühere {ARTEN[kopf.art]}</div>
          {vertagte.map((t) => (
            <div key={t.id} className="row" style={{ minHeight: 42 }}>
              <span className="row-main"><span className="row-title">↻ {t.titel || 'Ohne Titel'}</span><span className="small">vertagt am {datumKurz(ctx.data.workProtokolle.rows.find((p) => p.id === t.protokoll_id)?.datum)}</span></span>
              <button type="button" className="btn ghost small" onClick={() => uebernehmen(t)}>Als TOP</button>
            </div>
          ))}
          {vertagte.length > 1 && <button type="button" className="btn ghost small" onClick={() => vertagte.forEach(uebernehmen)}>Alle vertagten übernehmen</button>}
          {nachhalten.length > 0 && <div className="small" style={{ marginTop: 6, fontWeight: 700 }}>Offene Aufgaben anderer – nachfragen:</div>}
          {nachhalten.map((a) => <AufgabeZeile key={a.id} ctx={ctx} a={a} mitQuelle={false} />)}
        </div>
      )}

      <div className="top-leiste">
        <span className="field-label">Tagesordnung ({tops.length} TOPs)</span>
        {tops.length > 1 && <button type="button" className={`btn small${sortieren ? '' : ' ghost'}`} aria-pressed={sortieren} onClick={() => setSortieren(!sortieren)}><Icon name={sortieren ? 'check' : 'repeat'} size={16} />{sortieren ? 'Fertig' : 'Sortieren'}</button>}
      </div>
      {sortieren && tops.length > 1 ? <TopSortierer tops={tops} setTops={(f) => { setTops(f); setDirty(true); }} /> : tops.map((t, i) => (
        <TopKarte key={t.id} nr={i + 1} t={t} leute={[ICH, ...da]} tagVorschlag={tagVorschlag}
          set={(p) => setTop(t.id, p)} weg={() => { setTops((l) => l.filter((x) => x.id !== t.id)); setDirty(true); }}
          hoch={i > 0 ? () => verschieben(i, -1) : null} runter={i < tops.length - 1 ? () => verschieben(i, 1) : null} />
      ))}
      <div className="chips" style={{ margin: '4px 0 10px' }}>
        <button type="button" className="btn small" onClick={() => { setTops((l) => [...l.map((x) => ({ ...x, offen: false })), neuerTop()]); setDirty(true); }}><Icon name="plus" size={16} />TOP</button>
        <button type="button" className="btn ghost small" onClick={() => setKi((s) => ({ ...s, offen: !s.offen }))}>✨ KI-Hilfe</button>
      </div>

      {ki.offen && (
        <div className="ki-box">
          <div className="small">Stichpunkte eintippen oder diktieren (Mikrofon auf der Tastatur) – oder ein Foto vom Flipchart, der Tafel oder deiner Mitschrift. Die KI macht daraus TOPs mit Schlagworten, Beschlüssen und Aufgaben. Du prüfst danach alles.</div>
          <textarea className="input" rows={6} value={ki.text} onChange={(e) => setKi((s) => ({ ...s, text: e.target.value }))} placeholder={'Lernzeit: Raumplan neu, ab Januar B2.5 für 6a/6b, MEY klärt mit Hausmeister bis Freitag\nTheo+: nächstes Projekt verschoben auf nächste Sitzung\n…'} />
          <div className="chips">
            <button type="button" className="btn small" disabled={ki.laeuft || !ki.text.trim()} onClick={() => kiRufen({ text: ki.text })}>{ki.laeuft ? 'KI arbeitet …' : 'Strukturieren'}</button>
            <button type="button" className="btn ghost small" disabled={ki.laeuft} onClick={() => fotoRef.current?.click()}><Icon name="form" size={16} />Foto / PDF</button>
            <input ref={fotoRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { kiFoto(e.target.files[0]); e.target.value = ''; }} />
          </div>
          {ki.laeuft && <div className="small">Das dauert 10–40 Sekunden …</div>}
          {ki.fehler && <div className="err">{ki.fehler}</div>}
        </div>
      )}

      {(kopf.text || !tops.length) && (
        <label className="field"><span>{tops.length ? 'Freie Notizen (alt)' : 'Freie Notizen'}</span>
          <textarea className="input prot-text" rows={kopf.text ? 8 : 3} value={kopf.text} onChange={(e) => k({ text: e.target.value })} maxLength={20000} placeholder="Allgemeine Notizen …" />
        </label>
      )}
    </Sheet>
  );
}

// Reihenfolge der TOPs: am Griff ziehen oder mit den Pfeilen schieben
function TopSortierer({ tops, setTops }) {
  const liste = useRef(null);
  const [zieht, setZieht] = useState(null);
  const schiebe = (von, nach) => setTops((l) => {
    if (nach < 0 || nach >= l.length || von === nach) return l;
    const c = [...l]; const [x] = c.splice(von, 1); c.splice(nach, 0, x); return c;
  });
  const start = (e, id) => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* egal */ } setZieht(id); };
  const bewegen = (e) => {
    if (!zieht || !liste.current) return;
    const zeilen = [...liste.current.querySelectorAll('[data-top]')];
    const von = zeilen.findIndex((z) => z.dataset.top === zieht);
    let i = zeilen.findIndex((z) => { const b = z.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; });
    if (i < 0) i = zeilen.length;
    const nach = i > von ? i - 1 : i;
    if (nach !== von) schiebe(von, nach);
  };
  const ende = () => setZieht(null);
  return (
    <div className="top-sort" ref={liste}>
      {tops.map((t, i) => (
        <div key={t.id} data-top={t.id} className={`top-sort-zeile${zieht === t.id ? ' zieht' : ''}`}>
          <button type="button" className="top-griff" aria-label={`${t.titel || 'TOP'} ziehen`} onPointerDown={(e) => start(e, t.id)} onPointerMove={bewegen} onPointerUp={ende} onPointerCancel={ende}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><g fill="currentColor"><circle cx="6" cy="4" r="1.6" /><circle cx="12" cy="4" r="1.6" /><circle cx="6" cy="9" r="1.6" /><circle cx="12" cy="9" r="1.6" /><circle cx="6" cy="14" r="1.6" /><circle cx="12" cy="14" r="1.6" /></g></svg>
          </button>
          <span className="top-nr klein">{i + 1}</span>
          <span className="top-sort-titel">{t.titel || 'Ohne Titel'}</span>
          <button type="button" className="icon-btn" disabled={i === 0} aria-label="Nach oben" onClick={() => schiebe(i, i - 1)}><span style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}><Icon name="down" size={16} /></span></button>
          <button type="button" className="icon-btn" disabled={i === tops.length - 1} aria-label="Nach unten" onClick={() => schiebe(i, i + 1)}><Icon name="down" size={16} /></button>
        </div>
      ))}
      <div className="small">Am Griff links ziehen oder mit den Pfeilen schieben. Die Nummern passen sich an.</div>
    </div>
  );
}

function TopKarte({ nr, t, set, weg, hoch, runter, leute, tagVorschlag }) {
  const offen = t.offen;
  return (
    <div className={`top-karte${t.status === 'vertagt' ? ' vertagt' : ''}${t.status === 'erledigt' ? ' erledigt' : ''}`}>
      <div className="top-kopf">
        <button type="button" className="top-nr" onClick={() => set({ offen: !offen })} aria-expanded={offen} aria-label={offen ? 'Einklappen' : 'Aufklappen'}>{nr}</button>
        <input className="top-titel" value={t.titel} onChange={(e) => set({ titel: e.target.value })} placeholder="Titel des TOPs" maxLength={200} onFocus={() => !offen && set({ offen: true })} />
        {t.status !== 'offen' && <span className={`top-status ${t.status}`}><Icon name={t.status === 'erledigt' ? 'check' : 'repeat'} size={15} stroke={2.6} />{t.status}</span>}
        <button type="button" className="icon-btn" aria-label={offen ? 'Einklappen' : 'Aufklappen'} onClick={() => set({ offen: !offen })}><span style={{ display: 'inline-flex', transform: offen ? 'rotate(180deg)' : undefined }}><Icon name="down" size={16} /></span></button>
      </div>
      {!offen && (
        <div className="top-zusammen" onClick={() => set({ offen: true })}>
          {t.schlagworte.map((s) => <Tag key={s} t={s} klein />)}
          {t.beschluesse.length > 0 && <span className="small">✔ {t.beschluesse.length}</span>}
          {t.aufgaben.length > 0 && <span className="small">☐ {t.aufgaben.length}</span>}
        </div>
      )}
      {offen && (
        <div className="top-body">
          <TagEingabe tags={t.schlagworte} setTags={(s) => set({ schlagworte: s })} vorschlag={tagVorschlag} />
          <textarea className="input" rows={3} value={t.notizen} onChange={(e) => set({ notizen: e.target.value })} placeholder="Notizen zur Diskussion …" maxLength={10000} />
          <div className="top-sub">Beschlüsse</div>
          {t.beschluesse.map((b) => (
            <div key={b.id} className="top-zeile">
              <span className="beschluss-icon">✔</span>
              <input className="input" value={b.text} onChange={(e) => set((x) => ({ beschluesse: x.beschluesse.map((y) => (y.id === b.id ? { ...y, text: e.target.value } : y)) }))} placeholder="Was wurde beschlossen?" maxLength={1000} />
              <button type="button" className="icon-btn" aria-label="Beschluss entfernen" onClick={() => set((x) => ({ beschluesse: x.beschluesse.filter((y) => y.id !== b.id) }))}><Icon name="x" size={14} /></button>
            </div>
          ))}
          <button type="button" className="btn ghost small" onClick={() => set((x) => ({ beschluesse: [...x.beschluesse, { id: uuid(), text: '' }] }))}>+ Beschluss</button>
          <div className="top-sub">Aufgaben</div>
          {t.aufgaben.map((a) => (
            <div key={a.id} className="top-aufgabe">
              <input className="input" value={a.text} onChange={(e) => set((x) => ({ aufgaben: x.aufgaben.map((y) => (y.id === a.id ? { ...y, text: e.target.value } : y)) }))} placeholder="Was ist zu tun?" maxLength={300} />
              <div className="top-aufgabe-meta">
                <select className="input" value={a.wer} onChange={(e) => set((x) => ({ aufgaben: x.aufgaben.map((y) => (y.id === a.id ? { ...y, wer: e.target.value } : y)) }))} aria-label="Wer?" disabled={!!a.todo_id}>
                  {[...new Set([...leute, a.wer])].map((w) => <option key={w} value={w}>{w === ICH ? 'ich' : w}</option>)}
                </select>
                <input className="input" type="date" value={a.frist} onChange={(e) => set((x) => ({ aufgaben: x.aufgaben.map((y) => (y.id === a.id ? { ...y, frist: e.target.value } : y)) }))} aria-label="Bis wann?" />
                <button type="button" className="icon-btn" aria-label="Aufgabe entfernen" onClick={() => set((x) => ({ aufgaben: x.aufgaben.filter((y) => y.id !== a.id) }))}><Icon name="x" size={14} /></button>
              </div>
              {a.todo_id && <div className="small">→ steht in deinen To-dos</div>}
            </div>
          ))}
          <button type="button" className="btn ghost small" onClick={() => set((x) => ({ aufgaben: [...x.aufgaben, { id: uuid(), text: '', wer: ICH, frist: '' }] }))}>+ Aufgabe</button>
          <div className="top-fuss">
            <div className="top-status-wahl" role="group" aria-label="Status des TOPs">
              {[['offen', 'Offen', null], ['erledigt', 'Erledigt', 'check'], ['vertagt', 'Vertagt', 'repeat']].map(([st, l, ic]) => (
                <button key={st} type="button" className={`${st}${t.status === st ? ' on' : ''}`} aria-pressed={t.status === st} onClick={() => set({ status: st })}>{ic && <Icon name={ic} size={15} stroke={2.6} />}{l}</button>
              ))}
            </div>
            <div className="chips">
              {hoch && <button type="button" className="icon-btn" aria-label="Nach oben" onClick={hoch}><span style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}><Icon name="down" size={16} /></span></button>}
              {runter && <button type="button" className="icon-btn" aria-label="Nach unten" onClick={runter}><Icon name="down" size={16} /></button>}
              <button type="button" className="icon-btn" aria-label="TOP löschen" onClick={() => { if (!t.titel && !t.notizen && !t.beschluesse.length && !t.aufgaben.length) weg(); else if (window.confirm('TOP löschen?')) weg(); }}><Icon name="trash" size={16} /></button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Export ---------- */

export function protokollText(kopf, tops, ichName = 'ich') {
  const wer = (w) => (w === ICH ? ichName : w);
  const z = [];
  z.push(`Protokoll: ${kopf.titel}`);
  z.push(`${longLabel(kopf.datum)}${kopf.art && kopf.art !== 'sonst' ? ` · ${ARTEN[kopf.art]}` : ''}`);
  const da = kuerzelListe(kopf.teilnehmer), weg = kuerzelListe(kopf.abwesend);
  if (da.length) z.push(`Anwesend: ${da.join(', ')}`);
  if (weg.length) z.push(`Abwesend: ${weg.join(', ')}`);
  if (kopf.protokollant) z.push(`Protokoll: ${wer(kopf.protokollant)}`);
  tops.forEach((t, i) => {
    z.push('');
    z.push(`TOP ${i + 1}: ${t.titel || 'Ohne Titel'}${t.status === 'vertagt' ? ' (vertagt)' : ''}${t.schlagworte.length ? `  ${t.schlagworte.map((s) => `#${s}`).join(' ')}` : ''}`);
    if (t.notizen.trim()) z.push(t.notizen.trim());
    for (const b of t.beschluesse.filter((x) => x.text.trim())) z.push(`Beschluss: ${b.text.trim()}`);
    for (const a of t.aufgaben.filter((x) => x.text.trim())) z.push(`Aufgabe: ${a.text.trim()} (${wer(a.wer)}${a.frist ? `, bis ${datumKurz(a.frist)}` : ''})`);
  });
  if (kopf.text?.trim()) { z.push(''); z.push('Notizen:'); z.push(kopf.text.trim()); }
  return z.join('\n');
}

function ExportBox({ ctx, text, kopf, tops }) {
  const [kopiert, setKopiert] = useState(false);
  const [pdf, setPdf] = useState(null); // { file, url } – vorab erzeugt, damit „Teilen“ direkt beim Tippen klappt (iOS)
  const [fehler, setFehler] = useState('');
  const box = useRef(null);
  // Die Box steht oben im Blatt, der Knopf unten: beim Öffnen hinscrollen, sonst sieht man nichts
  useEffect(() => { box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, []);
  useEffect(() => {
    let weg = false; let url = null;
    setFehler('');
    const t = setTimeout(() => import('../lib/protokollPdf.js')
      .then(({ protokollPdf, pdfName }) => protokollPdf({ kopf, tops, ichName: ctx.me.name, artName: kopf.art && kopf.art !== 'sonst' ? ARTEN[kopf.art] : '' })
        .then((blob) => { if (weg) return; url = URL.createObjectURL(blob); setPdf({ file: new File([blob], pdfName(kopf), { type: 'application/pdf' }), url }); }))
      .catch(() => { if (!weg) setFehler('PDF konnte nicht erstellt werden.'); }), 350);
    return () => { weg = true; clearTimeout(t); if (url) URL.revokeObjectURL(url); };
  }, [kopf, tops, ctx.me.name]);
  const kannDateiTeilen = pdf && navigator.canShare?.({ files: [pdf.file] });
  const pdfTeilen = async () => {
    try { await navigator.share({ files: [pdf.file], title: pdf.file.name }); } catch (e) { if (e?.name !== 'AbortError') laden(); }
  };
  const laden = () => {
    const a = document.createElement('a');
    a.href = pdf.url; a.download = pdf.file.name; document.body.appendChild(a); a.click(); a.remove();
  };
  const ansehen = () => { window.open(pdf.url, '_blank') || laden(); };
  const textTeilen = async () => { try { await navigator.share({ title: `Protokoll ${kopf.titel}`, text }); } catch { /* abgebrochen */ } };
  const kopieren = async () => { try { await navigator.clipboard.writeText(text); setKopiert(true); } catch { ctx.fail('Kopieren ging nicht.'); } };
  const mail = () => { window.location.href = `mailto:?subject=${encodeURIComponent(`Protokoll ${kopf.titel} ${datumKurz(kopf.datum)}`)}&body=${encodeURIComponent(text)}`; };
  return (
    <div className="export-box" ref={box}>
      <div className="pdf-karte">
        <Icon name="form" size={28} />
        <div className="pdf-info"><b>{pdf ? pdf.file.name : 'PDF wird erstellt …'}</b><span className="small">{fehler || (pdf ? `${Math.max(1, Math.round(pdf.file.size / 1024))} KB · A4` : '')}</span></div>
      </div>
      <div className="chips">
        {kannDateiTeilen
          ? <button type="button" className="btn small" disabled={!pdf} onClick={pdfTeilen}>PDF teilen / sichern …</button>
          : <button type="button" className="btn small" disabled={!pdf} onClick={laden}>PDF herunterladen</button>}
        <button type="button" className="btn ghost small" disabled={!pdf} onClick={ansehen}>PDF ansehen</button>
      </div>
      <div className="chips">
        {navigator.share && <button type="button" className="btn ghost small" onClick={textTeilen}>Text teilen …</button>}
        <button type="button" className="btn ghost small" onClick={kopieren}>{kopiert ? 'Kopiert ✓' : 'Text kopieren'}</button>
        <button type="button" className="btn ghost small" onClick={mail}>Als Mail (Text)</button>
      </div>
      <div className="small">Über „PDF teilen“ kannst du das Protokoll in Dateien sichern, per Mail anhängen oder per AirDrop schicken. Es zeigt den zuletzt eingetippten Stand – gespeichert wird dabei nichts, dafür „Speichern“.</div>
    </div>
  );
}
