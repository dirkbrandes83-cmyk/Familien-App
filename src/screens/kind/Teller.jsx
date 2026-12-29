// „Mein Teller“ – Emils Ernährungspyramide in Hand-Portionen.
// Nur das Kind sieht und ändert seine Einträge; Eltern lesen nur mit, wenn es teilt.
import { useState } from 'react';
import { supabase, run, useTable } from '../../data.js';
import { Icon, Sheet } from '../../ui.jsx';
import { addDays, shortLabel } from '../../lib/dates.js';
import { GRUPPEN, GRUPPE, REIHEN, MAHLZEITEN, KLASSIKER, ZIEL_GESAMT, mahlzeitJetzt, summen, bausteine, zahl, tipp, lob, woche } from '../../lib/teller.js';

function GIcon({ g, size = 20, farbe = '#fff' }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={farbe} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={g.icon} /></svg>;
}

// Pyramide aus Bausteinen (auch für die Eltern-Ansicht)
export function Pyramide({ n, klein = false }) {
  return (
    <div className={`tl-pyr${klein ? ' klein' : ''}`} aria-hidden="true">
      {REIHEN.map((reihe, i) => (
        <div key={i} className="tl-reihe">
          {reihe.flatMap(([id, k]) => Array.from({ length: k }, (_, j) => {
            const g = GRUPPE[id];
            const v = Math.max(0, Math.min(1, (n[id] || 0) - j));
            return (
              <span key={`${id}${j}`} className="tl-stein" style={{ borderColor: g.col, background: v >= 1 ? g.col : v > 0 ? `linear-gradient(90deg, ${g.col} 50%, #fff 50%)` : '#fff' }} />
            );
          }))}
        </div>
      ))}
    </div>
  );
}

// Mini-Pyramide (Wochenübersicht): Füllhöhe nach Anteil
function MiniPyr({ anteil }) {
  const f = Math.min(anteil, 1);
  const y = 34 - 32 * f, h = 18 * f;
  const farbe = f >= 0.85 ? '#15803D' : f >= 0.6 ? '#65A30D' : f > 0 ? '#CA8A04' : 'transparent';
  return (
    <svg width="40" height="36" viewBox="0 0 40 36" aria-hidden="true">
      <path d="M20 2 L38 34 H2 Z" fill="#F5F5F4" stroke="#E7E5E4" />
      {f > 0 && <path d={`M${20 - h} ${y} L${20 + h} ${y} L38 34 H2 Z`} fill={farbe} />}
    </svg>
  );
}

