import { useMemo, useState } from 'react';
import { supabase, run } from '../data.js';
import { Icon, Check, Sheet, Swipe } from '../ui.jsx';
import { shortLabel, diffDays } from '../lib/dates.js';

// Urlaubs-Packlisten: pro Reise eine Liste, jede Sache gehört einer Person (oder allen),
// liegt in einer Kategorie und hat einen Status: einpacken → (besorgen) → eingepackt.
export const KATS = [
  ['waesche', 'Wäsche', 'shirt'],
  ['hygiene', 'Hygiene', 'drop'],
  ['unterhaltung', 'Unterhaltung', 'dice'],
  ['fahrt', 'Für die Fahrt', 'car'],
  ['sonstiges', 'Sonstiges', 'bag'],
];
const STATUS = [['einpacken', 'Einpacken'], ['besorgen', 'Besorgen'], ['eingepackt', 'Eingepackt']];

// Kategorie aus dem Wort erraten – lässt sich im Formular ändern
const RATEN = [
  ['waesche', /hose|shirt|socke|pulli|pullover|jacke|schlafanzug|pyjama|kleid|rock|mütze|schal|handschuh|schuh|sandale|badesachen|badeanzug|bikini|unterw|wäsche|bh\b|strumpf|regen|weste|cap|hut/i],
  ['hygiene', /zahn|shampoo|dusch|seife|creme|sonnen|deo|bürste|kamm|haar|rasier|medikament|apotheke|pflaster|tampon|binde|windel|feucht|nagel|kontaktlinse|brille|handtuch|waschlappen|lippen|mücken|zecken/i],
  ['unterhaltung', /buch|bücher|spiel|karten|tablet|ipad|tonie|hörbuch|kopfhörer|lego|mal|stift|ball|kuschel|switch|puzzle|comic|rätsel|uno|kamera/i],
  ['fahrt', /snack|wasser|trink|flasche|brot|obst|kissen|decke|tüte|spuck|reisetablet|vignette|maut|navi|ladekabel|auto|proviant|kaugummi|bonbon/i],
];
export const rateKat = (t) => (RATEN.find(([, re]) => re.test(t)) || ['sonstiges'])[0];

// Vorschlagsliste für die erste Reise
function vorschlag(members) {
  const out = [];
  const add = (text, wer, kategorie) => out.push({ text, wer, kategorie });
  for (const m of members) {
    ['Unterhosen', 'Socken', 'T-Shirts', 'Hosen', 'Pullover', 'Schlafanzug', 'Jacke', 'Schuhe', 'Badesachen'].forEach((t) => add(t, m.id, 'waesche'));
    add('Zahnbürste', m.id, 'hygiene');
    if (m.kid) { add('Kuscheltier', m.id, 'unterhaltung'); add('Buch', m.id, 'unterhaltung'); add('Kopfhörer', m.id, 'fahrt'); } else add('Buch', m.id, 'unterhaltung');
  }
  ['Zahnpasta', 'Duschgel', 'Shampoo', 'Sonnencreme', 'Haarbürste', 'Reiseapotheke', 'Pflaster', 'Handtücher'].forEach((t) => add(t, 'alle', 'hygiene'));
  ['Kartenspiel', 'Hörbücher herunterladen'].forEach((t) => add(t, 'alle', 'unterhaltung'));
  ['Snacks', 'Trinkflaschen', 'Ladekabel', 'Spucktüten', 'Kissen'].forEach((t) => add(t, 'alle', 'fahrt'));
  ['Ausweise', 'Krankenkassenkarten', 'Geld / Karte', 'Ladegeräte'].forEach((t) => add(t, 'alle', 'sonstiges'));
  return out;
}

const fortschritt = (items) => {
  const n = items.length; const ein = items.filter((i) => i.status === 'eingepackt').length; const bes = items.filter((i) => i.status === 'besorgen').length;
  return { n, ein, bes, pct: n ? Math.round((ein / n) * 100) : 0 };
};
const zeitraum = (r) => (r.start_date ? `${shortLabel(r.start_date)}${r.end_date && r.end_date !== r.start_date ? ` – ${shortLabel(r.end_date)}` : ''}` : '');

