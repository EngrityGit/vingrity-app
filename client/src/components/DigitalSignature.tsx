import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Upload,
  PenTool,
  Plus,
  Trash2,
  Check,
  RefreshCw,
  Eraser,
  ShieldCheck,
  Clock,
  Building2,
  FileText,
  Eye
} from 'lucide-react';
import { api } from '../lib/api';
import { cn } from '../utils/helpers';

// ─── Google Signature Fonts Definition ─────────────────────────────────────────
export const SIGNATURE_FONTS = [
  { id: 'dancing', name: 'Dancing Script', family: "'Dancing Script', cursive", size: 50 },
  { id: 'greatvibes', name: 'Great Vibes', family: "'Great Vibes', cursive", size: 54 },
  { id: 'caveat', name: 'Caveat', family: "'Caveat', cursive", size: 52 },
  { id: 'alexbrush', name: 'Alex Brush', family: "'Alex Brush', cursive", size: 52 },
  { id: 'sacramento', name: 'Sacramento', family: "'Sacramento', cursive", size: 52 },
  { id: 'georgia', name: 'Classic Italic', family: "italic Georgia, serif", size: 44 },
];

/** Ensures Google Fonts are loaded into document head once */
function useSignatureFonts() {
  useEffect(() => {
    const id = 'google-signature-fonts';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Alex+Brush&family=Caveat:wght@600&family=Dancing+Script:wght@600&family=Great+Vibes&family=Sacramento&display=swap';
      document.head.appendChild(link);
    }
  }, []);
}

export interface DigitalSignatureData {
  id: string;
  signerName: string;
  signerRole: string;        // e.g. "NDT Technician Level II"
  signerEmail: string;
  signerPhone: string;
  organization: string;
  statement: string;         // e.g. "I am the author of this document"
  signatureDataUrl: string;  // base64 PNG of signature or digital badge
  signatureType: 'draw' | 'type' | 'upload' | 'drawn' | 'typed' | 'uploaded';
  fontId?: string;
  includeDigitalBadge?: boolean;
  timestamp: string;         // ISO string
}

// ─── Canvas Trimming & Cropping Helper ────────────────────────────────────────
export function exportTrimmedCanvas(c: HTMLCanvasElement): string | null {
  const g = c.getContext('2d');
  if (!g) return null;
  const { width: w, height: h } = c;
  const data = g.getImageData(0, 0, w, h).data;
  let minX = w, minY = h, maxX = 0, maxY = 0, found = false;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 15) { // alpha > 15
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!found) return null;

  const pad = 8;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(w, maxX + pad);
  maxY = Math.min(h, maxY + pad);

  const cw = maxX - minX, ch = maxY - minY;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  out.getContext('2d')!.drawImage(c, minX, minY, cw, ch, 0, 0, cw, ch);
  return out.toDataURL('image/png');
}

// ─── Generate Digital Stamp Canvas ────────────────────────────────────────────
/**
 * Renders the chosen signature along with an official digital stamp:
 * Left side: Signature image / script font
 * Right side: Properly right-aligned and justified certificate details
 */
