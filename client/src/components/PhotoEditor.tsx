import React, { useEffect, useRef, useState, useCallback } from 'react';
import { MoveUpRight, Square, Circle, Minus, Type, Undo2, Trash2 } from 'lucide-react';
import { Modal } from './ui';
import { cn } from '../utils/helpers';

type Tool = 'arrow' | 'rect' | 'ellipse' | 'beam' | 'text';
interface Shape { tool: Tool; color: string; x1: number; y1: number; x2: number; y2: number; text?: string }

const COLORS = [['Blue', '#0071fe'], ['Red', '#e5372b'], ['Yellow', '#f5b800'], ['White', '#ffffff']] as const;
const TOOLS: { id: Tool; label: string; icon: React.ElementType; hint: string }[] = [
  { id: 'arrow', label: 'Arrow', icon: MoveUpRight, hint: 'Drag from the tail to the point' },
  { id: 'rect', label: 'Box', icon: Square, hint: 'Drag to draw a box' },
  { id: 'ellipse', label: 'Circle', icon: Circle, hint: 'Drag to draw a circle' },
  { id: 'beam', label: 'Beam', icon: Minus, hint: 'Drag to draw a thick glowing line, for example a sound beam path' },
  { id: 'text', label: 'Text', icon: Type, hint: 'Click where the label should go' },
];
const MAX = 1600;

