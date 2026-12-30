// Ernährungspyramide (BZfE) in Hand-Portionen: 22 Bausteine am Tag.
// Keine Kalorien, kein Gewicht – nur Hände.
export const GRUPPEN = [
  { id: 'trinken', name: 'Trinken', kurz: 'Trinken', ziel: 6, col: '#2563EB', hell: '#DBEAFE', stufe: 'gruen', icon: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z' },
  { id: 'gemuese', name: 'Gemüse & Obst', kurz: 'Gemüse/Obst', ziel: 5, col: '#15803D', hell: '#DCFCE7', stufe: 'gruen', icon: 'M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7' },
  { id: 'getreide', name: 'Brot & Nudeln', kurz: 'Brot/Nudeln', ziel: 4, col: '#4D7C0F', hell: '#ECFCCB', stufe: 'gruen', icon: 'M5 10a7 4 0 0 1 14 0v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-8z' },
  { id: 'milch', name: 'Milch & Käse', kurz: 'Milch/Käse', ziel: 3, col: '#A16207', hell: '#FEF9C3', stufe: 'gelb', icon: 'M8 3h8M9 3v4l-2 4v9h10v-9l-2-4V3' },
  { id: 'fleisch', name: 'Fleisch, Fisch, Ei', kurz: 'Fleisch/Fisch/Ei', ziel: 1, col: '#854D0E', hell: '#FEF3C7', stufe: 'gelb', icon: 'M12 3c-4 0-7 6-7 11a7 7 0 0 0 14 0c0-5-3-11-7-11z' },
  { id: 'fett', name: 'Öl & Butter', kurz: 'Öl/Butter', ziel: 2, col: '#B8860B', hell: '#FEFCE8', stufe: 'gelb', icon: 'M9 3h6M10 3v3l-3 4v10h10V10l-3-4V3' },
  { id: 'extras', name: 'Süßes & Snacks', kurz: 'Süßes', ziel: 1, col: '#BE185D', hell: '#FCE7F3', stufe: 'spitze', icon: 'M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.8L12 3z' },
];
export const GRUPPE = Object.fromEntries(GRUPPEN.map((g) => [g.id, g]));
export const ZIEL_GESAMT = GRUPPEN.reduce((s, g) => s + g.ziel, 0);

// Reihen der Pyramide von oben nach unten
export const REIHEN = [[['extras', 1]], [['fett', 2]], [['milch', 3], ['fleisch', 1]], [['getreide', 4]], [['gemuese', 5]], [['trinken', 6]]];

export const MAHLZEITEN = ['Frühstück', 'Pause', 'Mittag', 'Snack', 'Abendbrot'];
export function mahlzeitJetzt(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 9) return 'Frühstück';
  if (h < 11.5) return 'Pause';
  if (h < 14.5) return 'Mittag';
  if (h < 17) return 'Snack';
  return 'Abendbrot';
}

export const KLASSIKER = [
  { name: 'Müsli mit Milch', m: { getreide: 1, milch: 1, gemuese: 0.5 } },
  { name: 'Käsebrot + Apfel', m: { getreide: 1, milch: 1, gemuese: 1, fett: 1 } },
  { name: 'Nudeln Bolognese', m: { getreide: 2, fleisch: 1, gemuese: 1 } },
  { name: 'Brötchen', m: { getreide: 1 } },
  { name: 'Brötchen mit Butter & Käse', m: { getreide: 1, fett: 0.5, milch: 1 } },
  { name: 'Brötchen mit Honig & Butter', m: { getreide: 1, fett: 0.5, extras: 0.5 } },
  { name: 'Tortellini mit Öl & Parmesan', m: { getreide: 2, fett: 0.5, milch: 0.5 } },
  { name: 'Hühnersuppe', m: { gemuese: 1, getreide: 1, fleisch: 0.5 } },
  { name: 'Brotdose mit Rohkost', m: { getreide: 1, gemuese: 1, fett: 0.5 } },
  { name: 'Joghurt mit Obst', m: { milch: 1, gemuese: 1 } },
  { name: 'Glas Wasser', m: { trinken: 1 } },
];

// Summen je Gruppe für einen Tag
export function summen(rows, datum) {
  const n = Object.fromEntries(GRUPPEN.map((g) => [g.id, 0]));
  for (const r of rows) if (r.datum === datum && n[r.gruppe] != null) n[r.gruppe] += Number(r.menge) || 0;
  return n;
}

// Wie viele der 22 Bausteine sind erreicht (überschüssiges zählt nicht doppelt)
export function bausteine(n) {
  return GRUPPEN.reduce((s, g) => s + Math.min(n[g.id] || 0, g.ziel), 0);
}

export function zahl(x) {
  if (!x) return '0';
  const ganz = Math.floor(x);
  const halb = x - ganz >= 0.5;
  return halb ? (ganz ? `${ganz}½` : '½') : String(ganz);
}