export default function Teller({ ctx }) {
  const { me, day } = ctx;
  const tab = useTable('teller');
  const frei = useTable('teller_freigabe', (r) => r.member_id);
  const [ansicht, setAnsicht] = useState('heute');
  const [eintragen, setEintragen] = useState(false);
  const [schritt, setSchrittRoh] = useState(() => { try { return localStorage.getItem('teller-schritt') === '0.5' ? 0.5 : 1; } catch { return 1; } });
  const setSchritt = (x) => { setSchrittRoh(x); try { localStorage.setItem('teller-schritt', String(x)); } catch { /* egal */ } };
  const rows = tab.rows.filter((r) => r.member_id === me.id);
  const n = summen(rows, day);
  const gesamt = bausteine(n);

  const plus = async (id) => {
    const neu = await run(supabase.from('teller').insert({ member_id: me.id, datum: day, gruppe: id, menge: schritt, mahlzeit: mahlzeitJetzt() }).select('id'), ctx.fail);
    if (!neu) return;
    tab.reload();
    const voll = (n[id] || 0) < GRUPPE[id].ziel && (n[id] || 0) + schritt >= GRUPPE[id].ziel && id !== 'extras';
    ctx.sagMitUndo(voll ? `${GRUPPE[id].name} ist voll!` : `+${zahl(schritt)} ${GRUPPE[id].name}`, () => weg(neu.map((r) => r.id)));
  };
  const weg = async (ids) => {
    const ok = await run(supabase.from('teller').delete().in('id', ids), ctx.fail);
    if (ok) tab.reload();
  };

  const loeschen = async (m, rs) => {
    await weg(rs.map((r) => r.id));
    const kopie = rs.map(({ member_id, datum, mahlzeit, gruppe, menge }) => ({ member_id, datum, mahlzeit, gruppe, menge }));
    ctx.sagMitUndo(`${m} gelöscht`, async () => { if (await run(supabase.from('teller').insert(kopie), ctx.fail)) tab.reload(); });
  };

  if (ansicht === 'woche') return <Woche ctx={ctx} rows={rows} frei={frei} zurueck={() => setAnsicht('heute')} />;
  if (ansicht === 'hand') return <Hand zurueck={() => setAnsicht('heute')} />;

  const heute = rows.filter((r) => r.datum === day);
  const proMahlzeit = MAHLZEITEN.map((m) => ({ m, rs: heute.filter((r) => r.mahlzeit === m) })).filter((x) => x.rs.length);

  return (
    <>
      <div className="tl-kopf">
        <div className="seg" role="group" aria-label="Ansicht">
          <button className="on" aria-pressed="true">Heute</button>
          <button onClick={() => setAnsicht('woche')}>Woche</button>
          <button onClick={() => setAnsicht('hand')}>Hand-Maß</button>
        </div>
      </div>
      <section className="card tl-karte">
        <Pyramide n={n} />
        <div className="tl-stand"><b>{zahl(gesamt)} von {ZIEL_GESAMT} Bausteinen</b><span>{lob(gesamt)}</span></div>
      </section>
      <div className="tl-schritt">
        <span className="h-label">Tippen =</span>
        <div className="seg" role="group" aria-label="Wie viel zählt ein Tipp?">
          <button className={schritt === 1 ? 'on' : ''} aria-pressed={schritt === 1} onClick={() => setSchritt(1)}>1 Hand</button>
          <button className={schritt === 0.5 ? 'on' : ''} aria-pressed={schritt === 0.5} onClick={() => setSchritt(0.5)}>½ Hand</button>
        </div>
      </div>
      <div className="tl-raster">
        {GRUPPEN.map((g) => {
          const k = n[g.id] || 0;
          const voll = k >= g.ziel;
          const stand = g.id === 'extras' ? (k === 0 ? '1 ist eingeplant' : k <= 1 ? 'Genossen ✓' : `${zahl(k)} heute`) : `${zahl(k)} von ${g.ziel}${voll ? ' ✓' : ''}`;
          return (
            <button key={g.id} className="tl-gruppe" style={{ borderColor: voll ? g.col : undefined, background: voll ? g.hell : undefined }} onClick={() => plus(g.id)} aria-label={`${g.name}: ${schritt === 1 ? 'eine' : 'eine halbe'} Portion dazu. Bisher ${zahl(k)} von ${g.ziel}.`}>
              <span className="tl-ic" style={{ background: g.col }}><GIcon g={g} /></span>
              <span className="tl-txt"><b>{g.name}</b><span>{stand}</span></span>
            </button>
          );
        })}
        <button className="tl-gruppe tl-mahl" onClick={() => setEintragen(true)}><Icon name="plus" size={20} />Mahlzeit</button>
      </div>
      <div className="tl-tipp"><Icon name="bulb" size={20} /><span>{tipp(n)}</span></div>
      {proMahlzeit.length > 0 && (
        <section className="card tight">
          <div className="h-label" style={{ padding: '12px 0 4px' }}>Heute eingetragen</div>
          {proMahlzeit.map(({ m, rs }) => {
            const je = {};
            for (const r of rs) je[r.gruppe] = (je[r.gruppe] || 0) + Number(r.menge);
            return (
              <div key={m} className="tl-eintrag">
                <span className="tl-m">{m}</span>
                <span className="tl-punkte">
                  {Object.entries(je).map(([id, x]) => <span key={id} className="tl-pill" style={{ background: GRUPPE[id].hell, color: GRUPPE[id].col }}>{zahl(x)} {GRUPPE[id].kurz}</span>)}
                </span>
                <button className="icon-btn" aria-label={`${m} löschen`} onClick={() => loeschen(m, rs)}><Icon name="x" size={18} /></button>
              </div>
            );
          })}
        </section>
      )}
      {eintragen && <Eintragen ctx={ctx} onClose={() => setEintragen(false)} fertig={(ids, mahl) => { tab.reload(); setEintragen(false); ctx.sagMitUndo(`${mahl} eingetragen`, () => weg(ids)); }} />}
    </>
  );
}

