import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { api } from '../lib/api';
import { PageLoader, Notice } from '../components/ui';
import { ReportPreview, previewData } from './ReportPreview';

export default function SharePage() {
  const { token } = useParams<{ token: string }>();
  const [r, setR] = useState<any>(null); const [error, setError] = useState('');
  useEffect(() => { api.getReportByShare(token!).then(setR).catch(() => setError('This report was not found or is no longer shared.')); }, [token]);
  if (error) return <div className="min-h-screen flex items-center justify-center p-6"><div className="max-w-md"><Notice tone="error" title="Report not available">{error}</Notice></div></div>;
  if (!r) return <PageLoader />;
  return (
    <div className="min-h-screen print-root" style={{ background: '#dfe4ee' }}>
      <header className="bg-white px-6 h-[60px] flex items-center justify-between no-print" style={{ borderBottom: '1px solid var(--border)' }}>
        <span className="text-[15px] font-medium">{r.reportNumber}</span>
        <button className="btn-secondary btn-sm" onClick={() => window.print()}><Printer size={15} />Print / PDF</button>
      </header>
      <div className="overflow-x-auto flex justify-center py-6 px-3 print-root">
        <ReportPreview type={r.type} data={previewData(r)} attachments={r.attachments ?? []} />
      </div>
    </div>
  );
}
