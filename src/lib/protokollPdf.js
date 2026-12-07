// Protokoll als echtes PDF (A4), ohne Druckdialog – funktioniert auch in der Home-Bildschirm-App auf iPhone/iPad.
// jsPDF wird erst beim Export nachgeladen.

const AKZENT = [67, 56, 202]; // Indigo wie der Arbeitsmodus
const TINTE = [28, 25, 23];
const GRAU = [87, 83, 78];
const HELL = [120, 113, 108];
const LINIE = [231, 229, 228];
const FLAECHE = [245, 245, 244];
const GRUEN = [21, 128, 61];
const GRUEN_BG = [240, 253, 244];
const GELB = [161, 98, 7];
const GELB_BG = [254, 249, 195];

const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const datumLang = (d) => { if (!d) return ''; const [y, m, t] = d.split('-').map(Number); const x = new Date(y, m - 1, t, 12); return `${WD[x.getDay()]}, ${t}. ${MON[m - 1]} ${y}`; };
const datumKurz = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(2, 4)}` : '');
const liste = (s) => String(s || '').split(/[,;]+/).map((x) => x.trim()).filter(Boolean);

// Standardschrift kann nur Windows-1252: Umlaute, „“ – € gehen, Emojis nicht
const CP1252 = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
export function sauber(s) {
  return String(s ?? '')
    .replace(/[→⇒]/g, '->').replace(/[←]/g, '<-').replace(/[✓✔]/g, 'x').replace(/[·]/g, '·')
    .replace(/[‐-‒]/g, '-').replace(/ /g, ' ')
    .split('').filter((c) => c === '\n' || c.charCodeAt(0) < 256 || CP1252.has(c)).join('')
    .replace(/[ \t]+\n/g, '\n');
}

export async function protokollPdf({ kopf, tops, ichName = 'ich', artName = '' }) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, L = 20, R = 190, B = 276;
  const breite = R - L;
  let y = 0;
  const wer = (w) => (!w || w === 'ich' ? ichName : w);
  const farbe = (c, art = 'text') => (art === 'text' ? doc.setTextColor(...c) : art === 'fill' ? doc.setFillColor(...c) : doc.setDrawColor(...c));
  const schrift = (gr, stil = 'normal', c = TINTE) => { doc.setFont('helvetica', stil); doc.setFontSize(gr); farbe(c); };
  const zeilenH = (gr) => gr * 0.3528 * 1.35; // pt → mm mit Zeilenabstand
  const neueSeite = () => { doc.addPage(); y = 22; };
  const platz = (h) => { if (y + h > B) neueSeite(); };
  const absatz = (text, { gr = 10.5, stil = 'normal', c = TINTE, x = L, w = breite, nach = 1.5 } = {}) => {
    schrift(gr, stil, c);
    const zeilen = doc.splitTextToSize(sauber(text), w);
    const zh = zeilenH(gr);
    for (const z of zeilen) { platz(zh); doc.text(z, x, y + zh * 0.75); y += zh; }
    y += nach;
  };

  // ── Kopf ─────────────────────────────────────────────
  farbe(AKZENT, 'fill'); doc.rect(0, 0, W, 6, 'F');
  y = 20;
  schrift(9, 'bold', AKZENT);
  doc.text(sauber(`PROTOKOLL${artName ? ` · ${artName.toUpperCase()}` : ''}`), L, y, { charSpace: 0.4 });
  y += 4;
  absatz(kopf.titel || 'Protokoll', { gr: 20, stil: 'bold', nach: 0.5 });
  absatz(datumLang(kopf.datum), { gr: 11, c: GRAU, nach: 5 });

  // Meta-Kasten
  const da = liste(kopf.teilnehmer), weg = liste(kopf.abwesend);
  const meta = [['Anwesend', da.join(', ')], ['Abwesend', weg.join(', ')], ['Protokoll', kopf.protokollant ? wer(kopf.protokollant) : '']].filter(([, v]) => v);
  const nBeschl = tops.reduce((n, t) => n + t.beschluesse.filter((b) => b.text.trim()).length, 0);
  const alleAuf = tops.flatMap((t, i) => t.aufgaben.filter((a) => a.text.trim()).map((a) => ({ ...a, top: i + 1 })));
  meta.push(['Umfang', `${tops.length} TOP${tops.length === 1 ? '' : 's'} · ${nBeschl} Beschl${nBeschl === 1 ? 'uss' : 'üsse'} · ${alleAuf.length} Aufgabe${alleAuf.length === 1 ? '' : 'n'}`]);
  schrift(10);
  const metaZeilen = meta.map(([k, v]) => [k, doc.splitTextToSize(sauber(v), breite - 38)]);
  const metaH = metaZeilen.reduce((h, [, z]) => h + z.length * zeilenH(10), 0) + 8 + (metaZeilen.length - 1) * 1.2;
  farbe(FLAECHE, 'fill'); doc.roundedRect(L, y, breite, metaH, 3, 3, 'F');
  let my = y + 4;
  for (const [k, z] of metaZeilen) {
    schrift(8.5, 'bold', HELL); doc.text(k.toUpperCase(), L + 5, my + zeilenH(10) * 0.75, { charSpace: 0.3 });
    schrift(10, 'normal', TINTE);
    z.forEach((zeile, i) => doc.text(zeile, L + 33, my + zeilenH(10) * (0.75 + i)));
    my += z.length * zeilenH(10) + 1.2;
  }
  y += metaH + 8;

  // ── TOPs ─────────────────────────────────────────────
  tops.forEach((t, i) => {
    platz(24);
    // Nummer
    farbe(AKZENT, 'fill'); doc.circle(L + 3.6, y + 3.4, 3.6, 'F');
    schrift(9.5, 'bold', [255, 255, 255]); doc.text(String(i + 1), L + 3.6, y + 4.6, { align: 'center' });
    // Titel
    schrift(13, 'bold');
    const tz = doc.splitTextToSize(sauber(t.titel || 'Ohne Titel'), breite - 12);
    tz.forEach((z, j) => doc.text(z, L + 10, y + 4.8 + j * zeilenH(13)));
    y += Math.max(8, tz.length * zeilenH(13) + 2.5);
    // Schlagworte + Status als Pillen
    const pillen = [...(t.status === 'vertagt' ? [['vertagt', GELB_BG, GELB]] : []), ...(t.status === 'erledigt' ? [['erledigt', GRUEN_BG, GRUEN]] : []), ...t.schlagworte.map((s) => [`#${s}`, FLAECHE, GRAU])];
    if (pillen.length) {
      let px = L + 10;
      schrift(8, 'bold');
      for (const [txt, bg, fg] of pillen) {
        const s = sauber(txt); const pw = doc.getTextWidth(s) + 5;
        if (px + pw > R) { px = L + 10; y += 6; }
        farbe(bg, 'fill'); doc.roundedRect(px, y, pw, 4.8, 2.4, 2.4, 'F');
        farbe(fg); doc.text(s, px + 2.5, y + 3.4);
        px += pw + 2;
      }
      y += 7.5;
    }
    if (t.notizen.trim()) absatz(t.notizen.trim(), { x: L + 10, w: breite - 10, nach: 2.5 });
    // Beschlüsse
    for (const b of t.beschluesse.filter((x) => x.text.trim())) {
      schrift(10.5, 'normal');
      const z = doc.splitTextToSize(sauber(b.text), breite - 18);
      const h = z.length * zeilenH(10.5) + 9;
      platz(h);
      farbe(GRUEN_BG, 'fill'); doc.roundedRect(L + 10, y, breite - 10, h, 2, 2, 'F');
      farbe(GRUEN, 'fill'); doc.rect(L + 10, y, 1.2, h, 'F');
      schrift(7.5, 'bold', GRUEN); doc.text('BESCHLUSS', L + 15, y + 4.2, { charSpace: 0.4 });
      schrift(10.5, 'normal');
      z.forEach((zeile, j) => doc.text(zeile, L + 15, y + 8.6 + j * zeilenH(10.5)));
      y += h + 2.5;
    }
    // Aufgaben
    for (const a of t.aufgaben.filter((x) => x.text.trim())) {
      schrift(10.5, 'normal');
      const z = doc.splitTextToSize(sauber(a.text), breite - 18);
      const h = z.length * zeilenH(10.5) + zeilenH(9) + 1;
      platz(h);
      farbe(GRAU, 'draw'); doc.setLineWidth(0.35); doc.roundedRect(L + 11, y + 1.1, 3.4, 3.4, 0.7, 0.7, 'S');
      if (a.erledigt_at) { farbe(GRUEN, 'draw'); doc.setLineWidth(0.6); doc.line(L + 11.7, y + 2.9, L + 12.6, y + 3.9); doc.line(L + 12.6, y + 3.9, L + 14, y + 1.8); }
      schrift(10.5, 'normal');
      z.forEach((zeile, j) => doc.text(zeile, L + 17, y + 4 + j * zeilenH(10.5)));
      schrift(9, 'normal', HELL);
      doc.text(sauber([wer(a.wer), a.frist && `bis ${datumKurz(a.frist)}`].filter(Boolean).join(' · ')), L + 17, y + 4 + z.length * zeilenH(10.5));
      y += h + 2;
    }
    y += 3;
    if (i < tops.length - 1) { if (y + 30 > B) neueSeite(); else { farbe(LINIE, 'draw'); doc.setLineWidth(0.3); doc.line(L + 10, y, R, y); y += 6; } }
  });

  // ── Freie Notizen ────────────────────────────────────
  if (kopf.text?.trim()) {
    y += 4; platz(16);
    schrift(9, 'bold', AKZENT); doc.text('WEITERE NOTIZEN', L, y + 3, { charSpace: 0.4 }); y += 7;
    absatz(kopf.text.trim());
  }

  // ── Aufgabenübersicht ────────────────────────────────
  if (alleAuf.length) {
    y += 6; platz(24);
    schrift(9, 'bold', AKZENT); doc.text('AUFGABEN AUF EINEN BLICK', L, y + 3, { charSpace: 0.4 }); y += 7;
    const sp = [L, L + 96, L + 140, L + 160]; // Aufgabe | Wer | Bis | TOP
    farbe(FLAECHE, 'fill'); doc.rect(L, y, breite, 7, 'F');
    schrift(8.5, 'bold', GRAU);
    ['Aufgabe', 'Wer', 'Bis', 'TOP'].forEach((k, j) => doc.text(k, sp[j] + 2, y + 4.8));
    y += 7;
    for (const a of [...alleAuf].sort((p, q) => String(p.frist || '9').localeCompare(String(q.frist || '9')))) {
      schrift(10, 'normal');
      const z = doc.splitTextToSize(sauber(a.text), 90);
      const wz = doc.splitTextToSize(sauber(wer(a.wer)), 40);
      const h = Math.max(z.length, wz.length) * zeilenH(10) + 3;
      platz(h);
      z.forEach((zeile, j) => doc.text(zeile, sp[0] + 2, y + 4.2 + j * zeilenH(10)));
      wz.forEach((zeile, j) => doc.text(zeile, sp[1] + 2, y + 4.2 + j * zeilenH(10)));
      doc.text(a.frist ? datumKurz(a.frist) : '–', sp[2] + 2, y + 4.2);
      doc.text(String(a.top), sp[3] + 2, y + 4.2);
      y += h;
      farbe(LINIE, 'draw'); doc.setLineWidth(0.25); doc.line(L, y, R, y);
    }
  }

  // ── Fußzeile auf jeder Seite ─────────────────────────
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    doc.setPage(p);
    farbe(LINIE, 'draw'); doc.setLineWidth(0.3); doc.line(L, 283, R, 283);
    schrift(8.5, 'normal', HELL);
    doc.text(sauber(`${kopf.titel || 'Protokoll'} · ${datumKurz(kopf.datum)}`), L, 288);
    doc.text(`Seite ${p} von ${n}`, R, 288, { align: 'right' });
  }
  doc.setProperties({ title: sauber(`Protokoll ${kopf.titel} ${kopf.datum}`), author: sauber(ichName), creator: 'Familien-App' });
  return doc.output('blob');
}

export const pdfName = (kopf) => `Protokoll ${String(kopf.titel || '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Sitzung'} ${kopf.datum ? `${kopf.datum.slice(8, 10)}.${kopf.datum.slice(5, 7)}.${kopf.datum.slice(0, 4)}` : ''}.pdf`.replace(/\s+/g, ' ').replace(' .pdf', '.pdf');