function Eintragen({ ctx, onClose, fertig }) {
  const [mahl, setMahl] = useState(mahlzeitJetzt());
  const [m, setM] = useState({});
  const [busy, setBusy] = useState(false);
  const summe = Object.values(m).reduce((s, x) => s + x, 0);
  const setze = (id, x) => setM((cur) => ({ ...cur, [id]: Math.max(0, Math.min(10, x)) }));
  const speichern = async () => {
    const zeilen = Object.entries(m).filter(([, x]) => x > 0).map(([gruppe, menge]) => ({ member_id: ctx.me.id, datum: ctx.day, mahlzeit: mahl, gruppe, menge }));
    if (!zeilen.length) return;
    setBusy(true);
    const neu = await run(supabase.from('teller').insert(zeilen).select('id'), ctx.fail);
    setBusy(false);
    if (neu) fertig(neu.map((r) => r.id), mahl);
  };
  return (
    <Sheet title="Was gab’s?" onClose={onClose} actions={
      <>
        <button className="btn" disabled={!summe || busy} onClick={speichern}>{summe ? `${zahl(summe)} ${summe === 1 ? "Baustein" : "Bausteine"} eintragen · ${mahl}` : 'Erst etwas auswählen'}</button>
        <div className="small" style={{ textAlign: 'center' }}>Halbe Hände gehen auch: einfach noch mal auf + tippen.</div>
      </>
    }>
      <div className="tl-chips" role="group" aria-label="Mahlzeit">
        {MAHLZEITEN.map((x) => <button key={x} className={`chip${mahl === x ? ' on' : ''}`} aria-pressed={mahl === x} onClick={() => setMahl(x)}>{x}</button>)}
      </div>
      <div className="h-label">Schnell: deine Klassiker</div>
      <div className="tl-klassiker">
        {KLASSIKER.map((k) => (
          <button key={k.name} className="tl-kl" onClick={() => setM({ ...k.m })}>
            <b>{k.name}</b>
            <span className="tl-dots">{Object.keys(k.m).map((id) => <i key={id} style={{ background: GRUPPE[id].col }} />)}</span>
          </button>
        ))}
      </div>
      <div className="h-label">Oder einzeln – wie viele Hände?</div>
      <div className="tl-stepper-liste">
        {GRUPPEN.map((g) => {
          const x = m[g.id] || 0;
          return (
            <div key={g.id} className="tl-step">
              <i style={{ background: g.col }} aria-hidden="true" />
              <span className="tl-sname">{g.name}</span>
              <button className="tl-pm" aria-label={`${g.name}: eine halbe Hand weniger`} disabled={!x} onClick={() => setze(g.id, x - 0.5)}>−</button>
              <span className="tl-wert">{zahl(x)}</span>
              <button className="tl-pm" aria-label={`${g.name}: eine halbe Hand mehr`} onClick={() => setze(g.id, x + 0.5)}>+</button>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

function Woche({ ctx, rows, frei, zurueck }) {
  const tage = Array.from({ length: 7 }, (_, i) => addDays(ctx.day, i - 6));
  const w = woche(rows, tage);
  const teilen = !!frei.rows.find((r) => r.member_id === ctx.me.id)?.teilen;
  const umschalten = async () => {
    const ok = await run(supabase.from('teller_freigabe').upsert({ member_id: ctx.me.id, teilen: !teilen }), ctx.fail);
    if (ok) { frei.reload(); ctx.say(!teilen ? 'Mama und Papa sehen jetzt deinen Teller' : 'Dein Teller ist wieder nur für dich'); }
  };
  const wunsch = async () => {
    if (!w.idee) return;
    const row = await run(supabase.from('meal_wishes').insert({ who: ctx.me.id, title: w.idee.text }).select('id').single(), ctx.fail);
    if (row?.id) { supabase.functions.invoke('mitteilungen', { body: { art: 'wunsch', id: row.id } }).catch(() => {}); ctx.say('Wunsch ist angekommen'); }
  };
  return (
    <>
      <Zurueck onClick={zurueck} titel="Meine Woche" />
      <section className="card tl-woche">
        {tage.map((d, i) => {
          const n = summen(rows, d);
          return (
            <div key={d} className="tl-tag">
              <MiniPyr anteil={bausteine(n) / ZIEL_GESAMT} />
              <span className={i === 6 ? 'heute' : ''}>{i === 6 ? 'Heute' : shortLabel(d).split(' ')[0]}</span>
            </div>
          );
        })}
      </section>
      {w.tage === 0 && <div className="sub">Sobald du ein paar Tage eingetragen hast, siehst du hier, was richtig gut lief.</div>}
      {w.gut.length > 0 && (
        <>
          <div className="h-label tl-label">Das lief richtig gut</div>
          {w.gut.map((g) => (
            <div key={g.id} className="tl-gut">
              <span className="tl-ic" style={{ background: GRUPPE[g.id].col }}><Icon name="check" size={20} /></span>
              <span className="tl-txt"><b>{g.titel}</b><span>{g.text}</span></span>
            </div>
          ))}
        </>
      )}
      {w.idee && (
        <>
          <div className="h-label tl-label">Idee für nächste Woche</div>
          <div className="tl-tipp spalte">
            <span><b>{w.idee.titel}:</b> {w.idee.text}</span>
            <button className="btn small tl-gruen" onClick={wunsch}>Als Wunsch an Mama & Papa</button>
          </div>
        </>
      )}
      <section className="card">
        <div className="card-head">
          <div className="card-title">Mit Mama & Papa teilen</div>
          <button role="switch" aria-checked={teilen} className={`tl-switch${teilen ? ' an' : ''}`} onClick={umschalten} aria-label="Teller mit Mama und Papa teilen"><span /></button>
        </div>
        <div className="sub">{teilen ? 'Mama und Papa können deine Pyramide sehen, aber nichts ändern.' : 'Gerade siehst nur du deinen Teller.'}</div>
      </section>
    </>
  );
}

function Zurueck({ onClick, titel }) {
  return (
    <div className="tl-zurueck">
      <button className="icon-btn" onClick={onClick} aria-label="Zurück zu Heute"><Icon name="left" size={22} /></button>
      <h2>{titel}</h2>
    </div>
  );
}

const HAND = [
  ['trinken', 'Getränk = 1 Glas', 'Wasser, Tee oder Saftschorle. 6 Gläser am Tag.'],
  ['gemuese', 'Obst & Gemüse = 1 Hand', 'Ein Apfel, eine Möhre, zwei Hände Salat.'],
  ['getreide', 'Brot & Nudeln = 1 Hand', 'Eine Scheibe Brot so groß wie deine Hand.'],
  ['milch', 'Milch & Käse = 1 Portion', 'Ein Glas Milch, ein Becher Joghurt, eine Scheibe Käse.'],
  ['fleisch', 'Fleisch & Fisch = Handfläche', 'Ohne Finger – so groß wie deine Handfläche.'],
  ['extras', 'Süßes = 1 Hand voll', 'Was in deine Hand passt. Ein Mal am Tag.'],
];

function Hand({ zurueck }) {
  return (
    <>
      <Zurueck onClick={zurueck} titel="Deine Hand ist das Maß" />
      <div className="sub">Deine Hand wächst mit dir. Deshalb passt die Portion immer genau zu dir – ohne Waage, ohne Zählen.</div>
      {HAND.map(([id, t, s]) => (
        <div key={id} className="tl-gut">
          <span className="tl-ic gross" style={{ background: GRUPPE[id].hell }}><GIcon g={GRUPPE[id]} size={26} farbe={GRUPPE[id].col} /></span>
          <span className="tl-txt"><b>{t}</b><span>{s}</span></span>
        </div>
      ))}
      <section className="card">
        <div className="card-title">Warum eine Pyramide?</div>
        <div className="sub">Unten steht, wovon du viel brauchst: Trinken, Gemüse, Obst, Brot. Je weiter oben, desto weniger. Ganz oben wohnt Süßes – ein Baustein am Tag gehört einfach dazu.</div>
        <div className="small">Nach der Ernährungspyramide des Bundeszentrums für Ernährung (BZfE).</div>
      </section>
    </>
  );
}