export default function Urlaub({ ctx }) {
  const [offen, setOffen] = useState(() => { try { return sessionStorage.getItem('urlaub-offen'); } catch { return null; } });
  const [neu, setNeu] = useState(false);
  const [archivAuf, setArchivAuf] = useState(false);
  const oeffne = (id) => { setOffen(id); try { if (id) sessionStorage.setItem('urlaub-offen', id); else sessionStorage.removeItem('urlaub-offen'); } catch { /* egal */ } };
  const reisen = [...ctx.data.reisen.rows].sort((a, b) => String(a.start_date || '9999').localeCompare(String(b.start_date || '9999')) || a.created_at.localeCompare(b.created_at));
  const items = ctx.data.urlaubPack.rows;
  const reise = reisen.find((r) => r.id === offen);
  if (reise) return <Reise ctx={ctx} reise={reise} items={items.filter((i) => i.reise_id === reise.id)} onBack={() => oeffne(null)} />;
  const aktiv = reisen.filter((r) => !r.archiviert);
  const archiv = reisen.filter((r) => r.archiviert);
  const Karte = (r) => {
    const f = fortschritt(items.filter((i) => i.reise_id === r.id));
    const bis = r.start_date ? diffDays(ctx.day, r.start_date) : null;
    return (
      <button key={r.id} className="card ur-karte" onClick={() => oeffne(r.id)}>
        <span className="ur-karte-kopf">
          <Icon name="suitcase" size={22} />
          <span className="row-main">
            <span className="row-title" style={{ fontWeight: 800 }}>{r.name}</span>
            <span className="small">{[zeitraum(r), bis !== null && bis > 0 && !r.archiviert ? `in ${bis} Tag${bis === 1 ? '' : 'en'}` : null].filter(Boolean).join(' · ') || 'ohne Datum'}</span>
          </span>
          <Icon name="chev" size={18} />
        </span>
        <span className="ur-balken" aria-hidden="true"><span style={{ width: `${f.pct}%` }} /></span>
        <span className="small">{f.n ? `${f.ein} von ${f.n} eingepackt${f.bes ? ` · ${f.bes} besorgen` : ''}` : 'noch leer'}</span>
      </button>
    );
  };
  return (
    <>
      {aktiv.length === 0 && (
        <section className="card"><div className="card-title">Urlaubs-Packlisten</div>
          <div className="sub">Eine Liste pro Reise. Jede Sache gehört einer Person oder allen, steht in Wäsche, Hygiene, Unterhaltung oder Für die Fahrt und ist einpacken, besorgen oder eingepackt.</div>
        </section>
      )}
      {aktiv.map(Karte)}
      <button className="btn" onClick={() => setNeu(true)}><Icon name="plus" size={18} />Neue Reise</button>
      {archiv.length > 0 && (
        <>
          <button className="btn ghost small" style={{ alignSelf: 'flex-start', width: 'auto' }} onClick={() => setArchivAuf(!archivAuf)} aria-expanded={archivAuf}>Frühere Reisen ({archiv.length})</button>
          {archivAuf && archiv.map(Karte)}
        </>
      )}
      {neu && <ReiseSheet ctx={ctx} reisen={reisen} onClose={(id) => { setNeu(false); if (id) oeffne(id); }} />}
    </>
  );
}

