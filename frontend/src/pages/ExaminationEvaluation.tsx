import React, { useState, useEffect, useRef } from 'react';
import WorkspaceLayout from '../components/WorkspaceLayout';
import api from '../api/client';

interface QuestionBreakdown {
  question_number: number;
  question_label: string;
  max_marks: number;
  awarded_marks: number;
  text_similarity?: number;
  diagram_similarity?: number;
  ai_feedback?: string;
}

interface EvaluationData {
  submission_id: number;
  usn: string;
  subject: string;
  semester: string;
  ai_suggested_marks: number;
  max_marks: number;
  percentage: number;
  ai_feedback_bullets: string[];
  question_breakdown: QuestionBreakdown[];
  stored_question_paper_path?: string;
  stored_key_answer_path?: string;
}

const PROGRESS_MESSAGES = [
  'Preparing documents...',
  'Extracting answer content...',
  'Evaluating answers...',
  'Calculating marks...',
  'Finalizing evaluation...',
];

const STAGE_LABELS: Record<string, string> = {
  pending:      'Job queued – waiting to start…',
  ocr_qp:       'Extracting question paper text (Tesseract)…',
  ocr_key:      'Extracting key answer content (Tesseract)…',
  ocr_student:  'Extracting handwritten text via TrOCR…',
  sbert:        'Comparing answers using AI (SBERT)…',
  clip:         'Analysing diagrams (OpenCLIP)…',
  scoring:      'Calculating question-wise marks…',
  saving:       'Saving evaluation to database…',
  done:         'Evaluation complete ✓',
  failed:       'Evaluation failed',
};

const JOB_STORAGE_KEY = 'ae_active_eval_job';

interface StatusToggleButtonProps {
  isSet: boolean;
  onToggle: () => void;
  disabled?: boolean;
}

/**
 * Circular symbol-only status toggle button:
 * - SET: Magenta (#232323) with white FileCheck icon, tooltip "Set"
 * - UNSET: Green (#16A34A) with white FileX icon, tooltip "Unset"
 * - Approximately 44px x 44px, no text beside button
 */
