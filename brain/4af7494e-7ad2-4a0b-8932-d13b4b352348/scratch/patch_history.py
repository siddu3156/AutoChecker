"""
Patch EvaluationHistory.tsx to add Approve button and modal for EVALUATED status.
"""
path = r"C:\Users\Siddaling\AutoChecker\frontend\src\pages\EvaluationHistory.tsx"

with open(path, "r", encoding="utf-8") as f:
    src = f.read()

# ── 1. Add approve modal state variables after the delete state ──
old_delete_state = """  // Delete Confirmation Modal State
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; usn: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');"""

new_delete_state = """  // Delete Confirmation Modal State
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
  const [approveError, setApproveError] = useState('');"""

src = src.replace(old_delete_state, new_delete_state, 1)

# ── 2. Add openApproveModal and handleConfirmApprove functions before openDeleteModal ──
old_open_delete = """  // Open custom centered delete confirmation modal
  const openDeleteModal = (submissionId: number, usn: string) => {"""

new_open_delete = """  // Open approve modal for EVALUATED submissions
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
  const openDeleteModal = (submissionId: number, usn: string) => {"""

src = src.replace(old_open_delete, new_open_delete, 1)

# ── 3. Add Approve button in the action cell (after View, before Delete) ──
old_actions = """                          <button
                            type="button"
                            onClick={() => openDeleteModal(r.submission_id, r.usn)}
                            className="px-2.5 py-1 rounded-lg bg-gray-50 hover:bg-red-50 text-gray-400 hover:text-red-600 font-bold text-xs transition-colors border border-gray-200 hover:border-red-200 cursor-pointer"
                            title="Delete evaluation permanently"
                          >
                            Delete
                          </button>"""

new_actions = """                          {(r.status?.toLowerCase() === 'evaluated' || r.status?.toLowerCase() === 'pending') && (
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
                          </button>"""

src = src.replace(old_actions, new_actions, 1)

# ── 4. Add Approve Modal JSX before the delete modal ──
approve_modal_jsx = """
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
                  <h3 className="text-base font-extrabold text-[#0B1B45]">Approve Evaluation</h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Student USN: <span className="font-mono font-bold text-[#0B1B45] bg-gray-100 px-1.5 py-0.5 rounded">{approveTarget.usn}</span>
                    {' '}• {approveTarget.subject}
                  </p>
                </div>
              </div>

              <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-3.5 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B1B45] mb-1.5">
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
                      className="w-28 px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-[#0B1B45] focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200"
                      placeholder="0"
                    />
                    {approveTarget.ai_score !== null && (
                      <span className="text-xs text-gray-500">AI suggested: <strong className="text-[#86198F]">{approveTarget.ai_score}</strong></span>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B1B45] mb-1.5">Teacher Notes (Optional)</label>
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

"""

# Insert before the delete modal
old_delete_modal_start = "        {/* ── CENTERED PROFESSIONAL DELETE CONFIRMATION MODAL"
src = src.replace(old_delete_modal_start, approve_modal_jsx + "        {/* ── CENTERED PROFESSIONAL DELETE CONFIRMATION MODAL", 1)

# Verify all changes
checks = [
    ("approveTarget", "Approve modal state"),
    ("openApproveModal", "openApproveModal function"),
    ("handleConfirmApprove", "handleConfirmApprove function"),
    ("Approve & Save", "Approve modal JSX"),
    ("Approve button in table", "approve-button-in-table"),
]

ok = 0
for needle, label in checks:
    if needle in src:
        ok += 1
    else:
        print(f"  MISSING: {label} ({needle})")

print(f"Patches verified: {ok}/{len(checks)}")

if ok >= 4:
    with open(path, "w", encoding="utf-8") as f:
        f.write(src)
    print("EvaluationHistory.tsx updated successfully.")
else:
    print("WARNING: some patches missing – file NOT written.")
