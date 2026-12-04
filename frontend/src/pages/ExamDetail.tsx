import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import FileDropZone from '../components/FileDropZone';
import api from '../api/client';

interface ExamDetails {
  id: number;
  name: string;
  subject: string;
  course: string;
  department: string;
  semester: string;
  max_marks: number;
  exam_date: string | null;
  question_paper_filename: string | null;
  answer_key_filename: string | null;
  rubric: Array<{
    question_number: number;
    question_label: string;
    max_marks: number;
    text_weight: number;
    diagram_weight: number;
    question_type: string;
  }> | null;
}

interface Submission {
  id: number;
  usn: string;
  attempt_number: number;
  status: string;
  created_at: string;
}

export default function ExamDetail() {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const role = localStorage.getItem('ae_role') as 'admin' | 'teacher' | null;

  const [exam, setExam] = useState<ExamDetails | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [usn, setUsn] = useState('');
  const [studentName, setStudentName] = useState('');
  const [answerSheet, setAnswerSheet] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const [replacingQP, setReplacingQP] = useState(false);
  const [replacingAK, setReplacingAK] = useState(false);
  const [replaceLoading, setReplaceLoading] = useState(false);

  useEffect(() => {
    fetchData();
  }, [examId]);

  const fetchData = async () => {
    setLoading(true);
    setError('');
    try {
      const [examRes, subsRes] = await Promise.all([
        api.get(`/exams/${examId}`),
        api.get(`/submissions/exam/${examId}`),
      ]);
      setExam(examRes.data);
      setSubmissions(subsRes.data || []);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to load examination details.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usn.trim()) { setUploadError('USN is required.'); return; }
    if (!answerSheet) { setUploadError('Answer sheet file is required.'); return; }

    // Check for duplicate USN
    const existing = submissions.find((s) => s.usn.toLowerCase() === usn.trim().toLowerCase());
    if (existing) {
      const proceed = window.confirm(
        `A submission already exists for USN ${usn.trim()} (Attempt ${existing.attempt_number}). Click OK to create a new attempt, or Cancel to go back.`
      );
      if (!proceed) return;
    }

    setUploading(true);
    setUploadError('');
    try {
      const formData = new FormData();
      formData.append('exam_id', examId!);
      formData.append('usn', usn.trim().toUpperCase());
      formData.append('student_name', studentName.trim());
      formData.append('answer_sheet', answerSheet);

      const res = await api.post('/submissions/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      navigate(`/submissions/${res.data.id}/ocr`);
    } catch (err: any) {
      setUploadError(err.response?.data?.detail || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
      setStudentName('');
    }
  };

  const handleReplaceFile = async (type: 'question-paper' | 'answer-key', file: File) => {
    setReplaceLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await api.post(`/exams/${examId}/${type}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      await fetchData();
      type === 'question-paper' ? setReplacingQP(false) : setReplacingAK(false);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'File replacement failed.');
    } finally {
      setReplaceLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const classes: Record<string, string> = {
      pending: 'badge-pending',
      ocr_done: 'badge-reviewed',
      evaluated: 'badge-reviewed',
      reviewed: 'badge-reviewed',
      approved: 'badge-approved',
    };
    return <span className={classes[status] || 'badge-pending'}>{status.replace('_', ' ').toUpperCase()}</span>;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-ae-bg flex flex-col">
        <Navbar role={role} />
        <div className="flex-1 flex items-center justify-center">
          <div className="animate-spin h-8 w-8 border-2 border-ae-magenta border-t-transparent rounded-full" />
        </div>
      </div>
    );
  }

  if (error || !exam) {
    return (
      <div className="min-h-screen bg-ae-bg flex flex-col">
        <Navbar role={role} />
        <div className="flex-1 flex items-center justify-center">
          <div className="card p-6 max-w-md text-center">
            <p className="text-ae-error mb-4">{error || 'Examination not found.'}</p>
            <button onClick={() => navigate('/dashboard')} className="btn-secondary">Back to Dashboard</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ae-bg flex flex-col">
      <Navbar role={role} />
      <div className="flex-1 max-w-5xl mx-auto w-full px-6 py-8">

        {/* Exam Header */}
        <div className="card p-6 mb-6">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="page-title">{exam.name}</h1>
              <p className="text-ae-muted text-sm mt-1">{exam.subject} {exam.course && `· ${exam.course}`} {exam.semester && `· ${exam.semester} Semester`}</p>
              {exam.exam_date && (
                <p className="text-xs text-ae-muted mt-1">Date: {new Date(exam.exam_date).toLocaleDateString()}</p>
              )}
            </div>
            <div className="text-right">
              <p className="text-xs text-ae-muted">Maximum Marks</p>
              <p className="text-2xl font-bold text-ae-magenta">{exam.max_marks}</p>
            </div>
          </div>

          {/* Linked Files */}
          <div className="grid grid-cols-2 gap-4 mt-5 pt-5 border-t border-ae-border">
            <div>
              <p className="text-xs font-medium text-ae-muted uppercase tracking-wide mb-2">Question Paper</p>
              {exam.question_paper_filename ? (
                <div className="flex items-center gap-2">
                  <svg className="h-4 w-4 text-ae-success" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <span className="text-sm text-ae-text truncate">{exam.question_paper_filename}</span>
                  <button onClick={() => setReplacingQP(!replacingQP)} className="text-xs text-ae-magenta hover:underline ml-auto">Replace</button>
                </div>
              ) : (
                <button onClick={() => setReplacingQP(true)} className="text-sm text-ae-magenta hover:underline">Upload Question Paper</button>
              )}
              {replacingQP && (
                <div className="mt-2">
                  <FileDropZone
                    label="Upload New Question Paper"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onFileSelected={(f) => handleReplaceFile('question-paper', f)}
                    disabled={replaceLoading}
                  />
                </div>
              )}
            </div>

            <div>
              <p className="text-xs font-medium text-ae-muted uppercase tracking-wide mb-2">Answer Key</p>
              {exam.answer_key_filename ? (
                <div className="flex items-center gap-2">
                  <svg className="h-4 w-4 text-ae-success" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                  </svg>
                  <span className="text-sm text-ae-text truncate">{exam.answer_key_filename}</span>
                  <button onClick={() => setReplacingAK(!replacingAK)} className="text-xs text-ae-magenta hover:underline ml-auto">Replace</button>
                </div>
              ) : (
                <button onClick={() => setReplacingAK(true)} className="text-sm text-ae-magenta hover:underline">Upload Answer Key</button>
              )}
              {replacingAK && (
                <div className="mt-2">
                  <FileDropZone
                    label="Upload New Answer Key"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onFileSelected={(f) => handleReplaceFile('answer-key', f)}
                    disabled={replaceLoading}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Submit Student Answer Sheet */}
        <div className="card p-6 mb-6">
          <h2 className="section-title mb-1">Evaluate Student Answer Sheet</h2>
          <p className="text-sm text-ae-muted mb-5">
            The question paper and answer key are automatically loaded from this examination. Enter the student's USN and upload their answer sheet.
          </p>

          <form onSubmit={handleUpload} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="form-label">Student USN <span className="text-ae-error">*</span></label>
                <input
                  type="text"
                  required
                  className="form-input font-mono uppercase"
                  value={usn}
                  onChange={(e) => setUsn(e.target.value.toUpperCase())}
                  placeholder="e.g. 1AB23CS001"
                  maxLength={15}
                />
              </div>
              <div>
                <label className="form-label">Student Name</label>
                <input
                  type="text"
                  className="form-input"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. John Doe"
                  maxLength={100}
                />
              </div>
            </div>

            <div>
              <label className="form-label">Student Answer Sheet <span className="text-ae-error">*</span></label>
              <FileDropZone
                label="Upload Answer Sheet"
                accept=".pdf,.jpg,.jpeg,.png"
                maxSizeMB={25}
                onFileSelected={setAnswerSheet}
                currentFileName={answerSheet?.name}
              />
            </div>

            {uploadError && (
              <p className="text-ae-error text-sm">{uploadError}</p>
            )}

            <button type="submit" disabled={uploading} className="btn-primary">
              {uploading ? 'Uploading...' : 'Upload and Start OCR Review'}
            </button>
          </form>
        </div>

        {/* Previous Submissions */}
        <div>
          <h2 className="section-title mb-4">Submissions for this Examination ({submissions.length})</h2>
          {submissions.length === 0 ? (
            <div className="card p-8 text-center text-ae-muted text-sm">
              No student submissions yet. Use the form above to evaluate the first student.
            </div>
          ) : (
            <div className="card overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="table-th">USN</th>
                    <th className="table-th text-center">Attempt</th>
                    <th className="table-th">Status</th>
                    <th className="table-th">Date</th>
                    <th className="table-th">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {submissions.map((sub) => (
                    <tr key={sub.id} className="hover:bg-ae-bg transition-colors">
                      <td className="table-td font-mono font-medium">{sub.usn}</td>
                      <td className="table-td text-center text-sm text-ae-muted">{sub.attempt_number}</td>
                      <td className="table-td">{getStatusBadge(sub.status)}</td>
                      <td className="table-td text-sm">{new Date(sub.created_at).toLocaleDateString()}</td>
                      <td className="table-td">
                        <div className="flex gap-2">
                          {sub.status === 'pending' || sub.status === 'ocr_done' ? (
                            <button onClick={() => navigate(`/submissions/${sub.id}/ocr`)} className="btn-primary text-xs px-3 py-1">
                              {sub.status === 'pending' ? 'Start OCR' : 'Review OCR'}
                            </button>
                          ) : (
                            <button onClick={() => navigate(`/submissions/${sub.id}/evaluation`)} className="btn-primary text-xs px-3 py-1">
                              View Result
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
