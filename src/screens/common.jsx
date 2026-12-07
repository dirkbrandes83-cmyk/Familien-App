import { fahrtenVon } from '../lib/regeln.js';
import { Icon, PersonChips } from '../ui.jsx';
import { hm, weekday, addDays, expand, WDL, titelAm } from '../lib/dates.js';
import { istSchultag, naechsterSchultag } from '../lib/stundenplan.js';

export const SRC = {
  fam: 'Familie',
  klender: 'aus Klender',
  inbox: 'aus „Termine vereinbaren“',
  abo: 'Abo',
  scan: 'aus Elternbrief',
  station: 'vom Familien-iPad',
};
// Farben für Kalender-Abos
export const ABO_FARBEN = ['#2563EB', '#0891B2', '#059669', '#65A30D', '#D97706', '#DC2626', '#DB2777', '#7C3AED', '#475569'];
// Abo eines Termins (auch gespiegelte Dienst-Termine „arbeit:<id>“) und dessen Farbe
export function aboVon(ctx, ev) {
  let id = ev.sub_id;
  if (!id && ev.ext_uid?.startsWith('arbeit:')) id = ctx.data.workEvents?.rows.find((w) => `arbeit:${w.id}` === ev.ext_uid)?.sub_id;
  return id ? ctx.data.subs?.rows.find((x) => x.id === id) : null;
}
export const aboFarbe = (ctx, ev) => aboVon(ctx, ev)?.farbe || null;
export function FarbWahl({ value, onPick }) {
  return (
    <div className="farbwahl" role="group" aria-label="Farbe">
      <button type="button" className={`farbe keine${!value ? ' on' : ''}`} aria-pressed={!value} aria-label="Keine Farbe" onClick={() => onPick(null)} />
      {ABO_FARBEN.map((c) => <button key={c} type="button" className={`farbe${value === c ? ' on' : ''}`} style={{ background: c }} aria-pressed={value === c} aria-label={`Farbe ${c}`} onClick={() => onPick(c)} />)}
    </div>
  );
}

export const KINDS = { termin: 'Termin', test: 'Test', frist: 'Frist', geburtstag: 'Geburtstag' };

export function timeLabel(ev, date) {
  if (ev.all_day) {
    if (ev.end_date && ev.end_date !== ev.start_date && date) return date === ev.start_date ? 'ab heute' : 'ganztags';
    return ev.kind === 'frist' ? 'Frist' : 'ganztags';
  }
  return hm(ev.from_time);
}

export function EventRow({ ev, date, ctx, showDate, fuer }) {
  // Im Personenfilter: Termine, bei denen die Person nur fährt, bekommen einen Hinweis
  const fahrt = fuer && fuer !== 'all' ? fahrtenVon(ev, fuer) : [];
  const abo = aboVon(ctx, ev);
  const sub = [
    !ev.all_day && ev.to_time ? `bis ${hm(ev.to_time)}` : null,
    ev.kind !== 'termin' && ev.kind !== 'test' ? KINDS[ev.kind] : null,
    ev.rep !== 'keine' ? ev.rep : null,
    ev.src === 'station' && ctx.member(ev.created_by) ? `eingetragen von ${ctx.member(ev.created_by).name}`
      : ev.src === 'abo' && !abo ? 'Abo' : !abo && SRC[ev.src] && ev.src !== 'fam' ? SRC[ev.src] : null,
  ].filter(Boolean).join(' · ');
  return (
    <button className={`row${abo?.farbe ? ' abo-farbig' : ''}`} style={abo?.farbe ? { '--abo': abo.farbe } : undefined} onClick={() => ctx.openEvent(ev, { date })}>
      <span className="time" style={ev.all_day ? { fontSize: 12, color: '#57534E' } : undefined}>{showDate || timeLabel(ev, date)}</span>
      <span className="row-main">
        <span className="row-title">{ev.kind === 'test' ? <span className="test-tag">Test</span> : null}{date ? titelAm(ev, date) : ev.title}</span>
        <PersonChips who={ev.who} members={ctx.members} />
        {fahrt.length > 0 && <span className="fahrt-tag"><Icon name="car" size={14} />{ctx.member(fuer)?.name} {fahrt.join(' und ')}</span>}
        <BringPick ev={ev} />
        {(sub || abo) && <span className="small">{abo && <span className="abo-tag" style={abo.farbe ? { color: abo.farbe } : undefined}>{abo.name}</span>}{abo && sub ? ' · ' : ''}{sub}</span>}
      </span>
      <Icon name="chev" size={18} className="chev" />
    </button>
  );
}

