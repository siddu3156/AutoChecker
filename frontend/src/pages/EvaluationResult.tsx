import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import api from '../api/client';

interface QuestionEval {
  id: number;
  question_number: number;
  question_label: string;
  student_answer_text: string;
  reference_answer_text: string;
  text_similarity: number;
  diagram_similarity: number;
  text_weight: number;
  diagram_weight: number;
  max_marks: number;
  ai_suggested_marks: number;
  teacher_marks: number | null;
  ai_feedback: string;
  student_diagram_path: string | null;
  reference_diagram_path: string | null;
}

interface EvalResult {
  id: number;
  ai_total_marks: number | null;
  final_total_marks: number | null;
  max_marks: number | null;
  status: string;
  ai_feedback_summary: string | null;
  improvement_suggestions: string | null;
  teacher_notes: string | null;
  approved_at: string | null;
}

interface FullEvalData {
  submission_id: number;
  exam_id: number;
  usn: string;
  status: string;
  attempt_number: number;
  questions: QuestionEval[];
  evaluation_result: EvalResult | null;
  corrections: any[];
}

interface ExamRubricItem {
  question_number: number;
  question_label: string;
  max_marks: number;
  text_weight: number;
  diagram_weight: number;
  question_type: string;
  reference_answer_text?: string;
}

interface ExamData {
  id: number;
  name: string;
  subject: string;
  max_marks: number;
  rubric: ExamRubricItem[] | null;
}