export async function generateDigitalSignatureStamp({
  name,
  role,
  org,
  timestamp,
  fontFamily,
  rawSignatureUrl,
  includeBadge = true,
}: {
  name: string;
  role: string;
  org: string;
  timestamp: string;
  fontFamily: string;
  rawSignatureUrl?: string | null;
  includeBadge?: boolean;
}): Promise<string> {
  if (document.fonts) {
    try { await document.fonts.ready; } catch { /* ignore */ }
  }

  const canvas = document.createElement('canvas');
  const dpr = 2; // high resolution

  if (!includeBadge) {
    // Just the standalone signature line
    canvas.width = 500 * dpr;
    canvas.height = 140 * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    if (rawSignatureUrl) {
      const img = new Image();
      img.src = rawSignatureUrl;
      await new Promise(r => { img.onload = r; });
      ctx.drawImage(img, 20, 20, 460, 100);
    } else {
      ctx.font = `${fontFamily}`;
      ctx.fillStyle = '#0f172a';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(name, 250, 70);
    }
    return exportTrimmedCanvas(canvas) || canvas.toDataURL('image/png');
  }

  // Complete official digital badge layout
  const w = 590;
  const h = 140;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);

  // Background card styling
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#dfe5f0';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  // Accent bar on far left
  ctx.fillStyle = '#0071fe';
  ctx.fillRect(0, 0, 5, h);

  // Left Section: The Signature
  const leftW = 280;
  if (rawSignatureUrl) {
    const img = new Image();
    img.src = rawSignatureUrl;
    await new Promise(r => { img.onload = r; });
    const scale = Math.min(leftW / img.width, (h - 20) / img.height, 1);
    const iw = img.width * scale;
    const ih = img.height * scale;
    ctx.drawImage(img, 15 + (leftW - iw) / 2, (h - ih) / 2, iw, ih);
  } else {
    ctx.font = fontFamily;
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 15 + leftW / 2, h / 2 - 8);

    // Subtle signature baseline rule
    ctx.strokeStyle = '#0071fe';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(35, h / 2 + 32);
    ctx.lineTo(leftW - 10, h / 2 + 32);
    ctx.stroke();
  }

  // Vertical Divider
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(leftW + 15, 14);
  ctx.lineTo(leftW + 15, h - 14);
  ctx.stroke();

  // Right Section: Digital Metadata Stamp (Properly Right-Aligned and Justified)
  const rightX = leftW + 30;
  const rightEdge = w - 22;
  const dateStr = new Date(timestamp).toLocaleString('en-CA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  // Top Row: Justified across the right section (Security Tag on left, Stamp title on right)
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 8.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('VERIFIED', rightX, 26);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0071fe';
  ctx.font = 'bold 9px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('DIGITAL SIGNATURE STAMP', rightEdge, 26);

  // Signer Name (Right Aligned)
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 13.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(name, rightEdge, 48);

  // Role (Right Aligned)
  ctx.fillStyle = '#0071fe';
  ctx.font = 'bold 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(role ? `${role}` : 'Certified Inspector', rightEdge, 66);

  // Organization (Right Aligned)
  ctx.fillStyle = '#475569';
  ctx.font = '10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(org, rightEdge, 84);

  // Bottom Row: Justified across the right section (ID on left, Timestamp on right)
  const hash = Math.random().toString(36).substring(2, 9).toUpperCase();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '8.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(`ID: VIN-${hash}`, rightX, 120);

  ctx.textAlign = 'right';
  ctx.fillText(`Date: ${dateStr}`, rightEdge, 120);

  return canvas.toDataURL('image/png');
}

// ─── Drawing Canvas Pad ───────────────────────────────────────────────────────
export function SignaturePad({
  value,
  onChange,
  height = 160
}: {
  value?: string | null;
  onChange: (png: string | null) => void;
  height?: number;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number; mx: number; my: number } | null>(null);
  const [empty, setEmpty] = useState(!value);
  const [showing, setShowing] = useState<string | null>(value || null);

  const setup = useCallback(() => {
    const c = canvas.current, w = wrap.current;
    if (!c || !w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(w.clientWidth * dpr);
    c.height = Math.round(height * dpr);
    c.style.width = '100%';
    c.style.height = `${height}px`;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = '#1b1b1b';
    g.lineWidth = 2.4;
  }, [height]);

  useEffect(() => { setup(); }, [setup]);
  useEffect(() => {
    setShowing(value || null);
    setEmpty(!value);
    if (!value && canvas.current) {
      canvas.current.getContext('2d')!.clearRect(0, 0, canvas.current.width, canvas.current.height);
    }
  }, [value]);

  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    drawing.current = true;
    setShowing(null);
    const p = pos(e);
    last.current = { ...p, mx: p.x, my: p.y };
    const g = canvas.current!.getContext('2d')!;
    g.beginPath();
    g.arc(p.x, p.y, 1.2, 0, Math.PI * 2);
    g.fillStyle = '#1b1b1b';
    g.fill();
  };

  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const g = canvas.current!.getContext('2d')!;
    const p = pos(e);
    const mx = (last.current.x + p.x) / 2, my = (last.current.y + p.y) / 2;
    g.lineWidth = 1.8 + Math.min(1.6, Math.hypot(p.x - last.current.x, p.y - last.current.y) > 14 ? 0.4 : 1.2);
    g.beginPath();
    g.moveTo(last.current.mx, last.current.my);
    g.quadraticCurveTo(last.current.x, last.current.y, mx, my);
    g.stroke();
    last.current = { ...p, mx, my };
    if (empty) setEmpty(false);
  };

  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    onChange(exportTrimmedCanvas(canvas.current!));
  };

  const clear = () => {
    const c = canvas.current!;
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    setEmpty(true);
    setShowing(null);
    onChange(null);
  };

  return (
    <div>
      <div
        ref={wrap}
        className="relative rounded-xl bg-white select-none overflow-hidden"
        style={{ border: '1px dashed #9aa6bd', touchAction: 'none' }}
      >
        <canvas
          ref={canvas}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          aria-label="Signature drawing canvas"
          style={{ display: 'block', cursor: 'crosshair', touchAction: 'none' }}
        />
        {showing && (
          <img
            src={showing}
            alt="Signature"
            className="absolute inset-0 m-auto max-h-[85%] max-w-[90%] object-contain pointer-events-none"
          />
        )}
        {empty && !showing && (
          <span className="absolute inset-0 flex items-center justify-center text-[13px] text-[#9aa6bd] pointer-events-none">
            <PenTool size={16} className="mr-2" /> Draw with mouse, pen, or finger
          </span>
        )}
        <div className="absolute left-6 right-6 bottom-7 border-b border-[#dfe5f0] pointer-events-none" />
      </div>
      <div className="mt-2 flex justify-end">
        <button type="button" onClick={clear} className="btn-secondary btn-sm flex items-center gap-1.5 text-xs py-1 px-3">
          <Eraser size={14} /> Clear Canvas
        </button>
      </div>
    </div>
  );
}