function StatusToggleButton({ isSet, onToggle, disabled }: StatusToggleButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      title={isSet ? "Set" : "Unset"}
      aria-label={isSet ? "Set" : "Unset"}
      className={`w-10 h-10 min-w-10 min-h-10 sm:w-11 sm:h-11 sm:min-w-11 sm:min-h-11 rounded-full flex items-center justify-center transition-all duration-150 flex-shrink-0 cursor-pointer select-none ${
        isSet
          ? "bg-[#232323] hover:bg-[#383838] text-[#A1FFCB] border border-[#232323] shadow-sm active:scale-95"
          : "bg-[#F3F3F3] hover:bg-[#E5E5E5] text-[#686868] border border-[#232323]/15 active:scale-95"
      } ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}
    >
      {isSet ? (
        /* FileCheck Lucide-style Icon */
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="w-5 h-5 text-[#A1FFCB]"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
          <path d="M14 2v4a2 2 0 0 0 2 2h4" />
          <path d="m9 15 2 2 4-4" />
        </svg>
      ) : (
        /* FileX Lucide-style Icon */
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="w-5 h-5 text-[#686868]"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
          <path d="M14 2v4a2 2 0 0 0 2 2h4" />
          <path d="m14.5 12.5-5 5" />
          <path d="m9.5 12.5 5 5" />
        </svg>
      )}
    </button>
  );
}

export default function ExaminationEvaluation() {
  // ── Setup State ───────────────────────────────────────────────────────────
  const [usn, setUsn] = useState('');
  const [subject, setSubject] = useState('Data Structures');
  const [isCustomSubject, setIsCustomSubject] = useState(false);
  const [customSubjectText, setCustomSubjectText] = useState('');

  // Total Maximum Marks (configurable: 20, 25, 50, 75, 100, etc.)
  const [totalMaxMarks, setTotalMaxMarks] = useState('50');

  // Toggle states (Set = active magenta check, Unset = inactive green X)
  // All controls start UNSET by default as required
  const [subjectSetStatus, setSubjectSetStatus] = useState<'set' | 'unset'>('unset');
  const [semesterSetStatus, setSemesterSetStatus] = useState<'set' | 'unset'>('unset');
  const [maxMarksSetStatus, setMaxMarksSetStatus] = useState<'set' | 'unset'>('unset');
  const [qpSetStatus, setQpSetStatus] = useState<'set' | 'unset'>('unset');
  const [keySetStatus, setKeySetStatus] = useState<'set' | 'unset'>('unset');

  const isSubjectSet = subjectSetStatus === 'set';
  const isSemesterSet = semesterSetStatus === 'set';
  const isMaxMarksSet = maxMarksSetStatus === 'set';
  const isQpSet = qpSetStatus === 'set';
  const isKeySet = keySetStatus === 'set';

  const [semester, setSemester] = useState('Semester 5');

  const [subjectsList, setSubjectsList] = useState<string[]>([
    'Data Structures',
    'Operating Systems',
    'Database Management Systems',
    'Computer Networks',
    'Software Engineering',
    'Artificial Intelligence',
    'Algorithms & Complexity',
    'Machine Learning',
  ]);

  // File states
  const [qpFile, setQpFile] = useState<File | null>(null);
  const [storedQpPath, setStoredQpPath] = useState<string | null>(null);

  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [storedKeyPath, setStoredKeyPath] = useState<string | null>(null);

  const [studentFiles, setStudentFiles] = useState<File[]>([]);

  // File input refs
  const qpInputRef = useRef<HTMLInputElement>(null);
  const keyInputRef = useRef<HTMLInputElement>(null);
  const studentInputRef = useRef<HTMLInputElement>(null);

  // ── Evaluation Status & Result ───────────────────────────────────────────
  const [evaluating, setEvaluating] = useState(false);
  const [evaluationError, setEvaluationError] = useState('');
  const [evalSuccess, setEvalSuccess] = useState('');
  const [progressIdx, setProgressIdx] = useState(0);
  const [evaluationResult, setEvaluationResult] = useState<EvaluationData | null>(null);

  // ── Async Job Tracking ───────────────────────────────────────────────────
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobStageLabel, setJobStageLabel] = useState('');
  const [jobProgress, setJobProgress] = useState(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Teacher Review State ──────────────────────────────────────────────────
  const [finalMarks, setFinalMarks] = useState<string>('');
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [approving, setApproving] = useState(false);
  const [approveSuccess, setApproveSuccess] = useState('');
  const [showBreakdown, setShowBreakdown] = useState(false);

  // User folders for filing
  const [userFolders, setUserFolders] = useState<{ id: number; name: string }[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);

  // Load subject choices and folders from backend
  useEffect(() => {
    api.get('/evaluations/workspace/subjects')
      .then((res) => {
        if (Array.isArray(res.data) && res.data.length > 0) {
          setSubjectsList(res.data);
          if (!res.data.includes(subject)) {
            setSubject(res.data[0]);
          }
        }
      })
      .catch(() => {});

    api.get('/folders')
      .then((res) => {
        if (Array.isArray(res.data)) {
          setUserFolders(res.data);
        }
      })
      .catch(() => {});
  }, []);

  // Update finalMarks when new evaluation arrives
  useEffect(() => {
    if (evaluationResult) {
      setFinalMarks(String(evaluationResult.ai_suggested_marks));
      setReviewRemarks('');
      setApproveSuccess('');
    }
  }, [evaluationResult]);

  // ── Restore in-flight job or completed result on page load ───────────────
  useEffect(() => {
    const stored = localStorage.getItem(JOB_STORAGE_KEY);
    if (stored) {
      try {
        const { jobId } = JSON.parse(stored);
        if (jobId) {
          setActiveJobId(jobId);
          setEvaluating(true);
          setJobStageLabel('Resuming evaluation job…');
        }
      } catch {}
    } else {
      // If no active in-flight job, check for completed evaluation result
      const savedResult = localStorage.getItem('ae_latest_eval_result');
      if (savedResult) {
        try {
          const parsed = JSON.parse(savedResult);
          if (parsed && parsed.submission_id) {
            setEvaluationResult(parsed);
            if (parsed.usn) setUsn(parsed.usn);
            if (parsed.subject) setSubject(parsed.subject);
            if (parsed.semester) setSemester(parsed.semester);
          }
        } catch {}
      }
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  // ── Poll backend when activeJobId is set ──────────────────────────────────
  useEffect(() => {
    if (!activeJobId) return;
    if (pollRef.current) clearInterval(pollRef.current);

    const poll = async () => {
      try {
        const res = await api.get(`/evaluations/workspace/job/${activeJobId}`, { timeout: 10000 });
        const job = res.data;
        const label = job.stage_label || STAGE_LABELS[job.stage] || job.stage || 'Processing…';
        setJobStageLabel(label);
        setJobProgress(job.progress ?? 0);

        if (job.status === 'done' && job.result) {
          if (pollRef.current) clearInterval(pollRef.current);
          localStorage.removeItem(JOB_STORAGE_KEY);
          try {
            localStorage.setItem('ae_latest_eval_result', JSON.stringify(job.result));
          } catch {}
          setEvaluating(false);
          setActiveJobId(null);
          setEvaluationResult(job.result);
          setEvalSuccess('Evaluation completed successfully! Review the AI suggested marks and feedback.');
          if (job.result.stored_question_paper_path) setStoredQpPath(job.result.stored_question_paper_path);
          if (job.result.stored_key_answer_path) setStoredKeyPath(job.result.stored_key_answer_path);
        } else if (job.status === 'failed') {
          if (pollRef.current) clearInterval(pollRef.current);
          localStorage.removeItem(JOB_STORAGE_KEY);
          setEvaluating(false);
          setActiveJobId(null);
          setEvaluationError(job.error || 'Evaluation failed. Please check your files and try again.');
        }
      } catch (err: any) {
        // Network glitch — keep polling; don't stop unless 404
        if (err.response?.status === 404) {
          if (pollRef.current) clearInterval(pollRef.current);
          localStorage.removeItem(JOB_STORAGE_KEY);
          setEvaluating(false);
          setActiveJobId(null);
          setEvaluationError('Evaluation job not found on server. Please try again.');
        }
      }
    };

    poll(); // immediate first check
    pollRef.current = setInterval(poll, 3000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [activeJobId]);

  // ── File Handlers ────────────────────────────────────────────────────────
  const handleQpDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (qpSetStatus === 'set') return;
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setQpFile(e.dataTransfer.files[0]);
    }
  };

  const handleKeyDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (keySetStatus === 'set') return;
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setKeyFile(e.dataTransfer.files[0]);
    }
  };

  const handleStudentDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setStudentFiles((prev) => [...prev, ...Array.from(e.dataTransfer.files)]);
    }
  };

  const removeStudentFile = (index: number) => {
    setStudentFiles((prev) => prev.filter((_, i) => i !== index));
  };

  // ── AI Evaluation Action ──────────────────────────────────────────────────
  const handleEvaluate = async () => {
    setEvaluationError('');
    setApproveSuccess('');

    // Validation
    const cleanUsn = usn.trim();
    if (!cleanUsn) {
      setEvaluationError('Please enter Student USN.');
      return;
    }

    const activeSubject = isCustomSubject ? customSubjectText.trim() : subject;
    if (!activeSubject) {
      setEvaluationError('Please select or enter Subject Name.');
      return;
    }

    if (!isSubjectSet) {
      setEvaluationError('Subject Name must be Set before evaluation. Click the circular symbol toggle button beside it to activate.');
      return;
    }

    if (!semester) {
      setEvaluationError('Please select Semester.');
      return;
    }

    if (!isSemesterSet) {
      setEvaluationError('Semester must be Set before evaluation. Click the circular symbol toggle button beside it to activate.');
      return;
    }

    const parsedMaxMarks = parseFloat(totalMaxMarks);
    if (isNaN(parsedMaxMarks) || parsedMaxMarks <= 0) {
      setEvaluationError('Please enter a valid positive number for Total Maximum Marks (e.g. 20, 25, 50, 75, 100).');
      return;
    }

    if (!isMaxMarksSet) {
      setEvaluationError('Total Maximum Marks must be Set before evaluation. Click the circular symbol toggle button beside it to activate.');
      return;
    }

    if (!qpFile && !storedQpPath) {
      setEvaluationError('Please upload the Question Paper.');
      return;
    }

    if (!isQpSet) {
      setEvaluationError('Question Paper must be Set before evaluation. Click the circular symbol toggle button beside it to activate.');
      return;
    }

    if (!keyFile && !storedKeyPath) {
      setEvaluationError('Please upload the Key Answer / Evaluation Rubric.');
      return;
    }

    if (!isKeySet) {
      setEvaluationError('Key Answer / Evaluation Rubric must be Set before evaluation. Click the circular symbol toggle button beside it to activate.');
      return;
    }

    if (studentFiles.length === 0) {
      setEvaluationError('Please upload at least one Student Answer Sheet.');
      return;
    }

    setEvaluating(true);
    setEvaluationError('');
    setEvalSuccess('');
    setProgressIdx(0);

    const progressTimer = setInterval(() => {
      setProgressIdx((prev) => (prev < PROGRESS_MESSAGES.length - 1 ? prev + 1 : prev));
    }, 2200);

    try {
      const formData = new FormData();
      formData.append('usn', cleanUsn);
      formData.append('subject', activeSubject);
      formData.append('semester', semester);
      formData.append('max_marks', String(parsedMaxMarks));

      if (qpFile) {
        formData.append('question_paper', qpFile);
      } else if (storedQpPath) {
        formData.append('question_paper_path', storedQpPath);
      }

      if (keyFile) {
        formData.append('key_answer', keyFile);
      } else if (storedKeyPath) {
        formData.append('key_answer_path', storedKeyPath);
      }

      studentFiles.forEach((f) => {
        formData.append('student_answer_sheets', f);
      });

      const res = await api.post('/evaluations/workspace/evaluate-async', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000, // 60s just to upload files and get job_id
      });

      const jobId: string = res.data.job_id;
      // Persist job in localStorage so navigation doesn't lose it
      localStorage.setItem(JOB_STORAGE_KEY, JSON.stringify({ jobId }));
      if (res.data.stored_question_paper_path) setStoredQpPath(res.data.stored_question_paper_path);
      if (res.data.stored_key_answer_path) setStoredKeyPath(res.data.stored_key_answer_path);

      // Start polling (useEffect watches activeJobId)
      setActiveJobId(jobId);
      setJobStageLabel('Job queued – waiting to start…');
      setJobProgress(0);
      // Note: setEvaluating(false) is called by polling effect when done/failed
    } catch (err: any) {
      console.error('Evaluation submission failed:', err);
      setEvaluationError(err.response?.data?.detail || 'Evaluation failed. Please check the uploaded files and try again.');
      setEvaluating(false);
    } finally {
      clearInterval(progressTimer);
      // Do NOT call setEvaluating(false) here — polling effect owns that
    }
  };

  // ── Teacher Approve & Save ────────────────────────────────────────────────
  const handleApprove = async () => {
    if (!evaluationResult) return;
    const marksNum = parseFloat(finalMarks);
    if (isNaN(marksNum) || marksNum < 0 || marksNum > evaluationResult.max_marks) {
      alert(`Please enter valid Final Marks between 0 and ${evaluationResult.max_marks}.`);
      return;
    }

    setApproving(true);
    setApproveSuccess('');

    try {
      const res = await api.post('/evaluations/workspace/approve', {
        submission_id: evaluationResult.submission_id,
        final_marks: marksNum,
        teacher_notes: reviewRemarks.trim(),
        folder_id: selectedFolderId || undefined,
      });

      setApproveSuccess(res.data.message || 'Evaluation approved and saved to database successfully!');

      // Reset per-student fields immediately, retaining Set items
      setTimeout(() => {
        // Clear student specific items
        setUsn('');
        setStudentFiles([]);
        setEvaluationResult(null);
        localStorage.removeItem('ae_latest_eval_result');
        setFinalMarks('');
        setReviewRemarks('');
        setEvalSuccess('');

        // If Question Paper was not Set, clear it
        if (qpSetStatus !== 'set') {
          setQpFile(null);
          setStoredQpPath(null);
        }

        // If Key Answer was not Set, clear it
        if (keySetStatus !== 'set') {
          setKeyFile(null);
          setStoredKeyPath(null);
        }

        // If Subject was not Set, keep default
        if (subjectSetStatus !== 'set') {
          setIsCustomSubject(false);
          setCustomSubjectText('');
        }

        // If Total Maximum Marks was not Set, reset to default 50
        if (maxMarksSetStatus !== 'set') {
          setTotalMaxMarks('50');
        }
      }, 1800);
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Failed to save approval.');
    } finally {
      setApproving(false);
    }
  };

  return (
    <WorkspaceLayout>
      <div className="max-w-[1400px] mx-auto space-y-6">

        {/* ──────────────────────────────────────────────────────────────────────────
            TOP BANNER: Examination Evaluation (Matching Reference Image 1)
        ────────────────────────────────────────────────────────────────────────── */}
        <div className="flex items-start gap-3.5 mb-6">
          <div className="w-10 h-10 rounded-xl bg-[#E9FFF3] border border-[#6BE3A4] text-[#145A38] flex items-center justify-center flex-shrink-0 shadow-sm mt-0.5">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#232323] tracking-tight">
              Examination <span className="text-[#145A38]">Evaluation</span>
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-1 font-medium">
              Upload examination materials, evaluate student answer sheets using AI, review the results, and approve to save.
            </p>
          </div>
        </div>

        {/* Success Banners */}
        {evalSuccess && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-sm font-semibold flex items-center gap-3 animate-in fade-in duration-200 shadow-sm">
            <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-sm">
              ✓
            </div>
            <span>{evalSuccess}</span>
          </div>
        )}

        {approveSuccess && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-sm font-semibold flex items-center gap-3 animate-in fade-in duration-200 shadow-sm">
            <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-sm">
              ✓
            </div>
            <span>{approveSuccess} Ready for next student evaluation.</span>
          </div>
        )}

        {/* Error Alert */}
        {evaluationError && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-red-700 text-xs sm:text-sm font-semibold flex items-center gap-3 animate-in fade-in duration-200 shadow-sm">
            <div className="w-8 h-8 rounded-full bg-red-500 text-white flex items-center justify-center font-bold text-sm">
              !
            </div>
            <span>{evaluationError}</span>
          </div>
        )}

        {/* ──────────────────────────────────────────────────────────────────────────
            TWO-COLUMN MAIN WORKSPACE (Evaluation Setup & Evaluation Result)
        ────────────────────────────────────────────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">

          {/* ────────────────────────────────────────────────────────────────────────
              LEFT COLUMN: Evaluation Setup (Reference Image 1)
          ──────────────────────────────────────────────────────────────────────── */}
          <div className="bg-white rounded-3xl p-6 sm:p-7 shadow-card border border-[#6BE3A4]/80 flex flex-col justify-between space-y-5 overflow-hidden">
            <div>
              {/* Card Header */}
              <div className="flex items-center justify-between pb-4 border-b border-gray-100">
                <div className="flex items-center">
                  <span className="w-1.5 h-6 bg-[#145A38] rounded-full mr-2.5" />
                  <h2 className="text-xl font-bold text-[#232323] tracking-tight">
                    Evaluation Setup
                  </h2>
                </div>
                <span className="text-xs font-semibold text-[#145A38]">
                  * Required fields
                </span>
              </div>

              {/* Row 1: Student USN & Subject Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
                {/* Student USN (NO status toggle button) */}
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-[#232323] mb-1.5">
                    Student USN <span className="text-[#145A38]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                    </div>
                    <input
                      type="text"
                      value={usn}
                      onChange={(e) => setUsn(e.target.value.toUpperCase())}
                      placeholder="Enter student USN"
                      className="w-full h-11 pl-10 pr-3.5 bg-white border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold text-[#232323] placeholder-gray-400 focus:outline-none focus:border-[#145A38] focus:ring-1 focus:ring-[#145A38] transition-colors"
                    />
                  </div>
                </div>

                {/* Subject Name with Circular Symbol Toggle at Far Right */}
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-[#232323] mb-1.5">
                    Subject Name <span className="text-[#145A38]">*</span>
                  </label>
                  <div className="flex items-center gap-2 min-w-0">
                    {isCustomSubject ? (
                      <div className="flex-1 min-w-0 flex items-center gap-1.5">
                        <input
                          type="text"
                          disabled={isSubjectSet}
                          value={customSubjectText}
                          onChange={(e) => setCustomSubjectText(e.target.value)}
                          placeholder="Type subject name"
                          className={`flex-1 min-w-0 w-full h-11 px-3 bg-white border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold text-[#232323] focus:outline-none focus:border-[#145A38] ${isSubjectSet ? 'bg-gray-50 opacity-90' : ''}`}
                        />
                        <button
                          type="button"
                          disabled={isSubjectSet}
                          onClick={() => {
                            setIsCustomSubject(false);
                            setCustomSubjectText('');
                          }}
                          className="text-xs text-gray-500 hover:text-gray-800 px-1 py-1 font-medium flex-shrink-0"
                          title="Cancel custom subject"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <select
                        disabled={isSubjectSet}
                        value={subject}
                        onChange={(e) => {
                          if (e.target.value === '__custom__') {
                            setIsCustomSubject(true);
                          } else {
                            setSubject(e.target.value);
                          }
                        }}
                        className={`flex-1 min-w-0 w-full h-11 px-3 bg-white border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold text-[#232323] focus:outline-none focus:border-[#145A38] truncate ${isSubjectSet ? 'bg-gray-50 opacity-90' : ''}`}
                      >
                        {subjectsList.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                        <option value="__custom__">+ Add Custom Subject</option>
                      </select>
                    )}

                    {/* Circular Symbol Toggle Button */}
                    <StatusToggleButton
                      isSet={isSubjectSet}
                      onToggle={() => {
                        setSubjectSetStatus(isSubjectSet ? 'unset' : 'set');
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Row 2: Semester & Total Maximum Marks Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                {/* Semester with Circular Symbol Toggle at Far Right */}
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-[#232323] mb-1.5">
                    Semester <span className="text-[#145A38]">*</span>
                  </label>
                  <div className="flex items-center gap-2 min-w-0">
                    <select
                      disabled={isSemesterSet}
                      value={semester}
                      onChange={(e) => setSemester(e.target.value)}
                      className={`flex-1 min-w-0 w-full h-11 px-3 bg-white border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold text-[#232323] focus:outline-none focus:border-[#145A38] truncate ${isSemesterSet ? 'bg-gray-50 opacity-90' : ''}`}
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => (
                        <option key={num} value={`Semester ${num}`}>
                          Semester {num}
                        </option>
                      ))}
                    </select>

                    <StatusToggleButton
                      isSet={isSemesterSet}
                      onToggle={() => setSemesterSetStatus(isSemesterSet ? 'unset' : 'set')}
                    />
                  </div>
                </div>

                {/* Total Maximum Marks (Configurable: 20, 25, 50, 75, 100, etc.) */}
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-[#232323] mb-1.5">
                    Total Maximum Marks <span className="text-[#145A38]">*</span>
                  </label>
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="number"
                      min="1"
                      step="1"
                      disabled={isMaxMarksSet}
                      value={totalMaxMarks}
                      onChange={(e) => setTotalMaxMarks(e.target.value)}
                      placeholder="e.g. 50, 100, 25, 75"
                      className={`flex-1 min-w-0 w-full h-11 px-3 bg-white border border-gray-200 rounded-xl text-xs sm:text-sm font-semibold text-[#232323] placeholder-gray-400 focus:outline-none focus:border-[#145A38] ${isMaxMarksSet ? 'bg-gray-50 opacity-90' : ''}`}
                    />

                    <StatusToggleButton
                      isSet={isMaxMarksSet}
                      onToggle={() => {
                        const val = parseFloat(totalMaxMarks);
                        if (!isMaxMarksSet && (isNaN(val) || val <= 0)) {
                          alert('Please enter a valid positive number for Total Maximum Marks (e.g. 20, 25, 50, 75, 100) before setting.');
                          return;
                        }
                        setMaxMarksSetStatus(isMaxMarksSet ? 'unset' : 'set');
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Row 3: Question Paper * (Reusable with Circular Symbol Toggle at Far Right) */}
              <div className="mt-5 p-4 rounded-2xl bg-[#F3F3F3] border border-gray-100">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#E9FFF3] border border-[#6BE3A4] text-[#145A38] flex items-center justify-center">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                    </div>
                    <div>
                      <span className="text-xs font-bold text-[#232323]">
                        Question Paper <span className="text-[#145A38]">*</span>
                      </span>
                      <p className="text-[11px] text-gray-500">
                        Upload examination question paper (PDF, PNG, JPG, JPEG, DOC, DOCX).
                      </p>
                    </div>
                  </div>

                  {/* Circular Symbol Toggle Button */}
                  <StatusToggleButton
                    isSet={isQpSet}
                    disabled={!qpFile && !storedQpPath}
                    onToggle={() => {
                      if (!qpFile && !storedQpPath) {
                        alert('Please upload a Question Paper first before marking it as Set.');
                        return;
                      }
                      setQpSetStatus(isQpSet ? 'unset' : 'set');
                    }}
                  />
                </div>

                <input
                  type="file"
                  ref={qpInputRef}
                  disabled={isQpSet}
                  accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                  onChange={(e) => e.target.files && setQpFile(e.target.files[0])}
                  className="hidden"
                />

                {qpFile || storedQpPath ? (
                  <div className="flex items-center justify-between p-3 bg-white rounded-xl border border-[#6BE3A4]">
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-[#145A38] font-bold text-xs">📄</span>
                      <span className="text-xs font-semibold text-[#232323] truncate">
                        {qpFile ? qpFile.name : 'Configured Question Paper (Set)'}
                      </span>
                      {isQpSet && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#E9FFF3] border border-[#6BE3A4] text-[#145A38]">
                          Retained (Set)
                        </span>
                      )}
                    </div>
                    {!isQpSet && (
                      <button
                        type="button"
                        onClick={() => {
                          setQpFile(null);
                          setStoredQpPath(null);
                        }}
                        className="text-xs text-red-500 hover:underline font-semibold"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleQpDrop}
                    onClick={() => !isQpSet && qpInputRef.current?.click()}
                    className="cursor-pointer border-2 border-dashed border-gray-200 hover:border-[#145A38] rounded-xl p-4 text-center bg-white transition-colors"
                  >
                    <svg className="w-6 h-6 mx-auto text-gray-400 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                    <p className="text-xs font-semibold text-[#232323]">
                      Drag and drop file here, or click to upload
                    </p>
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      Supported formats: PDF, PNG, JPG, JPEG, DOC, DOCX
                    </p>
                  </div>
                )}
              </div>

              {/* Row 4: Key Answer / Evaluation Rubric * (Reusable with Circular Symbol Toggle at Far Right) */}
              <div className="mt-4 p-4 rounded-2xl bg-[#F3F3F3] border border-gray-100">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[#E9FFF3] border border-[#6BE3A4] text-[#145A38] flex items-center justify-center">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                      </svg>
                    </div>
                    <div>
                      <span className="text-xs font-bold text-[#232323]">
                        Key Answer / Evaluation Rubric <span className="text-[#145A38]">*</span>
                      </span>
                      <p className="text-[11px] text-gray-500">
                        Upload key answer or evaluation rubric (PDF, PNG, JPG, JPEG, DOC, DOCX).
                      </p>
                    </div>
                  </div>

                  {/* Circular Symbol Toggle Button */}
                  <StatusToggleButton
                    isSet={isKeySet}
                    disabled={!keyFile && !storedKeyPath}
                    onToggle={() => {
                      if (!keyFile && !storedKeyPath) {
                        alert('Please upload Key Answer / Evaluation Rubric first before marking it as Set.');
                        return;
                      }
                      setKeySetStatus(isKeySet ? 'unset' : 'set');
                    }}
                  />
                </div>

                <input
                  type="file"
                  ref={keyInputRef}
                  disabled={isKeySet}
                  accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                  onChange={(e) => e.target.files && setKeyFile(e.target.files[0])}
                  className="hidden"
                />

                {keyFile || storedKeyPath ? (
                  <div className="flex items-center justify-between p-3 bg-white rounded-xl border border-[#6BE3A4]">
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-[#145A38] font-bold text-xs">📑</span>
                      <span className="text-xs font-semibold text-[#232323] truncate">
                        {keyFile ? keyFile.name : 'Configured Key Answer (Set)'}
                      </span>
                      {isKeySet && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#E9FFF3] border border-[#6BE3A4] text-[#145A38]">
                          Retained (Set)
                        </span>
                      )}
                    </div>
                    {!isKeySet && (
                      <button
                        type="button"
                        onClick={() => {
                          setKeyFile(null);
                          setStoredKeyPath(null);
                        }}
                        className="text-xs text-red-500 hover:underline font-semibold"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleKeyDrop}
                    onClick={() => !isKeySet && keyInputRef.current?.click()}
                    className="cursor-pointer border-2 border-dashed border-gray-200 hover:border-[#145A38] rounded-xl p-4 text-center bg-white transition-colors"
                  >
                    <svg className="w-6 h-6 mx-auto text-gray-400 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                    <p className="text-xs font-semibold text-[#232323]">
                      Drag and drop file here, or click to upload
                    </p>
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      Supported formats: PDF, PNG, JPG, JPEG, DOC, DOCX
                    </p>
                  </div>
                )}
              </div>

              {/* Row 5: Student Answer Sheet * (Temporary per evaluation, NO Set/Unset) */}
              <div className="mt-4 p-4 rounded-2xl bg-[#F3F3F3] border border-gray-100">
                <div className="flex items-center gap-2.5 mb-2">
                  <div className="w-7 h-7 rounded-lg bg-[#E9FFF3] border border-[#6BE3A4] text-[#145A38] flex items-center justify-center">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                    </svg>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-[#232323]">
                      Student Answer Sheet <span className="text-[#145A38]">*</span>
                    </span>
                    <p className="text-[11px] text-gray-500">
                      Upload student's answer sheet (PDF, PNG, JPG, JPEG, DOC, DOCX).
                    </p>
                  </div>
                </div>

                <input
                  type="file"
                  multiple
                  ref={studentInputRef}
                  accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                  onChange={(e) => {
                    if (e.target.files) {
                      setStudentFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                    }
                  }}
                  className="hidden"
                />

                {studentFiles.length > 0 ? (
                  <div className="space-y-2">
                    {studentFiles.map((f, idx) => (
                      <div key={idx} className="flex items-center justify-between p-2.5 bg-white rounded-xl border border-[#6BE3A4]">
                        <div className="flex items-center gap-2 truncate">
                          <span className="text-[#145A38] text-xs">📝</span>
                          <span className="text-xs font-semibold text-[#232323] truncate">
                            {f.name}
                          </span>
                          <span className="text-[10px] text-gray-400">
                            ({Math.round(f.size / 1024)} KB)
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeStudentFile(idx)}
                          className="text-xs text-red-500 hover:underline font-semibold ml-2"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => studentInputRef.current?.click()}
                      className="text-xs font-bold text-[#145A38] hover:underline block pt-1"
                    >
                      + Add more pages/files
                    </button>
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleStudentDrop}
                    onClick={() => studentInputRef.current?.click()}
                    className="cursor-pointer border-2 border-dashed border-gray-200 hover:border-[#145A38] rounded-xl p-4 text-center bg-white transition-colors"
                  >
                    <svg className="w-6 h-6 mx-auto text-gray-400 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                    <p className="text-xs font-semibold text-[#232323]">
                      Drag and drop file here, or click to upload
                    </p>
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      Supported formats: PDF, PNG, JPG, JPEG, DOC, DOCX
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Prominent Full-Width Evaluate Button (Magenta #232323) */}
            <div className="pt-3 space-y-2.5">
              <button
                type="button"
                onClick={handleEvaluate}
                disabled={evaluating}
                className="w-full bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] font-bold py-3.5 px-6 rounded-2xl shadow-card flex items-center justify-center gap-2.5 text-sm sm:text-base transition-all active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {evaluating ? (
                  <>
                    <svg className="w-5 h-5 animate-spin text-[#A1FFCB]" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                    <span>Evaluating... Please wait</span>
                  </>
                ) : (
                  <>
                    <span className="text-lg">✨</span>
                    <span>Evaluate</span>
                  </>
                )}
              </button>

              {/* Progress message indicator (cycles through steps without showing AI model names) */}
              {evaluating && (
                <div className="flex items-center justify-center gap-2 py-2 px-3 bg-[#F3F3F3] border border-[#6BE3A4]/60 rounded-xl text-center">
                  <span className="w-2 h-2 rounded-full bg-[#145A38] animate-ping" />
                  <span className="text-xs font-semibold text-[#145A38]">
                    {(activeJobId ? `${jobStageLabel || STAGE_LABELS.pending}${jobProgress > 0 ? ` (${jobProgress}%)` : ''}` : PROGRESS_MESSAGES[progressIdx])}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* ────────────────────────────────────────────────────────────────────────
              RIGHT COLUMN: Evaluation Result (Strictly matching Reference Image 1)
          ──────────────────────────────────────────────────────────────────────── */}
          <div className="bg-white rounded-3xl p-6 sm:p-7 shadow-card border border-[#6BE3A4]/80 flex flex-col justify-between min-h-[580px]">
            <div>
              {/* Card Header */}
              <div className="flex items-center justify-between pb-4 border-b border-gray-100">
                <div className="flex items-center">
                  <span className="w-1.5 h-6 bg-[#145A38] rounded-full mr-2.5" />
                  <h2 className="text-xl font-bold text-[#232323] tracking-tight">
                    Evaluation Result
                  </h2>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#E9FFF3] border border-[#6BE3A4] text-[#145A38]">
                  AI Evaluation
                </span>
              </div>

              {/* Body: Result Data or Empty State */}
              {evaluationResult ? (
                <div className="mt-5 space-y-6">

                  {/* Summary Grid / Table (Strictly matching Reference Image 1) */}
                  <div className="rounded-2xl border border-gray-100 overflow-hidden divide-y divide-gray-100 text-xs sm:text-sm">
                    {/* Row 1: Student USN */}
                    <div className="flex items-center justify-between p-3.5 bg-white">
                      <div className="flex items-center gap-2.5 font-bold text-gray-700">
                        <span className="text-[#145A38]">👤</span>
                        <span>Student USN</span>
                      </div>
                      <span className="font-extrabold text-[#232323] tracking-wide">
                        {evaluationResult.usn}
                      </span>
                    </div>

                    {/* Row 2: Subject */}
                    <div className="flex items-center justify-between p-3.5 bg-white">
                      <div className="flex items-center gap-2.5 font-bold text-gray-700">
                        <span className="text-[#145A38]">📖</span>
                        <span>Subject</span>
                      </div>
                      <span className="font-bold text-[#232323]">
                        {evaluationResult.subject}
                      </span>
                    </div>

                    {/* Row 3: Semester */}
                    <div className="flex items-center justify-between p-3.5 bg-white">
                      <div className="flex items-center gap-2.5 font-bold text-gray-700">
                        <span className="text-[#145A38]">📚</span>
                        <span>Semester</span>
                      </div>
                      <span className="font-bold text-[#232323]">
                        {evaluationResult.semester}
                      </span>
                    </div>

                    {/* Row 4: AI Suggested Marks (Highlighted Pink/Magenta Row) */}
                    <div className="flex items-center justify-between p-3.5 bg-[#E9FFF3] border border-[#6BE3A4]/80">
                      <div className="flex items-center gap-2.5 font-bold text-[#145A38]">
                        <span>⭐</span>
                        <span>AI Suggested Marks</span>
                      </div>
                      <div className="text-right">
                        <span className="text-base sm:text-lg font-extrabold text-[#145A38]">
                          {evaluationResult.ai_suggested_marks} / {evaluationResult.max_marks}
                        </span>
                        <span className="block text-[11px] font-bold text-[#232323]">
                          Percentage: {evaluationResult.percentage != null ? `${evaluationResult.percentage}%` : `${((evaluationResult.ai_suggested_marks / evaluationResult.max_marks) * 100).toFixed(1)}%`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* AI Suggestion (Evaluation Feedback) matching Reference Image 1 */}
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-base">🤖</span>
                        <h3 className="text-xs sm:text-sm font-bold text-[#232323]">
                          AI Suggestion (Evaluation Feedback)
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowBreakdown(!showBreakdown)}
                        className="text-xs font-semibold text-[#145A38] hover:underline"
                      >
                        {showBreakdown ? 'Hide Breakdown' : 'View Question Breakdown'}
                      </button>
                    </div>

                    {/* 4 Bullet Points from Image 1 */}
                    <ul className="space-y-2 text-xs sm:text-sm text-gray-700 font-medium pl-1">
                      {evaluationResult.ai_feedback_bullets.map((b, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-[#232323] font-bold">•</span>
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Expandable Question Breakdown Table */}
                    {showBreakdown && evaluationResult.question_breakdown && (
                      <div className="mt-3 rounded-xl border border-[#6BE3A4]/80 overflow-hidden bg-[#F3F3F3]/60 text-xs">
                        <table className="w-full text-left">
                          <thead className="bg-[#E9FFF3] border border-[#6BE3A4]/50 text-[#232323] font-bold text-[11px]">
                            <tr>
                              <th className="p-2">Q#</th>
                              <th className="p-2">Max Marks</th>
                              <th className="p-2">Suggested</th>
                              <th className="p-2">Feedback</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {evaluationResult.question_breakdown.map((q) => (
                              <tr key={q.question_number} className="hover:bg-white/60">
                                <td className="p-2 font-bold text-[#232323]">{q.question_label}</td>
                                <td className="p-2">{q.max_marks}</td>
                                <td className="p-2 font-bold text-[#145A38]">{q.awarded_marks}</td>
                                <td className="p-2 text-gray-600 leading-tight">{q.ai_feedback}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Teacher Review Section matching Reference Image 1 */}
                  <div className="pt-2 border-t border-gray-100">
                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-base text-[#145A38]">✏️</span>
                      <h3 className="text-xs sm:text-sm font-bold text-[#232323]">
                        Teacher Review
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {/* Final Marks (Editable) */}
                      <div>
                        <label className="block text-xs font-bold text-[#232323] mb-1.5">
                          Final Marks (Editable) <span className="text-[#145A38]">*</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            step="0.5"
                            value={finalMarks}
                            onChange={(e) => setFinalMarks(e.target.value)}
                            className="w-20 px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-extrabold text-[#232323] focus:outline-none focus:border-[#145A38] focus:ring-1 focus:ring-[#145A38]"
                          />
                          <span className="text-xs font-bold text-gray-500">
                            / {evaluationResult.max_marks}
                          </span>
                        </div>
                        {finalMarks !== '' && !isNaN(parseFloat(finalMarks)) && (
                          <span className="block text-[11px] font-bold text-emerald-600 mt-1">
                            Percentage: {((parseFloat(finalMarks) / evaluationResult.max_marks) * 100).toFixed(1)}%
                          </span>
                        )}
                      </div>

                      {/* File into Folder (Optional) */}
                      <div>
                        <label className="block text-xs font-bold text-[#232323] mb-1.5">
                          Folder (Optional)
                        </label>
                        <select
                          value={selectedFolderId || ''}
                          onChange={(e) => setSelectedFolderId(e.target.value ? Number(e.target.value) : null)}
                          className="w-full px-2.5 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-800 focus:outline-none focus:border-[#145A38]"
                        >
                          <option value="">Unfiled</option>
                          {userFolders.map((f) => (
                            <option key={f.id} value={f.id}>{f.name}</option>
                          ))}
                        </select>
                      </div>

                      {/* Review Remarks (Optional) */}
                      <div>
                        <label className="block text-xs font-bold text-[#232323] mb-1.5">
                          Remarks (Optional)
                        </label>
                        <textarea
                          rows={2}
                          value={reviewRemarks}
                          onChange={(e) => setReviewRemarks(e.target.value)}
                          placeholder="Add remarks..."
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-xl text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#145A38] resize-none"
                        />
                      </div>
                    </div>
                  </div>

                </div>
              ) : (
                /* Empty State Before Evaluation */
                <div className="py-20 text-center flex flex-col items-center justify-center">
                  <div className="w-16 h-16 rounded-full bg-[#E9FFF3] border border-[#6BE3A4] text-[#145A38] flex items-center justify-center mb-4 shadow-sm">
                    <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <h3 className="text-base font-bold text-[#232323] mb-1">
                    No Evaluation Result Yet
                  </h3>
                  <p className="text-xs text-gray-500 max-w-xs leading-relaxed">
                    Enter the student details on the left, upload answer materials, and click <span className="font-bold text-[#145A38]">✨ Evaluate</span> to generate AI suggestions and review marks.
                  </p>
                </div>
              )}
            </div>

            {/* Prominent Full-Width Approve & Save Button (Magenta #232323) */}
            <div className="pt-6">
              <button
                type="button"
                onClick={handleApprove}
                disabled={!evaluationResult || approving}
                className="w-full bg-[#232323] hover:bg-[#383838] text-white border border-[#232323] font-bold py-3.5 px-6 rounded-2xl shadow-card flex items-center justify-center gap-2 text-sm sm:text-base transition-all active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {approving ? (
                  <span>Saving Approval to Database...</span>
                ) : (
                  <>
                    <span className="text-lg">✓</span>
                    <span>Approve &amp; Save</span>
                  </>
                )}
              </button>
            </div>

          </div>

        </div>

      </div>
    </WorkspaceLayout>
  );
}