export default function EvaluationResult() {
  const { submissionId } = useParams<{ submissionId: string }>();
  const navigate = useNavigate();
  const role = localStorage.getItem('ae_role') as 'admin' | 'teacher' | null;

  const [data, setData] = useState<FullEvalData | null>(null);
  const [exam, setExam] = useState<ExamData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [teacherMarks, setTeacherMarks] = useState<Record<number, string>>({});
  const [finalTotal, setFinalTotal] = useState('');
  const [teacherNotes, setTeacherNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // For custom rubric input when no rubric is defined on exam
  const [manualRubric, setManualRubric] = useState<{ ref: string; marks: string }[]>([
    { ref: '', marks: '' },
  ]);

  useEffect(() => {
    fetchAll();
  }, [submissionId]);

  const fetchAll = async () => {
    setLoading(true);
    setError('');
    try {
      const evalRes = await api.get(`/evaluations/${submissionId}`);
      const d: FullEvalData = evalRes.data;
      setData(d);

      // Pre-fill teacher marks
      const marks: Record<number, string> = {};
      (d.questions || []).forEach((q) => {
        if (q.teacher_marks !== null && q.teacher_marks !== undefined) {
          marks[q.question_number] = String(q.teacher_marks);
        }
      });
      setTeacherMarks(marks);
      if (d.evaluation_result?.final_total_marks != null) {
        setFinalTotal(String(d.evaluation_result.final_total_marks));
      }
      if (d.evaluation_result?.teacher_notes) {
        setTeacherNotes(d.evaluation_result.teacher_notes);
      }

      // Fetch exam for rubric
      const examRes = await api.get(`/exams/${d.exam_id}`);
      setExam(examRes.data);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to load evaluation results.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunEvaluation = async () => {
    setEvaluating(true);
    setError('');
    try {
      let questions: any[] = [];

      if (exam?.rubric && exam.rubric.length > 0) {
        // Use exam rubric directly
        questions = exam.rubric.map((r) => ({
          question_number: r.question_number,
          question_label: r.question_label || `Q${r.question_number}`,
          max_marks: r.max_marks,
          text_weight: r.text_weight ?? 0.7,
          diagram_weight: r.diagram_weight ?? 0.3,
          question_type: r.question_type || 'text',
          reference_answer_text: r.reference_answer_text || '',
        }));
      } else {
        // Use manually entered rubric
        const filled = manualRubric.filter((r) => r.ref.trim() || r.marks.trim());
        if (filled.length === 0) {
          setError('Please enter at least one reference answer and its marks.');
          setEvaluating(false);
          return;
        }
        questions = filled.map((r, i) => ({
          question_number: i + 1,
          question_label: `Q${i + 1}`,
          max_marks: parseFloat(r.marks) || 10,
          text_weight: 0.7,
          diagram_weight: 0.3,
          question_type: 'text',
          reference_answer_text: r.ref.trim(),
        }));
      }

      await api.post(`/evaluations/${submissionId}/evaluate`, { questions });
      await fetchAll();
    } catch (err: any) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : JSON.stringify(detail) || 'Evaluation failed.');
    } finally {
      setEvaluating(false);
    }
  };

  const handleSaveMarks = async () => {
    setSaving(true);
    setSaveSuccess(false);
    try {
      const questionUpdates = Object.entries(teacherMarks).map(([qNum, marks]) => ({
        question_number: parseInt(qNum),
        teacher_marks: parseFloat(marks),
      }));
      await api.put(`/evaluations/${submissionId}/marks`, {
        question_updates: questionUpdates,
        final_total: finalTotal ? parseFloat(finalTotal) : undefined,
        teacher_notes: teacherNotes || undefined,
      });
      setSaveSuccess(true);
      await fetchAll();
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to save marks.');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    setApproving(true);
    try {
      await api.put(`/evaluations/${submissionId}/approve`, {
        teacher_notes: teacherNotes || undefined,
      });
      await fetchAll();
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to approve evaluation.');
    } finally {
      setApproving(false);
    }
  };

  const handleDownloadReport = async () => {
    setDownloading(true);
    try {
      const res = await api.get(`/reports/${submissionId}/pdf`, { responseType: 'blob' });
      const contentDisposition = res.headers['content-disposition'] || '';
      const match = contentDisposition.match(/filename="?([^"]+)"?/);
      const filename = match ? match[1] : `AutoEval_Report_${data?.usn}.pdf`;
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      setError('Failed to download report.');
    } finally {
      setDownloading(false);
    }
  };

  const getStatusBadge = (st: string) => {
    const classes: Record<string, string> = {
      pending: 'badge-pending',
      reviewed: 'badge-reviewed',
      approved: 'badge-approved',
    };
    return <span className={classes[st] || 'badge-pending'}>{st.toUpperCase()}</span>;
  };

  const getSimilarityColor = (score: number) => {
    if (score >= 0.8) return 'text-ae-success';
    if (score >= 0.6) return 'text-ae-warning';
    return 'text-ae-error';
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-ae-bg flex flex-col">
        <Navbar role={role} />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin h-8 w-8 border-2 border-ae-magenta border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-ae-muted text-sm">Loading evaluation results...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-ae-bg flex flex-col">
        <Navbar role={role} />
        <div className="flex-1 flex items-center justify-center">
          <div className="card p-6 max-w-md text-center">
            <p className="text-ae-error font-medium mb-4">{error || 'No evaluation data found.'}</p>
            <button onClick={() => navigate(-1)} className="btn-secondary">Go Back</button>
          </div>
        </div>
      </div>
    );
  }

  const { questions, evaluation_result: result } = data;
  const isApproved = result?.status === 'approved';
  const hasEvaluation = questions.length > 0 || result !== null;

  return (
    <div className="min-h-screen bg-ae-bg flex flex-col">
      <Navbar role={role} />
      <div className="flex-1 max-w-6xl mx-auto w-full px-6 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="page-title">Evaluation Result</h1>
            <p className="text-ae-muted text-sm mt-1">
              USN: <span className="font-mono font-semibold text-ae-text">{data.usn}</span>
              {' · '}Attempt #{data.attempt_number}
              {exam && <span className="ml-2">· {exam.name}</span>}
            </p>
          </div>
          <div className="flex gap-3">
            {hasEvaluation && (
              <button
                onClick={handleDownloadReport}
                disabled={downloading}
                className="btn-secondary"
              >
                {downloading ? 'Downloading...' : 'Download Report'}
              </button>
            )}
            <button onClick={() => navigate(`/submissions/${submissionId}/ocr`)} className="btn-secondary">
              View OCR Text
            </button>
            <button onClick={() => navigate('/history')} className="btn-ghost">
              Back to History
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded p-4 mb-6 text-ae-error text-sm">{error}</div>
        )}

        {/* Not evaluated yet — show Run Evaluation panel */}
        {!hasEvaluation && (
          <div className="card p-6 mb-6">
            <h2 className="section-title mb-2">Run AI Evaluation</h2>
            <p className="text-sm text-ae-muted mb-5">
              OCR is complete. Run the AI evaluation to compare the student's answers against the reference answer key.
            </p>

            {exam?.rubric && exam.rubric.length > 0 ? (
              <div className="mb-4">
                <div className="bg-ae-magenta-light border border-pink-200 rounded p-4 text-sm text-ae-text mb-4">
                  Found <strong>{exam.rubric.length}</strong> question(s) in the exam rubric.
                  The evaluation will use the rubric configured when this examination was created.
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left border-b border-ae-border">
                        <th className="table-th">Q#</th>
                        <th className="table-th">Label</th>
                        <th className="table-th">Max Marks</th>
                        <th className="table-th">Type</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exam.rubric.map((r) => (
                        <tr key={r.question_number} className="border-b border-ae-border">
                          <td className="table-td">{r.question_number}</td>
                          <td className="table-td">{r.question_label || '—'}</td>
                          <td className="table-td">{r.max_marks}</td>
                          <td className="table-td capitalize">{r.question_type || 'text'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="mb-4">
                <div className="bg-yellow-50 border border-yellow-200 rounded p-4 text-sm text-ae-text mb-4">
                  No rubric was defined for this examination. Enter reference answers and marks below to run evaluation.
                </div>
                {manualRubric.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 md:grid-cols-5 gap-3 mb-3 items-start">
                    <div className="md:col-span-3">
                      <label className="form-label">Q{idx + 1} Reference Answer</label>
                      <textarea
                        className="form-input resize-y font-mono text-sm"
                        rows={3}
                        value={row.ref}
                        placeholder="Enter the reference/expected answer text..."
                        onChange={(e) => {
                          const updated = [...manualRubric];
                          updated[idx].ref = e.target.value;
                          setManualRubric(updated);
                        }}
                      />
                    </div>
                    <div>
                      <label className="form-label">Max Marks</label>
                      <input
                        type="number"
                        min={1}
                        className="form-input"
                        value={row.marks}
                        placeholder="e.g. 10"
                        onChange={(e) => {
                          const updated = [...manualRubric];
                          updated[idx].marks = e.target.value;
                          setManualRubric(updated);
                        }}
                      />
                    </div>
                    <div className="flex items-end">
                      {manualRubric.length > 1 && (
                        <button
                          type="button"
                          className="btn-ghost text-ae-error text-xs"
                          onClick={() => setManualRubric(manualRubric.filter((_, i) => i !== idx))}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn-ghost text-sm mt-1"
                  onClick={() => setManualRubric([...manualRubric, { ref: '', marks: '' }])}
                >
                  + Add Another Question
                </button>
              </div>
            )}

            <button
              onClick={handleRunEvaluation}
              disabled={evaluating}
              className="btn-primary"
            >
              {evaluating ? 'Running AI Evaluation...' : 'Run AI Evaluation'}
            </button>
          </div>
        )}

        {/* Summary Card — only shown when evaluation exists */}
        {hasEvaluation && (
          <div className="card p-6 mb-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              <div>
                <p className="text-xs text-ae-muted uppercase tracking-wide mb-1">Student USN</p>
                <p className="text-ae-text font-semibold font-mono">{data.usn}</p>
              </div>
              <div>
                <p className="text-xs text-ae-muted uppercase tracking-wide mb-1">Maximum Marks</p>
                <p className="text-ae-text font-semibold">{result?.max_marks ?? exam?.max_marks ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs text-ae-muted uppercase tracking-wide mb-1">AI Suggested</p>
                <p className="text-ae-magenta font-semibold text-lg">{result?.ai_total_marks ?? 'N/A'}</p>
              </div>
              <div>
                <p className="text-xs text-ae-muted uppercase tracking-wide mb-1">Final Marks</p>
                <p className="text-ae-text font-semibold text-lg">
                  {result?.final_total_marks ?? <span className="text-ae-muted">Not set</span>}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4 mt-4 pt-4 border-t border-ae-border">
              <div>
                <p className="text-xs text-ae-muted uppercase tracking-wide mb-1">Status</p>
                {result ? getStatusBadge(result.status) : <span className="badge-pending">PENDING</span>}
              </div>
              {result?.max_marks && result?.final_total_marks != null && (
                <div className="ml-4">
                  <p className="text-xs text-ae-muted uppercase tracking-wide mb-1">Percentage</p>
                  <p className="text-ae-text font-semibold">
                    {((result.final_total_marks / result.max_marks) * 100).toFixed(1)}%
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Question-wise Evaluations */}
        {questions.length > 0 && (
          <div className="mb-6">
            <h2 className="section-title mb-4">Question-wise Evaluation</h2>
            <div className="space-y-4">
              {questions.map((q) => (
                <div key={q.id} className="card p-5">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="font-semibold text-ae-text">
                        Question {q.question_label || q.question_number}
                      </h3>
                      <p className="text-xs text-ae-muted">Max: {q.max_marks} marks</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-ae-muted mb-1">AI Suggested</p>
                      <p className="text-ae-magenta font-bold text-lg">{q.ai_suggested_marks} / {q.max_marks}</p>
                    </div>
                  </div>

                  {/* Scores */}
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div className="bg-ae-bg rounded p-3">
                      <p className="text-xs text-ae-muted mb-1">Text Similarity (SBERT)</p>
                      <p className={`font-semibold ${getSimilarityColor(q.text_similarity)}`}>
                        {(q.text_similarity * 100).toFixed(1)}%
                      </p>
                      <div className="mt-1 h-1.5 bg-ae-border rounded-full">
                        <div
                          className="h-1.5 bg-ae-magenta rounded-full"
                          style={{ width: `${q.text_similarity * 100}%` }}
                        />
                      </div>
                    </div>
                    <div className="bg-ae-bg rounded p-3">
                      <p className="text-xs text-ae-muted mb-1">Diagram Similarity (CLIP)</p>
                      <p className={`font-semibold ${getSimilarityColor(q.diagram_similarity || 0)}`}>
                        {q.diagram_similarity !== null && q.diagram_similarity !== undefined
                          ? `${(q.diagram_similarity * 100).toFixed(1)}%`
                          : 'N/A'}
                      </p>
                      {q.diagram_similarity != null && (
                        <div className="mt-1 h-1.5 bg-ae-border rounded-full">
                          <div
                            className="h-1.5 bg-ae-magenta rounded-full"
                            style={{ width: `${(q.diagram_similarity || 0) * 100}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Answers */}
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div>
                      <p className="text-xs font-medium text-ae-muted mb-1">Student Answer</p>
                      <p className="text-sm text-ae-text bg-ae-bg p-3 rounded border border-ae-border max-h-28 overflow-y-auto whitespace-pre-wrap">
                        {q.student_answer_text || <em className="text-ae-muted">No text extracted</em>}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-ae-muted mb-1">Reference Answer</p>
                      <p className="text-sm text-ae-text bg-ae-bg p-3 rounded border border-ae-border max-h-28 overflow-y-auto whitespace-pre-wrap">
                        {q.reference_answer_text || <em className="text-ae-muted">No reference provided</em>}
                      </p>
                    </div>
                  </div>

                  {/* AI Feedback */}
                  {q.ai_feedback && (
                    <div className="bg-ae-magenta-light border border-pink-200 rounded p-3 mb-4">
                      <p className="text-xs font-medium text-ae-magenta mb-1">AI Feedback</p>
                      <p className="text-sm text-ae-text">{q.ai_feedback}</p>
                    </div>
                  )}

                  {/* Teacher Marks Override */}
                  {!isApproved && (
                    <div className="flex items-center gap-3 pt-3 border-t border-ae-border">
                      <label className="text-sm text-ae-text font-medium">Override Marks:</label>
                      <input
                        type="number"
                        min={0}
                        max={q.max_marks}
                        step={0.5}
                        className="form-input w-24"
                        value={teacherMarks[q.question_number] ?? ''}
                        placeholder={String(q.ai_suggested_marks)}
                        onChange={(e) =>
                          setTeacherMarks((prev) => ({
                            ...prev,
                            [q.question_number]: e.target.value,
                          }))
                        }
                      />
                      <span className="text-sm text-ae-muted">/ {q.max_marks}</span>
                    </div>
                  )}

                  {isApproved && q.teacher_marks !== null && (
                    <div className="flex items-center gap-2 pt-3 border-t border-ae-border">
                      <span className="text-sm text-ae-muted">Teacher Marks:</span>
                      <span className="text-sm font-semibold text-ae-success">{q.teacher_marks} / {q.max_marks}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* AI Feedback Summary */}
        {result?.ai_feedback_summary && (
          <div className="card p-5 mb-6">
            <h2 className="section-title mb-3">AI Feedback Summary</h2>
            <p className="text-sm text-ae-text whitespace-pre-wrap">{result.ai_feedback_summary}</p>
          </div>
        )}

        {/* Improvement Suggestions */}
        {result?.improvement_suggestions && (
          <div className="card p-5 mb-6">
            <h2 className="section-title mb-3">Improvement Suggestions</h2>
            <p className="text-sm text-ae-text whitespace-pre-wrap">{result.improvement_suggestions}</p>
          </div>
        )}

        {/* Teacher Review Panel */}
        {hasEvaluation && !isApproved && (
          <div className="card p-6 mb-6">
            <h2 className="section-title mb-4">Teacher Review</h2>

            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <label className="form-label">Final Total Marks (override)</label>
                <input
                  type="number"
                  min={0}
                  max={result?.max_marks ?? undefined}
                  step={0.5}
                  className="form-input"
                  value={finalTotal}
                  placeholder={String(result?.ai_total_marks ?? '')}
                  onChange={(e) => setFinalTotal(e.target.value)}
                />
              </div>
            </div>

            <div className="mb-4">
              <label className="form-label">Teacher Notes</label>
              <textarea
                className="form-input"
                rows={3}
                value={teacherNotes}
                onChange={(e) => setTeacherNotes(e.target.value)}
                placeholder="Optional notes about this evaluation..."
              />
            </div>

            {saveSuccess && <p className="text-ae-success text-sm mb-4">Marks saved successfully.</p>}

            <div className="flex gap-3">
              <button onClick={handleSaveMarks} disabled={saving} className="btn-secondary">
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
              <button onClick={handleApprove} disabled={approving} className="btn-primary">
                {approving ? 'Approving...' : 'Approve Evaluation'}
              </button>
              <button onClick={() => navigate(`/submissions/${submissionId}/ocr`)} className="btn-ghost">
                Back to OCR Review
              </button>
            </div>
          </div>
        )}

        {isApproved && (
          <div className="card p-5 mb-6 border-ae-success bg-green-50">
            <div className="flex items-center gap-2">
              <svg className="h-5 w-5 text-ae-success" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
              <p className="text-ae-success font-medium">This evaluation has been approved.</p>
            </div>
            {result?.teacher_notes && (
              <p className="text-sm text-ae-text mt-2">Notes: {result.teacher_notes}</p>
            )}
            <button
              onClick={handleDownloadReport}
              disabled={downloading}
              className="btn-primary mt-4"
            >
              {downloading ? 'Downloading...' : 'Download PDF Report'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