// Was muss ein Kind an einem Tag mitnehmen? Feste Regeln + einzelne Einträge.
export function packList(ctx, kid, date) {
  const wd = weekday(date);
  const checks = new Set(ctx.data.checks.rows.filter((c) => c.kid === kid && c.on_date === date).map((c) => c.item_key));
  const items = [
    ...ctx.data.rules.rows.filter((r) => r.kid === kid && istSchultag(date) && (r.weekdays || []).includes(wd)).map((r) => ({ key: `r:${r.id}`, text: r.item, rule: r })),
    ...ctx.data.packItems.rows.filter((p) => p.kid === kid && p.on_date === date && p.art === 'mit').map((p) => ({ key: `i:${p.id}`, text: p.text, one: p })),
  ].map((x) => ({ ...x, done: checks.has(x.key) }));
  const notes = ctx.data.packItems.rows.filter((p) => p.kid === kid && p.on_date === date && p.art !== 'mit');
  // Tests: am Tag selbst und am Tag davor als Hinweis
  for (const o of expand(ctx.data.events.rows.filter((e) => e.kind === 'test' && e.who.includes(kid)), date, addDays(date, 1))) {
    notes.push({ id: `test-${o.ev.id}-${o.date}`, art: 'test',
      text: o.date === date ? `${o.ev.title} – du schaffst das!` : `${o.ev.title} am ${WDL[weekday(o.date)]} – vorher nochmal üben` });
  }
  return { items, notes };
}

export function packDay(ctx) {
  // Schultags bis 15 Uhr zählt heute, sonst der nächste Schultag (nach Wochenende, Ferien, Feiertag)
  return istSchultag(ctx.day) && new Date().getHours() < 15 ? ctx.day : naechsterSchultag(ctx.day);
}

// „bringt Dirk · holt Catrin“ – offen wird orange angezeigt, wenn nur eins fehlt
// „nicht nötig“: Kind geht allein hin bzw. kommt allein nach Hause
export { NICHT } from '../lib/aufgaben.js';
import { NICHT } from '../lib/aufgaben.js';
export function fahrtText(ev) {
  return [ev.bring_by && ev.bring_by !== NICHT && `bringt ${ev.bring_by}`, ev.pick_by && ev.pick_by !== NICHT && `holt ${ev.pick_by}`].filter(Boolean).join(' · ');
}
export function BringPick({ ev, big }) {
  if (!ev.bring_by && !ev.pick_by) return null;
  const st = { fontSize: big ? 15 : 12, fontWeight: 600 };
  const part = (v, verb, offen) => (v === NICHT ? null : v ? `${verb} ${v}` : <span style={{ color: 'var(--warn)' }}>{offen}</span>);
  const a = part(ev.bring_by, 'bringt', 'bringen offen');
  const b = part(ev.pick_by, 'holt', 'abholen offen');
  if (!a && !b) return null;
  return <span style={{ ...st, color: '#44403C', display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}><Icon name="car" size={big ? 18 : 14} />{a}{a && b ? ' · ' : ''}{b}</span>;
}

// Bereiche ein-/ausblenden (pro Gerät). Ausgeblendet = nicht als Reiterteil sichtbar, Daten bleiben.
export const BEREICHE_WAHL = [
  ['eigene', 'Eigene Listen', 'Listen'], ['mitnehmen', 'Mitnehmen', 'Listen'], ['urlaub', 'Urlaub', 'Listen'],
  ['essen', 'Essen', 'Planen'], ['geschenke', 'Geschenke', 'Planen'], ['checkin', 'Check-in', 'Planen'], ['werder', 'Werder', 'Planen'],
];
export function ausgeblendet() {
  try { const v = localStorage.getItem('aus-bereiche'); return new Set(v ? JSON.parse(v) : ['eigene']); } catch { return new Set(); }
}
export function setzeAusgeblendet(set) {
  try { localStorage.setItem('aus-bereiche', JSON.stringify([...set])); } catch { /* egal */ }
}