/** Simple photo markup: arrows, boxes, circles, a beam line and text labels. Saves a flattened JPEG. */
export default function PhotoEditor({ file, onSave, onCancel }: { file: File; onSave: (f: File) => void; onCancel: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [ready, setReady] = useState(false);
  const [tool, setTool] = useState<Tool>('arrow');
  const [color, setColor] = useState<string>(COLORS[0][1]);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [textAt, setTextAt] = useState<{ x: number; y: number } | null>(null);
  const [textVal, setTextVal] = useState('');

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
      const c = canvasRef.current!; c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      imgRef.current = img; setReady(true);
    };
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const draw = useCallback((list: Shape[]) => {
    const c = canvasRef.current; const img = imgRef.current; if (!c || !img) return;
    const g = c.getContext('2d')!; const lw = Math.max(3, c.width / 190);
    g.clearRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const s of list) {
      g.strokeStyle = s.color; g.fillStyle = s.color; g.lineWidth = lw;
      if (s.tool === 'rect') g.strokeRect(s.x1, s.y1, s.x2 - s.x1, s.y2 - s.y1);
      else if (s.tool === 'ellipse') { g.beginPath(); g.ellipse((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2, Math.abs(s.x2 - s.x1) / 2, Math.abs(s.y2 - s.y1) / 2, 0, 0, Math.PI * 2); g.stroke(); }
      else if (s.tool === 'beam') {
        g.save(); g.globalAlpha = 0.28; g.lineWidth = lw * 5; g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(s.x2, s.y2); g.stroke();
        g.globalAlpha = 0.55; g.lineWidth = lw * 2.4; g.stroke(); g.globalAlpha = 1; g.lineWidth = lw * 0.9; g.stroke(); g.restore();
      } else if (s.tool === 'arrow') {
        const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1); const head = lw * 5.5;
        g.beginPath(); g.moveTo(s.x1, s.y1); g.lineTo(s.x2 - Math.cos(a) * head * 0.6, s.y2 - Math.sin(a) * head * 0.6); g.stroke();
        g.beginPath(); g.moveTo(s.x2, s.y2); g.lineTo(s.x2 - head * Math.cos(a - 0.45), s.y2 - head * Math.sin(a - 0.45)); g.lineTo(s.x2 - head * Math.cos(a + 0.45), s.y2 - head * Math.sin(a + 0.45)); g.closePath(); g.fill();
      } else if (s.tool === 'text' && s.text) {
        const size = lw * 6.5; g.font = `600 ${size}px "Plus Jakarta Sans", Arial, sans-serif`; g.textBaseline = 'top';
        g.lineWidth = size / 5; g.strokeStyle = s.color === '#ffffff' ? '#1b1b1b' : '#ffffff'; g.strokeText(s.text, s.x1, s.y1); g.fillText(s.text, s.x1, s.y1);
      }
    }
  }, []);

  useEffect(() => { if (ready) draw(draft ? [...shapes, draft] : shapes); }, [ready, shapes, draft, draw]);

  const pos = (e: React.PointerEvent) => {
    const c = canvasRef.current!; const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };
  const down = (e: React.PointerEvent) => {
    if (!ready) return; const p = pos(e);
    if (tool === 'text') { setTextAt(p); setTextVal(''); return; }
    (e.target as Element).setPointerCapture(e.pointerId);
    setDraft({ tool, color, x1: p.x, y1: p.y, x2: p.x, y2: p.y });
  };
  const move = (e: React.PointerEvent) => { if (draft) { const p = pos(e); setDraft({ ...draft, x2: p.x, y2: p.y }); } };
  const up = () => {
    if (draft && (Math.abs(draft.x2 - draft.x1) > 4 || Math.abs(draft.y2 - draft.y1) > 4)) setShapes(s => [...s, draft]);
    setDraft(null);
  };
  const commitText = () => {
    if (textAt && textVal.trim()) setShapes(s => [...s, { tool: 'text', color, x1: textAt.x, y1: textAt.y, x2: textAt.x, y2: textAt.y, text: textVal.trim() }]);
    setTextAt(null); setTextVal('');
  };
  const save = () => {
    if (textAt) commitText();
    canvasRef.current!.toBlob(b => { if (b) onSave(new File([b], file.name.replace(/\.[^.]+$/, '') + '-marked.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.9);
  };

  const c = canvasRef.current;
  return (
    <Modal isOpen onClose={onCancel} title="Mark up photo" size="xl">
      <div className="p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {TOOLS.map(t => (
            <button key={t.id} type="button" title={t.hint} onClick={() => setTool(t.id)} aria-pressed={tool === t.id}
              className={cn('inline-flex items-center gap-2 px-3 min-h-[40px] rounded-lg border text-[14.5px]', tool === t.id ? 'bg-[#cee7ff] border-[#0071fe] text-[#004fb4] font-medium' : 'bg-white border-[#c9d1e0] text-[#3d4452]')}>
              <t.icon size={16} />{t.label}
            </button>))}
          <span className="w-px h-7 bg-[#e2e7f1] mx-1" />
          {COLORS.map(([n, v]) => (
            <button key={v} type="button" aria-label={n} title={n} onClick={() => setColor(v)}
              className={cn('w-8 h-8 rounded-full border-2', color === v ? 'border-[#1b1b1b]' : 'border-[#c9d1e0]')} style={{ background: v }} />))}
          <span className="flex-1" />
          <button type="button" className="btn-secondary btn-sm" disabled={!shapes.length} onClick={() => setShapes(s => s.slice(0, -1))}><Undo2 size={15} />Undo</button>
          <button type="button" className="btn-secondary btn-sm" disabled={!shapes.length} onClick={() => setShapes([])}><Trash2 size={15} />Clear</button>
        </div>
        <p className="text-[13.5px] text-[#6a7384]">{TOOLS.find(t => t.id === tool)?.hint}.</p>
        <div className="relative rounded-lg overflow-hidden bg-[#1b1b1b] flex justify-center">
          <canvas ref={canvasRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} className="max-w-full max-h-[62vh] object-contain"
            style={{ touchAction: 'none', cursor: tool === 'text' ? 'text' : 'crosshair', width: 'auto', height: 'auto' }} />
          {textAt && c && (
            <input autoFocus value={textVal} onChange={e => setTextVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') commitText(); if (e.key === 'Escape') setTextAt(null); }} onBlur={commitText}
              placeholder="Type, then press Enter" className="absolute input-field !w-56 !min-h-[36px] !py-1"
              style={{ left: `${(textAt.x / c.width) * 100}%`, top: `${(textAt.y / c.height) * 100}%` }} />)}
        </div>
        <div className="flex justify-end gap-3"><button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button><button type="button" className="btn-primary" disabled={!ready} onClick={save}>Use this photo</button></div>
      </div>
    </Modal>
  );
}
