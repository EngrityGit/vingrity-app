import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Printer, Share2, Copy, CopyPlus, Lock } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth';
import { Modal, showToast, Badge, PageLoader, Notice, Textarea, ConfirmDialog } from '../components/ui';
import ReviewPanel from '../components/ReviewPanel';
import { SignatureInput } from '../components/SignaturePad';
import { formatDateTime, getStatusColor, getReportTypeName, statusLabel } from '../utils/helpers';
import { ReportPreview, previewData } from './ReportPreview';

export default function ReportDetail() {
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();
  const { user } = useAuthStore();
  const [report, setReport] = useState<any>(null); const [error, setError] = useState('');
  const [share, setShare] = useState(''); const [reject, setReject] = useState(false); const [comment, setComment] = useState(''); const [del, setDel] = useState(false);
  const [approve, setApprove] = useState(false); const [sig, setSig] = useState<string | null>(null); const [saveSig, setSaveSig] = useState(false); const [busy, setBusy] = useState(false);

  const manager = user?.role === 'admin' || user?.role === 'supervisor';
  const reportRef = React.useRef<any>(null); reportRef.current = report;
  const load = useCallback(() => { api.getReport(id!).then(setReport).catch(e => setError(e.message)); }, [id]);
  useEffect(load, [load]);

  if (error) return <Notice tone="error">{error}</Notice>;
  if (!report) return <PageLoader />;

  const mine = report.createdBy === user?.id;
  const locked = report.locked || report.status === 'approved';
  const canEdit = !locked && ((report.status === 'draft' || report.status === 'rejected') ? (mine || manager) : user?.role === 'admin');
  const pending = report.status === 'pending_review';

  const doApprove = async () => {
    if (!sig) { showToast('Please add your signature to approve.', 'error'); return; }
    setBusy(true);
    try { await api.approveReport(report.id, { supervisorSignature: sig, saveSignature: saveSig }); showToast('Report approved and locked'); setApprove(false); setSig(null); load(); }
    catch (e: any) { showToast(e.message, 'error'); }
    setBusy(false);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <Link to="/reports" className="inline-flex items-center gap-2 text-[14.5px] text-[#3d4452] hover:text-[#0071fe] no-print"><ArrowLeft size={16} />All reports</Link>
      <div className="flex flex-wrap items-start justify-between gap-4 no-print">
        <div>
          <div className="flex flex-wrap items-center gap-3"><h1 className="page-title">{report.reportNumber}</h1><Badge className={getStatusColor(report.status)}>{statusLabel(report.status)}</Badge>{locked && <Lock size={16} className="text-[#6a7384]" aria-label="Locked" />}</div>
          <p className="text-[15px] text-[#6a7384] mt-1">{getReportTypeName(report.type)} · {report.jobNumber} · {report.clientName} · {formatDateTime(report.updatedAt)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && <Link to={`/reports/new?edit=${report.id}&type=${report.type}`} className="btn-secondary">Edit</Link>}
          {manager && pending && <>
            <button className="btn-secondary" onClick={() => setReject(true)}>Request changes</button>
            <button className="btn-primary" onClick={() => setApprove(true)}>Review and sign</button></>}
          {user?.role !== 'viewer' && <button className="btn-secondary" onClick={async () => { try { const r = await api.duplicateReport(report.id); showToast('New draft created from this report'); nav(`/reports/new?edit=${r.id}&type=${r.type}`); } catch (e: any) { showToast(e.message, 'error'); } }}><CopyPlus size={16} />Duplicate</button>}
          {(report.status === 'approved' || pending) && (mine || manager) && <button className="btn-secondary" onClick={async () => { try { const r = await api.shareReport(report.id); setShare(`${location.origin}${r.url}`); } catch (e: any) { showToast(e.message, 'error'); } }}><Share2 size={16} />Share</button>}
          <button className="btn-secondary" onClick={() => window.open(`/reports/${report.id}/print`, '_blank')}><Printer size={16} />Print / PDF</button>
          {manager && <button className="btn-danger" onClick={() => setDel(true)}>Delete</button>}
        </div>
      </div>

      {report.status === 'rejected' && report.reviewComment && <div className="no-print"><Notice tone="error" title="Changes requested">{report.reviewComment}</Notice></div>}
      {pending && mine && !manager && <div className="no-print"><Notice tone="info" title="Waiting for approval">Your report is signed and with a CWB supervisor. You will be notified when it is approved or sent back.</Notice></div>}
      {locked && <div className="no-print"><Notice tone="success" title="Approved and locked">Signed by {report.supervisorName || 'a CWB supervisor'} on {formatDateTime(report.supervisorSignedAt)}. An approved report cannot be changed.</Notice></div>}

      {!locked && user?.role !== 'viewer' && (mine || manager) && (
        <div className="no-print"><ReviewPanel reportId={report.id} initial={report.aiReview} getData={() => reportRef.current.data}
          onApply={canEdit ? async (field, value) => { const next = { ...reportRef.current.data, [field]: value }; await api.updateReport(report.id, { data: next }); reportRef.current = { ...reportRef.current, data: next }; setReport((r: any) => ({ ...r, data: next })); } : undefined} /></div>)}

      <div className="overflow-x-auto rounded-lg flex justify-center py-6 px-3 report-print-container" style={{ background: '#dfe4ee' }}>
        <ReportPreview type={report.type} data={previewData(report)} attachments={report.attachments || []} />
      </div>

      <Modal isOpen={approve} onClose={() => setApprove(false)} title="Approve as CWB supervisor" size="md">
        <div className="p-6 space-y-5">
          <p className="text-[15px] text-[#3d4452]">You are approving <b className="font-medium">{report.reportNumber}</b> as {user?.name}. Your signature is added and the report is locked, so it can no longer be changed.</p>
          <SignatureInput label="Your signature" value={sig} onChange={setSig} canSave={false} />
          <label className="flex items-center gap-2.5 text-[14px] text-[#3d4452]"><input type="checkbox" className="w-[18px] h-[18px] accent-[#0071fe]" checked={saveSig} onChange={e => setSaveSig(e.target.checked)} />Save this signature for next time</label>
          <div className="flex justify-end gap-3"><button className="btn-secondary" onClick={() => setApprove(false)}>Cancel</button><button className="btn-primary" disabled={!sig || busy} onClick={doApprove}>{busy ? 'Approving…' : 'Approve and lock'}</button></div>
        </div>
      </Modal>
      <Modal isOpen={!!share} onClose={() => setShare('')} title="Share report" size="sm">
        <div className="p-6 space-y-4">
          <p className="text-[15px] text-[#3d4452]">Anyone with this link can view the report. No sign-in is needed, and they cannot change anything.</p>
          <div className="flex gap-2"><input readOnly value={share} className="input-field !text-[13.5px]" onFocus={e => e.target.select()} /><button className="btn-primary" onClick={() => { navigator.clipboard.writeText(share); showToast('Link copied'); }}><Copy size={16} />Copy</button></div>
        </div>
      </Modal>
      <Modal isOpen={reject} onClose={() => setReject(false)} title="Request changes" size="md">
        <div className="p-6 space-y-4">
          <Textarea label="What needs to change?" value={comment} onChange={e => setComment(e.target.value)} placeholder="The technician will see this message." />
          <div className="flex justify-end gap-3"><button className="btn-secondary" onClick={() => setReject(false)}>Cancel</button>
            <button className="btn-primary" onClick={async () => { setReject(false); try { await api.rejectReport(report.id, comment); showToast('Sent back to the technician'); setComment(''); load(); } catch (e: any) { showToast(e.message, 'error'); } }}>Send back</button></div>
        </div>
      </Modal>
      <ConfirmDialog isOpen={del} onClose={() => setDel(false)} danger title="Delete this report?" message="This permanently removes the report and its photos." confirmLabel="Delete"
        onConfirm={async () => { try { await api.deleteReport(report.id); showToast('Report deleted'); location.href = '/reports'; } catch (e: any) { showToast(e.message, 'error'); } }} />
    </div>
  );
}
