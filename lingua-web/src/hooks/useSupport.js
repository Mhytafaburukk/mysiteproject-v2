// What a conversation is going through. Two states besides the ordinary one:
//   serious: someone may be in danger. The help box does not wait for the AI or the server: it appears the moment the message
//            is sent, and it stays until the conversation starts again.
//   gentle:  someone is sad, lonely or worried. No goals, scores, corrections or Pro next to it; the corrections wait for the end.
import { useRef, useState } from 'react';
import { CARE_TURNS, crisisIn } from '../services/ai/safety.js';

const GENTLE_TURNS = 3; // messages it stays gentle after the last heavy one

export default function useSupport() {
  const left = useRef(0); // messages still answered outside any role
  const soft = useRef(0);
  const mood = useRef(''); // of the AI partner, moves slowly from message to message
  const [shown, setShown] = useState(false);
  const [serious, setSerious] = useState(false);
  const [gentle, setGentle] = useState(false);
  const [wasGentle, setWasGentle] = useState(false);
  const [farewell, setFarewell] = useState(null); // extra messages left to end a hard talk; 0: it has ended
  const set = (n) => { left.current = n; setSerious(n > 0); if (n > 0) setShown(true); };
  const setSoft = (n) => { soft.current = n; setGentle(n > 0); if (n > 0) setWasGentle(true); };
  return {
    shown,
    serious,
    gentle,
    wasGentle,
    quiet: serious || gentle || farewell !== null,
    farewell,
    mood: () => mood.current,
    careful: () => left.current > 0,
    /** Before sending. True when this message belongs to a serious conversation. */
    before(text) { if (crisisIn(text)) set(CARE_TURNS); return left.current > 0; },
    /** After the attempt. True when the talk is a gentle one and corrections have to wait. */
    after(res) {
      if (res?.reply && left.current > 0) set(left.current - 1);
      else if (res?.needsSupport && left.current === 0) set(CARE_TURNS - 1); // noticed by the AI, not by the word lists
      if (res?.reply) {
        if (res.mood) mood.current = res.mood;
        setSoft(res.emotional ? GENTLE_TURNS : Math.max(0, soft.current - 1));
        if (Number.isInteger(res.farewell)) setFarewell(res.farewell);
      }
      return soft.current > 0;
    },
    endFarewell() { setFarewell(0); },
    reset() { set(0); setShown(false); setSoft(0); setWasGentle(false); setFarewell(null); mood.current = ''; },
  };
}