const TIPPS = {
  trinken: (x) => `Noch ${zahl(x)} ${x > 1 ? 'Gläser' : 'Glas'} Wasser oder Tee – stell dir eine Flasche auf den Schreibtisch.`,
  gemuese: (x) => `Noch ${zahl(x)} ${x > 1 ? 'Hände' : 'Hand'} Gemüse oder Obst – vielleicht Gurke oder Paprika zum Abendbrot?`,
  getreide: (x) => `Noch ${zahl(x)} ${x > 1 ? 'Hände' : 'Hand'} Brot, Nudeln oder Kartoffeln – Vollkorn hält länger satt.`,
  milch: (x) => `Noch ${zahl(x)} Portion${x > 1 ? 'en' : ''} Milch, Joghurt oder Käse – gut für Knochen und Zähne.`,
  fleisch: () => 'Fleisch, Fisch oder Ei fehlt noch – Bohnen oder Linsen gehen auch.',
  fett: () => 'Ein Löffel Öl im Salat oder Butter aufs Brot – auch das gehört dazu.',
};

// Positiver Hinweis: was fehlt am meisten?
export function tipp(n) {
  const offen = GRUPPEN.filter((g) => g.id !== 'extras' && (n[g.id] || 0) < g.ziel)
    .sort((a, b) => (b.ziel - (n[b.id] || 0)) / b.ziel - (a.ziel - (n[a.id] || 0)) / a.ziel || b.ziel - a.ziel);
  const t = offen[0];
  return t ? TIPPS[t.id](t.ziel - (n[t.id] || 0)) : 'Deine Pyramide ist heute komplett. Stark!';
}

export function lob(gesamt) {
  if (gesamt >= ZIEL_GESAMT) return 'Komplett – super ausgewogen!';
  if (gesamt >= 18) return 'Super ausgewogen heute';
  if (gesamt >= 10) return 'Gut dabei – der Tag ist noch nicht vorbei';
  if (gesamt > 0) return 'Guter Anfang';
  return 'Der Tag fängt gerade erst an';
}

// Wochenrückblick: nur Gelungenes + eine Idee
export function woche(rows, tage) {
  const proTag = tage.map((d) => summen(rows, d));
  const mitDaten = proTag.filter((n) => Object.values(n).some((x) => x > 0));
  const gut = [];
  if (!mitDaten.length) return { gut, idee: null, tage: mitDaten.length };
  const voll = (id) => mitDaten.filter((n) => n[id] >= GRUPPE[id].ziel).length;
  const kandidaten = [
    ['trinken', (k) => `Trinken: ${k} von ${mitDaten.length} Tagen voll`, 'Deine Flasche wirkt.'],
    ['gemuese', (k) => `Gemüse & Obst: ${k} Tage voll`, 'Bunte Brotdose – klasse.'],
    ['getreide', (k) => `Brot & Nudeln: ${k} Tage voll`, 'Genug Energie für Sport und Schule.'],
    ['milch', (k) => `Milch & Käse: ${k} Tage voll`, 'Gut für Knochen und Zähne.'],
  ];
  for (const [id, t, s] of kandidaten) { const k = voll(id); if (k >= Math.max(1, Math.ceil(mitDaten.length / 2))) gut.push({ id, titel: t(k), text: s }); }
  const suess = mitDaten.filter((n) => n.extras <= 1).length;
  if (suess >= Math.ceil(mitDaten.length / 2)) gut.push({ id: 'extras', titel: 'Süßes gut eingeplant', text: `An ${suess} Tagen genau richtig.` });
  // Idee: Gruppe mit dem niedrigsten Anteil
  const anteil = GRUPPEN.filter((g) => g.id !== 'extras').map((g) => ({ g, a: mitDaten.reduce((s, n) => s + Math.min(n[g.id] / g.ziel, 1), 0) / mitDaten.length }))
    .sort((x, y) => x.a - y.a)[0];
  const IDEEN = {
    trinken: ['Mehr trinken', 'Eine eigene Trinkflasche für die Schule'],
    gemuese: ['Mehr Gemüse', 'Rohkost in die Brotdose – Möhre, Gurke oder Paprika'],
    getreide: ['Mehr Vollkorn', 'Vollkornbrot oder Haferflocken zum Frühstück'],
    milch: ['Mehr Milch & Käse', 'Joghurt oder Käsewürfel als Snack'],
    fleisch: ['Eiweiß', 'Mal Fisch, Ei oder Linsen auf den Plan'],
    fett: ['Gutes Öl', 'Salat mit Öl-Dressing'],
  };
  const idee = anteil && anteil.a < 0.8 ? { id: anteil.g.id, titel: IDEEN[anteil.g.id][0], text: IDEEN[anteil.g.id][1] } : null;
  return { gut, idee, tage: mitDaten.length };
}
