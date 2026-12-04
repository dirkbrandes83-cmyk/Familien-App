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
