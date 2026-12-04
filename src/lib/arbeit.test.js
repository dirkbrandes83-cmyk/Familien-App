import { test } from 'node:test';
import assert from 'node:assert/strict';
import { besprechungVon, klassenAus, kursVon, themaZuTop, untisName, UNTIS_NAMEN, checkStand, checkUmschalten } from './arbeit.js';
import { parseIcs } from './ics.js';

test('Besprechung: am Titel erkannt, ausdrücklich gesetzt gewinnt', () => {
  assert.equal(besprechungVon({ title: 'ESL' }), 'esl');
  assert.equal(besprechungVon({ title: 'Sitzung erweiterte Schulleitung' }), 'esl');
  assert.equal(besprechungVon({ title: 'Klassenteamsitzung I; evtl. Jahrgangsteam' }), 'team');
  assert.equal(besprechungVon({ title: 'Gesamtkonferenz' }), null);
  assert.equal(besprechungVon({ title: 'ESL', besprechung: 'keine' }), null);
  assert.equal(besprechungVon({ title: 'Steuergruppe', besprechung: 'team' }), 'team');
  assert.equal(besprechungVon({ title: 'Tesla-Ausflug' }), null);
});

test('Untis: Klassen und Kurs aus der Notiz', () => {
  assert.equal(klassenAus('B2.5 · 6a Bs; Kl'), '6a');
  assert.equal(klassenAus('D-1.7 · 6a; 6b; 6c; 6d Bs'), '6a, 6b, 6c, 6d');
  assert.equal(klassenAus('Bs'), '');
  assert.equal(kursVon({ title: 'Theo+', note: 'B2.5 · 6a Bs; Fh' }), 'Theo+|6a');
});

test('Untis: Kürzel werden lesbar', () => {
  assert.equal(untisName(UNTIS_NAMEN, 'LZ'), 'Lernzeit');
  assert.equal(untisName(UNTIS_NAMEN, 'P-Treppenhaus'), 'Aufsicht Treppenhaus');
  assert.equal(untisName({ ...UNTIS_NAMEN, VER: 'Vertretungsreserve' }, 'VER'), 'Vertretungsreserve');
  assert.equal(untisName(UNTIS_NAMEN, 'Basis'), 'Basis');
});

test('Thema mit #Schlagwort wird zu TOP', () => {
  assert.deepEqual(themaZuTop('#Lernzeit Raumplan klären'), { titel: 'Raumplan klären', schlagworte: ['Lernzeit'] });
  assert.deepEqual(themaZuTop('Theo+: Betreuung #Theo+ #Jg6'), { titel: 'Theo+: Betreuung', schlagworte: ['Theo+', 'Jg6'] });
  assert.deepEqual(themaZuTop('Ohne Schlagwort'), { titel: 'Ohne Schlagwort', schlagworte: [] });
});

test('Notiz-Checklisten zählen und umschalten', () => {
  const t = '- [x] Raum klären\n- [ ] Präsentation\nIdee\n  - [ ] Getränke';
  assert.deepEqual(checkStand(t), { offen: 2, fertig: 1 });
  assert.equal(checkUmschalten(t, 1).split('\n')[1], '- [x] Präsentation');
  assert.equal(checkUmschalten(t, 0).split('\n')[0], '- [ ] Raum klären');
  assert.equal(checkUmschalten(t, 2), t);
});

test('Kalender-Datei: Outlook-Einladung wird gelesen', () => {
  const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:abc@outlook\nSUMMARY:Fortbildung Lesediagnostik\nDTSTART:20261209T130000Z\nDTEND:20261209T150000Z\nLOCATION:LIS Bremen\nEND:VEVENT\nEND:VCALENDAR';
  const { events } = parseIcs(ics);
  assert.equal(events.length, 1);
  assert.equal(events[0].title, 'Fortbildung Lesediagnostik');
  assert.equal(events[0].start_date, '2026-12-09');
  assert.equal(events[0].from_time, '14:00');
  assert.equal(events[0].to_time, '16:00');
  assert.equal(events[0].note, 'LIS Bremen');
});
