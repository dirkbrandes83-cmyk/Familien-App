import { ausgeblendet } from './common.jsx';
import Wochenplan from './Wochenplan.jsx';
import Ideenkiste from './Wochenende.jsx';
import Geschenke from './Geschenke.jsx';
import Dauerkarten from './Dauerkarten.jsx';
import { Essen } from './Zuhause.jsx';
import { CheckinVerlauf } from './Mehr.jsx';
import { weekendDays } from '../lib/wochenende.js';
import { Seg, SegLabel } from '../ui.jsx';

// Planen: alles, was man vorausdenkt – Wochenende, Essen, Geschenke, Check-in, Werder
const BEREICHE = [
  ['wochenende', 'Freizeit', 'balloon'],
  ['essen', 'Essen', 'fork'],
  ['geschenke', 'Geschenke', 'gift'],
  ['checkin', 'Check-in', 'heart'],
  ['werder', 'Werder', 'ball'],
];

export default function Planen({ ctx, seg: seg0, setSeg }) {
  const aus = ausgeblendet();
  const sichtbar = BEREICHE.filter((b) => !aus.has(b[0]));
  const seg = sichtbar.some((b) => b[0] === seg0) ? seg0 : 'wochenende';
  return (
    <>
      <div className="li-seg"><Seg label="Bereich" value={seg} onPick={setSeg} options={sichtbar.map(([id, label, icon]) => [id, <SegLabel key={id} icon={icon} text={label} />, label])} /></div>
      {seg === 'wochenende' && <><Wochenplan ctx={ctx} days={weekendDays(ctx.day)} onKiste={() => document.querySelector('.wk')?.scrollIntoView({ behavior: 'smooth' })} /><Ideenkiste ctx={ctx} /></>}
      {seg === 'essen' && <Essen ctx={ctx} />}
      {seg === 'geschenke' && <Geschenke ctx={ctx} />}
      {seg === 'checkin' && <CheckinVerlauf ctx={ctx} />}
      {seg === 'werder' && <Dauerkarten ctx={ctx} />}
    </>
  );
}
