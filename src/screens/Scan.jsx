import { useState } from 'react';
import { supabase, run } from '../data.js';
import { Icon, Sheet, Check } from '../ui.jsx';
import { shortLabel } from '../lib/dates.js';

// Elternbrief scannen: Foto/PDF → Vorschläge prüfen → übernehmen.

export async function fileToPayload(file) {
  if (file.type === 'application/pdf') {
    if (file.size > 8_000_000) throw new Error('Das PDF ist zu groß (max. 8 MB).');
    return { media_type: 'application/pdf', data: await toB64(file) };
  }
  // Fotos verkleinern: schneller, günstiger, gleich gut lesbar
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error('Das Bild konnte nicht gelesen werden.');
  const max = 1800;
  const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * f);
  c.height = Math.round(bmp.height * f);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  return { media_type: 'image/jpeg', data: await toB64(blob) };
}
function toB64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}

const valid = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
const time = (t) => (/^\d{2}:\d{2}$/.test(t || '') ? t : null);
const whoOf = (w) => (w === 'jonte' || w === 'emil' ? [w] : w === 'eltern' ? ['dirk', 'catrin'] : ['jonte', 'emil']);
const kidsOf = (k) => (k === 'jonte' || k === 'emil' ? [k] : ['jonte', 'emil']);

