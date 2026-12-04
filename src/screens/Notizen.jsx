import { useEffect, useRef, useState } from 'react';
import { supabase, run } from '../data.js';
import { Icon, Sheet } from '../ui.jsx';
import { Tag, TagEingabe, alleTags } from './Protokolle.jsx';

// Dienstliche Notizen: frei, mit Schlagworten, anheftbar, mit Checklisten („- [ ] …“).
// Gespeichert wird automatisch beim Schließen (und zwischendurch nach kurzer Tipp-Pause).

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`.replace(/\./g, ''));
const CHECK = /^(\s*)[-*]\s\[( |x|X)\]\s?(.*)$/;
const wann = (ts) => {
  const d = new Date(ts);
  const heute = new Date();
  if (d.toDateString() === heute.toDateString()) return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', year: d.getFullYear() === heute.getFullYear() ? undefined : '2-digit' });
};
const titelVon = (n) => n.titel?.trim() || n.text.split('\n').find((z) => z.trim())?.replace(CHECK, '$3').trim().slice(0, 80) || 'Neue Notiz';
const vorschau = (n) => n.text.split('\n').filter((z) => z.trim()).slice(n.titel?.trim() ? 0 : 1, 4).map((z) => z.replace(CHECK, (_, __, x, t) => `${x.trim() ? '☑' : '☐'} ${t}`)).join(' · ');
const tagsAlle = (ctx) => {
  const m = new Map(alleTags(ctx).map((x) => [x.name.toLowerCase(), { ...x }]));
  for (const n of ctx.data.workNotizen.rows) for (const s of n.schlagworte || []) {
    const k = s.toLowerCase(); const x = m.get(k) || { name: s, n: 0 }; x.n++; m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'de'));
};

export function NotizenSeite({ ctx }) {
  const [suche, setSuche] = useState('');
  const [tag, setTag] = useState(null);
  const notizen = ctx.data.workNotizen.rows;
  const q = suche.trim().toLowerCase();
  const list = notizen
    .filter((n) => !tag || (n.schlagworte || []).some((s) => s.toLowerCase() === tag.toLowerCase()))
    .filter((n) => !q || `${n.titel} ${n.text} ${(n.schlagworte || []).join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => (b.angepinnt ? 1 : 0) - (a.angepinnt ? 1 : 0) || b.updated_at.localeCompare(a.updated_at));
  const genutzt = [...new Set(notizen.flatMap((n) => n.schlagworte || []))].sort((a, b) => a.localeCompare(b, 'de'));
  return (
    <section className="card tight">
      <div className="card-head" style={{ padding: '10px 0 6px' }}>
        <div className="card-title">Notizen</div>
        <button className="icon-btn" aria-label="Neue Notiz" onClick={() => ctx.openNotiz({})}><Icon name="plus" size={18} /></button>
      </div>
      {notizen.length > 3 && <input className="input" style={{ marginBottom: 6 }} value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Notizen durchsuchen …" aria-label="Notizen durchsuchen" />}
      {genutzt.length > 0 && <div className="tag-wolke" style={{ marginBottom: 6 }}>{genutzt.map((t) => <Tag key={t} t={t} aktiv={tag === t} onClick={() => setTag(tag === t ? null : t)} />)}</div>}
      {notizen.length === 0 && <div className="empty" style={{ padding: '8px 0 12px' }}>Noch keine Notizen. Mit + oder über das große + oben anlegen.</div>}
      {notizen.length > 0 && list.length === 0 && <div className="empty" style={{ padding: '8px 0 12px' }}>Nichts gefunden.</div>}
      <div className="notiz-gitter">
        {list.map((n) => {
          const offen = (n.text.match(/^\s*[-*]\s\[ \]/gm) || []).length;
          const fertig = (n.text.match(/^\s*[-*]\s\[[xX]\]/gm) || []).length;
          return (
            <button key={n.id} className={`notiz-karte${n.angepinnt ? ' pin' : ''}`} onClick={() => ctx.openNotiz({ n })}>
              <span className="notiz-titel">{n.angepinnt && '📌 '}{titelVon(n)}</span>
              {vorschau(n) && <span className="small notiz-vorschau">{vorschau(n)}</span>}
              <span className="notiz-fuss">
                {(n.schlagworte || []).slice(0, 3).map((s) => <Tag key={s} t={s} klein />)}
                {offen + fertig > 0 && <span className="small">☑ {fertig}/{offen + fertig}</span>}
                <span className="small" style={{ marginLeft: 'auto' }}>{wann(n.updated_at)}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div style={{ height: 8 }} />
    </section>
  );
}

export function NotizEditor({ ctx, init, onClose }) {
  const alt = init.n;
  const [n, setN] = useState(() => alt ? { ...alt } : { id: uuid(), titel: '', text: init.text || '', schlagworte: init.schlagworte || [], angepinnt: false, neu: true });
  const [bearbeiten, setBearbeiten] = useState(!alt || !alt.text);
  const gespeichert = useRef(alt ? JSON.stringify([alt.titel, alt.text, alt.schlagworte, alt.angepinnt]) : JSON.stringify(['', '', [], false]));
  const ta = useRef(null);
  const set = (p) => setN((x) => ({ ...x, ...p }));

  const speichern = async (stumm = true) => {
    const sig = JSON.stringify([n.titel, n.text, n.schlagworte, n.angepinnt]);
    if (sig === gespeichert.current) return true;
    if (!n.titel.trim() && !n.text.trim()) return true; // leere Notiz nicht anlegen
    const row = { id: n.id, owner: ctx.me.id, titel: n.titel.trim().slice(0, 200), text: n.text.slice(0, 50000), schlagworte: n.schlagworte, angepinnt: n.angepinnt, updated_at: new Date().toISOString() };
    const ok = await run(supabase.from('work_notizen').upsert(row), ctx.fail);
    if (ok) { gespeichert.current = sig; ctx.data.workNotizen.reload(); if (!stumm) ctx.say('Notiz gespeichert'); }
    return !!ok;
  };
  // Zwischenspeichern nach 1,5 s Tipp-Pause
  useEffect(() => { const t = setTimeout(() => { speichern(); }, 1500); return () => clearTimeout(t); }, [n.titel, n.text, n.schlagworte, n.angepinnt]);  

  const schliessen = async () => { await speichern(); onClose(); };
  const loeschen = async () => {
    if (!window.confirm('Notiz löschen?')) return;
    if (n.neu && JSON.stringify([n.titel, n.text]) === JSON.stringify(['', ''])) { onClose(); return; }
    if (await run(supabase.from('work_notizen').delete().eq('id', n.id), ctx.fail)) { ctx.data.workNotizen.reload(); ctx.say('Notiz gelöscht'); onClose(); }
  };
  const zeileToggle = (i) => {
    const z = n.text.split('\n');
    z[i] = z[i].replace(CHECK, (_, ein, x, t) => `${ein}- [${x.trim() ? ' ' : 'x'}] ${t}`);
    set({ text: z.join('\n') });
  };
  const einfuegen = (s) => {
    const el = ta.current;
    const pos = el ? el.selectionStart : n.text.length;
    const vor = n.text.slice(0, pos), nach = n.text.slice(pos);
    const neu = `${vor}${vor && !vor.endsWith('\n') ? '\n' : ''}${s}`;
    set({ text: neu + nach });
    setTimeout(() => { if (el) { el.focus(); el.setSelectionRange(neu.length, neu.length); } }, 0);
  };
  const zuTodo = async (text) => {
    if (await run(supabase.from('work_todos').insert({ owner: ctx.me.id, title: text.slice(0, 160), note: `Aus Notiz: ${titelVon(n)}` }), ctx.fail)) { ctx.data.workTodos.reload(); ctx.say('Als To-do angelegt'); }
  };
  const teilen = async () => {
    const t = `${n.titel ? `${n.titel}\n\n` : ''}${n.text}`;
    try { if (navigator.share) await navigator.share({ title: titelVon(n), text: t }); else { await navigator.clipboard.writeText(t); ctx.say('Kopiert'); } } catch { /* abgebrochen */ }
  };

  return (
    <Sheet title={n.neu && !n.text ? 'Neue Notiz' : titelVon(n)} onClose={schliessen}
      actions={<>
        <button className="btn" onClick={schliessen}>Fertig</button>
        <div className="chips" style={{ justifyContent: 'space-between' }}>
          <button className="btn ghost small" onClick={teilen}><Icon name="upload" size={16} />Teilen</button>
          <button className="ein-del" onClick={loeschen}><Icon name="trash" size={16} />Löschen</button>
        </div>
      </>}>
      <div className="notiz-kopf">
        <input className="input notiz-titel-input" value={n.titel} onChange={(e) => set({ titel: e.target.value })} placeholder="Titel (optional)" maxLength={200} aria-label="Titel" />
        <button type="button" className={`icon-btn${n.angepinnt ? ' an' : ''}`} aria-pressed={n.angepinnt} aria-label={n.angepinnt ? 'Nicht mehr anheften' : 'Anheften'} title="Anheften" onClick={() => set({ angepinnt: !n.angepinnt })}>📌</button>
      </div>
      <TagEingabe tags={n.schlagworte} setTags={(s) => set({ schlagworte: s })} vorschlag={tagsAlle(ctx).map((x) => x.name)} />
      {bearbeiten ? (
        <>
          <textarea ref={ta} className="input notiz-text" value={n.text} onChange={(e) => set({ text: e.target.value })} placeholder={'Notiz …\n\n- [ ] Checkliste mit „☐“-Knopf'} autoFocus={!alt} maxLength={50000} />
          <div className="chips">
            <button type="button" className="btn ghost small" onClick={() => einfuegen('- [ ] ')}>☐ Checkpunkt</button>
            <button type="button" className="btn ghost small" onClick={() => einfuegen(`${new Date().toLocaleDateString('de-DE')}: `)}>📅 Datum</button>
            {n.text.trim() && <button type="button" className="btn ghost small" onClick={() => { speichern(); setBearbeiten(false); }}>Ansehen</button>}
          </div>
        </>
      ) : (
        <>
          <div className="notiz-ansicht" onDoubleClick={() => setBearbeiten(true)}>
            {n.text.split('\n').map((z, i) => {
              const m = z.match(CHECK);
              if (m) {
                const an = !!m[2].trim();
                return (
                  <div key={i} className={`notiz-check${an ? ' an' : ''}`} style={{ paddingLeft: m[1].length * 8 }}>
                    <button type="button" className="notiz-box" aria-pressed={an} aria-label={`${m[3]} ${an ? 'offen' : 'erledigt'}`} onClick={() => zeileToggle(i)}>{an ? '✓' : ''}</button>
                    <span>{m[3]}</span>
                    {!an && m[3].trim() && <button type="button" className="notiz-todo" onClick={() => zuTodo(m[3].trim())} title="Als To-do anlegen">→ To-do</button>}
                  </div>
                );
              }
              return <div key={i} className="notiz-zeile">{z || ' '}</div>;
            })}
          </div>
          <button type="button" className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setBearbeiten(true)}><Icon name="pencil" size={16} />Bearbeiten</button>
        </>
      )}
    </Sheet>
  );
}
