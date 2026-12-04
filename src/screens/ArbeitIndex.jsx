import { useState } from 'react';
import { Icon, Seg, useBreit } from '../ui.jsx';
import { ArbeitTodosSeite } from './Arbeit.jsx';
import { FristenListe, TeamSeite } from './ArbeitOrga.jsx';
import { KlassenSeite } from './Klasse.jsx';
import { ProtokollBereich } from './Protokolle.jsx';
import { NotizenSeite } from './Notizen.jsx';

// Arbeitsbereich als eigenes Paket: wird erst geladen, wenn der Arbeitsmodus geöffnet wird.
export { ArbeitHeuteSeite, ArbeitKalenderSeite, TerminSheet, TodoSheet } from './Arbeit.jsx';
export { ProtokollEditor } from './Protokolle.jsx';
export { NotizEditor } from './Notizen.jsx';

function useSeg(key, erlaubt, def) {
  const [seg, setSeg] = useState(() => { try { const v = sessionStorage.getItem(key); return erlaubt.includes(v) ? v : def; } catch { return def; } });
  const pick = (v) => { setSeg(v); try { sessionStorage.setItem(key, v); } catch { /* egal */ } };
  return [seg, pick];
}

// Aufgaben: To-dos, Fristen (mit Automatik-Regeln) und Klasse (Rücklauf)
export function AufgabenSeite({ ctx }) {
  const breit = useBreit(1100);
  const [seg, pick] = useSeg('aufgaben-seg', ['todos', 'fristen', 'klasse'], 'todos');
  if (breit) {
    return (
      <div className="orga3">
        <div><ArbeitTodosSeite ctx={ctx} /></div>
        <div><FristenListe ctx={ctx} /></div>
        <div><KlassenSeite ctx={ctx} /></div>
      </div>
    );
  }
  return (
    <>
      <div className="li-seg"><Seg label="Aufgaben" value={seg} onPick={pick} options={[
        ['todos', <span key="t" className="seg-txt"><Icon name="todo" size={20} />To-dos</span>, 'To-dos'],
        ['fristen', <span key="f" className="seg-txt"><Icon name="clock" size={20} />Fristen</span>, 'Fristen'],
        ['klasse', <span key="k" className="seg-txt"><Icon name="users" size={20} />Klasse</span>, 'Klasse und Rücklauf'],
      ]} /></div>
      {seg === 'todos' ? <ArbeitTodosSeite ctx={ctx} /> : seg === 'fristen' ? <FristenListe ctx={ctx} /> : <KlassenSeite ctx={ctx} />}
    </>
  );
}

// Wissen: Notizen, Protokolle und Themen für Teamsitzung/ESL
export function WissenSeite({ ctx }) {
  const [seg, pick] = useSeg('wissen-seg', ['notizen', 'protokolle', 'themen'], 'notizen');
  return (
    <>
      <div className="li-seg"><Seg label="Wissen" value={seg} onPick={pick} options={[
        ['notizen', <span key="n" className="seg-txt"><Icon name="form" size={20} />Notizen</span>, 'Notizen'],
        ['protokolle', <span key="p" className="seg-txt"><Icon name="pencil" size={20} />Protokolle</span>, 'Protokolle'],
        ['themen', <span key="t" className="seg-txt"><Icon name="users" size={20} />Themen</span>, 'Themen für Teamsitzung und ESL'],
      ]} /></div>
      {seg === 'notizen' ? <NotizenSeite ctx={ctx} /> : seg === 'protokolle' ? <ProtokollBereich ctx={ctx} /> : <TeamSeite ctx={ctx} />}
    </>
  );
}