function Reise({ ctx, reise, items, onBack }) {
  const [wer, setWer] = useState('alle-filter');
  const [status, setStatus] = useState('alle');
  const [text, setText] = useState('');
  const [kat, setKat] = useState(null); // null = raten
  const [eintragWer, setEintragWer] = useState(null);
  const [anzahl, setAnzahl] = useState('');
  const [bearbeiten, setBearbeiten] = useState(null);
  const [menu, setMenu] = useState(false);
  const P = ctx.data.urlaubPack;
  const leute = ctx.members;
  const f = fortschritt(items);
  const personFilter = (i) => wer === 'alle-filter' || i.wer === wer;
  // Innerhalb einer Kategorie nach Person (Reihenfolge der Familie, Gemeinsames zuletzt), dann wie eingetragen
  const rang = (w) => { const k = leute.findIndex((m) => m.id === w); return k < 0 ? 99 : k; };
  const sicht = items.filter(personFilter).filter((i) => status === 'alle' || i.status === status)
    .sort((a, b) => rang(a.wer) - rang(b.wer) || a.sort - b.sort || a.created_at.localeCompare(b.created_at));
  const zaehl = (st) => items.filter(personFilter).filter((i) => st === 'alle' || i.status === st).length;
  const zielWer = eintragWer ?? (wer === 'alle-filter' ? 'alle' : wer);
  const zielKat = kat ?? rateKat(text);

  const setzen = async (i, patch) => {
    P.local((rows) => rows.map((x) => (x.id === i.id ? { ...x, ...patch } : x)));
    if (!await run(supabase.from('urlaub_pack').update(patch).eq('id', i.id), ctx.fail)) P.reload();
  };
  const einpacken = (i) => setzen(i, i.status === 'eingepackt' ? { status: 'einpacken', gepackt: 0 } : { status: 'eingepackt', gepackt: i.menge || 0 });
  // Bei Anzahl > 1: Stück für Stück zählen; alle gepackt → eingepackt
  const zaehlen = (i, d) => {
    const g = Math.max(0, Math.min(i.menge, (i.gepackt || 0) + d));
    setzen(i, { gepackt: g, status: g >= i.menge ? 'eingepackt' : i.status === 'eingepackt' ? 'einpacken' : i.status });
  };
  const besorgen = (i) => setzen(i, { status: i.status === 'besorgen' ? 'einpacken' : 'besorgen' });
  const weg = async (i) => {
    P.local((rows) => rows.filter((x) => x.id !== i.id));
    if (await run(supabase.from('urlaub_pack').delete().eq('id', i.id), ctx.fail)) ctx.say(`${i.text} gelöscht`, () => run(supabase.from('urlaub_pack').insert(i), ctx.fail).then(() => P.reload()));
    else P.reload();
  };
  const hinzu = async (e) => {
    e.preventDefault();
    const neue = text.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
    if (!neue.length) return;
    const anz = anzahl ? Math.min(99, Math.max(1, Number(anzahl))) : null;
    setText(''); setKat(null); setAnzahl('');
    const max = items.reduce((m, i) => Math.max(m, i.sort), 0);
    const zeilen = neue.map((t, n) => {
      const m = t.match(/^(\d{1,2})\s*[x×]?\s+(.+)$/i);
      const txt = (m ? m[2] : t).slice(0, 120);
      const menge = anz ?? (m ? Math.min(99, Number(m[1])) : null);
      return { reise_id: reise.id, text: txt, menge: menge && menge > 1 ? menge : null, wer: zielWer, kategorie: kat ?? rateKat(txt), status: 'einpacken', sort: max + n + 1 };
    });
    if (await run(supabase.from('urlaub_pack').insert(zeilen), ctx.fail)) P.reload();
  };
  const zuruecksetzen = async () => {
    if (!window.confirm('Alle Häkchen dieser Reise zurücksetzen? „Besorgen“ bleibt.')) return;
    P.local((rows) => rows.map((x) => (x.reise_id === reise.id ? { ...x, gepackt: 0, status: x.status === 'eingepackt' ? 'einpacken' : x.status } : x)));
    await run(supabase.from('urlaub_pack').update({ gepackt: 0 }).eq('reise_id', reise.id), ctx.fail);
    if (await run(supabase.from('urlaub_pack').update({ status: 'einpacken' }).eq('reise_id', reise.id).eq('status', 'eingepackt'), ctx.fail)) ctx.say('Alles wieder auf „einpacken“');
    else P.reload();
  };
  const aufBesorgen = async () => {
    const liste = items.filter((i) => i.status === 'besorgen');
    if (!liste.length) return;
    const zeilen = liste.map((i) => ({ typ: 'sonstiges', art: `${i.menge ? `${i.menge}× ` : ''}${i.text}`.slice(0, 120), for_who: i.wer === 'alle' ? null : i.wer, note: `Urlaub: ${reise.name}`.slice(0, 200), due: reise.start_date && reise.start_date > ctx.day ? reise.start_date : null, by_who: ctx.me.id }));
    if (await run(supabase.from('buy_items').insert(zeilen), ctx.fail)) { ctx.data.buy.reload(); ctx.say(`${zeilen.length} Sache${zeilen.length === 1 ? '' : 'n'} auf der Besorgen-Liste`); }
  };
  const archivieren = async () => {
    if (await run(supabase.from('urlaub_reisen').update({ archiviert: !reise.archiviert }).eq('id', reise.id), ctx.fail)) { ctx.data.reisen.reload(); if (!reise.archiviert) onBack(); }
  };
  const reiseWeg = async () => {
    if (!window.confirm(`„${reise.name}“ mit allen ${items.length} Sachen löschen?`)) return;
    if (await run(supabase.from('urlaub_reisen').delete().eq('id', reise.id), ctx.fail)) { ctx.data.reisen.reload(); P.reload(); onBack(); }
  };

  const Person = ({ id, klein }) => {
    if (id === 'alle') return <span className={`ur-person alle${klein ? ' klein' : ''}`} title="Alle">A</span>;
    const m = ctx.member(id);
    return m ? <span className={`ur-person${klein ? ' klein' : ''}`} style={{ background: m.bg, color: m.color }} title={m.name}>{m.name[0]}</span> : null;
  };

  return (
    <>
      <div className="ur-kopf">
        <button className="icon-btn" aria-label="Zurück zu den Reisen" onClick={onBack}><Icon name="left" size={20} /></button>
        <div className="row-main">
          <b className="ur-titel">{reise.name}</b>
          <span className="small">{zeitraum(reise) || 'ohne Datum'}</span>
        </div>
        <button className="icon-btn" aria-label="Weitere Aktionen" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="dots" size={20} /></button>
      </div>
      {menu && (
        <div className="card tight ur-menu">
          {f.bes > 0 && <button className="row" onClick={() => { setMenu(false); aufBesorgen(); }}><Icon name="cart" size={18} />„Besorgen“ auf die Besorgen-Liste ({f.bes})</button>}
          <button className="row" onClick={() => { setMenu(false); zuruecksetzen(); }}><Icon name="repeat" size={18} />Häkchen zurücksetzen</button>
          <button className="row" onClick={() => { setMenu(false); setBearbeiten({ reise: true }); }}><Icon name="pencil" size={18} />Name und Datum ändern</button>
          <button className="row" onClick={() => { setMenu(false); archivieren(); }}><Icon name="check" size={18} />{reise.archiviert ? 'Wieder aktiv' : 'Reise abschließen (archivieren)'}</button>
          <button className="row" style={{ color: 'var(--red)' }} onClick={() => { setMenu(false); reiseWeg(); }}><Icon name="trash" size={18} />Reise löschen</button>
        </div>
      )}

      <div className="ur-stand">
        <span className="ur-balken gross" aria-hidden="true"><span style={{ width: `${f.pct}%` }} /></span>
        <span className="small"><b>{f.ein} von {f.n}</b> eingepackt{f.bes ? ` · ${f.bes} besorgen` : ''}</span>
      </div>

      <div className="chip-leiste" role="group" aria-label="Für wen">
        {[['alle-filter', 'Alle'], ...leute.map((m) => [m.id, m.name]), ['alle', 'Gemeinsam']].map(([id, l]) => {
          const n = id === 'alle-filter' ? items.length : items.filter((i) => i.wer === id).length;
          const off = id !== 'alle-filter' && id !== 'alle' && items.filter((i) => i.wer === id && i.status !== 'eingepackt').length;
          return (
            <button key={id} type="button" className={`cl-chip${wer === id ? ' on' : ''}`} aria-pressed={wer === id} onClick={() => setWer(id)}>
              {id !== 'alle-filter' && <Person id={id} klein />}{l}{n > 0 && id !== 'alle-filter' && <span className="cl-n" style={off === 0 ? { background: '#15803D' } : undefined}>{off === 0 ? '✓' : off ?? n}</span>}
            </button>
          );
        })}
      </div>

      <div className="ur-status mit-zahl" role="group" aria-label="Status">
        {[['alle', 'Alle'], ...STATUS].map(([id, l]) => (
          <button key={id} type="button" className={`${id}${status === id ? ' on' : ''}`} aria-pressed={status === id} onClick={() => setStatus(id)}><span>{l}</span><span className="ur-n">{zaehl(id)}</span></button>
        ))}
      </div>

      <form className="card tight ur-neu" onSubmit={hinzu}>
        <div className="ur-neu-zeile">
          <input className="input ur-anz" inputMode="numeric" value={anzahl} onChange={(e) => setAnzahl(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="Anz." aria-label="Anzahl" />
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="z. B. T-Shirts, Sonnencreme" aria-label="Neue Sache" maxLength={300} enterKeyHint="done" />
          <button className="btn" disabled={!text.trim()} aria-label="Hinzufügen"><Icon name="plus" size={20} /></button>
        </div>
        {text.trim() && (
          <>
            <div className="chips scroll" role="group" aria-label="Für wen">
              {[...leute.map((m) => m.id), 'alle'].map((id) => (
                <button key={id} type="button" className={`chip plain ur-wahl${zielWer === id ? ' on' : ''}`} aria-pressed={zielWer === id} onClick={() => setEintragWer(id)}>
                  <Person id={id} klein />{id === 'alle' ? 'Gemeinsam' : ctx.member(id)?.name}
                </button>
              ))}
            </div>
            <div className="chips scroll" role="group" aria-label="Kategorie">
              {KATS.map(([k, n, ic]) => (
                <button key={k} type="button" className={`chip plain ur-wahl${zielKat === k ? ' on' : ''}`} aria-pressed={zielKat === k} onClick={() => setKat(k)}><Icon name={ic} size={16} />{n}</button>
              ))}
            </div>
          </>
        )}
      </form>

      {items.length === 0 && (
        <section className="card"><div className="sub">Noch leer. Oben eintippen – mehrere mit Komma. Die Kategorie wird erraten.</div></section>
      )}
      {items.length > 0 && sicht.length === 0 && <div className="empty">Nichts in dieser Auswahl.</div>}

      {KATS.map(([k, name, ic]) => {
        const liste = sicht.filter((i) => i.kategorie === k);
        if (!liste.length) return null;
        const alle = items.filter(personFilter).filter((i) => i.kategorie === k);
        const fertig = alle.filter((i) => i.status === 'eingepackt').length;
        return (
          <section key={k} className="card tight">
            <div className="ur-kat"><Icon name={ic} size={18} /><span>{name}</span><span className="small">{fertig}/{alle.length}</span></div>
            {liste.map((i) => (
              <Swipe key={i.id} onRight={() => einpacken(i)} onLeft={() => weg(i)} rightLabel={i.status === 'eingepackt' ? 'Auspacken' : 'Eingepackt'}>
                <div className={`row ur-zeile ${i.status}`}>
                  <button className="row-check" aria-label={`${i.text} ${i.status === 'eingepackt' ? 'wieder auspacken' : 'eingepackt'}`} onClick={() => einpacken(i)}><Check on={i.status === 'eingepackt'} /></button>
                  <div className="ur-mitte">
                    <button className="row-open" onClick={() => setBearbeiten(i)}>
                      <span className="row-main"><span className="row-title">{i.text}</span></span>
                    </button>
                    {i.menge > 1 && (
                      <span className={`ur-zaehler${i.gepackt >= i.menge ? ' voll' : i.gepackt > 0 ? ' teil' : ''}`}>
                        <button type="button" aria-label={`${i.text}: eins weniger gepackt`} disabled={!i.gepackt} onClick={() => zaehlen(i, -1)}>−</button>
                        <span className="ur-zahl" aria-label={`${i.gepackt || 0} von ${i.menge} gepackt`}>{i.gepackt || 0} von {i.menge}</span>
                        <button type="button" aria-label={`${i.text}: eins mehr gepackt`} disabled={i.gepackt >= i.menge} onClick={() => zaehlen(i, 1)}>+</button>
                      </span>
                    )}
                  </div>
                  {wer === 'alle-filter' && <Person id={i.wer} klein />}
                  {i.status === 'eingepackt' && <span className="ur-besorgen-platz" aria-hidden="true" />}
                  {i.status !== 'eingepackt' && (
                    <button type="button" className={`ur-besorgen${i.status === 'besorgen' ? ' on' : ''}`} aria-pressed={i.status === 'besorgen'} aria-label={i.status === 'besorgen' ? `${i.text}: muss nicht besorgt werden` : `${i.text} besorgen`} onClick={() => besorgen(i)}>
                      <Icon name="cart" size={16} />{i.status === 'besorgen' && <span>besorgen</span>}
                    </button>
                  )}
                </div>
              </Swipe>
            ))}
          </section>
        );
      })}
      <div className="small" style={{ textAlign: 'center' }}>Kästchen = eingepackt · 🛒 = muss noch besorgt werden · nach links wischen = löschen</div>
      {bearbeiten && (bearbeiten.reise
        ? <ReiseSheet ctx={ctx} reise={reise} onClose={() => setBearbeiten(null)} />
        : <SacheSheet ctx={ctx} i={bearbeiten} onClose={() => setBearbeiten(null)} onWeg={() => { weg(bearbeiten); setBearbeiten(null); }} />)}
    </>
  );
}

function SacheSheet({ ctx, i, onClose, onWeg }) {
  const [f, setF] = useState({ text: i.text, menge: i.menge ?? '', gepackt: i.gepackt || '', wer: i.wer, kategorie: i.kategorie, status: i.status });
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const speichern = async () => {
    const menge = f.menge && Number(f.menge) > 1 ? Math.min(99, Number(f.menge)) : null;
    let gepackt = menge ? Math.min(menge, Number(f.gepackt) || 0) : 0;
    let status = f.status;
    if (menge) {
      if (f.status === 'eingepackt' && i.status !== 'eingepackt') gepackt = menge; // eben auf „eingepackt“ gestellt
      else if (gepackt >= menge) status = 'eingepackt';
      else if (status === 'eingepackt') status = 'einpacken'; // Zahl gesenkt
    }
    const patch = { text: f.text.trim().slice(0, 120), menge, gepackt, wer: f.wer, kategorie: f.kategorie, status };
    if (!patch.text) return;
    ctx.data.urlaubPack.local((rows) => rows.map((x) => (x.id === i.id ? { ...x, ...patch } : x)));
    if (await run(supabase.from('urlaub_pack').update(patch).eq('id', i.id), ctx.fail)) onClose(); else ctx.data.urlaubPack.reload();
  };
  return (
    <Sheet title="Sache bearbeiten" onClose={onClose}>
      <div className="two">
        <label className="field" style={{ flex: 3 }}><span>Was</span><input className="input" value={f.text} maxLength={120} onChange={(e) => set({ text: e.target.value })} /></label>
      </div>
      <div className="two">
        <label className="field"><span>Anzahl gesamt</span><input className="input" inputMode="numeric" value={f.menge} onChange={(e) => set({ menge: e.target.value.replace(/\D/g, '').slice(0, 2) })} placeholder="1" /></label>
        <label className="field"><span>Schon gepackt</span><input className="input" inputMode="numeric" value={f.gepackt} disabled={!(Number(f.menge) > 1)} onChange={(e) => set({ gepackt: e.target.value.replace(/\D/g, '').slice(0, 2) })} placeholder="0" /></label>
      </div>
      <div className="field"><span>Für wen</span>
        <div className="chips">{[...ctx.members.map((m) => [m.id, m.name]), ['alle', 'Gemeinsam']].map(([id, l]) => <button key={id} type="button" className={`chip plain${f.wer === id ? ' on' : ''}`} aria-pressed={f.wer === id} onClick={() => set({ wer: id })}>{l}</button>)}</div>
      </div>
      <div className="field"><span>Kategorie</span>
        <div className="chips">{KATS.map(([k, n, ic]) => <button key={k} type="button" className={`chip plain ur-wahl${f.kategorie === k ? ' on' : ''}`} aria-pressed={f.kategorie === k} onClick={() => set({ kategorie: k })}><Icon name={ic} size={16} />{n}</button>)}</div>
      </div>
      <div className="field"><span>Status</span>
        <div className="ur-status">{STATUS.map(([s, l]) => <button key={s} type="button" className={`${s}${f.status === s ? ' on' : ''}`} aria-pressed={f.status === s} onClick={() => set({ status: s })}>{l}</button>)}</div>
      </div>
      <button className="btn" disabled={!f.text.trim()} onClick={speichern}>Speichern</button>
      <button className="ein-del" onClick={onWeg}><Icon name="trash" size={16} />Löschen</button>
    </Sheet>
  );
}

function ReiseSheet({ ctx, reise, reisen = [], onClose }) {
  const vorlagen = useMemo(() => reisen.filter((r) => ctx.data.urlaubPack.rows.some((i) => i.reise_id === r.id)).reverse(), [reisen, ctx.data.urlaubPack.rows]);
  const [f, setF] = useState({ name: reise?.name ?? '', start_date: reise?.start_date ?? '', end_date: reise?.end_date ?? '', quelle: vorlagen[0]?.id ?? 'vorschlag' });
  const [busy, setBusy] = useState(false);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const speichern = async () => {
    if (!f.name.trim() || busy) return;
    setBusy(true);
    const kopf = { name: f.name.trim().slice(0, 80), start_date: f.start_date || null, end_date: f.end_date || null };
    if (reise) {
      const ok = await run(supabase.from('urlaub_reisen').update(kopf).eq('id', reise.id), ctx.fail);
      setBusy(false); if (ok) { ctx.data.reisen.reload(); onClose(); }
      return;
    }
    const { data, error } = await supabase.from('urlaub_reisen').insert({ ...kopf, created_by: ctx.me.id }).select().single();
    if (error) { setBusy(false); ctx.fail(error.message); return; }
    let start = [];
    if (f.quelle === 'vorschlag') start = vorschlag(ctx.members);
    else if (f.quelle !== 'leer') start = ctx.data.urlaubPack.rows.filter((i) => i.reise_id === f.quelle).sort((a, b) => a.sort - b.sort).map(({ text, wer, kategorie, menge }) => ({ text, wer, kategorie, menge }));
    if (start.length) await run(supabase.from('urlaub_pack').insert(start.map((x, n) => ({ ...x, reise_id: data.id, status: 'einpacken', sort: n + 1 }))), ctx.fail);
    ctx.data.reisen.reload(); ctx.data.urlaubPack.reload();
    setBusy(false);
    onClose(data.id);
  };
  return (
    <Sheet title={reise ? 'Reise ändern' : 'Neue Reise'} onClose={() => onClose(null)}>
      <label className="field"><span>Name</span><input className="input" value={f.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="z. B. Sommer an der Ostsee" autoFocus={!reise} /></label>
      <div className="two">
        <label className="field"><span>Von</span><input className="input" type="date" value={f.start_date} onChange={(e) => set({ start_date: e.target.value, end_date: f.end_date && f.end_date < e.target.value ? e.target.value : f.end_date })} /></label>
        <label className="field"><span>Bis</span><input className="input" type="date" value={f.end_date} min={f.start_date || undefined} onChange={(e) => set({ end_date: e.target.value })} /></label>
      </div>
      {!reise && (
        <div className="field"><span>Liste füllen mit</span>
          <div className="chips">
            {vorlagen.map((r) => <button key={r.id} type="button" className={`chip plain${f.quelle === r.id ? ' on' : ''}`} onClick={() => set({ quelle: r.id })}>wie „{r.name}“</button>)}
            <button type="button" className={`chip plain${f.quelle === 'vorschlag' ? ' on' : ''}`} onClick={() => set({ quelle: 'vorschlag' })}>Vorschlagsliste</button>
            <button type="button" className={`chip plain${f.quelle === 'leer' ? ' on' : ''}`} onClick={() => set({ quelle: 'leer' })}>Leer</button>
          </div>
          <span className="small">{f.quelle === 'vorschlag' ? 'Kleidung und Zahnbürste für jede Person, dazu Gemeinsames für Bad, Fahrt und Papiere – alles änderbar.' : f.quelle === 'leer' ? 'Du trägst alles selbst ein.' : 'Alle Sachen der früheren Reise, wieder auf „einpacken“.'}</span>
        </div>
      )}
      <button className="btn" disabled={!f.name.trim() || busy} onClick={speichern}>{reise ? 'Speichern' : busy ? 'Lege an …' : 'Reise anlegen'}</button>
    </Sheet>
  );
}
