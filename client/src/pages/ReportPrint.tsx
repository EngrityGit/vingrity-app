import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Printer, X } from 'lucide-react';
import { api } from '../lib/api';
import { Notice, PageLoader } from '../components/ui';
import { ReportPreview, previewData } from './ReportPreview';

/** Report print page with built-in Letter PDF optimization styles. */
export default function ReportPrint() {
  const { id } = useParams<{ id: string }>();
  const [report, setReport] = useState<any>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const printed = useRef(false);

  useEffect(() => {
    api.getReport(id!).then(setReport).catch(e => setError(e.message));
  }, [id]);

  useEffect(() => {
    if (report) document.title = `${report.reportNumber || 'Inspection-Report'}`;
  }, [report]);

  const onReady = () => {
    setReady(true);
    if (!printed.current) {
      printed.current = true;
      window.print();
    }
  };

  if (error) return <div className="p-8 max-w-md mx-auto"><Notice tone="error">{error}</Notice></div>;
  if (!report) return <PageLoader />;

  return (
    <div className="min-h-screen print-root" style={{ background: '#eef2f7' }}>
      {/* Strict Letter (8.5 × 11 in) Print Rules */}
      <style>{`
        @media print {
          @page {
            size: letter portrait;
            margin: 0;
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
          .print-root {
            background: #fff !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .report-page {
            margin: 0 !important;
            box-shadow: none !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
        }
      `}</style>

      {/* Screen Toolbar */}
      <div className="no-print sticky top-0 z-10 bg-white flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-b border-slate-200 shadow-sm">
        <div className="text-[13.5px] text-[#334155] leading-relaxed">
          Standard Letter size (8.5 × 11 in). In the print dialogue, choose <b>Margins: None</b> and enable <b>Background graphics</b> for optimal results.
        </div>
        <div className="flex gap-2.5">
          <button
            className="btn-primary btn-sm flex items-center gap-1.5"
            disabled={!ready}
            onClick={() => window.print()}
          >
            <Printer size={15} />
            {ready ? 'Print / Save as PDF' : 'Preparing Pages…'}
          </button>
          <button
            className="btn-secondary btn-sm flex items-center gap-1.5"
            onClick={() => window.close()}
          >
            <X size={15} />
            Close
          </button>
        </div>
      </div>

      <div className="overflow-x-auto flex justify-center py-6 px-3 print-root">
        <ReportPreview
          type={report.type}
          data={previewData(report)}
          attachments={report.attachments || []}
          onReady={onReady}
        />
      </div>
    </div>
  );
}