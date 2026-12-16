import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, PenLine, Check } from 'lucide-react';
import { api } from '../lib/api';
import { cn } from '../utils/helpers';

/** Smooth drawing surface. Calls onChange with a trimmed transparent PNG (or null when empty). Works with finger, pen and mouse. */
export function SignaturePad({ value, onChange, height = 170 }: { value?: string | null; onChange: (png: string | null) => void; height?: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number; mx: number; my: number } | null>(null);
  const [empty, setEmpty] = useState(!value);
  const [showing, setShowing] = useState<string | null>(value || null);  // image of an existing signature (until the person draws again)

  const setup = useCallback(() => {
    const c = canvas.current, w = wrap.current; if (!c || !w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(w.clientWidth * dpr); c.height = Math.round(height * dpr);
    c.style.width = '100%'; c.style.height = `${height}px`;
    const g = c.getContext('2d')!; g.scale(dpr, dpr);
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#1b1b1b'; g.lineWidth = 2.4;
  }, [height]);
  useEffect(() => { setup(); }, [setup]);
  useEffect(() => { setShowing(value || null); setEmpty(!value); if (!value) { const c = canvas.current; if (c) c.getContext('2d')!.clearRect(0, 0, c.width, c.height); } }, [value]);

  const pos = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e: React.PointerEvent) => {
    e.preventDefault(); (e.target as Element).setPointerCapture(e.pointerId);
    drawing.current = true; setShowing(null);
    const p = pos(e); last.current = { ...p, mx: p.x, my: p.y };
    const g = canvas.current!.getContext('2d')!; g.beginPath(); g.arc(p.x, p.y, 1.2, 0, Math.PI * 2); g.fillStyle = '#1b1b1b'; g.fill();
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const g = canvas.current!.getContext('2d')!; const p = pos(e);
    // quadratic curve through midpoints gives a smooth line instead of straight segments
    const mx = (last.current.x + p.x) / 2, my = (last.current.y + p.y) / 2;
    g.lineWidth = 1.8 + Math.min(1.6, Math.hypot(p.x - last.current.x, p.y - last.current.y) > 14 ? 0.4 : 1.2);
    g.beginPath(); g.moveTo(last.current.mx, last.current.my); g.quadraticCurveTo(last.current.x, last.current.y, mx, my); g.stroke();
    last.current = { ...p, mx, my };
    if (empty) setEmpty(false);
  };
  const up = () => { if (!drawing.current) return; drawing.current = false; last.current = null; onChange(exportTrimmed(canvas.current!)); };

  const clear = () => {
    const c = canvas.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    setEmpty(true); setShowing(null); onChange(null);
  };

  return (
    <div>
      <div ref={wrap} className="relative rounded-lg bg-white select-none" style={{ border: '1px dashed #9aa6bd', touchAction: 'none' }}>
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Signature drawing area" style={{ display: 'block', cursor: 'crosshair', touchAction: 'none' }} />
        {showing && <img src={showing} alt="Signature" className="absolute inset-0 m-auto max-h-[80%] max-w-[90%] object-contain pointer-events-none" />}
        {empty && !showing && <span className="absolute inset-0 flex items-center justify-center text-[14px] text-[#9aa6bd] pointer-events-none"><PenLine size={16} className="mr-2" />Sign here with your finger or mouse</span>}
        <div className="absolute left-4 right-4 bottom-8 border-b border-[#dfe5f0] pointer-events-none" />
      </div>
      <div className="mt-2"><button type="button" onClick={clear} className="btn-secondary btn-sm"><Eraser size={15} />Clear</button></div>
    </div>
  );
}

/** Crops to the ink and scales down, so the stored image is small and sits neatly on the report. */
function exportTrimmed(c: HTMLCanvasElement): string | null {
  const g = c.getContext('2d')!; const { width: w, height: h } = c;
  const data = g.getImageData(0, 0, w, h).data;
  let minX = w, minY = h, maxX = 0, maxY = 0, found = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 20) { found = true; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  if (!found) return null;
  const pad = 6; minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad); maxX = Math.min(w, maxX + pad); maxY = Math.min(h, maxY + pad);
  const cw = maxX - minX, ch = maxY - minY, k = Math.min(1, 700 / cw);
  const out = document.createElement('canvas'); out.width = Math.max(1, Math.round(cw * k)); out.height = Math.max(1, Math.round(ch * k));
  out.getContext('2d')!.drawImage(c, minX, minY, cw, ch, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

/** Signature with "use my saved signature" and "save for next time". */
export function SignatureInput({ label, value, onChange, canSave = true, hint }: { label: string; value: string | null; onChange: (png: string | null) => void; canSave?: boolean; hint?: string }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [remember, setRemember] = useState(false);
  useEffect(() => { api.getSignature().then(r => setSaved(r.signature)).catch(() => {}); }, []);
  useEffect(() => { if (remember && value && value !== saved) api.saveSignature(value).then(() => setSaved(value)).catch(() => {}); }, [remember, value]); // eslint-disable-line

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span className="label !mb-0">{label}</span>
        {saved && value !== saved && <button type="button" className="btn-ghost btn-sm" onClick={() => onChange(saved)}><Check size={15} />Use my saved signature</button>}
      </div>
      <SignaturePad value={value} onChange={onChange} />
      {hint && <p className="help">{hint}</p>}
      {canSave && <label className="flex items-center gap-2.5 text-[14px] text-[#3d4452]"><input type="checkbox" className="w-[18px] h-[18px] accent-[#0071fe]" checked={remember} onChange={e => setRemember(e.target.checked)} />Save this signature for next time</label>}
    </div>
  );
}
