import { useMemo, useState } from 'react';
import { Icon, Sheet } from '../ui.jsx';
import { shortLabel, hm } from '../lib/dates.js';

// Eine Suche über alles: Termine, Listen, Geschenke – und im Arbeitsmodus To-dos, Notizen, Protokolle, Fristen.
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export default function Suche({ ctx, arbeit, onClose, oeffneArbeit }) {
  const [q, setQ] = useState('');
  const d = ctx.data;
  const quellen = useMemo(() => {
    const l = [];
    const add = (gruppe, rows, text, info, onOpen) => { for (const r of rows) l.push({ gruppe, r, text: text(r), such: norm(text(r) + ' ' + (info(r) || '')), info: info(r), onOpen }); };
    if (!arbeit) {
      add('Termine', d.events.rows, (e) => e.title, (e) => `${shortLabel(e.start_date)}${e.from_time ? ` ${hm(e.from_time)}` : ''}${e.note ? ` · ${e.note}` : ''}`, (e) => ctx.openEvent(e, { date: e.start_date }));
      add('Einkauf', d.shop.rows.filter((x) => !x.done), (x) => x.name, (x) => x.section, () => ctx.go('listen', 'einkauf'));
      add('Besorgen', d.buy.rows.filter((x) => !x.done), (x) => x.art, (x) => x.note, () => ctx.go('listen', 'besorgen'));
      add('To-dos', d.inbox.rows.filter((x) => !x.done_at), (x) => x.title, (x) => x.note, () => ctx.go('listen', 'vereinbaren'));
      add('Geschenke', d.gifts.rows, (x) => x.idee ?? '', (x) => [x.fuer, x.status, x.notiz].filter(Boolean).join(' · '), () => ctx.go('planen', 'geschenke'));
    } else {
      add('Termine', d.workEvents.rows.filter((e) => !(e.sub_id && d.subs?.rows.find((s) => s.id === e.sub_id)?.art === 'stundenplan')), (e) => e.title, (e) => `${shortLabel(e.start_date)}${e.from_time ? ` ${hm(e.from_time)}` : ''}${e.note ? ` · ${e.note}` : ''}`, (e) => oeffneArbeit('termin', e));
      add('To-dos', d.workTodos.rows.filter((x) => !x.done_at), (x) => x.title, (x) => [x.kategorie, x.note].filter(Boolean).join(' · '), () => ctx.go('a-aufgaben'));
      add('Notizen', d.workNotizen.rows, (n) => n.titel || n.text.split('\n')[0], (n) => `${n.text} ${(n.schlagworte || []).map((s) => `#${s}`).join(' ')}`, (n) => ctx.openNotiz({ n }));
      add('Protokolle', d.workProtokolle.rows, (p) => `${p.titel} · ${shortLabel(p.datum)}`, (p) => [p.teilnehmer, p.text, ...d.workTops.rows.filter((t) => t.protokoll_id === p.id).flatMap((t) => [t.titel, t.notizen, ...(t.schlagworte || []).map((s) => `#${s}`)])].filter(Boolean).join(' '), (p) => ctx.openProtokoll({ p }));
      add('Beschlüsse', d.workBeschluesse.rows, (b) => b.text, () => '', (b) => { const p = d.workProtokolle.rows.find((x) => x.id === b.protokoll_id); if (p) ctx.openProtokoll({ p }); });
      add('Fristen', d.workFristen.rows.filter((x) => !x.erledigt_at), (x) => x.titel, (x) => `bis ${shortLabel(x.datum)}`, () => ctx.go('a-aufgaben'));
      add('Themen', d.workThemen.rows.filter((x) => !x.besprochen_at), (x) => x.text, (x) => (x.art === 'esl' ? 'ESL' : 'Teamsitzung'), () => ctx.go('a-wissen'));
    }
    return l;
  }, [arbeit, d]);  

  const w = norm(q).trim().split(/\s+/).filter(Boolean);
  const treffer = w.length && q.trim().length >= 2 ? quellen.filter((x) => w.every((t) => x.such.includes(t))).slice(0, 80) : [];
  const gruppen = {};
  for (const t of treffer) (gruppen[t.gruppe] ||= []).push(t);
  // Hervorhebung des Infotexts kurz halten
  const kurz = (s) => { const t = String(s || '').replace(/\s+/g, ' '); return t.length > 90 ? `${t.slice(0, 90)} …` : t; };

  return (
    <Sheet title={arbeit ? 'Suchen · Arbeit' : 'Suchen'} onClose={onClose}>
      <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={arbeit ? 'Termine, To-dos, Notizen, Protokolle …' : 'Termine, Einkauf, To-dos, Geschenke …'} autoFocus aria-label="Suchbegriff" />
      {q.trim().length >= 2 && treffer.length === 0 && <div className="empty" style={{ padding: '12px 0' }}>Nichts gefunden.</div>}
      {Object.entries(gruppen).map(([g, l]) => (
        <div key={g} className="field">
          <span>{g} · {l.length}</span>
          {l.slice(0, 12).map((t, i) => (
            <button key={i} type="button" className="row" onClick={() => { onClose(); t.onOpen(t.r); }}>
              <span className="row-main">
                <span className="row-title">{t.text || '—'}</span>
                {t.info && <span className="small">{kurz(t.info)}</span>}
              </span>
              <Icon name="chev" size={16} />
            </button>
          ))}
          {l.length > 12 && <div className="small">… und {l.length - 12} weitere – genauer suchen</div>}
        </div>
      ))}
      {q.trim().length < 2 && <div className="small">Mindestens zwei Buchstaben. Mehrere Wörter grenzen ein.</div>}
    </Sheet>
  );
}