// vorab: fertiges Scan-Ergebnis (z. B. vom Kurzbefehl, aus scan_inbox) → direkt prüfen; onSaved: danach erledigt melden
const itemsAus = (data) => [
  ...data.termine.filter((t) => valid(t.datum)).map((t, i) => ({ key: `t${i}`, kind: 'termin', on: true, text: t.titel, date: t.datum, from: time(t.von), to: time(t.bis), who: t.wer })),
  ...data.mitbringen.filter((t) => valid(t.datum)).map((t, i) => ({ key: `m${i}`, kind: 'mit', on: true, text: t.text, date: t.datum, who: t.kind })),
  ...data.fristen.filter((t) => valid(t.datum)).map((t, i) => ({ key: `f${i}`, kind: 'frist', on: true, text: t.text, date: t.datum, who: 'eltern' })),
];
export default function Scan({ ctx, onClose, vorab, onSaved }) {
  const [step, setStep] = useState(vorab ? 'review' : 'pick'); // pick | busy | review | done
  const [err, setErr] = useState('');
  const [res, setRes] = useState(vorab ?? null);
  const [items, setItems] = useState(() => (vorab ? itemsAus(vorab) : []));

  const pick = async (file) => {
    if (!file) return;
    setErr(''); setStep('busy');
    try {
      const payload = await fileToPayload(file);
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('Das Auslesen dauert zu lange. Bitte später noch einmal versuchen.')), 100000));
      const { data, error } = await Promise.race([supabase.functions.invoke('brief-scan', { body: payload }), timeout]);
      if (error) {
        let msg = 'Der Scan hat nicht geklappt.';
        try { msg = (await error.context.json()).error || msg; } catch { /* Standardtext */ }
        throw new Error(msg);
      }
      setRes(data);
      setItems(itemsAus(data));
      setStep('review');
    } catch (e) {
      setErr(e.message);
      setStep('pick');
    }
  };

  const set = (key, p) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const save = async () => {
    const on = items.filter((x) => x.on && x.text.trim() && valid(x.date));
    // Tonnenreinigung gehört nicht in den Kalender, sondern zu Zuhause → Müll
    const tonne = (x) => x.kind === 'termin' && /tonnen\s*-?\s*reinigung|reinigung der (bio|müll|rest|papier)?tonne/i.test(x.text);
    const muell = ctx.data.settings?.rows.find((r) => r.key === 'muell')?.value;
    const reinigung = muell ? on.filter(tonne).map((x) => x.date) : [];
    const events = on.filter((x) => x.kind === 'termin' && !(muell && tonne(x))).map((x) => ({
      title: x.text.trim(),
      kind: 'termin',
      who: whoOf(x.who),
      start_date: x.date,
      all_day: !x.from,
      from_time: x.from,
      to_time: x.to,
      note: res.zusammenfassung ? `Aus Elternbrief: ${res.zusammenfassung}`.slice(0, 1000) : 'Aus Elternbrief',
      src: 'scan', created_by: ctx.me.id,
    }));
    const packs = on.filter((x) => x.kind === 'mit').flatMap((x) => kidsOf(x.who).map((kid) => ({ kid, on_date: x.date, art: 'mit', text: x.text.trim(), by_who: ctx.me.id })));
    // Fristen werden Aufgaben unter „Erledigen“ (mit Frist und Abend-Mitteilung)
    const typOf = (t) => (/unterschreib|ausfüll|zettel|formular|anmeld|rückmeld|abgeb/i.test(t) ? 'ausfuellen' : /überweis|bezahl|geld|€|euro|kasse/i.test(t) ? 'ueberweisen' : /anruf|melden bei/i.test(t) ? 'anrufen' : 'sonstiges');
    const todos = on.filter((x) => x.kind === 'frist').map((x) => ({ typ: typOf(x.text), title: x.text.trim(), due: x.date, for_who: res.fuer === 'jonte' || res.fuer === 'emil' ? res.fuer : null, by_who: ctx.me.id }));
    let ok = true;
    if (todos.length) ok = !!(await run(supabase.from('todo_inbox').insert(todos), ctx.fail)) && ok;
    if (events.length) ok = !!(await run(supabase.from('events').insert(events), ctx.fail)) && ok;
    if (packs.length) ok = !!(await run(supabase.from('pack_items').insert(packs), ctx.fail)) && ok;
    if (reinigung.length) {
      ok = !!(await run(supabase.from('settings').update({ value: { ...muell, cleaning_dates: [...new Set([...(muell.cleaning_dates || []), ...reinigung])].sort() } }).eq('key', 'muell'), ctx.fail)) && ok;
    }
    if (ok) { ctx.say(`${on.length} ${on.length === 1 ? 'Eintrag' : 'Einträge'} übernommen`); if (onSaved) await onSaved(); onClose(); }
  };

  const label = { termin: 'Termin', mit: 'Mitbringen', frist: 'Frist' };
  const whoText = (w) => ({ jonte: 'Jonte', emil: 'Emil', beide: 'beide Kinder', eltern: 'Eltern', unklar: 'unklar' }[w] ?? w);
  const chosen = items.filter((x) => x.on).length;

  return (
    <Sheet title="Elternbrief scannen" onClose={onClose}
      actions={step === 'review' && <>
        <button className="btn" onClick={save} disabled={!chosen && !onSaved}>{chosen ? `${chosen} übernehmen` : onSaved ? 'Erledigt' : 'Nichts ausgewählt'}</button>
        {onSaved && <button className="ein-del" onClick={async () => { await onSaved(); ctx.say('Scan verworfen'); onClose(); }}><Icon name="trash" size={16} />Verwerfen</button>}
      </>}>
      {step === 'pick' && (
        <>
          <div className="sub">Foto vom Brief machen oder ein PDF wählen. Die KI schlägt Termine, Mitbringen und Fristen vor – du prüfst, bevor etwas übernommen wird. Das Bild wird nicht gespeichert.</div>
          <label className="btn" style={{ position: 'relative' }}>
            <Icon name="upload" size={18} />Foto aufnehmen
            <input type="file" accept="image/*" capture="environment" onChange={(e) => pick(e.target.files[0])} style={{ position: 'absolute', inset: 0, opacity: 0 }} />
          </label>
          <label className="btn ghost" style={{ position: 'relative' }}>
            Foto oder PDF auswählen
            <input type="file" accept="image/*,application/pdf" onChange={(e) => pick(e.target.files[0])} style={{ position: 'absolute', inset: 0, opacity: 0 }} />
          </label>
          {err && <div className="err" role="alert">{err}</div>}
        </>
      )}
      {step === 'busy' && <div className="card" style={{ alignItems: 'center', padding: 28 }}><div style={{ fontWeight: 700 }}>Lese den Brief …</div><div className="small">Das dauert ein paar Sekunden.</div></div>}
      {step === 'review' && res && (
        <>
          <section className="card">
            <div style={{ fontWeight: 700 }}>{res.zusammenfassung || 'Brief gelesen'}</div>
            <div className="small">Betrifft: {whoText(res.fuer)}</div>
            {res.hinweise.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }} className="sub">{res.hinweise.map((h, i) => <li key={i}>{h}</li>)}</ul>}
          </section>
          {items.length === 0 && <div className="card empty">Keine Termine, Fristen oder Mitbringsel gefunden.</div>}
          {items.map((x) => (
            <section key={x.key} className="card" style={{ gap: 6, opacity: x.on ? 1 : 0.55 }}>
              <button className="row" style={{ borderTop: 'none', minHeight: 40, padding: 0 }} onClick={() => set(x.key, { on: !x.on })} aria-pressed={x.on}>
                <Check on={x.on} />
                <span className="row-main"><span className="tag" style={{ alignSelf: 'flex-start' }}>{label[x.kind]} · {whoText(x.who)}</span></span>
              </button>
              <input className="input" value={x.text} onChange={(e) => set(x.key, { text: e.target.value })} aria-label="Text" maxLength={200} />
              <input className="input" type="date" value={x.date} onChange={(e) => set(x.key, { date: e.target.value })} aria-label={`Datum, bisher ${shortLabel(x.date)}`} />
              {x.kind === 'termin' && (
                <div className="two">
                  <input className="input" type="time" value={x.from || ''} onChange={(e) => set(x.key, { from: e.target.value || null })} aria-label="Beginn" />
                  <input className="input" type="time" value={x.to || ''} onChange={(e) => set(x.key, { to: e.target.value || null })} aria-label="Ende" />
                </div>
              )}
            </section>
          ))}
          <div className="small">Termine landen im Kalender, Mitbringen auf der Einpackliste, Fristen unter „Listen › To-dos“.</div>
        </>
      )}
    </Sheet>
  );
}
