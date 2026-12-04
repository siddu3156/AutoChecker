import React, { useState, useEffect } from 'react';
import WorkspaceLayout from '../components/WorkspaceLayout';
import api from '../api/client';

interface HistoryRecord {
  submission_id: number;
  usn: string;
  exam_name: string;
  subject: string;
  semester?: string;
  folder_id?: number | null;
  folder_name?: string | null;
  folder_names?: string[];
  date: string;
  max_marks: number | null;
  ai_score: number | null;
  final_marks: number | null;
  percentage?: number | null;
  status: string;
  attempt_number: number;
}

interface QuestionBreakdownItem {
  question_number: number;
  question_label?: string;
  max_marks: number;
  awarded_marks: number;
  text_similarity?: number;
  diagram_similarity?: number;
  ai_feedback?: string;
}

interface DetailModalData {
  submission_id: number;
  usn: string;
  exam_name: string;
  subject: string;
  semester?: string;
  folder_id?: number | null;
  folder_name?: string | null;
  max_marks: number | null;
  ai_score: number | null;
  final_marks: number | null;
  percentage?: number | null;
  status: string;
  ai_feedback_summary?: string;
  improvement_suggestions?: string;
  ai_feedback_bullets?: string[];
  teacher_notes?: string;
  approved_at?: string;
  questions?: QuestionBreakdownItem[];
}

interface FolderOption {
  id: number;
  name: string;
}

/**
 * Format date in Indian format: DD/MM/YYYY (e.g. 24/11/2026)
 */
