import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Printer, X } from 'lucide-react';
import { api } from '../lib/api';
import { Notice, PageLoader } from '../components/ui';
import { TimesheetPreview } from './TimesheetPreview';

/** Timesheet on its own, with no app around it, ready to print or save as PDF. */
export default function TimesheetPrint() {
  const { id } = useParams<{ id: string }>();
  const [sheet, setSheet] = useState<any>(null); const [error, setError] = useState(''); const [ready, setReady] = useState(false); const printed = useRef(false);
  useEffect(() => { api.getTimesheet(id!).then(setSheet).catch(e => setError(e.message)); }, [id]);
  useEffect(() => { if (sheet) document.title = sheet.sheetNumber; }, [sheet]);
  const onReady = React.useCallback(() => { setReady(true); if (!printed.current) { printed.current = true; window.print(); } }, []);
  if (error) return <div className="p-8 max-w-md mx-auto"><Notice tone="error">{error}</Notice></div>;
  if (!sheet) return <PageLoader />;
  return (
    <div className="min-h-screen print-root" style={{ background: '#dfe4ee' }}>
      <div className="no-print sticky top-0 z-10 bg-white flex flex-wrap items-center justify-between gap-3 px-5 py-3" style={{ borderBottom: '1px solid var(--border)' }}>
        <div className="text-[14px] text-[#3d4452]">Letter size. In the print window choose <b className="font-medium">Margins: None</b> and turn on <b className="font-medium">Background graphics</b>. Pick “Save as PDF” to make a PDF.</div>
        <div className="flex gap-2"><button className="btn-primary btn-sm" disabled={!ready} onClick={() => window.print()}><Printer size={15} />{ready ? 'Print / Save PDF' : 'Preparing…'}</button><button className="btn-secondary btn-sm" onClick={() => window.close()}><X size={15} />Close</button></div>
      </div>
      <div className="overflow-x-auto flex justify-center py-6 px-3 print-root"><TimesheetPreview sheet={sheet} onReady={onReady} /></div>
    </div>
  );
}
