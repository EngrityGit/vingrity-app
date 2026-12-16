import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { cn } from '../utils/helpers';

const SR: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
export const dictationSupported = !!SR;

/** Voice-to-text for notes written on site with gloves on. Hidden on browsers without speech recognition. */
export function MicButton({ onText, className }: { onText: (text: string) => void; className?: string }) {
  const [on, setOn] = useState(false);
  const rec = useRef<any>(null);
  useEffect(() => () => { try { rec.current?.stop(); } catch { /* ignore */ } }, []);
  if (!SR) return null;

  const toggle = () => {
    if (on) { rec.current?.stop(); return; }
    const r = new SR(); rec.current = r;
    r.lang = navigator.language || 'en-CA'; r.interimResults = false; r.continuous = true;
    r.onresult = (e: any) => { let t = ''; for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) t += e.results[i][0].transcript; if (t.trim()) onText(t.trim()); };
    r.onend = () => setOn(false); r.onerror = () => setOn(false);
    try { r.start(); setOn(true); } catch { setOn(false); }
  };
  return (
    <button type="button" onClick={toggle} aria-pressed={on} aria-label={on ? 'Stop dictation' : 'Dictate with your voice'}
      className={cn('btn-ghost btn-sm', on && '!bg-[#fdeceb] !text-[#a7261b]', className)}>
      {on ? <Square size={14} /> : <Mic size={15} />}{on ? 'Stop' : 'Dictate'}
    </button>
  );
}