export function formatIndianDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export default function EvaluationHistory() {
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  // Available folders for filtering
  const [folders, setFolders] = useState<FolderOption[]>([]);

  // 5 Required Filters
  const [filterUsn, setFilterUsn] = useState('');
  const [filterSubject, setFilterSubject] = useState('');
  const [filterSemester, setFilterSemester] = useState('');
  const [filterFolderId, setFilterFolderId] = useState<string>(''); // "" = all, "0" = unassigned, or folder_id
  const [filterStatus, setFilterStatus] = useState('');

  // Sorting & Pagination
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const pageSize = 25;

  // Detail Modal State
  const [selectedRecord, setSelectedRecord] = useState<DetailModalData | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Share Result State
  interface ShareHistoryItem {
    share_id: number;
    submission_id: number;
    usn: string;
    subject: string;
    semester?: string;
    recipient_email: string;
    shared_at?: string;
    last_sent_at?: string;
    viewed_at?: string;
    expires_at?: string;
    revoked_at?: string;
    is_revoked: boolean;
    link_status: string; // "Active" | "Expired" | "Revoked"
    email_delivery_status: string; // "sent" | "failed" | "pending"
    email_error?: string;
    marks_type?: string;
  }

  interface ShareInfo {
    status: string;
    recipient_email?: string;
    shared_at?: string;
    viewed_at?: string;
    expires_at?: string;
    share_url?: string;
    is_revoked?: boolean;
    email_delivery_status?: string;
    share_options?: any;
    shares?: ShareHistoryItem[];
  }

  interface ShareTarget {
    submission_id: number;
    usn: string;
    subject: string;
    semester?: string;
    status: string;
  }

  const [activeTab, setActiveTab] = useState<'evaluations' | 'shares'>('evaluations');
  const [shareHistoryList, setShareHistoryList] = useState<ShareHistoryItem[]>([]);
  const [shareHistoryLoading, setShareHistoryLoading] = useState(false);
  const [actionShareId, setActionShareId] = useState<number | null>(null);

  const [shareInfo, setShareInfo] = useState<ShareInfo | null>(null);
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareEmail, setShareEmail] = useState('');
  const [shareDays, setShareDays] = useState(30);
  const [includeMarks, setIncludeMarks] = useState(true);
  const [includeRemarks, setIncludeRemarks] = useState(true);
  const [includeAi, setIncludeAi] = useState(true);
  const [includeSheet, setIncludeSheet] = useState(true);
  const [sharingLoading, setSharingLoading] = useState(false);
  const [shareError, setShareError] = useState('');
  const [shareSuccessMsg, setShareSuccessMsg] = useState('');
  const [generatedShareUrl, setGeneratedShareUrl] = useState('');

  // Delete Confirmation Modal State
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; usn: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Approve Modal State (Part 5)
  interface ApproveTarget {
    submission_id: number;
    usn: string;
    subject: string;
    ai_score: number | null;
    max_marks: number | null;
  }
  const [approveTarget, setApproveTarget] = useState<ApproveTarget | null>(null);
  const [approveMarks, setApproveMarks] = useState('');
  const [approveNotes, setApproveNotes] = useState('');
  const [approveLoading, setApproveLoading] = useState(false);
  const [approveError, setApproveError] = useState('');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  const fetchShareHistory = async () => {
    setShareHistoryLoading(true);
    try {
      const res = await api.get('/shares/history');
      if (Array.isArray(res.data)) {
        setShareHistoryList(res.data);
      }
    } catch {
      // ignore initial error
    } finally {
      setShareHistoryLoading(false);
    }
  };

  useEffect(() => {
    // Load account-isolated folders & persisted sharing history
    api.get('/folders')
      .then((res) => {
        if (Array.isArray(res.data)) {
          setFolders(res.data);
        }
      })
      .catch(() => {});
    fetchShareHistory();
  }, []);

  useEffect(() => {
    fetchHistory(page, sortOrder);
  }, [page, sortOrder]);

  const fetchHistory = async (
    targetPage = page,
    targetOrder = sortOrder,
    customFilters?: {
      usn?: string;
      subject?: string;
      semester?: string;
      folderId?: string;
      status?: string;
    }
  ) => {
    setLoading(true);
    setError('');
    try {
      const activeUsn = customFilters ? customFilters.usn : filterUsn;
      const activeSubject = customFilters ? customFilters.subject : filterSubject;
      const activeSemester = customFilters ? customFilters.semester : filterSemester;
      const activeFolderId = customFilters ? customFilters.folderId : filterFolderId;
      const activeStatus = customFilters ? customFilters.status : filterStatus;

      const params: Record<string, string | number> = {
        page: targetPage,
        page_size: pageSize,
        sort_by: 'created_at',
        order: targetOrder,
      };

      if (activeUsn && activeUsn.trim()) params.usn = activeUsn.trim();
      if (activeSubject && activeSubject.trim()) params.subject = activeSubject.trim();
      if (activeSemester && activeSemester.trim()) params.semester = activeSemester.trim();
      if (activeStatus && activeStatus.trim()) params.status = activeStatus.trim();
      if (activeFolderId !== '' && activeFolderId !== undefined && activeFolderId !== null) {
        params.folder_id = Number(activeFolderId);
      }

      const res = await api.get('/history', { params });
      const rawItems = res.data.items || [];
      const mapped: HistoryRecord[] = rawItems.map((h: any) => ({
        submission_id: h.submission_id ?? h.id,
        usn: h.usn,
        exam_name: h.exam_name,
        subject: h.subject ?? (h.exam_name ? h.exam_name.split(' - ')[0] : 'Evaluation'),
        semester: h.semester ?? '',
        folder_id: h.folder_id ?? null,
        folder_name: h.folder_name ?? null,
        folder_names: h.folder_names ?? (h.folder_name ? [h.folder_name] : []),
        date: h.date ?? h.created_at ?? '',
        max_marks: h.max_marks ?? null,
        ai_score: h.ai_score ?? null,
        final_marks: h.final_marks ?? null,
        percentage: h.percentage ?? null,
        status: h.status,
        attempt_number: h.attempt_number ?? 1,
      }));

      setRecords(mapped);
      setTotalCount(res.data.total !== undefined ? res.data.total : mapped.length);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to load evaluation history.');
    } finally {
      setLoading(false);
    }
  };

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchHistory(1, sortOrder);
  };

  const handleResetFilters = () => {
    setFilterUsn('');
    setFilterSubject('');
    setFilterSemester('');
    setFilterFolderId('');
    setFilterStatus('');
    setPage(1);
    fetchHistory(1, sortOrder, {
      usn: '',
      subject: '',
      semester: '',
      folderId: '',
      status: '',
    });
  };

  const handleExport = async () => {
    try {
      const params: Record<string, string | number> = {
        order: sortOrder,
      };
      if (filterUsn.trim()) params.usn = filterUsn.trim();
      if (filterSubject.trim()) params.subject = filterSubject.trim();
      if (filterSemester.trim()) params.semester = filterSemester.trim();
      if (filterStatus.trim()) params.status = filterStatus.trim();
      if (filterFolderId !== '') params.folder_id = Number(filterFolderId);

      const res = await api.get('/history/export/csv', {
        params,
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `autoeval_history_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      showToast('Evaluation history exported as CSV.');
    } catch {
      setError('Export failed.');
    }
  };

  const openDetails = async (submissionId: number) => {
    setLoadingDetail(true);
    setSelectedRecord(null);
    setShareInfo(null);
    setGeneratedShareUrl('');
    setShareError('');
    setShareSuccessMsg('');
    try {
      const [res, shareRes] = await Promise.all([
        api.get(`/history/${submissionId}`),
        api.get(`/history/${submissionId}/share-status`).catch(() => ({ data: { status: 'Not Shared', shares: [] } })),
      ]);
      setSelectedRecord(res.data);
      setShareInfo(shareRes.data);
    } catch (err: any) {
      alert('Could not retrieve evaluation details: ' + (err.response?.data?.detail || err.message));
    } finally {
      setLoadingDetail(false);
    }
  };

  const openShareModalFor = async (target: ShareTarget) => {
    setShareTarget(target);
    setShareEmail('');
    setShareError('');
    setShareSuccessMsg('');
    setGeneratedShareUrl('');
    setShowShareModal(true);
    try {
      const shareRes = await api.get(`/history/${target.submission_id}/share-status`);
      setShareInfo(shareRes.data);
    } catch {
      setShareInfo({ status: 'Not Shared', shares: [] });
    }
  };

  const handleShareSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const targetSubId = shareTarget?.submission_id ?? selectedRecord?.submission_id;
    if (!targetSubId) return;

    const cleanEmail = shareEmail.trim().toLowerCase();
    const emailPattern = /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/;
    if (!cleanEmail || !emailPattern.test(cleanEmail)) {
      setShareError('Please enter a valid recipient email address.');
      return;
    }

    setSharingLoading(true);
    setShareError('');
    setShareSuccessMsg('');
    setGeneratedShareUrl('');

    try {
      const res = await api.post(`/history/${targetSubId}/share`, {
        recipient_email: cleanEmail,
        expires_in_days: shareDays,
        share_options: {
          include_complete: true,
          include_marks: includeMarks,
          include_remarks: includeRemarks,
          include_ai_feedback: includeAi,
          include_answer_sheet: includeSheet,
        },
      });

      const relUrl = res.data.share_url || '';
      const fullUrl = relUrl.startsWith('http') ? relUrl : `${window.location.origin}${relUrl}`;
      setGeneratedShareUrl(fullUrl);
      setShareSuccessMsg(res.data.message || `Shared successfully and invitation email sent to ${cleanEmail}.`);
      setShareEmail('');
      showToast(`Evaluation shared and email sent to ${cleanEmail}`);
      await fetchShareHistory();
      const statusRes = await api.get(`/history/${targetSubId}/share-status`).catch(() => null);
      if (statusRes?.data) setShareInfo(statusRes.data);
    } catch (err: any) {
      setShareError(err.response?.data?.detail || 'Failed to share evaluation and send email.');
      await fetchShareHistory();
      const statusRes = await api.get(`/history/${targetSubId}/share-status`).catch(() => null);
      if (statusRes?.data) setShareInfo(statusRes.data);
    } finally {
      setSharingLoading(false);
    }
  };

  const handleResendShare = async (shareId: number, recipientEmail: string, subId?: number) => {
    setActionShareId(shareId);
    setShareError('');
    setShareSuccessMsg('');
    try {
      const res = await api.post(`/shares/${shareId}/resend`);
      const relUrl = res.data.share_url || '';
      const fullUrl = relUrl.startsWith('http') ? relUrl : `${window.location.origin}${relUrl}`;
      if (showShareModal) {
        setGeneratedShareUrl(fullUrl);
        setShareSuccessMsg(res.data.message || `Resent sharing email to ${recipientEmail}.`);
      }
      showToast(`Email invitation resent to ${recipientEmail}`);
      await fetchShareHistory();
      const targetId = subId ?? shareTarget?.submission_id ?? selectedRecord?.submission_id;
      if (targetId) {
        const statusRes = await api.get(`/history/${targetId}/share-status`).catch(() => null);
        if (statusRes?.data) setShareInfo(statusRes.data);
      }
    } catch (err: any) {
      const errMsg = err.response?.data?.detail || `Failed to resend email to ${recipientEmail}.`;
      if (showShareModal) setShareError(errMsg);
      else setError(errMsg);
      await fetchShareHistory();
    } finally {
      setActionShareId(null);
    }
  };

  const handleRevokeSingleShare = async (shareId: number, subId?: number) => {
    setActionShareId(shareId);
    setShareError('');
    try {
      await api.post(`/shares/${shareId}/revoke`);
      showToast('Sharing link has been revoked.');
      await fetchShareHistory();
      const targetId = subId ?? shareTarget?.submission_id ?? selectedRecord?.submission_id;
      if (targetId) {
        const statusRes = await api.get(`/history/${targetId}/share-status`).catch(() => null);
        if (statusRes?.data) setShareInfo(statusRes.data);
      }
    } catch (err: any) {
      const errMsg = err.response?.data?.detail || 'Failed to revoke sharing link.';
      if (showShareModal) setShareError(errMsg);
      else setError(errMsg);
    } finally {
      setActionShareId(null);
    }
  };

  const handleCopyLink = () => {
    if (!generatedShareUrl) return;
    navigator.clipboard.writeText(generatedShareUrl);
    showToast('Result sharing link copied to clipboard!');
  };

  const handleRevokeShare = async () => {
    const targetSubId = shareTarget?.submission_id ?? selectedRecord?.submission_id;
    if (!targetSubId) return;
    setSharingLoading(true);
    try {
      await api.post(`/history/${targetSubId}/share/revoke`);
      setShareInfo((prev) => prev ? { ...prev, status: 'Revoked', is_revoked: true } : null);
      setGeneratedShareUrl('');
      setShareSuccessMsg('');
      showToast('All active sharing links for this evaluation have been revoked.');
      await fetchShareHistory();
      const statusRes = await api.get(`/history/${targetSubId}/share-status`).catch(() => null);
      if (statusRes?.data) setShareInfo(statusRes.data);
    } catch (err: any) {
      setShareError(err.response?.data?.detail || 'Failed to revoke links.');
    } finally {
      setSharingLoading(false);
    }
  };

  // Open approve modal for EVALUATED submissions
  const openApproveModal = (r: HistoryRecord) => {
    setApproveTarget({
      submission_id: r.submission_id,
      usn: r.usn,
      subject: r.subject,
      ai_score: r.ai_score,
      max_marks: r.max_marks,
    });
    setApproveMarks(String(r.ai_score ?? ''));
    setApproveNotes('');
    setApproveError('');
  };

  const handleConfirmApprove = async () => {
    if (!approveTarget) return;
    const marks = parseFloat(approveMarks);
    if (isNaN(marks) || marks < 0 || (approveTarget.max_marks !== null && marks > approveTarget.max_marks)) {
      setApproveError(`Please enter valid marks between 0 and ${approveTarget.max_marks ?? '?'}.`);
      return;
    }
    setApproveLoading(true);
    setApproveError('');
    try {
      await api.post('/evaluations/workspace/approve', {
        submission_id: approveTarget.submission_id,
        final_marks: marks,
        teacher_notes: approveNotes.trim(),
      });
      showToast(`Evaluation for ${approveTarget.usn} approved successfully.`);
      setApproveTarget(null);
      fetchHistory(page, sortOrder);
    } catch (err: any) {
      setApproveError(err.response?.data?.detail || 'Failed to approve evaluation. Please try again.');
    } finally {
      setApproveLoading(false);
    }
  };

  // Open custom centered delete confirmation modal
  const openDeleteModal = (submissionId: number, usn: string) => {
    setDeleteTarget({ id: submissionId, usn });
    setDeleteError('');
  };

  // Perform permanent evaluation deletion
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/history/${deleteTarget.id}`);
      showToast(`Evaluation for ${deleteTarget.usn} deleted successfully.`);
      setRecords((prev) => prev.filter((r) => r.submission_id !== deleteTarget.id));
      setTotalCount((c) => Math.max(0, c - 1));
      setDeleteTarget(null);
      fetchHistory(page, sortOrder);
      fetchShareHistory();
    } catch (err: any) {
      setDeleteError(err.response?.data?.detail || 'Failed to delete evaluation.');
    } finally {
      setIsDeleting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const s = (status || '').toLowerCase();
    if (s === 'approved') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          APPROVED
        </span>
      );
    }
    if (s === 'evaluated' || s === 'reviewed') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4]">
          EVALUATED
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
        PENDING
      </span>
    );
  };

  const totalPages = Math.ceil(totalCount / pageSize);

  return (
    <WorkspaceLayout>
      <div className="space-y-6">

        {/* Toast Notification */}
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 bg-[#232323] text-white px-5 py-3 rounded-2xl shadow-2xl border border-[#6BE3A4] flex items-center gap-2.5 text-xs font-semibold animate-in slide-in-from-bottom-4">
            <span className="text-[#145A38]">✓</span>
            <span>{toastMessage}</span>
          </div>
        )}

        {/* ──────────────────────────────────────────────────────────────────────────
            PAGE HEADER
        ────────────────────────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-[#6BE3A4]/80">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4] flex items-center justify-center flex-shrink-0 shadow-sm">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#232323] tracking-tight">
                Evaluation <span className="text-[#145A38]">History</span>
              </h1>
              <p className="text-xs text-gray-500 font-medium">
                Showing {records.length} of {totalCount} examination evaluations performed under your account.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleExport}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 hover:border-[#145A38] hover:text-[#145A38] text-[#232323] font-bold text-xs rounded-xl transition-all shadow-sm active:scale-95"
          >
            <svg className="w-4 h-4 text-[#145A38]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            <span>Export CSV</span>
          </button>
        </div>

        {/* ── TAB SWITCHER: EVALUATION HISTORY / SHARING HISTORY ────────────── */}
        <div className="flex items-center gap-2 bg-white p-1.5 rounded-2xl border border-[#6BE3A4]/80 w-fit shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('evaluations')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'evaluations'
                ? 'bg-[#232323] text-white shadow-xs'
                : 'text-gray-600 hover:text-[#232323] hover:bg-gray-50'
            }`}
          >
            Evaluation History ({totalCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('shares');
              fetchShareHistory();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'shares'
                ? 'bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4] shadow-xs'
                : 'text-gray-600 hover:text-[#145A38] hover:bg-[#F3F3F3]'
            }`}
          >
            <span>Sharing History ({shareHistoryList.length})</span>
          </button>
        </div>

        {activeTab === 'shares' ? (
          <div className="bg-white rounded-3xl border border-[#6BE3A4]/80 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-[#232323]">
                  Evaluation Sharing History
                </h2>
                <p className="text-xs text-gray-500">
                  Track recipient email invitations, delivery status, link validity, and resend or revoke access at any time.
                </p>
              </div>
              <button
                type="button"
                onClick={fetchShareHistory}
                className="self-start sm:self-auto px-3 py-1.5 bg-white border border-gray-200 hover:border-[#145A38] text-xs font-bold text-[#232323] rounded-xl cursor-pointer"
              >
                Refresh
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F3F3F3] border-b border-gray-100 text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                    <th className="py-3.5 px-4">Recipient Email</th>
                    <th className="py-3.5 px-3">Student USN</th>
                    <th className="py-3.5 px-3">Subject</th>
                    <th className="py-3.5 px-3">Date Shared</th>
                    <th className="py-3.5 px-3 text-center">Email Delivery</th>
                    <th className="py-3.5 px-3 text-center">Link Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {shareHistoryLoading ? (
                    <tr>
                      <td colSpan={7} className="py-16 text-center text-gray-400">
                        Loading sharing history...
                      </td>
                    </tr>
                  ) : shareHistoryList.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-16 text-center text-gray-400">
                        No evaluations have been shared yet. Open Evaluation History and click Share on any evaluated paper.
                      </td>
                    </tr>
                  ) : (
                    shareHistoryList.map((item) => (
                      <tr key={item.share_id} className="hover:bg-[#F3F3F3]/70 transition-colors">
                        <td className="py-3.5 px-4 font-bold text-[#232323]">
                          {item.recipient_email}
                          {item.viewed_at && (
                            <span className="block text-[10px] font-semibold text-emerald-600">
                              Viewed {formatIndianDate(item.viewed_at)}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 font-mono font-bold text-[#232323]">
                          {item.usn}
                        </td>
                        <td className="py-3.5 px-3 text-gray-700 font-semibold">
                          {item.subject}
                          {item.semester && (
                            <span className="block text-[10px] text-gray-400 font-normal">
                              {item.semester} • {item.marks_type}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-gray-600">
                          {formatIndianDate(item.shared_at)}
                          {item.expires_at && (
                            <span className="block text-[10px] text-gray-400">
                              Expires {formatIndianDate(item.expires_at)}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-center">
                          {item.email_delivery_status === 'sent' ? (
                            <span
                              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                              title="Accepted by SMTP provider"
                            >
                              Sent (Accepted)
                            </span>
                          ) : item.email_delivery_status === 'failed' ? (
                            <div className="inline-flex flex-col items-center">
                              <span
                                className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200"
                                title={item.email_error || 'Email delivery failed'}
                              >
                                Failed
                              </span>
                              {item.email_error && (
                                <span className="text-[10px] text-red-500 max-w-[160px] truncate mt-0.5" title={item.email_error}>
                                  {item.email_error}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-center">
                          {item.link_status === 'Active' ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#232323] border border-blue-200">
                              Active
                            </span>
                          ) : item.link_status === 'Expired' ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              Expired
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-600 border border-gray-200">
                              Revoked
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {item.link_status === 'Active' && (
                              <button
                                type="button"
                                disabled={actionShareId === item.share_id}
                                onClick={() => handleResendShare(item.share_id, item.recipient_email, item.submission_id)}
                                className="px-2.5 py-1 rounded-lg bg-[#E9FFF3] hover:bg-[#A1FFCB] text-[#145A38] font-bold text-xs border border-[#6BE3A4] transition-colors disabled:opacity-40 cursor-pointer"
                              >
                                {actionShareId === item.share_id ? 'Sending...' : 'Resend'}
                              </button>
                            )}
                            {item.link_status === 'Active' && (
                              <button
                                type="button"
                                disabled={actionShareId === item.share_id}
                                onClick={() => handleRevokeSingleShare(item.share_id, item.submission_id)}
                                className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs border border-red-200 transition-colors disabled:opacity-40 cursor-pointer"
                              >
                                Revoke
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <>

        {/* ──────────────────────────────────────────────────────────────────────────
            FILTERS BAR (All 5 Filters Functional With Backend)
        ────────────────────────────────────────────────────────────────────────── */}
        <div className="bg-white rounded-3xl p-5 border border-[#6BE3A4]/80 shadow-sm">
          <form onSubmit={handleFilterSubmit} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {/* 1. Student USN */}
            <div>
              <label className="block text-[11px] font-bold text-gray-600 mb-1">Student USN</label>
              <input
                type="text"
                value={filterUsn}
                onChange={(e) => setFilterUsn(e.target.value)}
                placeholder="Search USN..."
                className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-[#232323] focus:outline-none focus:border-[#145A38]"
              />
            </div>

            {/* 2. Subject */}
            <div>
              <label className="block text-[11px] font-bold text-gray-600 mb-1">Subject</label>
              <input
                type="text"
                value={filterSubject}
                onChange={(e) => setFilterSubject(e.target.value)}
                placeholder="Subject..."
                className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-[#232323] focus:outline-none focus:border-[#145A38]"
              />
            </div>

            {/* 3. Semester */}
            <div>
              <label className="block text-[11px] font-bold text-gray-600 mb-1">Semester</label>
              <select
                value={filterSemester}
                onChange={(e) => setFilterSemester(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-[#232323] focus:outline-none focus:border-[#145A38]"
              >
                <option value="">All Semesters</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                  <option key={s} value={`Semester ${s}`}>Semester {s}</option>
                ))}
              </select>
            </div>

            {/* 4. Folder (including Unassigned) */}
            <div>
              <label className="block text-[11px] font-bold text-gray-600 mb-1">Folder</label>
              <select
                value={filterFolderId}
                onChange={(e) => setFilterFolderId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-[#232323] focus:outline-none focus:border-[#145A38]"
              >
                <option value="">All Folders</option>
                <option value="0">Unassigned (Unfiled)</option>
                {folders.map((f) => (
                  <option key={f.id} value={String(f.id)}>📁 {f.name}</option>
                ))}
              </select>
            </div>

            {/* 5. Status */}
            <div>
              <label className="block text-[11px] font-bold text-gray-600 mb-1">Status</label>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-[#232323] focus:outline-none focus:border-[#145A38]"
              >
                <option value="">All Statuses</option>
                <option value="approved">Approved</option>
                <option value="evaluated">Evaluated</option>
                <option value="pending">Pending</option>
              </select>
            </div>

            {/* Filter & Reset Action Buttons */}
            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="flex-1 bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] font-bold py-2 px-3 rounded-xl text-xs transition-all shadow-card active:scale-95"
              >
                Filter
              </button>
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs transition-colors"
                title="Reset all filters"
              >
                Reset
              </button>
            </div>
          </form>

          {/* Sort order toggle */}
          <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
            <span>
              Order: <strong>{sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc')}
              className="text-[#145A38] font-bold hover:underline"
            >
              Switch to {sortOrder === 'desc' ? 'Oldest First' : 'Newest First'} &rarr;
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-600 font-semibold">
            {error}
          </div>
        )}

        {/* ──────────────────────────────────────────────────────────────────────────
            TABLE OF RECORDS (Clean Interface: No Checkboxes, No +Folder button)
        ────────────────────────────────────────────────────────────────────────── */}
        <div className="bg-white rounded-3xl border border-[#232323]/12 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F3F3F3] border-b border-gray-100 text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Student USN</th>
                  <th className="py-3.5 px-3">Subject</th>
                  <th className="py-3.5 px-3">Semester</th>
                  <th className="py-3.5 px-3">Evaluation Date</th>
                  <th className="py-3.5 px-3 text-center">AI Marks</th>
                  <th className="py-3.5 px-3 text-center">Approved Marks</th>
                  <th className="py-3.5 px-3 text-center">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-16 text-center text-gray-400">
                      <div className="flex items-center justify-center gap-2">
                        <div className="w-5 h-5 border-2 border-[#145A38] border-t-transparent rounded-full animate-spin" />
                        <span>Loading evaluation records...</span>
                      </div>
                    </td>
                  </tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-16 text-center text-gray-400">
                      No evaluation records found under your account matching the criteria.
                    </td>
                  </tr>
                ) : (
                  records.map((r) => (
                    <tr
                      key={r.submission_id}
                      className="hover:bg-[#F3F3F3] transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono font-bold text-[#232323]">
                        {r.usn}
                      </td>
                      <td className="py-3.5 px-3 font-bold text-[#232323]">
                        {r.subject}
                      </td>
                      <td className="py-3.5 px-3 text-gray-500">
                        {r.semester || '—'}
                      </td>
                      {/* Date in Indian Format: DD/MM/YYYY */}
                      <td className="py-3.5 px-3 text-gray-600 font-medium">
                        {formatIndianDate(r.date)}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="font-bold text-gray-700">
                          {r.ai_score !== null ? r.ai_score : '—'}
                          {r.max_marks ? ` / ${r.max_marks}` : ''}
                        </span>
                        {r.ai_score !== null && r.max_marks ? (
                          <span className="block text-[10px] text-gray-400 font-semibold">
                            {((r.ai_score / r.max_marks) * 100).toFixed(1)}%
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="font-extrabold text-[#145A38]">
                          {r.final_marks !== null ? r.final_marks : '—'}
                          {r.max_marks ? ` / ${r.max_marks}` : ''}
                        </span>
                        {r.final_marks !== null && r.max_marks ? (
                          <span className="block text-[10px] text-[#145A38] font-bold">
                            {((r.final_marks / r.max_marks) * 100).toFixed(1)}%
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        {getStatusBadge(r.status)}
                      </td>
                      {/* Action buttons: View, Share, Approve, Delete */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openDetails(r.submission_id)}
                            className="px-3 py-1 rounded-lg bg-[#E9FFF3] border border-[#6BE3A4] text-[#145A38] hover:bg-[#A1FFCB] font-bold text-xs transition-colors shadow-2xs cursor-pointer"
                          >
                            View
                          </button>
                          {(r.status?.toLowerCase() === 'approved' ||
                            r.status?.toLowerCase() === 'evaluated' ||
                            r.status?.toLowerCase() === 'reviewed') && (
                            <button
                              type="button"
                              onClick={() =>
                                openShareModalFor({
                                  submission_id: r.submission_id,
                                  usn: r.usn,
                                  subject: r.subject,
                                  semester: r.semester,
                                  status: r.status,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#232323] font-bold text-xs transition-colors border border-blue-200 cursor-pointer"
                              title="Share evaluated answer sheet via email"
                            >
                              Share
                            </button>
                          )}
                          {(r.status?.toLowerCase() === 'evaluated' || r.status?.toLowerCase() === 'pending') && (
                            <button
                              type="button"
                              onClick={() => openApproveModal(r)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs transition-colors border border-emerald-200 hover:border-emerald-300 cursor-pointer"
                              title="Approve evaluation and save final marks"
                            >
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openDeleteModal(r.submission_id, r.usn)}
                            className="px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-red-50 text-gray-400 hover:text-red-600 font-bold text-xs transition-colors border border-gray-200 hover:border-red-200 cursor-pointer"
                            title="Delete evaluation permanently"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="p-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 bg-gray-100 hover:bg-gray-200 rounded-lg disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1 bg-gray-100 hover:bg-gray-200 rounded-lg disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
          </>
        )}

        {/* Loading Detail Spinner */}
        {loadingDetail && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-xs">
            <div className="w-8 h-8 border-3 border-[#145A38] border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* ── DETAIL MODAL ────────────────────────────────────────────────────── */}
        {selectedRecord && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl border border-[#6BE3A4]/80 space-y-4 my-8 animate-in fade-in zoom-in-95">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-gray-100 gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-extrabold text-[#232323]">
                      Evaluation Details: {selectedRecord.usn}
                    </h3>
                    {/* Share Status Badge */}
                    {shareInfo?.status === 'Viewed by Recipient' ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Viewed by Recipient
                      </span>
                    ) : shareInfo?.status === 'Active' ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4]">
                        Active Share
                      </span>
                    ) : shareInfo?.status === 'Expired' || shareInfo?.status === 'Revoked' ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600 border border-gray-200">
                        {shareInfo.status}
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-50 text-gray-400 border border-gray-200">
                        Not Shared
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500">
                    {selectedRecord.subject} • {selectedRecord.semester || 'Semester N/A'}
                    {selectedRecord.folder_name && ` • Folder: ${selectedRecord.folder_name}`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {/* Share Button (Approved or Evaluated/Reviewed) */}
                  {['approved', 'evaluated', 'reviewed'].includes(selectedRecord.status.toLowerCase()) ? (
                    <button
                      type="button"
                      onClick={() =>
                        openShareModalFor({
                          submission_id: selectedRecord.submission_id,
                          usn: selectedRecord.usn,
                          subject: selectedRecord.subject,
                          semester: selectedRecord.semester,
                          status: selectedRecord.status,
                        })
                      }
                      className="px-3.5 py-1.5 bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] rounded-xl text-xs font-bold transition-all shadow-card flex items-center gap-1.5 active:scale-95 cursor-pointer"
                    >
                      <span>Share Result</span>
                    </button>
                  ) : (
                    <span className="text-[10px] text-amber-700 bg-amber-50 px-2 py-1 rounded-xl border border-amber-200 font-semibold">
                      Evaluation Pending
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedRecord(null)}
                    className="text-gray-400 hover:text-gray-600 font-bold p-1 text-sm cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Share Info Banner (if shared) */}
              {shareInfo && shareInfo.status !== 'Not Shared' && (
                <div className="p-3 bg-[#F3F3F3] rounded-2xl border border-[#6BE3A4]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-[#232323]">Sharing Status: </span>
                    <span className="font-semibold text-gray-700">{shareInfo.status}</span>
                    {shareInfo.recipient_email && (
                      <span className="text-gray-500 ml-2">• Sent to: <strong>{shareInfo.recipient_email}</strong></span>
                    )}
                    {shareInfo.shared_at && (
                      <span className="text-gray-400 ml-2">• Shared: {formatIndianDate(shareInfo.shared_at)}</span>
                    )}
                    {shareInfo.viewed_at && (
                      <span className="text-emerald-600 ml-2">• Viewed: {formatIndianDate(shareInfo.viewed_at)}</span>
                    )}
                  </div>
                  {generatedShareUrl && (
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="text-[#145A38] hover:underline font-bold text-xs flex-shrink-0"
                    >
                      Copy Link
                    </button>
                  )}
                </div>
              )}

              {/* Marks Summary */}
              <div className="grid grid-cols-2 gap-3 p-3.5 bg-[#F3F3F3] rounded-2xl border border-[#6BE3A4]/80">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">AI Suggested Marks</span>
                  <p className="text-base font-extrabold text-[#232323]">
                    {selectedRecord.ai_score ?? '—'} / {selectedRecord.max_marks}
                  </p>
                  {selectedRecord.ai_score !== null && selectedRecord.max_marks && (
                    <span className="text-[11px] font-bold text-gray-500">
                      Percentage: {((selectedRecord.ai_score / selectedRecord.max_marks) * 100).toFixed(1)}%
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Final Approved Marks</span>
                  <p className="text-base font-extrabold text-[#145A38]">
                    {selectedRecord.final_marks ?? '—'} / {selectedRecord.max_marks}
                  </p>
                  {selectedRecord.final_marks !== null && selectedRecord.max_marks && (
                    <span className="text-[11px] font-bold text-[#145A38]">
                      Percentage: {((selectedRecord.final_marks / selectedRecord.max_marks) * 100).toFixed(1)}%
                    </span>
                  )}
                </div>
              </div>

              {/* AI Feedback Bullets */}
              {selectedRecord.ai_feedback_bullets && selectedRecord.ai_feedback_bullets.length > 0 && (
                <div className="p-3.5 bg-white rounded-2xl border border-[#6BE3A4]/80 space-y-1.5">
                  <h4 className="text-xs font-bold text-[#232323] flex items-center gap-1.5">
                    <span>🤖</span> AI Suggestions &amp; Feedback:
                  </h4>
                  <ul className="text-xs text-gray-600 space-y-1 pl-4 list-disc">
                    {selectedRecord.ai_feedback_bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Teacher Remarks */}
              {selectedRecord.teacher_notes && (
                <div className="p-3 bg-gray-50 rounded-2xl border border-gray-200">
                  <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Teacher Remarks:</span>
                  <p className="text-xs text-[#232323] mt-0.5">{selectedRecord.teacher_notes}</p>
                </div>
              )}

              {/* Questions Breakdown */}
              {selectedRecord.questions && selectedRecord.questions.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold text-[#232323] mb-2">Question Breakdown:</h4>
                  <div className="border border-gray-100 rounded-xl overflow-hidden text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-gray-50 text-gray-500 text-[10px] uppercase font-bold">
                        <tr>
                          <th className="py-2 px-3">Q#</th>
                          <th className="py-2 px-3">Max</th>
                          <th className="py-2 px-3">Awarded</th>
                          <th className="py-2 px-3">Feedback</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {selectedRecord.questions.map((q) => (
                          <tr key={q.question_number}>
                            <td className="py-2 px-3 font-bold text-[#232323]">
                              {q.question_label || `Q${q.question_number}`}
                            </td>
                            <td className="py-2 px-3 text-gray-500">{q.max_marks}</td>
                            <td className="py-2 px-3 font-bold text-[#145A38]">{q.awarded_marks}</td>
                            <td className="py-2 px-3 text-gray-500 text-[11px]">{q.ai_feedback || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedRecord(null)}
                  className="px-5 py-2 bg-[#232323] text-white text-xs font-bold rounded-xl"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── SHARE RESULT MODAL (Feature 1) ─────────────────────────────────── */}
        {showShareModal && shareTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-xl w-full shadow-2xl border border-[#6BE3A4]/80 space-y-4 my-8 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div>
                  <h3 className="text-base font-extrabold text-[#232323]">
                    Share Evaluated Answer Sheet
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Student USN: <span className="font-mono font-bold text-[#232323]">{shareTarget.usn}</span> • {shareTarget.subject}
                    {' '}•{' '}
                    <span className="font-semibold text-[#145A38]">
                      {shareTarget.status?.toLowerCase() === 'approved' ? 'Approved Final Marks' : 'AI-Suggested Marks'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowShareModal(false)}
                  className="text-gray-400 hover:text-gray-600 font-bold p-1 text-sm cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {shareError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-semibold leading-relaxed">
                  <strong>Delivery Notice: </strong>{shareError}
                </div>
              )}

              {shareSuccessMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-semibold leading-relaxed">
                  {shareSuccessMsg}
                </div>
              )}

              <form onSubmit={handleShareSubmit} className="space-y-4">
                {/* Recipient Email */}
                <div>
                  <label className="block text-xs font-bold text-[#232323] mb-1">
                    Recipient Email Address <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="e.g. student@institution.edu or reviewer@college.edu"
                    value={shareEmail}
                    onChange={(e) => setShareEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-[#232323] focus:outline-none focus:border-[#145A38]"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">
                    Each recipient receives a unique secure link and email invitation with the evaluation summary and answer sheet download.
                  </p>
                </div>

                {/* Expiration Days */}
                <div>
                  <label className="block text-xs font-bold text-[#232323] mb-1">
                    Link Expiration Duration
                  </label>
                  <select
                    value={shareDays}
                    onChange={(e) => setShareDays(Number(e.target.value))}
                    className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-[#232323] focus:outline-none focus:border-[#145A38]"
                  >
                    <option value={7}>7 Days</option>
                    <option value={15}>15 Days</option>
                    <option value={30}>30 Days (Recommended)</option>
                    <option value={60}>60 Days</option>
                    <option value={90}>90 Days</option>
                  </select>
                </div>

                {/* What to Share Checkboxes */}
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-bold text-[#232323]">
                    Include in Shared Evaluation:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <label className="flex items-center gap-2 p-2 bg-gray-50 rounded-xl border border-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeMarks}
                        onChange={(e) => setIncludeMarks(e.target.checked)}
                        className="text-[#145A38] rounded focus:ring-[#145A38]"
                      />
                      <span className="font-semibold text-gray-700">Marks &amp; Question Breakdown</span>
                    </label>

                    <label className="flex items-center gap-2 p-2 bg-gray-50 rounded-xl border border-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeRemarks}
                        onChange={(e) => setIncludeRemarks(e.target.checked)}
                        className="text-[#145A38] rounded focus:ring-[#145A38]"
                      />
                      <span className="font-semibold text-gray-700">Teacher Remarks</span>
                    </label>

                    <label className="flex items-center gap-2 p-2 bg-gray-50 rounded-xl border border-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeAi}
                        onChange={(e) => setIncludeAi(e.target.checked)}
                        className="text-[#145A38] rounded focus:ring-[#145A38]"
                      />
                      <span className="font-semibold text-gray-700">AI Feedback &amp; Insights</span>
                    </label>

                    <label className="flex items-center gap-2 p-2 bg-gray-50 rounded-xl border border-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSheet}
                        onChange={(e) => setIncludeSheet(e.target.checked)}
                        className="text-[#145A38] rounded focus:ring-[#145A38]"
                      />
                      <span className="font-semibold text-gray-700">Original Answer Sheet</span>
                    </label>
                  </div>
                </div>

                {/* Generated Link Display */}
                {generatedShareUrl && (
                  <div className="p-3.5 bg-[#E9FFF3]/40 border border-[#6BE3A4] rounded-2xl space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#145A38]">Latest Secure Sharing Link:</span>
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="text-xs font-bold text-[#145A38] hover:underline cursor-pointer"
                      >
                        Copy Link
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={generatedShareUrl}
                        className="flex-1 px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-mono text-gray-700 select-all"
                      />
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="px-3 py-1.5 bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4] rounded-lg text-xs font-bold shadow-xs hover:bg-[#6BE3A4] cursor-pointer"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                  {shareInfo?.shares && shareInfo.shares.some((s) => s.link_status === 'Active') ? (
                    <button
                      type="button"
                      onClick={handleRevokeShare}
                      disabled={sharingLoading}
                      className="text-xs text-red-600 hover:text-red-800 font-bold hover:underline cursor-pointer"
                    >
                      Revoke All Links
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowShareModal(false)}
                      className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={sharingLoading}
                      className="px-5 py-2 text-xs font-bold bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] rounded-xl shadow-card transition-all disabled:opacity-40 cursor-pointer"
                    >
                      {sharingLoading ? 'Sharing & Sending...' : 'Share'}
                    </button>
                  </div>
                </div>
              </form>

              {/* Existing Recipients for This Evaluation */}
              {shareInfo?.shares && shareInfo.shares.length > 0 && (
                <div className="pt-3 border-t border-gray-100 space-y-2">
                  <h4 className="text-xs font-bold text-[#232323]">
                    Recipients Shared for This Evaluation ({shareInfo.shares.length})
                  </h4>
                  <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                    {shareInfo.shares.map((s) => (
                      <div
                        key={s.share_id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 border border-gray-200/80 text-[11px]"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[#232323] truncate">{s.recipient_email}</p>
                          <p className="text-gray-400">
                            {formatIndianDate(s.shared_at)} • Email: {s.email_delivery_status} • Link: {s.link_status}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {s.link_status === 'Active' && (
                            <button
                              type="button"
                              disabled={actionShareId === s.share_id}
                              onClick={() => handleResendShare(s.share_id, s.recipient_email, s.submission_id)}
                              className="px-2 py-1 rounded-lg bg-white border border-gray-200 hover:border-[#145A38] text-[#232323] font-bold disabled:opacity-40 cursor-pointer"
                            >
                              Resend
                            </button>
                          )}
                          {s.link_status === 'Active' && (
                            <button
                              type="button"
                              disabled={actionShareId === s.share_id}
                              onClick={() => handleRevokeSingleShare(s.share_id, s.submission_id)}
                              className="px-2 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 font-bold disabled:opacity-40 cursor-pointer"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}




        {/* ── APPROVE EVALUATION MODAL (Part 5) ──────────────────────────── */}
        {approveTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
            <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl border border-emerald-200 space-y-4 animate-in fade-in zoom-in-95">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-center flex-shrink-0">
                  <svg className="w-5 h-5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m9 12.75 2.25 2.25 4.5-4.5m6 2.25a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[#232323]">Approve Evaluation</h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Student USN: <span className="font-mono font-bold text-[#232323] bg-gray-100 px-1.5 py-0.5 rounded">{approveTarget.usn}</span>
                    {' '}• {approveTarget.subject}
                  </p>
                </div>
              </div>

              <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-3.5 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[#232323] mb-1.5">
                    Final Approved Marks <span className="text-red-500">*</span>
                    {approveTarget.max_marks !== null && (
                      <span className="text-gray-400 font-normal ml-1">(max {approveTarget.max_marks})</span>
                    )}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={approveTarget.max_marks ?? undefined}
                      step={0.5}
                      value={approveMarks}
                      onChange={(e) => setApproveMarks(e.target.value)}
                      className="w-28 px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-[#232323] focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200"
                      placeholder="0"
                    />
                    {approveTarget.ai_score !== null && (
                      <span className="text-xs text-gray-500">AI suggested: <strong className="text-[#145A38]">{approveTarget.ai_score}</strong></span>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#232323] mb-1.5">Teacher Notes (Optional)</label>
                  <textarea
                    value={approveNotes}
                    onChange={(e) => setApproveNotes(e.target.value)}
                    rows={2}
                    placeholder="Add remarks or corrections…"
                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-700 focus:outline-none focus:border-emerald-500 resize-none"
                  />
                </div>
              </div>

              {approveError && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl p-3 font-semibold">
                  {approveError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1 border-t border-gray-100">
                <button
                  type="button"
                  disabled={approveLoading}
                  onClick={() => { setApproveTarget(null); setApproveError(''); }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 border border-gray-200 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={approveLoading}
                  onClick={handleConfirmApprove}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 transition-all shadow-md shadow-emerald-600/20 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {approveLoading ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin inline-block" />
                      <span>Approving…</span>
                    </>
                  ) : (
                    <span>✓ Approve & Save</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── CENTERED PROFESSIONAL DELETE CONFIRMATION MODAL ────────────────── */}
        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl border border-red-100 space-y-4 my-8 animate-in zoom-in-95 duration-150">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shrink-0">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900 leading-snug">
                    Permanently Delete Evaluation?
                  </h3>
                  <p className="text-xs text-gray-500 mt-1">
                    Student USN: <span className="font-bold text-gray-900 bg-gray-100 px-2 py-0.5 rounded border border-gray-200">{deleteTarget.usn}</span>
                  </p>
                </div>
              </div>

              <div className="bg-red-50/80 border border-red-200 rounded-2xl p-3.5 text-xs text-red-700 leading-relaxed">
                <p className="font-semibold text-red-800 mb-1">Warning: Irreversible Action</p>
                All assessment scores, question-wise evaluations, teacher notes, OCR extraction results, and associated records for this student will be permanently deleted from the database.
              </div>

              {deleteError && (
                <div className="bg-red-100 border border-red-300 text-red-800 text-xs rounded-xl p-3">
                  <strong>Error: </strong> {deleteError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => { setDeleteTarget(null); setDeleteError(''); }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100 border border-gray-200 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-red-600 hover:bg-red-700 active:scale-95 transition-all shadow-md shadow-red-600/20 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {isDeleting ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin inline-block" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <span>Delete Permanently</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </WorkspaceLayout>
  );
}
