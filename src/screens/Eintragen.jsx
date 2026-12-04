import { useEffect, useRef, useState } from 'react';
import { supabase, run } from '../data.js';
import { Icon } from '../ui.jsx';
import { erkenne } from '../lib/arbeit.js';
import { shortLabel, longLabel } from '../lib/dates.js';

// Ein Weg zum Eintragen: Plus unten in Daumenhöhe öffnet dieses Blatt.
// Arbeit: eine Zeile, die App erkennt Art, Datum, Uhrzeit und Klasse.
// Privat: Auswahl, passend zum Reiter sortiert.
const ARTEN = [['todo', 'To-do', 'todo'], ['termin', 'Termin', 'cal'], ['frist', 'Frist', 'clock'], ['notiz', 'Notiz', 'pencil'], ['eingang', 'Eingang', 'list']];

function Schnell({ ctx, onClose, onWeiter }) {
  const [text, setText] = useState('');
  const [artFest, setArtFest] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const e = erkenne(text, ctx.day);
  const art = artFest || e.art;
  const datum = art === 'termin' ? e.datum || ctx.day : e.datum;
  const fehlt = art === 'frist' && !datum;
  const titel = (art === 'notiz' ? text.replace(/^\s*notiz\s*:\s*/i, '') : e.titel).trim();
  const ok = titel && !fehlt && !busy;

  const speichern = async () => {
    if (!ok) return;
    setBusy(true);
    const me = ctx.me.id;
    let res; let msg;
    if (art === 'termin') {
      res = await run(supabase.from('work_events').insert({ owner: me, title: titel.slice(0, 200), start_date: datum, all_day: !e.zeit, from_time: e.zeit, note: e.klasse ? `Klasse ${e.klasse}` : '', familie: false }), ctx.fail);
      if (res) { ctx.data.workEvents.reload(); msg = `Termin ${shortLabel(datum)}${e.zeit ? ` ${e.zeit}` : ''} eingetragen`; }
    } else if (art === 'frist') {
      res = await run(supabase.from('work_fristen').insert({ owner: me, titel: titel.slice(0, 160), datum, kategorie: e.klasse }), ctx.fail);
      if (res) { ctx.data.workFristen.reload(); ctx.data.workTodos.reload(); msg = `Frist ${shortLabel(datum)} eingetragen`; }
    } else if (art === 'notiz') {
      const zeilen = titel.split('\n');
      res = await run(supabase.from('work_notizen').insert({ owner: me, titel: zeilen[0].slice(0, 200), text: zeilen.slice(1).join('\n'), schlagworte: e.klasse ? [e.klasse] : [] }), ctx.fail);
      if (res) { ctx.data.workNotizen.reload(); msg = 'Notiz gespeichert'; }
    } else {
      const eingang = art === 'eingang';
      res = await run(supabase.from('work_todos').insert({ owner: me, title: titel.slice(0, 160), due: eingang ? null : datum, kategorie: e.klasse || (eingang ? 'Eingang' : null) }), ctx.fail);
      if (res) { ctx.data.workTodos.reload(); msg = eingang ? 'Im Eingang – später sortieren' : `To-do${datum ? ` bis ${shortLabel(datum)}` : ''} eingetragen`; }
    }
    setBusy(false);
    if (res) { ctx.say(msg); setText(''); setArtFest(null); onClose(); }
  };

  return (
    <div className="schnell">
      <form onSubmit={(ev) => { ev.preventDefault(); speichern(); }} className="schnell-zeile">
        <input ref={ref} className="input" value={text} onChange={(ev) => setText(ev.target.value)} enterKeyHint="done" maxLength={400}
          aria-label="Schnell eintragen" placeholder="z. B. Elternbrief bis Fr #6b" />
        <button className="btn" disabled={!ok} aria-label="Eintragen"><Icon name="check" size={20} /></button>
      </form>
      <div className="chips scroll" role="group" aria-label="Art">
        {ARTEN.map(([id, l, ic]) => (
          <button key={id} type="button" className={`chip plain schnell-art${art === id ? ' on' : ''}`} aria-pressed={art === id} onClick={() => setArtFest(art === id && artFest ? null : id)}>
            <Icon name={ic} size={16} />{l}
          </button>
        ))}
      </div>
      <div className="small schnell-info" aria-live="polite">
        {!text.trim() ? <>Erkennt <b>Fr</b>, <b>morgen</b>, <b>18.12.</b>, <b>14:30</b>, <b>#6b</b> und <b>Frist:</b> / <b>Notiz:</b>. Ohne Datum landet es im Eingang.</>
          : fehlt ? 'Für eine Frist fehlt noch ein Datum, z. B. „18.12.“'
          : <>{ARTEN.find((a) => a[0] === art)[1]}{datum ? ` · ${art === 'termin' ? longLabel(datum) : `bis ${shortLabel(datum)}`}` : ''}{e.zeit && art === 'termin' ? ` · ${e.zeit}` : ''}{e.klasse ? ` · ${e.klasse}` : ''}{titel ? ` · „${titel.split('\n')[0].slice(0, 40)}“` : ''}</>}
      </div>
      <div className="label" style={{ marginTop: 6 }}>Ausführlich</div>
      <div className="plus-liste">
        {onWeiter.map(([ic, l, fn]) => <button key={l} className="plus-item" onClick={() => { onClose(); fn(); }}><Icon name={ic} size={20} />{l}</button>)}
      </div>
    </div>
  );
}

export default function Eintragen({ ctx, arbeit, eintraege, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet eintragen" role="dialog" aria-modal="true" aria-label="Eintragen">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2>{arbeit ? 'Schnell eintragen' : 'Eintragen'}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
        </div>
        {arbeit ? <Schnell ctx={ctx} onClose={onClose} onWeiter={eintraege} /> : (
          <div className="plus-gitter">
            {eintraege.map(([ic, l, fn], i) => (
              <button key={l} className={`plus-kachel${i === 0 ? ' erst' : ''}`} onClick={() => { onClose(); fn(); }}><Icon name={ic} size={24} />{l}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