// ─── Complete Signature Creator / Editor Modal or Drawer ─────────────────────
interface SignatureEditorProps {
  sig?: Partial<DigitalSignatureData>;
  mode?: 'author' | 'reviewer';
  defaultOrg?: string;
  onSave: (sig: DigitalSignatureData) => void;
  onCancel: () => void;
}

export function SignatureEditor({
  sig = {},
  mode = 'author',
  defaultOrg = 'Vingrity NDT & Technical Inc.',
  onSave,
  onCancel,
}: SignatureEditorProps) {
  useSignatureFonts();

  const [tab, setTab] = useState<'type' | 'draw' | 'upload'>((sig.signatureType as any) || 'type');
  const [name, setName] = useState(sig.signerName || '');
  const [role, setRole] = useState(sig.signerRole || (mode === 'author' ? 'NDT Technician' : 'CWB Supervisor'));
  const [email, setEmail] = useState(sig.signerEmail || '');
  const [phone, setPhone] = useState(sig.signerPhone || '');
  const [org, setOrg] = useState(sig.organization || defaultOrg);
  const [statement, setStatement] = useState(
    sig.statement ||
      (mode === 'author'
        ? 'I am the author of this report and certify that the examination results and data are accurate.'
        : 'I have reviewed this examination report and confirm it meets all applicable standard specifications.')
  );

  const [selectedFont, setSelectedFont] = useState(sig.fontId || SIGNATURE_FONTS[0].id);
  const [drawnUrl, setDrawnUrl] = useState<string | null>(sig.signatureType === 'draw' || sig.signatureType === 'drawn' ? sig.signatureDataUrl || null : null);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(sig.signatureType === 'upload' || sig.signatureType === 'uploaded' ? sig.signatureDataUrl || null : null);
  const [includeBadge, setIncludeBadge] = useState<boolean>(sig.includeDigitalBadge ?? true);
  const [previewStamp, setPreviewStamp] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fontObj = SIGNATURE_FONTS.find(f => f.id === selectedFont) || SIGNATURE_FONTS[0];

  // Refresh composite stamp whenever name, font, uploaded/drawn or badge settings change
  const refreshStamp = useCallback(async () => {
    if (!name.trim()) {
      setPreviewStamp(null);
      return;
    }
    setIsGenerating(true);
    try {
      const rawUrl = tab === 'draw' ? drawnUrl : tab === 'upload' ? uploadedUrl : null;
      const stamp = await generateDigitalSignatureStamp({
        name: name.trim(),
        role: role.trim(),
        org: org.trim() || defaultOrg,
        timestamp: new Date().toISOString(),
        fontFamily: `${fontObj.size}px ${fontObj.family}`,
        rawSignatureUrl: rawUrl,
        includeBadge,
      });
      setPreviewStamp(stamp);
    } finally {
      setIsGenerating(false);
    }
  }, [name, role, org, defaultOrg, tab, drawnUrl, uploadedUrl, fontObj, includeBadge]);

  useEffect(() => {
    refreshStamp();
  }, [refreshStamp]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const url = ev.target?.result as string;
      setUploadedUrl(url);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!name.trim()) return;

    let finalDataUrl = previewStamp;
    if (!finalDataUrl) {
      const rawUrl = tab === 'draw' ? drawnUrl : tab === 'upload' ? uploadedUrl : null;
      finalDataUrl = await generateDigitalSignatureStamp({
        name: name.trim(),
        role: role.trim(),
        org: org.trim() || defaultOrg,
        timestamp: new Date().toISOString(),
        fontFamily: `${fontObj.size}px ${fontObj.family}`,
        rawSignatureUrl: rawUrl,
        includeBadge,
      });
    }

    onSave({
      id: sig.id || crypto.randomUUID(),
      signerName: name.trim(),
      signerRole: role.trim(),
      signerEmail: email.trim(),
      signerPhone: phone.trim(),
      organization: org.trim() || defaultOrg,
      statement: statement.trim(),
      signatureDataUrl: finalDataUrl,
      signatureType: tab,
      fontId: selectedFont,
      includeDigitalBadge: includeBadge,
      timestamp: new Date().toISOString(),
    });
  };

  return (
    <div className="p-5 rounded-2xl border bg-white shadow-xl space-y-5 animate-slide-up" style={{ borderColor: 'rgba(0,113,254,0.25)' }}>
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[#dfe5f0]">
        <div className="flex items-center gap-2">
          <ShieldCheck size={20} className="text-[#0071fe]" />
          <h3 className="font-semibold text-base text-[#1b1b1b]">
            Digital Signature & Certificate Stamp
          </h3>
        </div>
        <button type="button" onClick={onCancel} className="text-[#667085] hover:text-[#1b1b1b]">
          <X size={18} />
        </button>
      </div>

      {/* Signer Information Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label className="block text-xs font-medium text-[#667085] mb-1">Full Name *</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="e.g. David Vance"
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#dfe5f0] focus:border-[#0071fe] outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#667085] mb-1">Title / Certification *</label>
          <input
            type="text"
            value={role}
            onChange={e => setRole(e.target.value)}
            placeholder="e.g. NDT Technician CWB Level II"
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#dfe5f0] focus:border-[#0071fe] outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#667085] mb-1">Email</label>
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="david@vingrity.com"
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#dfe5f0] focus:border-[#0071fe] outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#667085] mb-1">Organization</label>
          <input
            type="text"
            value={org}
            onChange={e => setOrg(e.target.value)}
            placeholder="Vingrity NDT & Technical Inc."
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#dfe5f0] focus:border-[#0071fe] outline-none"
          />
        </div>
      </div>

      {/* Tab Navigation for Signature Mode */}
      <div>
        <label className="block text-xs font-medium text-[#667085] mb-1.5">Signature Method</label>
        <div className="flex gap-1.5 p-1 rounded-xl bg-[#f4f7fc] border border-[#dfe5f0]">
          <button
            type="button"
            onClick={() => setTab('type')}
            className={cn(
              'flex-1 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-all',
              tab === 'type' ? 'bg-[#0071fe] text-white shadow-sm' : 'text-[#667085] hover:text-[#1b1b1b]'
            )}
          >
            <PenTool size={13} /> Type Font
          </button>
          <button
            type="button"
            onClick={() => setTab('draw')}
            className={cn(
              'flex-1 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-all',
              tab === 'draw' ? 'bg-[#0071fe] text-white shadow-sm' : 'text-[#667085] hover:text-[#1b1b1b]'
            )}
          >
            <Eraser size={13} /> Draw Pad
          </button>
          <button
            type="button"
            onClick={() => setTab('upload')}
            className={cn(
              'flex-1 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-all',
              tab === 'upload' ? 'bg-[#0071fe] text-white shadow-sm' : 'text-[#667085] hover:text-[#1b1b1b]'
            )}
          >
            <Upload size={13} /> Upload Image
          </button>
        </div>
      </div>

      {/* Tab 1: Cursive / Script Font Selection */}
      {tab === 'type' && (
        <div className="space-y-3">
          <p className="text-xs text-[#667085]">Choose your signature style font:</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {SIGNATURE_FONTS.map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFont(f.id)}
                className={cn(
                  'p-3 text-left rounded-xl border transition-all flex flex-col justify-between h-20',
                  selectedFont === f.id
                    ? 'border-[#0071fe] bg-[#f4f7fc] ring-2 ring-[#0071fe]/20'
                    : 'border-[#dfe5f0] hover:border-[#9aa6bd]'
                )}
              >
                <span className="text-[10px] text-[#667085] uppercase tracking-wider">{f.name}</span>
                <span
                  style={{ fontFamily: f.family, fontSize: '24px' }}
                  className="truncate text-[#1b1b1b] leading-tight"
                >
                  {name.trim() || 'Your Signature'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Tab 2: Draw on Canvas */}
      {tab === 'draw' && (
        <div className="space-y-2">
          <SignaturePad value={drawnUrl} onChange={url => setDrawnUrl(url)} height={150} />
        </div>
      )}

      {/* Tab 3: Upload Image */}
      {tab === 'upload' && (
        <div className="space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png, image/jpeg, image/svg+xml"
            onChange={handleFileUpload}
            className="hidden"
          />
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-[#9aa6bd] hover:border-[#0071fe] rounded-xl py-6 flex flex-col items-center justify-center cursor-pointer bg-[#f4f7fc]/50 transition-colors"
          >
            <Upload size={24} className="text-[#0071fe] mb-1.5" />
            <p className="text-xs font-semibold text-[#1b1b1b]">Click or drag & drop signature file</p>
            <p className="text-[11px] text-[#667085]">Supports transparent PNG, JPEG, or SVG</p>
          </div>
          {uploadedUrl && (
            <div className="flex items-center justify-between p-2 rounded-lg border border-[#dfe5f0] bg-white">
              <img src={uploadedUrl} alt="Uploaded signature" className="h-10 max-w-[200px] object-contain" />
              <button
                type="button"
                onClick={() => setUploadedUrl(null)}
                className="text-xs text-red-600 hover:underline px-2"
              >
                Remove
              </button>
            </div>
          )}
        </div>
      )}

      {/* Badge Checkbox Toggle */}
      <div className="pt-2">
        <label className="flex items-center gap-2.5 text-xs text-[#1b1b1b] cursor-pointer">
          <input
            type="checkbox"
            checked={includeBadge}
            onChange={e => setIncludeBadge(e.target.checked)}
            className="w-4 h-4 accent-[#0071fe] rounded"
          />
          <span className="font-medium">
            Include official Digital Stamp certificate (timestamp, role, organization)
          </span>
        </label>
      </div>

      {/* Live Preview Stamp */}
      <div>
        <span className="block text-xs font-semibold text-[#667085] uppercase tracking-wider mb-1.5">
          Live Signature Preview
        </span>
        <div className="p-3 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl flex items-center justify-center min-h-[90px]">
          {previewStamp ? (
            <img src={previewStamp} alt="Digital Signature Stamp" className="max-h-24 max-w-full object-contain" />
          ) : (
            <span className="text-xs text-[#94a3b8]">Enter your name to generate preview</span>
          )}
        </div>
      </div>

      {/* Statement Preview (Properly Right-Aligned and Justified) */}
      <div
        className="text-[11px] text-[#667085] italic bg-[#f4f7fc] p-2.5 rounded-lg border border-[#dfe5f0]"
        style={{ textAlign: 'justify', textAlignLast: 'right' }}
      >
        "{statement}"
      </div>

      {/* Action Buttons */}
      <div className="flex justify-end gap-2 pt-2 border-t border-[#dfe5f0]">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-xs font-medium text-[#667085] hover:bg-[#f4f7fc] rounded-lg transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!name.trim() || isGenerating}
          className="px-4 py-2 text-xs font-medium text-white bg-[#0071fe] hover:bg-[#005ed1] rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-40"
        >
          <Check size={14} /> Apply Signature
        </button>
      </div>
    </div>
  );
}

// ─── Single Signature Field Component (with Draw/Font/Upload Modal) ───────────
export function SignatureInput({
  label,
  value,
  onChange,
  canSave = true,
  hint,
  signerName = '',
  signerRole = '',
  organization = 'Vingrity NDT & Technical Inc.',
}: {
  label: string;
  value: string | null;
  onChange: (png: string | null) => void;
  canSave?: boolean;
  hint?: string;
  signerName?: string;
  signerRole?: string;
  organization?: string;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [remember, setRemember] = useState(false);

  useEffect(() => {
    api.getSignature?.().then((r: any) => setSaved(r.signature)).catch(() => {});
  }, []);

  useEffect(() => {
    if (remember && value && value !== saved) {
      api.saveSignature?.(value).then(() => setSaved(value)).catch(() => {});
    }
  }, [remember, value, saved]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span className="text-xs font-semibold text-[#1b1b1b]">{label}</span>
        <div className="flex items-center gap-2">
          {saved && value !== saved && (
            <button
              type="button"
              className="text-xs text-[#0071fe] hover:underline flex items-center gap-1"
              onClick={() => onChange(saved)}
            >
              <Check size={13} /> Use saved signature
            </button>
          )}
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="text-xs font-medium text-[#0071fe] bg-[#f4f7fc] hover:bg-[#e7eefc] px-2.5 py-1 rounded-md transition-colors flex items-center gap-1"
          >
            <PenTool size={12} /> Choose font / Upload / Stamp
          </button>
        </div>
      </div>

      {/* Signature Preview & Pad */}
      <div className="rounded-xl border border-[#dfe5f0] bg-white p-2">
        {value ? (
          <div className="relative group flex items-center justify-center min-h-[90px] p-2 bg-[#f8fafc] rounded-lg">
            <img src={value} alt="Signature" className="max-h-20 max-w-full object-contain" />
            <button
              type="button"
              onClick={() => onChange(null)}
              className="absolute top-2 right-2 bg-white/90 hover:bg-white text-red-600 p-1 rounded-md shadow-sm border border-[#dfe5f0]"
              title="Clear signature"
            >
              <Trash2 size={13} />
            </button>
          </div>
        ) : (
          <SignaturePad value={value} onChange={onChange} height={130} />
        )}
      </div>

      {hint && <p className="text-[11px] text-[#667085]">{hint}</p>}

      {canSave && (
        <label className="flex items-center gap-2 text-xs text-[#667085] cursor-pointer">
          <input
            type="checkbox"
            className="w-4 h-4 accent-[#0071fe] rounded"
            checked={remember}
            onChange={e => setRemember(e.target.checked)}
          />
          Save this signature for next time
        </label>
      )}

      {/* Signature Creator Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-xl max-h-[95vh] overflow-y-auto">
            <SignatureEditor
              sig={{
                signerName,
                signerRole,
                organization,
              }}
              onSave={data => {
                onChange(data.signatureDataUrl);
                setModalOpen(false);
              }}
              onCancel={() => setModalOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Multi-Signature Digital ID Block (Author / Supervisor) ───────────────────
interface DigitalSignatureBlockProps {
  signatures: DigitalSignatureData[];
  onChange: (sigs: DigitalSignatureData[]) => void;
  userEmail?: string;
  userName?: string;
  userRole?: string;
  userPhone?: string;
  mode: 'author' | 'reviewer';
  label?: string;
}

export default function DigitalSignatureBlock({
  signatures = [],
  onChange,
  userEmail,
  userName,
  userRole,
  userPhone,
  mode,
  label,
}: DigitalSignatureBlockProps) {
  const [editingId, setEditingId] = useState<string | null>(null);

  const handleSave = (sig: DigitalSignatureData) => {
    if (editingId === 'new') {
      onChange([...signatures, sig]);
    } else {
      onChange(signatures.map(s => (s.id === editingId ? sig : s)));
    }
    setEditingId(null);
  };

  const handleDelete = (id: string) => {
    onChange(signatures.filter(s => s.id !== id));
  };

  return (
    <div className="col-span-2 space-y-3.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold uppercase tracking-wider text-[#0071fe] flex items-center gap-1.5">
          <ShieldCheck size={15} />
          {label || (mode === 'author' ? 'Author Signatures' : 'Reviewer / Supervisor Sign-off')}
        </label>
        <button
          type="button"
          onClick={() => setEditingId('new')}
          className="flex items-center gap-1.5 text-xs font-semibold text-[#0071fe] bg-[#f4f7fc] hover:bg-[#e7eefc] px-3 py-1.5 rounded-xl transition-colors"
        >
          <Plus size={13} /> Add Digital Signature
        </button>
      </div>

      {/* List of existing digital signatures */}
      <div className="space-y-3">
        {signatures.map(sig => {
          if (editingId === sig.id) {
            return (
              <SignatureEditor
                key={sig.id}
                sig={sig}
                mode={mode}
                onSave={handleSave}
                onCancel={() => setEditingId(null)}
              />
            );
          }

          const stampDate = new Date(sig.timestamp).toLocaleString('en-CA', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          });

          return (
            <div
              key={sig.id}
              className="rounded-2xl border border-[#dfe5f0] overflow-hidden bg-white shadow-sm hover:shadow-md transition-shadow"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#dfe5f0]">
                {/* Left: Signature preview */}
                <div className="p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#0071fe]">
                      Signature
                    </span>
                    <span className="text-[10px] text-[#667085] flex items-center gap-1">
                      <Clock size={11} /> {stampDate}
                    </span>
                  </div>
                  <div className="bg-[#f8fafc] border border-[#e2e8f0] rounded-xl p-2.5 flex items-center justify-center min-h-[80px]">
                    <img
                      src={sig.signatureDataUrl}
                      alt="Signature"
                      className="max-h-20 max-w-full object-contain"
                    />
                  </div>
                </div>

                {/* Right: Verified Certificate Details (Properly Right-Aligned and Justified) */}
                <div className="p-4 flex flex-col justify-between bg-[#fcfdff] text-right">
                  <div>
                    {/* Header Row: Justified across the card */}
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[9px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#0071fe]/10 text-[#0071fe]">
                        Verified ID
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#0071fe]">
                        Digital Stamp
                      </span>
                    </div>

                    {/* Metadata Content: Flush Right Aligned */}
                    <div className="space-y-0.5 text-right">
                      <h4 className="text-sm font-bold text-[#1b1b1b]">{sig.signerName}</h4>
                      <p className="text-xs font-semibold text-[#0071fe]">{sig.signerRole}</p>
                      <p className="text-xs text-[#667085] flex items-center justify-end gap-1.5 mt-0.5">
                        <span>{sig.organization}</span>
                        <Building2 size={12} className="flex-shrink-0 text-[#667085]" />
                      </p>
                      {sig.signerEmail && (
                        <p className="text-[11px] text-[#667085] flex items-center justify-end gap-1">
                          <span>{sig.signerEmail}</span>
                          <span className="text-[10px]">✉</span>
                        </p>
                      )}
                      {sig.signerPhone && (
                        <p className="text-[11px] text-[#667085] flex items-center justify-end gap-1">
                          <span>{sig.signerPhone}</span>
                          <span className="text-[10px]">✆</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Statement: Right-Aligned & Justified */}
                  <p
                    className="text-[10px] italic text-[#667085] border-t border-[#dfe5f0] pt-2 mt-3 text-right"
                    style={{ textAlign: 'justify', textAlignLast: 'right' }}
                  >
                    "{sig.statement}"
                  </p>
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="flex justify-end gap-2 px-3 py-1.5 border-t border-[#dfe5f0] bg-[#f8fafc]">
                <button
                  type="button"
                  onClick={() => setEditingId(sig.id)}
                  className="text-xs text-[#0071fe] hover:underline px-2 py-1"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(sig.id)}
                  className="text-xs text-red-600 hover:underline px-2 py-1 flex items-center gap-1"
                >
                  <Trash2 size={11} /> Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* New signature form */}
      {editingId === 'new' && (
        <SignatureEditor
          sig={{
            signerName: userName || '',
            signerRole: userRole || '',
            signerEmail: userEmail || '',
            signerPhone: userPhone || '',
            organization: 'Vingrity NDT & Technical Inc.',
          }}
          mode={mode}
          onSave={handleSave}
          onCancel={() => setEditingId(null)}
        />
      )}

      {signatures.length === 0 && editingId !== 'new' && (
        <div
          onClick={() => setEditingId('new')}
          className="border-2 border-dashed border-[#dfe5f0] hover:border-[#0071fe] rounded-2xl py-7 text-center cursor-pointer transition-colors"
        >
          <PenTool size={20} className="mx-auto text-[#9aa6bd] mb-1.5" />
          <p className="text-xs font-medium text-[#667085]">
            No signatures attached. Click <span className="text-[#0071fe] font-semibold">"Add Digital Signature"</span> to sign.
          </p>
        </div>
      )}
    </div>
  );
}