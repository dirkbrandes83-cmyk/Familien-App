// Reine Helfer für den Arbeitsbereich (ohne Datenbank, gut testbar).

// Art der Besprechung: ausdrücklich gesetzt – oder (wenn nie gesetzt) am Titel erkannt
export function besprechungVon(ev) {
  if (ev.besprechung) return ev.besprechung === 'keine' ? null : ev.besprechung;
  const t = ev.title || '';
  if (/\bESL\b|erweiterte\s+schulleitung/i.test(t)) return 'esl';
  if (/team\s*sitzung|teamsitzung|jahrgangsteam|teambesprechung|teamtreffen/i.test(t)) return 'team';
  return null;
}

// Untis-Notiz „B2.5 · 6a; 6b Bs; Kl“ → Klassen „6a, 6b“
export const klassenAus = (note) => ((String(note || '').split(' · ')[1] || '').match(/\b\d{1,2}[a-zA-Z]{1,2}\b/g) || []).join(', ');
export const kursVon = (ev) => `${ev.title}|${klassenAus(ev.note)}`;

// „#Lernzeit Raumplan klären“ → { titel: 'Raumplan klären', schlagworte: ['Lernzeit'] }
export function themaZuTop(text) {
  const tags = [...String(text).matchAll(/#([\p{L}\p{N}+_-]+)/gu)].map((m) => m[1]);
  return { titel: String(text).replace(/#[\p{L}\p{N}+_-]+/gu, '').replace(/\s{2,}/g, ' ').trim(), schlagworte: tags };
}

// Untis-Kürzel → lesbarer Name
export const UNTIS_NAMEN = { LZ: 'Lernzeit', VER: 'Vertretung', Coach: 'Coaching', 'WP Hand': 'Wahlpflicht Hand' };
export function untisName(namen, t) {
  if (namen[t]) return namen[t];
  const p = /^P-(.+)$/.exec(t);
  return p ? `Aufsicht ${p[1]}` : t;
}

// Checklisten in Notizen: „- [ ] …“ / „- [x] …“
export const CHECK = /^(\s*)[-*]\s\[( |x|X)\]\s?(.*)$/;
export function checkStand(text) {
  const z = String(text || '').split('\n').map((l) => l.match(CHECK)).filter(Boolean);
  return { offen: z.filter((m) => !m[2].trim()).length, fertig: z.filter((m) => m[2].trim()).length };
}
export function checkUmschalten(text, i) {
  const z = String(text).split('\n');
  z[i] = z[i].replace(CHECK, (_, ein, x, t) => `${ein}- [${x.trim() ? ' ' : 'x'}] ${t}`);
  return z.join('\n');
}

// Ein Format für alle Aufgaben-Arten: „heute“, „morgen“, „in 2 T.“, „3 T. überfällig“
export const restText = (tage) => (tage < 0 ? `${-tage} T. überfällig` : tage === 0 ? 'heute' : tage === 1 ? 'morgen' : `in ${tage} T.`);
// Rot = überfällig oder sehr bald, Gelb = bald, Grün = Zeit
export const dringlich = (tage, gelbBis = 14) => (tage <= 3 ? 'rot' : tage <= gelbBis ? 'gelb' : 'gruen');
// Stichtag eines To-dos (Fälligkeit vor Wunschtermin)
export const stichtag = (t) => t.due || t.am || null;
// Offene To-dos: Überfälliges zuerst, dann nach Datum, ohne Datum zum Schluss
export const nachStichtag = (a, b) => String(stichtag(a) || '9999').localeCompare(String(stichtag(b) || '9999')) || String(a.created_at || '').localeCompare(String(b.created_at || ''));

// Schnellerfassung: erkennt Art, Datum, Uhrzeit und Klasse aus einer Zeile.
// „Elternbrief 6b bis Fr #6b“ → To-do bis Freitag, Kategorie 6b
// „Frist: Zeugnisnoten 18.12.“ → Frist · „Fachkonferenz Mi 14:30“ → Termin · „Notiz: …“ → Notiz
// Ohne Datum, Uhrzeit oder Klasse → Eingang (To-do ohne Datum)
const WTAGE = { mo: 0, montag: 0, di: 1, dienstag: 1, mi: 2, mittwoch: 2, do: 3, donnerstag: 3, fr: 4, freitag: 4, sa: 5, samstag: 5, so: 6, sonntag: 6 };
const isoAus = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plusTage = (s, n) => { const [y, m, d] = s.split('-').map(Number); return isoAus(new Date(y, m - 1, d + n)); };
const wtagVon = (s) => { const [y, m, d] = s.split('-').map(Number); return (new Date(y, m - 1, d).getDay() + 6) % 7; };

export function erkenne(text, heute) {
  let t = ` ${String(text || '').trim()} `;
  let art = null; let datum = null; let zeit = null; let klasse = null;
  const weg = (re, fn) => { const m = t.match(re); if (m) { fn(m); t = t.replace(m[0], ' '); } return !!m; };
  weg(/^\s*(frist|notiz|termin|to-?do|aufgabe)\s*:\s*/i, (m) => { art = { frist: 'frist', notiz: 'notiz', termin: 'termin' }[m[1].toLowerCase()] || 'todo'; });
  if (art === 'notiz') return { art, titel: t.trim(), datum: null, zeit: null, klasse: null };
  weg(/\s#([0-9]{1,2}[a-zA-Z]{0,2}|[A-Za-zÄÖÜäöü][\wÄÖÜäöüß-]*)/, (m) => { klasse = m[1]; });
  weg(/\s(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?(?=[\s,]|$)/, (m) => {
    const jetzt = Number(heute.slice(0, 4));
    let j = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : jetzt;
    const kand = `${j}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
    if (!m[3] && kand < heute) j += 1;
    datum = `${j}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
  });
  if (!datum) weg(/\s(heute|übermorgen|morgen)(?=[\s,.]|$)/i, (m) => { datum = plusTage(heute, { heute: 0, morgen: 1, übermorgen: 2 }[m[1].toLowerCase()]); });
  if (!datum) weg(/\sin (\d{1,2}) (tagen|tag|wochen|woche)(?=[\s,.]|$)/i, (m) => { datum = plusTage(heute, Number(m[1]) * (/woche/i.test(m[2]) ? 7 : 1)); });
  if (!datum) weg(/\s(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|Mo|Di|Mi|Do|Fr|Sa|So)\.?(?=[\s,]|$)/, (m) => {
    const ziel = WTAGE[m[1].toLowerCase()];
    let n = (ziel - wtagVon(heute) + 7) % 7; if (n === 0) n = 7;
    datum = plusTage(heute, n);
  });
  weg(/\s(\d{1,2})[:.](\d{2})(\s*uhr)?(?=[\s,]|$)/i, (m) => { if (Number(m[1]) < 24 && Number(m[2]) < 60) zeit = `${m[1].padStart(2, '0')}:${m[2]}`; });
  if (!zeit) weg(/\s(\d{1,2})\s*uhr(?=[\s,.]|$)/i, (m) => { if (Number(m[1]) < 24) zeit = `${m[1].padStart(2, '0')}:00`; });
  let titel = t.replace(/\s+/g, ' ').trim().replace(/\s+(am|um|bis|ab|zum|für)$/i, '').replace(/^(am|um|bis|ab)\s+/i, '').replace(/[\s,;–-]+$/, '').trim();
  if (!art) art = zeit ? 'termin' : datum || klasse ? 'todo' : 'eingang';
  if (art === 'frist' && !datum) art = 'eingang';
  if (art === 'termin' && !datum) datum = heute;
  if (!titel) titel = '';
  return { art, titel, datum, zeit, klasse };
}
