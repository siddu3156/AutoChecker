import React, { useState, useEffect } from 'react';
import WorkspaceLayout from '../components/WorkspaceLayout';
import api from '../api/client';

interface FolderItem {
  id: number;
  name: string;
  evaluation_count: number;
  created_at?: string;
  updated_at?: string;
}

interface EvaluationRecord {
  id: number;
  submission_id: number;
  usn: string;
  subject?: string;
  semester?: string;
  folder_id?: number;
  folder_name?: string;
  date?: string;
  max_marks?: number;
  ai_score?: number;
  final_marks?: number;
  percentage?: number;
  status: string;
}

interface QuestionBreakdown {
  question_number: number;
  question_label?: string;
  max_marks: number;
  awarded_marks: number;
  text_similarity?: number;
  diagram_similarity?: number;
  ai_feedback?: string;
}

interface EvaluationDetailModalData {
  submission_id: number;
  usn: string;
  subject: string;
  semester?: string;
  max_marks?: number;
  ai_score?: number;
  final_marks?: number;
  percentage?: number;
  status: string;
  teacher_notes?: string;
  ai_feedback_bullets?: string[];
  questions?: QuestionBreakdown[];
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

export default function FoldersPage() {
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Create folder modal / form
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState('');

  // Rename folder modal
  const [renamingFolder, setRenamingFolder] = useState<FolderItem | null>(null);
  const [renameText, setRenameText] = useState('');
  const [renameLoading, setRenameLoading] = useState(false);
  const [renameError, setRenameError] = useState('');

  // Delete folder modal
  const [deletingFolder, setDeletingFolder] = useState<FolderItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Active open folder view
  const [activeFolder, setActiveFolder] = useState<FolderItem | null>(null);
  const [folderEvaluations, setFolderEvaluations] = useState<EvaluationRecord[]>([]);
  const [folderSearchQuery, setFolderSearchQuery] = useState('');
  const [evalLoading, setEvalLoading] = useState(false);

  // Remove evaluation from folder modal state
  const [removeSubTarget, setRemoveSubTarget] = useState<{ id: number; usn?: string } | null>(null);
  const [removeSubLoading, setRemoveSubLoading] = useState(false);

  // Add Evaluations Selection Modal (Workflow initiated inside Folder)
  const [showAddEvalModal, setShowAddEvalModal] = useState(false);
  const [candidateEvaluations, setCandidateEvaluations] = useState<EvaluationRecord[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [candidateSearchQuery, setCandidateSearchQuery] = useState('');
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<number[]>([]);
  const [addingToFolder, setAddingToFolder] = useState(false);
  const [addEvalError, setAddEvalError] = useState('');

  // Detail Modal
  const [detailModalData, setDetailModalData] = useState<EvaluationDetailModalData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Export Excel
  const [exportLoading, setExportLoading] = useState(false);

  const handleExportExcel = async (folder: FolderItem) => {
    if (!folder) return;
    if (folderEvaluations.length === 0) {
      showToast('This folder does not contain any evaluations to export.');
      return;
    }
    setExportLoading(true);
    try {
      const res = await api.get(`/folders/${folder.id}/export/excel`, {
        responseType: 'blob',
      });
      const contentDisposition = res.headers['content-disposition'];
      let filename = `${folder.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_evaluations.xlsx`;
      if (contentDisposition) {
        const match = contentDisposition.match(/filename\*?=['"]?(?:UTF-8'')?([^;'"]+)/i);
        if (match && match[1]) {
          filename = decodeURIComponent(match[1]);
        }
      }
      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
      showToast(`Excel exported: ${filename}`);
    } catch (err: any) {
      console.error('Export error:', err);
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const json = JSON.parse(text);
          showToast(json.detail || 'This folder does not contain any evaluations to export.');
          return;
        } catch {}
      }
      showToast(err.response?.data?.detail || 'This folder does not contain any evaluations to export.');
    } finally {
      setExportLoading(false);
    }
  };

  // Success Toast
  const [toastMessage, setToastMessage] = useState('');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  const loadFolders = async () => {
    setLoading(true);
    try {
      const res = await api.get('/folders');
      setFolders(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to load folders:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFolders();
  }, []);

  const loadActiveFolderEvaluations = (folderId: number) => {
    setEvalLoading(true);
    api.get(`/folders/${folderId}/evaluations`)
      .then((res) => {
        setFolderEvaluations(Array.isArray(res.data) ? res.data : []);
      })
      .catch((err) => {
        console.error('Failed to load folder evaluations:', err);
      })
      .finally(() => {
        setEvalLoading(false);
      });
  };

  // When activeFolder changes, load its evaluations
  useEffect(() => {
    if (!activeFolder) {
      setFolderEvaluations([]);
      setFolderSearchQuery('');
      return;
    }
    loadActiveFolderEvaluations(activeFolder.id);
  }, [activeFolder]);

  // Handle Create Folder
  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setCreateError('Please enter a folder name.');
      return;
    }
    setCreateLoading(true);
    setCreateError('');
    try {
      await api.post('/folders', { name: trimmed });
      setNewFolderName('');
      setShowCreateModal(false);
      showToast(`Folder "${trimmed}" created successfully.`);
      loadFolders();
    } catch (err: any) {
      setCreateError(err.response?.data?.detail || 'Failed to create folder.');
    } finally {
      setCreateLoading(false);
    }
  };

  // Handle Rename Folder
  const handleRenameFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingFolder) return;
    const trimmed = renameText.trim();
    if (!trimmed) {
      setRenameError('Please enter a folder name.');
      return;
    }
    setRenameLoading(true);
    setRenameError('');
    try {
      const res = await api.put(`/folders/${renamingFolder.id}`, { name: trimmed });
      setRenamingFolder(null);
      showToast(`Folder renamed to "${res.data.name}".`);
      loadFolders();
      if (activeFolder && activeFolder.id === renamingFolder.id) {
        setActiveFolder(res.data);
      }
    } catch (err: any) {
      setRenameError(err.response?.data?.detail || 'Failed to rename folder.');
    } finally {
      setRenameLoading(false);
    }
  };

  // Handle Delete Folder (Always preserves original evaluations)
  const handleDeleteFolder = async () => {
    if (!deletingFolder) return;

    setDeleteLoading(true);
    try {
      // delete_evaluations=false guarantees original evaluation records are completely preserved
      await api.delete(`/folders/${deletingFolder.id}?delete_evaluations=false`);
      if (activeFolder && activeFolder.id === deletingFolder.id) {
        setActiveFolder(null);
      }
      const folderName = deletingFolder.name;
      setDeletingFolder(null);
      showToast(`Folder "${folderName}" deleted. Original evaluations remain safely in History.`);
      loadFolders();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Failed to delete folder.');
    } finally {
      setDeleteLoading(false);
    }
  };

  // Remove evaluation from folder (association only, KEEP in main History)
  const openRemoveFromFolderModal = (submissionId: number, usn?: string) => {
    setRemoveSubTarget({ id: submissionId, usn });
  };

  const handleConfirmRemoveFromFolder = async () => {
    if (!activeFolder || !removeSubTarget) return;
    setRemoveSubLoading(true);
    try {
      await api.delete(`/folders/${activeFolder.id}/evaluations/${removeSubTarget.id}`);
      showToast('Evaluation removed from this folder (retained safely in History).');
      setFolderEvaluations((prev) => prev.filter((item) => item.submission_id !== removeSubTarget.id));
      setRemoveSubTarget(null);
      loadFolders();
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Failed to remove from folder.');
    } finally {
      setRemoveSubLoading(false);
    }
  };

  // Open Add Evaluations Selection Modal
  const openAddEvaluationsModal = async () => {
    if (!activeFolder) return;
    setShowAddEvalModal(true);
    setLoadingCandidates(true);
    setCandidateSearchQuery('');
    setSelectedCandidateIds([]);
    setAddEvalError('');
    try {
      const res = await api.get('/history?page_size=100');
      const raw = res.data.items || [];
      const mapped: EvaluationRecord[] = raw.map((h: any) => ({
        id: h.id || h.submission_id,
        submission_id: h.submission_id ?? h.id,
        usn: h.usn,
        subject: h.subject ?? (h.exam_name ? h.exam_name.split(' - ')[0] : 'Evaluation'),
        semester: h.semester ?? '',
        folder_id: h.folder_id ?? null,
        folder_name: h.folder_name ?? null,
        date: h.date ?? h.created_at ?? '',
        max_marks: h.max_marks ?? null,
        ai_score: h.ai_score ?? null,
        final_marks: h.final_marks ?? null,
        percentage: h.percentage ?? null,
        status: h.status,
      }));
      setCandidateEvaluations(mapped);
    } catch (err: any) {
      setAddEvalError('Failed to load your evaluations: ' + (err.response?.data?.detail || err.message));
    } finally {
      setLoadingCandidates(false);
    }
  };

  // Submit selected evaluations to currently opened folder
  const handleAddSelectedToFolder = async () => {
    if (!activeFolder) return;
    if (selectedCandidateIds.length === 0) {
      alert('Please select at least one evaluation to add.');
      return;
    }

    setAddingToFolder(true);
    setAddEvalError('');
    try {
      const res = await api.post(`/folders/${activeFolder.id}/add-evaluations`, {
        submission_ids: selectedCandidateIds,
      });

      showToast(res.data.message || `${res.data.added_count} evaluation(s) added to "${activeFolder.name}" successfully!`);
      setShowAddEvalModal(false);
      setSelectedCandidateIds([]);
      // Refresh current folder evaluations and folder list
      loadActiveFolderEvaluations(activeFolder.id);
      loadFolders();
    } catch (err: any) {
      setAddEvalError(err.response?.data?.detail || 'Failed to add evaluations to folder.');
    } finally {
      setAddingToFolder(false);
    }
  };

  // Open full details modal
  const openDetailModal = async (submissionId: number) => {
    setDetailLoading(true);
    setDetailModalData(null);
    try {
      const res = await api.get(`/history/${submissionId}`);
      setDetailModalData(res.data);
    } catch (err: any) {
      alert('Failed to load evaluation details: ' + (err.response?.data?.detail || err.message));
    } finally {
      setDetailLoading(false);
    }
  };

  const filteredFolders = folders.filter((f) =>
    f.name.toLowerCase().includes(searchQuery.toLowerCase().trim())
  );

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

        {/* ── Page Header ────────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-[#6BE3A4]/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4] flex items-center justify-center font-bold text-lg shadow-sm">
              📁
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#232323] tracking-tight">
                {activeFolder ? `Folder: ${activeFolder.name}` : 'Folder Management'}
              </h1>
              <p className="text-xs text-gray-500 font-medium">
                {activeFolder
                  ? `Viewing ${folderEvaluations.length} evaluation(s) stored inside this folder.`
                  : 'Organize and structure your evaluated student answer sheets into account-isolated folders.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {activeFolder ? (
              <>
                {/* 1. Add Evaluations Button (Initiated from inside the folder) */}
                <button
                  type="button"
                  onClick={openAddEvaluationsModal}
                  className="px-4 py-2 bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] text-xs font-bold rounded-xl transition-all shadow-card flex items-center gap-1.5 active:scale-95"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                  </svg>
                  <span>Add Evaluations</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveFolder(null)}
                  className="px-3.5 py-2 bg-white border border-gray-200 hover:border-[#145A38] text-[#232323] text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 shadow-sm active:scale-95"
                >
                  &larr; Back to All Folders
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNewFolderName('');
                  setCreateError('');
                  setShowCreateModal(true);
                }}
                className="px-4 py-2.5 bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] text-xs font-bold rounded-xl transition-all shadow-card flex items-center gap-2 active:scale-95"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                </svg>
                <span>New Folder</span>
              </button>
            )}
          </div>
        </div>

        {/* ── FOLDER LIST VIEW (When no folder is currently open) ──────────────── */}
        {!activeFolder && (
          <div className="space-y-6">
            {/* Search Bar */}
            <div className="flex items-center gap-3 bg-white p-3 rounded-2xl border border-[#6BE3A4]/80/80 shadow-sm max-w-md">
              <svg className="w-4 h-4 text-gray-400 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="Search folders by name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs text-[#232323] bg-transparent placeholder-gray-400 focus:outline-none font-semibold"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs text-gray-400 hover:text-gray-600 px-1"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Folders Grid */}
            {loading ? (
              <div className="py-20 text-center text-xs text-gray-400">Loading your folders...</div>
            ) : filteredFolders.length === 0 ? (
              <div className="bg-white rounded-3xl border border-[#6BE3A4]/80 p-12 text-center shadow-sm max-w-md mx-auto">
                <div className="w-14 h-14 rounded-2xl bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4] flex items-center justify-center text-2xl mx-auto mb-3">
                  📂
                </div>
                <h3 className="text-base font-bold text-[#232323] mb-1">
                  {searchQuery ? 'No Matching Folders' : 'No Folders Created Yet'}
                </h3>
                <p className="text-xs text-gray-500 mb-5 leading-relaxed">
                  {searchQuery
                    ? `No folder matched "${searchQuery}". Try a different name.`
                    : 'Create folders like "Data Structures", "Operating Systems", or "Semester 5" to organize your evaluations.'}
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="px-5 py-2.5 bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] text-xs font-bold rounded-xl transition-all shadow-card"
                >
                  + Create Your First Folder
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredFolders.map((folder) => (
                  <div
                    key={folder.id}
                    className="bg-white rounded-3xl border border-[#232323]/12 hover:border-[#145A38] p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between group"
                  >
                    <div>
                      {/* Top Row: Folder Icon + Count Pill */}
                      <div className="flex items-center justify-between mb-3">
                        <div className="w-10 h-10 rounded-2xl bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4] flex items-center justify-center font-bold text-lg shadow-sm">
                          📁
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4]">
                          {folder.evaluation_count} evaluation{folder.evaluation_count === 1 ? '' : 's'}
                        </span>
                      </div>

                      {/* Folder Name */}
                      <h3 className="text-base font-bold text-[#232323] group-hover:text-[#145A38] transition-colors truncate">
                        {folder.name}
                      </h3>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        Created {formatIndianDate(folder.created_at)}
                      </p>
                    </div>

                    {/* Bottom Actions */}
                    <div className="mt-5 pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveFolder(folder)}
                        className="px-3.5 py-1.5 bg-[#232323] hover:bg-[#383838] border border-[#232323] text-white text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5"
                      >
                        <span>Open</span>
                        <span>&rarr;</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingFolder(folder);
                            setRenameText(folder.name);
                            setRenameError('');
                          }}
                          className="p-1.5 text-gray-400 hover:text-[#232323] rounded-lg hover:bg-gray-100 transition-colors"
                          title="Rename Folder"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeletingFolder(folder);
                          }}
                          className="p-1.5 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors"
                          title="Delete Folder"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── OPEN FOLDER DETAIL VIEW (Table of evaluations in this folder) ─────── */}
        {activeFolder && (
          <div className="bg-white rounded-3xl border border-[#232323]/12 p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <span className="text-xl">📁</span>
                <div>
                  <h2 className="text-lg font-bold text-[#232323]">{activeFolder.name}</h2>
                  <p className="text-xs text-gray-400">
                    Total: {folderEvaluations.length} evaluated student answer sheet{folderEvaluations.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openAddEvaluationsModal}
                  className="px-3.5 py-1.5 bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] text-xs font-bold rounded-xl transition-all shadow-card flex items-center gap-1.5"
                >
                  <span>+</span>
                  <span>Add Evaluations</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportExcel(activeFolder)}
                  disabled={exportLoading}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-emerald-600/20 flex items-center gap-1.5 disabled:opacity-50"
                  title="Download Excel spreadsheet of evaluations in this folder"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <span>{exportLoading ? 'Exporting...' : 'Download Excel (.xlsx)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingFolder(activeFolder);
                    setRenameText(activeFolder.name);
                    setRenameError('');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-gray-600 hover:text-[#232323] bg-gray-50 hover:bg-gray-100 rounded-xl transition-colors border border-gray-200"
                >
                  Rename Folder
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeletingFolder(activeFolder);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-xl transition-colors border border-red-200"
                >
                  Delete Folder
                </button>
              </div>
            </div>

            {/* Search within Folder */}
            {folderEvaluations.length > 0 && (
              <div className="flex items-center gap-2 pt-1">
                <div className="relative flex-1 max-w-sm">
                  <input
                    type="text"
                    placeholder="Search in this folder by USN or Subject..."
                    value={folderSearchQuery}
                    onChange={(e) => setFolderSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-[#232323] focus:outline-none focus:border-[#145A38]"
                  />
                  <svg className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                {folderSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setFolderSearchQuery('')}
                    className="text-xs text-gray-400 hover:text-gray-600 font-semibold px-2 py-1"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}

            {/* Table */}
            {evalLoading ? (
              <div className="py-16 text-center text-xs text-gray-400">Loading folder evaluations...</div>
            ) : folderEvaluations.length === 0 ? (
              <div className="py-14 text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4] flex items-center justify-center text-xl mx-auto mb-2">
                  📂
                </div>
                <p className="text-sm font-bold text-gray-700 mb-1">This folder is currently empty.</p>
                <p className="text-xs text-gray-400 mb-4 max-w-sm mx-auto">
                  Click the <strong>Add Evaluations</strong> button above to select and add your evaluated student answer sheets into this folder.
                </p>
                <button
                  type="button"
                  onClick={openAddEvaluationsModal}
                  className="px-4 py-2 bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] text-xs font-bold rounded-xl transition-all shadow-card"
                >
                  + Add Evaluations Now
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-gray-100 text-gray-400 font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-3 px-3">Student USN</th>
                      <th className="py-3 px-3">Subject</th>
                      <th className="py-3 px-3">Semester</th>
                      <th className="py-3 px-3">Evaluation Date</th>
                      <th className="py-3 px-3 text-center">AI Marks</th>
                      <th className="py-3 px-3 text-center">Approved Marks</th>
                      <th className="py-3 px-3 text-center">Status</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {folderEvaluations
                      .filter((item) => {
                        const q = folderSearchQuery.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          item.usn.toLowerCase().includes(q) ||
                          (item.subject || '').toLowerCase().includes(q)
                        );
                      })
                      .map((item) => (
                      <tr key={item.id || item.submission_id} className="hover:bg-[#F3F3F3] transition-colors">
                        <td className="py-3 px-3 font-bold text-[#232323]">{item.usn}</td>
                        <td className="py-3 px-3 font-semibold text-gray-700">{item.subject || '—'}</td>
                        <td className="py-3 px-3 text-gray-500">{item.semester || '—'}</td>
                        {/* Indian Date Format DD/MM/YYYY */}
                        <td className="py-3 px-3 text-gray-500">
                          {formatIndianDate(item.date)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="font-bold text-gray-700">
                            {item.ai_score !== undefined && item.ai_score !== null ? `${item.ai_score}` : '—'}
                            {item.max_marks ? ` / ${item.max_marks}` : ''}
                          </span>
                          {item.ai_score !== undefined && item.ai_score !== null && item.max_marks ? (
                            <span className="block text-[10px] text-gray-400 font-semibold">
                              {((item.ai_score / item.max_marks) * 100).toFixed(1)}%
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="font-extrabold text-[#145A38]">
                            {item.final_marks !== undefined && item.final_marks !== null ? `${item.final_marks}` : '—'}
                            {item.max_marks ? ` / ${item.max_marks}` : ''}
                          </span>
                          {item.final_marks !== undefined && item.final_marks !== null && item.max_marks ? (
                            <span className="block text-[10px] text-[#145A38] font-bold">
                              {((item.final_marks / item.max_marks) * 100).toFixed(1)}%
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              item.status === 'approved'
                                ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                                : 'bg-amber-50 text-amber-600 border border-amber-200'
                            }`}
                          >
                            {item.status.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDetailModal(item.submission_id)}
                              className="px-2.5 py-1 text-[11px] font-bold text-[#145A38] bg-[#E9FFF3] hover:bg-[#6BE3A4] border border-[#6BE3A4] hover:text-white rounded-lg transition-colors"
                            >
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => openRemoveFromFolderModal(item.submission_id, item.usn)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-gray-600 hover:text-red-600 hover:bg-red-50 bg-gray-50 rounded-lg transition-colors border border-gray-200 cursor-pointer"
                              title="Remove from folder (keeps record in main History)"
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── CREATE FOLDER MODAL ─────────────────────────────────────────────── */}
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
            <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-[#6BE3A4]/80 space-y-4 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">📁</span>
                  <h3 className="text-base font-bold text-[#232323]">Create New Folder</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="text-gray-400 hover:text-gray-600 text-sm font-bold p-1"
                >
                  ✕
                </button>
              </div>

              <p className="text-xs text-gray-500">
                Organize your answer sheet evaluations by course, subject, semester, or academic exam period.
              </p>

              {createError && (
                <div className="p-2.5 rounded-xl bg-red-50 text-red-600 text-xs font-medium border border-red-200">
                  {createError}
                </div>
              )}

              <form onSubmit={handleCreateFolder} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#232323] mb-1">
                    Folder Name <span className="text-[#145A38]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Data Structures, Semester 5, Midterm 2026"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-[#232323] focus:outline-none focus:border-[#145A38] focus:ring-1 focus:ring-[#145A38]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={createLoading}
                    className="px-5 py-2 text-xs font-bold bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] rounded-xl shadow-card transition-all disabled:opacity-50"
                  >
                    {createLoading ? 'Creating...' : 'Create Folder'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── RENAME FOLDER MODAL ─────────────────────────────────────────────── */}
        {renamingFolder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
            <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-[#6BE3A4]/80 space-y-4 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">✏️</span>
                  <h3 className="text-base font-bold text-[#232323]">Rename Folder</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRenamingFolder(null)}
                  className="text-gray-400 hover:text-gray-600 text-sm font-bold p-1"
                >
                  ✕
                </button>
              </div>

              {renameError && (
                <div className="p-2.5 rounded-xl bg-red-50 text-red-600 text-xs font-medium border border-red-200">
                  {renameError}
                </div>
              )}

              <form onSubmit={handleRenameFolder} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#232323] mb-1">
                    Folder Name <span className="text-[#145A38]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={renameText}
                    onChange={(e) => setRenameText(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-[#232323] focus:outline-none focus:border-[#145A38]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRenamingFolder(null)}
                    className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={renameLoading}
                    className="px-5 py-2 text-xs font-bold bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] rounded-xl shadow-card transition-all disabled:opacity-50"
                  >
                    {renameLoading ? 'Saving...' : 'Save Name'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── DELETE FOLDER CONFIRMATION MODAL ────────────────────────────────── */}
        {deletingFolder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
            <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-[#6BE3A4]/80 space-y-4 animate-in fade-in zoom-in-95">
              <div className="flex items-center gap-2.5 text-[#232323]">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold text-lg">
                  ⚠️
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#232323]">Delete Folder</h3>
                  <p className="text-xs text-gray-500 font-semibold">{deletingFolder.name}</p>
                </div>
              </div>

              <div className="p-3.5 bg-amber-50/70 rounded-2xl border border-amber-200 text-xs text-amber-800 space-y-1 leading-relaxed">
                <p className="font-bold text-amber-900">Are you sure you want to delete this folder?</p>
                <p>
                  The folder and its association will be deleted. <strong>Your original evaluation records will NOT be deleted</strong> and will remain safely accessible in your main Evaluation History.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingFolder(null)}
                  className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteFolder}
                  disabled={deleteLoading}
                  className="px-5 py-2 text-xs font-bold bg-red-600 hover:bg-red-700 text-white rounded-xl shadow-md transition-all disabled:opacity-40"
                >
                  {deleteLoading ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── REMOVE EVALUATION FROM FOLDER MODAL ───────────────────────── */}
        {removeSubTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl border border-amber-100 space-y-4 animate-in zoom-in-95 duration-150">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center font-bold text-lg shrink-0">
                  📁
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900 leading-snug">Remove from Folder?</h3>
                  {removeSubTarget.usn && (
                    <p className="text-xs text-gray-500 mt-0.5">
                      Student USN: <span className="font-bold text-gray-800 bg-gray-100 px-1.5 py-0.5 rounded">{removeSubTarget.usn}</span>
                    </p>
                  )}
                </div>
              </div>
              <p className="text-xs text-gray-600 leading-relaxed bg-amber-50/60 border border-amber-200/70 rounded-2xl p-3">
                This will remove the evaluation record from <strong>"{activeFolder?.name}"</strong>. The complete evaluation and marks will remain safely preserved in your main <strong>Evaluation History</strong>.
              </p>
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  disabled={removeSubLoading}
                  onClick={() => setRemoveSubTarget(null)}
                  className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 border border-gray-200 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={removeSubLoading}
                  onClick={handleConfirmRemoveFromFolder}
                  className="px-5 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-md transition-all disabled:opacity-50 cursor-pointer"
                >
                  {removeSubLoading ? 'Removing...' : 'Confirm Remove'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── ADD EVALUATIONS SELECTION MODAL (Requirement Section 5) ────────── */}
        {showAddEvalModal && activeFolder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-3xl w-full shadow-2xl border border-[#6BE3A4]/80 space-y-4 my-8 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4] flex items-center justify-center font-bold text-base">
                    📁
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#232323]">
                      Add Evaluations to <span className="text-[#145A38]">{activeFolder.name}</span>
                    </h3>
                    <p className="text-xs text-gray-500">
                      Select evaluation records from your account to associate with this folder.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddEvalModal(false)}
                  className="text-gray-400 hover:text-gray-600 font-bold p-1 text-sm"
                >
                  ✕
                </button>
              </div>

              {addEvalError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-600 font-semibold">
                  {addEvalError}
                </div>
              )}

              {/* Search filter within candidate modal */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    placeholder="Filter by USN or Subject..."
                    value={candidateSearchQuery}
                    onChange={(e) => setCandidateSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-[#232323] focus:outline-none focus:border-[#145A38]"
                  />
                  <svg className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                {candidateSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setCandidateSearchQuery('')}
                    className="text-xs text-gray-400 hover:text-gray-600 font-semibold px-2 py-1"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Table of Candidate Evaluations with Checkboxes */}
              {loadingCandidates ? (
                <div className="py-16 text-center text-xs text-gray-400">Loading your evaluation records...</div>
              ) : candidateEvaluations.length === 0 ? (
                <div className="py-12 text-center text-xs text-gray-400">
                  No evaluation records available in your account. Perform evaluations in the Evaluation Workspace first.
                </div>
              ) : (
                <div className="border border-gray-100 rounded-2xl overflow-hidden max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F3F3F3] border-b border-gray-100 text-gray-500 font-bold uppercase text-[10px] sticky top-0 z-10">
                      <tr>
                        <th className="py-3 px-3 w-10 text-center">
                          {/* Select All Checkbox */}
                          <input
                            type="checkbox"
                            checked={
                              candidateEvaluations.length > 0 &&
                              candidateEvaluations
                                .filter((c) => {
                                  const alreadyInFolder = folderEvaluations.some((f) => f.submission_id === c.submission_id);
                                  return !alreadyInFolder;
                                })
                                .every((c) => selectedCandidateIds.includes(c.submission_id)) &&
                              candidateEvaluations.filter((c) => !folderEvaluations.some((f) => f.submission_id === c.submission_id)).length > 0
                            }
                            onChange={(e) => {
                              const eligible = candidateEvaluations
                                .filter((c) => !folderEvaluations.some((f) => f.submission_id === c.submission_id))
                                .map((c) => c.submission_id);
                              if (e.target.checked) {
                                setSelectedCandidateIds(Array.from(new Set([...selectedCandidateIds, ...eligible])));
                              } else {
                                setSelectedCandidateIds([]);
                              }
                            }}
                            className="w-4 h-4 rounded text-[#145A38] focus:ring-[#145A38] border-gray-300 cursor-pointer"
                            title="Select all eligible evaluations"
                          />
                        </th>
                        <th className="py-3 px-3">Student USN</th>
                        <th className="py-3 px-3">Subject</th>
                        <th className="py-3 px-3">Semester</th>
                        <th className="py-3 px-3">Evaluation Date</th>
                        <th className="py-3 px-3 text-center">AI Marks</th>
                        <th className="py-3 px-3 text-center">Approved Marks</th>
                        <th className="py-3 px-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {candidateEvaluations
                        .filter((c) => {
                          const q = candidateSearchQuery.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            c.usn.toLowerCase().includes(q) ||
                            (c.subject || '').toLowerCase().includes(q)
                          );
                        })
                        .map((c) => {
                          const alreadyInFolder = folderEvaluations.some((f) => f.submission_id === c.submission_id);
                          const isSelected = selectedCandidateIds.includes(c.submission_id);

                          return (
                            <tr
                              key={c.submission_id}
                              className={`transition-colors ${
                                alreadyInFolder
                                  ? 'bg-gray-50/70 opacity-60'
                                  : isSelected
                                  ? 'bg-[#E9FFF3]/70'
                                  : 'hover:bg-[#F3F3F3]/60'
                              }`}
                            >
                              <td className="py-2.5 px-3 text-center">
                                <input
                                  type="checkbox"
                                  disabled={alreadyInFolder}
                                  checked={alreadyInFolder || isSelected}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedCandidateIds((prev) => [...prev, c.submission_id]);
                                    } else {
                                      setSelectedCandidateIds((prev) => prev.filter((id) => id !== c.submission_id));
                                    }
                                  }}
                                  className={`w-4 h-4 rounded ${
                                    alreadyInFolder
                                      ? 'text-gray-400 cursor-not-allowed'
                                      : 'text-[#145A38] focus:ring-[#145A38] cursor-pointer'
                                  } border-gray-300`}
                                />
                              </td>
                              <td className="py-2.5 px-3 font-mono font-bold text-[#232323]">
                                {c.usn}
                                {alreadyInFolder && (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-gray-200 text-gray-600">
                                    Already in Folder
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-gray-700">{c.subject}</td>
                              <td className="py-2.5 px-3 text-gray-500">{c.semester || '—'}</td>
                              {/* Indian Date Format DD/MM/YYYY */}
                              <td className="py-2.5 px-3 text-gray-500">{formatIndianDate(c.date)}</td>
                              <td className="py-2.5 px-3 text-center font-bold text-gray-700">
                                {c.ai_score !== null ? `${c.ai_score}` : '—'}
                                {c.max_marks ? ` / ${c.max_marks}` : ''}
                              </td>
                              <td className="py-2.5 px-3 text-center font-extrabold text-[#145A38]">
                                {c.final_marks !== null ? `${c.final_marks}` : '—'}
                                {c.max_marks ? ` / ${c.max_marks}` : ''}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-bold ${
                                    c.status === 'approved'
                                      ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                                      : 'bg-amber-50 text-amber-600 border border-amber-200'
                                  }`}
                                >
                                  {c.status.toUpperCase()}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Modal Footer with "Add to This Folder" Button */}
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-gray-500 font-semibold">
                  {selectedCandidateIds.length} evaluation{selectedCandidateIds.length === 1 ? '' : 's'} selected
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddEvalModal(false)}
                    className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={addingToFolder || selectedCandidateIds.length === 0}
                    onClick={handleAddSelectedToFolder}
                    className="px-5 py-2 text-xs font-bold bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] rounded-xl shadow-card transition-all disabled:opacity-40"
                  >
                    {addingToFolder
                      ? 'Adding...'
                      : `Add to This Folder${selectedCandidateIds.length > 0 ? ` (${selectedCandidateIds.length})` : ''}`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Loading Detail Spinner */}
        {detailLoading && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-xs">
            <div className="w-8 h-8 border-3 border-[#145A38] border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* ── EVALUATION DETAIL MODAL ─────────────────────────────────────────── */}
        {detailModalData && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl border border-[#6BE3A4]/80 space-y-4 my-8 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div>
                  <h3 className="text-base font-extrabold text-[#232323]">
                    Evaluation Details: {detailModalData.usn}
                  </h3>
                  <p className="text-xs text-gray-500">
                    {detailModalData.subject} • {detailModalData.semester || 'Semester N/A'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailModalData(null)}
                  className="text-gray-400 hover:text-gray-600 font-bold p-1 text-sm"
                >
                  ✕
                </button>
              </div>

              {/* Marks Summary */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-[#E9FFF3]/70 rounded-2xl border border-[#6BE3A4]/80">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">AI Suggested Marks</span>
                  <p className="text-base font-extrabold text-[#232323]">
                    {detailModalData.ai_score ?? '—'} / {detailModalData.max_marks}
                  </p>
                  {detailModalData.ai_score !== undefined && detailModalData.ai_score !== null && detailModalData.max_marks && (
                    <span className="text-[11px] font-bold text-gray-500">
                      Percentage: {((detailModalData.ai_score / detailModalData.max_marks) * 100).toFixed(1)}%
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Final Approved Marks</span>
                  <p className="text-base font-extrabold text-[#145A38]">
                    {detailModalData.final_marks ?? '—'} / {detailModalData.max_marks}
                  </p>
                  {detailModalData.final_marks !== undefined && detailModalData.final_marks !== null && detailModalData.max_marks && (
                    <span className="text-[11px] font-bold text-[#145A38]">
                      Percentage: {((detailModalData.final_marks / detailModalData.max_marks) * 100).toFixed(1)}%
                    </span>
                  )}
                </div>
              </div>

              {/* AI Suggestions Bullets */}
              {detailModalData.ai_feedback_bullets && detailModalData.ai_feedback_bullets.length > 0 && (
                <div className="p-3.5 bg-white rounded-2xl border border-[#6BE3A4]/80 space-y-1.5">
                  <h4 className="text-xs font-bold text-[#232323] flex items-center gap-1.5">
                    <span>🤖</span> AI Suggestions &amp; Feedback:
                  </h4>
                  <ul className="text-xs text-gray-600 space-y-1 pl-4 list-disc">
                    {detailModalData.ai_feedback_bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Teacher Notes */}
              {detailModalData.teacher_notes && (
                <div className="p-3 bg-gray-50 rounded-2xl border border-gray-200">
                  <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Teacher Remarks:</span>
                  <p className="text-xs text-[#232323] mt-0.5">{detailModalData.teacher_notes}</p>
                </div>
              )}

              {/* Question Breakdown */}
              {detailModalData.questions && detailModalData.questions.length > 0 && (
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
                        {detailModalData.questions.map((q) => (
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
                  onClick={() => setDetailModalData(null)}
                  className="px-5 py-2 bg-[#232323] text-white text-xs font-bold rounded-xl"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </WorkspaceLayout>
  );
}
