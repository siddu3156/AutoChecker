import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import axios from 'axios';

interface SharedQuestion {
  question_number: number;
  question_label?: string;
  max_marks: number;
  awarded_marks: number;
  text_similarity?: number | null;
  diagram_similarity?: number | null;
  ai_feedback?: string;
  has_student_diagram?: boolean;
  student_diagram_url?: string | null;
  has_reference_diagram?: boolean;
  reference_diagram_url?: string | null;
}

interface StudentResultData {
  usn: string;
  student_name?: string;
  subject: string;
  semester?: string;
  evaluation_date?: string;
  evaluation_status: string;
  marks_type: string;
  ai_suggested_marks?: number;
  final_approved_marks?: number;
  display_marks?: number;
  total_max_marks?: number;
  percentage?: number;
  teacher_remarks?: string;
  ai_feedback_summary?: string;
  ai_feedback_bullets?: string[];
  improvement_suggestions?: string;
  questions?: SharedQuestion[];
  has_answer_sheet: boolean;
  answer_sheet_url?: string;
  shared_at?: string;
  expires_at?: string;
}

const API_BASE = 'http://127.0.0.1:8000';

export function formatIndianDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export default function StudentSharedResult() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<StudentResultData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) {
      setError('Invalid sharing link.');
      setLoading(false);
      return;
    }

    axios
      .get(`${API_BASE}/shared/results/${token}`)
      .then((res) => {
        setData(res.data);
      })
      .catch((err) => {
        setError(
          err.response?.data?.detail ||
            'This evaluation result link has expired, been revoked, or is invalid.'
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, [token]);

  const isApproved = data?.evaluation_status?.toLowerCase() === 'approved';
  const shownMarks =
    data?.display_marks !== undefined && data?.display_marks !== null
      ? data.display_marks
      : isApproved
      ? data?.final_approved_marks
      : data?.ai_suggested_marks;

  const diagramQuestions = (data?.questions || []).filter(
    (q) => q.has_student_diagram || q.has_reference_diagram
  );

  return (
    <div className="min-h-screen bg-[#F3F3F3] text-[#232323] flex flex-col font-sans">
      <header className="bg-white border-b border-[#232323]/10 sticky top-0 z-30 h-[72px] flex items-center">
        <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="mark" data-mark="stack" aria-hidden="true" />
            <div className="flex items-center gap-2">
              <span className="text-lg font-medium text-[#232323] tracking-tight">AutoEval</span>
              <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4]">
                Shared Evaluation Report
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {data?.has_answer_sheet && data?.answer_sheet_url && (
              <a
                href={`${API_BASE}${data.answer_sheet_url}`}
                download
                className="ae-btn-primary h-10 px-4 text-xs no-underline"
              >
                Download Answer Sheet
              </a>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="ae-btn-secondary h-10 px-4 text-xs"
            >
              Print / Save PDF
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {loading ? (
          <div className="py-24 text-center">
            <div className="w-8 h-8 border-2 border-[#232323] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-xs font-medium text-[#686868]">Loading shared evaluation result...</p>
          </div>
        ) : error ? (
          <div className="max-w-md mx-auto my-16 ae-card p-8 border-red-200 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center text-xl mx-auto font-semibold border border-red-200">
              !
            </div>
            <h2 className="text-lg font-medium text-[#232323]">Link Unavailable</h2>
            <p className="text-xs text-[#686868] leading-relaxed">{error}</p>
            <div className="pt-2">
              <Link to="/" className="ae-btn-primary text-xs no-underline">
                Go to AutoEval Home
              </Link>
            </div>
          </div>
        ) : data ? (
          <div className="space-y-6">
            <div className="ae-card p-6 sm:p-8">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    {isApproved ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4]">
                        APPROVED FINAL RESULT
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]">
                        AI-SUGGESTED EVALUATION (PENDING APPROVAL)
                      </span>
                    )}
                    {data.evaluation_date && (
                      <span className="text-xs text-[#686868]">
                        Evaluated on {formatIndianDate(data.evaluation_date)}
                      </span>
                    )}
                    {data.expires_at && (
                      <span className="text-xs text-[#686868]">
                        · Valid until {formatIndianDate(data.expires_at)}
                      </span>
                    )}
                  </div>

                  <h1 className="text-2xl sm:text-3xl font-medium text-[#232323] tracking-tight">
                    {data.subject}
                  </h1>
                  <p className="text-sm text-[#686868] mt-1">
                    {data.semester ? `${data.semester} · ` : ''}Student USN:{' '}
                    <span className="font-mono font-medium text-[#232323]">{data.usn}</span>
                    {data.student_name && ` · ${data.student_name}`}
                  </p>
                </div>

                {shownMarks !== undefined && shownMarks !== null && (
                  <div className="bg-[#F3F3F3] p-5 rounded-2xl border border-[#232323]/10 flex flex-col items-center justify-center min-w-[210px] text-center">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[#686868]">
                      {data.marks_type || (isApproved ? 'Approved Final Marks' : 'AI-Suggested Marks')}
                    </span>
                    <div className="text-3xl sm:text-4xl font-medium text-[#232323] my-1 tabular-nums">
                      {shownMarks}
                      <span className="text-base font-normal text-[#686868]">
                        {data.total_max_marks ? ` / ${data.total_max_marks}` : ''}
                      </span>
                    </div>
                    {data.percentage !== undefined && data.percentage !== null && (
                      <div className="mt-1 px-3 py-0.5 bg-[#A1FFCB] text-[#145A38] border border-[#6BE3A4] rounded-full text-xs font-medium tabular-nums">
                        {data.percentage}%
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="ae-card p-6 space-y-4">
                <h2 className="text-xs font-medium uppercase tracking-wider text-[#686868]">Marks Summary</h2>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 bg-[#F3F3F3] rounded-xl border border-[#232323]/10">
                    <span className="text-[11px] font-medium text-[#686868] uppercase">Total Maximum</span>
                    <p className="text-xl font-medium text-[#232323] mt-1 tabular-nums">
                      {data.total_max_marks ?? '—'}
                    </p>
                  </div>
                  <div className="p-4 bg-[#E9FFF3] rounded-xl border border-[#6BE3A4]">
                    <span className="text-[11px] font-medium text-[#145A38] uppercase">
                      {isApproved ? 'Approved Marks' : 'AI-Suggested Marks'}
                    </span>
                    <p className="text-xl font-medium text-[#145A38] mt-1 tabular-nums">
                      {shownMarks ?? '—'}
                    </p>
                  </div>
                </div>

                {data.ai_suggested_marks !== undefined && data.ai_suggested_marks !== null && (
                  <p className="text-xs text-[#686868]">
                    AI evaluation score: <strong className="text-[#232323] font-medium">{data.ai_suggested_marks} marks</strong>
                    {isApproved
                      ? ' — verified and approved by the instructor.'
                      : ' — currently displaying AI-suggested marks.'}
                  </p>
                )}
              </div>

              <div className="ae-card p-6 space-y-3 flex flex-col justify-between">
                <div>
                  <h2 className="text-xs font-medium uppercase tracking-wider text-[#686868]">Instructor Remarks</h2>
                  <div className="mt-3 p-4 bg-[#F3F3F3] rounded-xl border border-[#232323]/10 min-h-[90px]">
                    {data.teacher_remarks ? (
                      <p className="text-sm text-[#232323] leading-relaxed italic">
                        "{data.teacher_remarks}"
                      </p>
                    ) : (
                      <p className="text-sm text-[#686868] italic">
                        No additional written remarks recorded for this evaluation.
                      </p>
                    )}
                  </div>
                </div>

                <span className="text-xs text-[#686868]">
                  Shared exclusively for student USN {data.usn}.
                </span>
              </div>
            </div>

            {data.questions && data.questions.length > 0 && (
              <div className="ae-card p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#232323]/10 pb-3">
                  <h2 className="text-xs font-medium uppercase tracking-wider text-[#232323]">
                    Question-Wise Marks &amp; Feedback
                  </h2>
                  <span className="text-xs text-[#686868] font-medium">
                    {data.questions.length} Question{data.questions.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#232323]/10">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F3F3F3] border-b border-[#232323]/10 text-[#686868] font-medium uppercase text-[11px]">
                      <tr>
                        <th className="py-3 px-4 w-24">Question</th>
                        <th className="py-3 px-3 text-center w-20">Max</th>
                        <th className="py-3 px-3 text-center w-24">Awarded</th>
                        <th className="py-3 px-3 text-center w-32">AI Match</th>
                        <th className="py-3 px-4">Evaluation Feedback</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#232323]/10">
                      {data.questions.map((q) => (
                        <tr key={q.question_number} className="hover:bg-[#F3F3F3]/60 transition-colors">
                          <td className="py-3 px-4 font-medium text-[#232323]">
                            {q.question_label || `Q${q.question_number}`}
                          </td>
                          <td className="py-3 px-3 text-center text-[#686868] tabular-nums">
                            {q.max_marks}
                          </td>
                          <td className="py-3 px-3 text-center font-semibold text-[#145A38] tabular-nums">
                            {q.awarded_marks}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="flex flex-col items-center gap-1">
                              {q.text_similarity !== undefined && q.text_similarity !== null && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F3F3F3] text-[#232323] border border-[#232323]/10">
                                  Text {(q.text_similarity * 100).toFixed(0)}%
                                </span>
                              )}
                              {q.diagram_similarity !== undefined && q.diagram_similarity !== null && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4]">
                                  Diagram {(q.diagram_similarity * 100).toFixed(0)}%
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[#232323] leading-relaxed">
                            {q.ai_feedback || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {diagramQuestions.length > 0 && (
              <div className="ae-card p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#232323]/10 pb-3">
                  <h2 className="text-xs font-medium uppercase tracking-wider text-[#232323]">
                    Extracted Diagrams &amp; Visual Evaluation
                  </h2>
                  <span className="text-xs text-[#686868] font-medium">
                    {diagramQuestions.length} Item{diagramQuestions.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {diagramQuestions.map((q) => (
                    <div
                      key={`diag-${q.question_number}`}
                      className="p-4 rounded-xl bg-[#F3F3F3] border border-[#232323]/10 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#232323]">
                          {q.question_label || `Q${q.question_number}`}
                        </span>
                        {q.diagram_similarity !== undefined && q.diagram_similarity !== null && (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4]">
                            Visual Match: {(q.diagram_similarity * 100).toFixed(1)}%
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {q.has_student_diagram && q.student_diagram_url && (
                          <div className="space-y-1">
                            <span className="text-[11px] font-medium uppercase text-[#686868]">Student Diagram</span>
                            <img
                              src={`${API_BASE}${q.student_diagram_url}`}
                              alt={`Student diagram for ${q.question_label || `Q${q.question_number}`}`}
                              className="w-full h-36 object-contain bg-white rounded-lg border border-[#232323]/10 p-1"
                            />
                          </div>
                        )}
                        {q.has_reference_diagram && q.reference_diagram_url && (
                          <div className="space-y-1">
                            <span className="text-[11px] font-medium uppercase text-[#686868]">Reference Diagram</span>
                            <img
                              src={`${API_BASE}${q.reference_diagram_url}`}
                              alt={`Reference diagram for ${q.question_label || `Q${q.question_number}`}`}
                              className="w-full h-36 object-contain bg-white rounded-lg border border-[#232323]/10 p-1"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {((data.ai_feedback_bullets && data.ai_feedback_bullets.length > 0) || data.ai_feedback_summary) && (
              <div className="ae-card p-6 space-y-3">
                <h2 className="text-xs font-medium uppercase tracking-wider text-[#232323]">
                  Evaluation Feedback &amp; Insights
                </h2>

                {data.ai_feedback_summary && (
                  <p className="text-sm text-[#232323] leading-relaxed">
                    {data.ai_feedback_summary}
                  </p>
                )}

                {data.ai_feedback_bullets && data.ai_feedback_bullets.length > 0 && (
                  <ul className="space-y-2 pl-4 list-disc text-sm text-[#686868]">
                    {data.ai_feedback_bullets.map((b, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {b}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {data.has_answer_sheet && data.answer_sheet_url && (
              <div className="ae-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-[#F3F3F3] border border-[#232323]/10 text-[#232323] flex items-center justify-center text-xs font-mono font-medium">
                    PDF
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-[#232323]">
                      Original Student Answer Sheet
                    </h3>
                    <p className="text-xs text-[#686868]">
                      Download the original evaluated student answer sheet for {data.usn}.
                    </p>
                  </div>
                </div>

                <a
                  href={`${API_BASE}${data.answer_sheet_url}`}
                  download
                  className="ae-btn-primary text-xs no-underline"
                >
                  Download Answer Sheet
                </a>
              </div>
            )}

            <div className="text-center pt-4 pb-8 text-xs text-[#686868]">
              <p>Generated by AutoEval Examination Evaluation Platform · Secure Read-Only Access</p>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
