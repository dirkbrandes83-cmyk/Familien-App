import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { summen, bausteine, zahl, tipp, woche, ZIEL_GESAMT, mahlzeitJetzt } from './teller.js';

describe('teller', () => {
  const rows = [
    { datum: '2026-12-29', gruppe: 'trinken', menge: 4 },
    { datum: '2026-12-29', gruppe: 'trinken', menge: 4 },
    { datum: '2026-12-29', gruppe: 'gemuese', menge: 0.5 },
    { datum: '2026-12-28', gruppe: 'milch', menge: 3 },
  ];
  it('summiert nach Tag', () => {
    const n = summen(rows, '2026-12-29');
    assert.equal(n.trinken, 8);
    assert.equal(n.gemuese, 0.5);
    assert.equal(n.milch, 0);
  });
  it('zählt Überschuss nicht doppelt', () => {
    assert.equal(bausteine(summen(rows, '2026-12-29')), 6.5);
    assert.equal(ZIEL_GESAMT, 22);
  });
  it('schreibt halbe Hände', () => {
    assert.equal(zahl(0), '0'); assert.equal(zahl(0.5), '½'); assert.equal(zahl(2.5), '2½'); assert.equal(zahl(3), '3');
  });
  it('gibt einen positiven Tipp', () => {
    assert.match(tipp(summen(rows, '2026-12-29')), /Gemüse|Brot/);
  });
  it('Woche ohne Daten ist leer', () => {
    assert.equal(woche([], ['2026-12-29']).tage, 0);
  });
  it('Mahlzeit nach Uhrzeit', () => {
    assert.equal(mahlzeitJetzt(new Date(2026, 11, 29, 7)), 'Frühstück');
    assert.equal(mahlzeitJetzt(new Date(2026, 11, 29, 19)), 'Abendbrot');
  });
});
