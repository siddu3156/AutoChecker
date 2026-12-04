import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import FileDropZone from '../components/FileDropZone';
import api from '../api/client';

interface QuestionRow {
  question_number: number;
  question_label: string;
  max_marks: string;
  text_weight: string;
  question_type: 'both' | 'text' | 'diagram';
  reference_answer_text: string;
}

export default function ExamCreate() {
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [course, setCourse] = useState('');
  const [department, setDepartment] = useState('');
  const [semester, setSemester] = useState('');
  const [maxMarks, setMaxMarks] = useState('');
  const [examDate, setExamDate] = useState('');
  const [questionPaper, setQuestionPaper] = useState<File | null>(null);
  const [answerKey, setAnswerKey] = useState<File | null>(null);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const addQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        question_number: prev.length + 1,
        question_label: `${prev.length + 1}`,
        max_marks: '',
        text_weight: '0.5',
        question_type: 'both',
        reference_answer_text: '',
      },
    ]);
  };

  const updateQuestion = (index: number, field: keyof QuestionRow, value: string) => {
    setQuestions((prev) => prev.map((q, i) => i === index ? { ...q, [field]: value } : q));
  };

  const removeQuestion = (index: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== index).map((q, i) => ({ ...q, question_number: i + 1 })));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !subject || !maxMarks) { setError('Examination name, subject, and maximum marks are required.'); return; }

    setLoading(true);
    setError('');

    try {
      const rubric = questions.map((q) => ({
        question_number: q.question_number,
        question_label: q.question_label,
        max_marks: parseFloat(q.max_marks) || 0,
        text_weight: parseFloat(q.text_weight) || 0.5,
        diagram_weight: 1 - (parseFloat(q.text_weight) || 0.5),
        question_type: q.question_type,
        reference_answer_text: q.reference_answer_text || '',
      }));

      const examData = {
        name,
        subject,
        course,
        department,
        semester,
        max_marks: parseFloat(maxMarks),
        exam_date: examDate || null,
        rubric: rubric.length > 0 ? rubric : null,
      };

      const formData = new FormData();
      formData.append('exam_data', JSON.stringify(examData));
      if (questionPaper) formData.append('question_paper', questionPaper);
      if (answerKey) formData.append('answer_key', answerKey);

      const res = await api.post('/exams/create', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      navigate(`/exams/${res.data.id}`);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to create examination.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-ae-bg flex flex-col">
      <Navbar role="teacher" />
      <div className="flex-1 max-w-3xl mx-auto w-full px-6 py-8">
        <div className="mb-6">
          <h1 className="page-title">Create Examination</h1>
          <p className="text-ae-muted text-sm mt-1">Set up a new examination with question paper and answer key.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Exam Details */}
          <div className="card p-6">
            <h2 className="section-title mb-4">Examination Details</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="form-label">Examination Name <span className="text-ae-error">*</span></label>
                <input type="text" required className="form-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Data Structures Semester Exam" />
              </div>
              <div>
                <label className="form-label">Subject <span className="text-ae-error">*</span></label>
                <input type="text" required className="form-input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Data Structures" />
              </div>
              <div>
                <label className="form-label">Course / Program</label>
                <input type="text" className="form-input" value={course} onChange={(e) => setCourse(e.target.value)} placeholder="e.g. B.Tech CSE" />
              </div>
              <div>
                <label className="form-label">Department</label>
                <input type="text" className="form-input" value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="e.g. Computer Science" />
              </div>
              <div>
                <label className="form-label">Semester</label>
                <select className="form-select" value={semester} onChange={(e) => setSemester(e.target.value)}>
                  <option value="">Select Semester</option>
                  {['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', 'Other'].map((s) => (
                    <option key={s} value={s}>{s} Semester</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">Maximum Marks <span className="text-ae-error">*</span></label>
                <input type="number" required min={1} className="form-input" value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} placeholder="e.g. 100" />
              </div>
              <div>
                <label className="form-label">Examination Date</label>
                <input type="date" className="form-input" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
              </div>
            </div>
          </div>

          {/* File Uploads */}
          <div className="card p-6">
            <h2 className="section-title mb-4">Documents</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="form-label">Question Paper</label>
                <FileDropZone
                  label="Upload Question Paper"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onFileSelected={setQuestionPaper}
                  currentFileName={questionPaper?.name}
                />
              </div>
              <div>
                <label className="form-label">Reference Answer Key</label>
                <FileDropZone
                  label="Upload Answer Key"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onFileSelected={setAnswerKey}
                  currentFileName={answerKey?.name}
                />
              </div>
            </div>
          </div>

          {/* Rubric / Question Configuration */}
          <div className="card p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="section-title">Marking Rubric</h2>
                <p className="text-xs text-ae-muted mt-0.5">Configure per-question marks and weights for AI evaluation.</p>
              </div>
              <button type="button" onClick={addQuestion} className="btn-secondary text-sm">
                Add Question
              </button>
            </div>

            {questions.length === 0 ? (
              <p className="text-sm text-ae-muted text-center py-6">No questions added yet. Click Add Question to begin.</p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-12 gap-2 text-xs font-medium text-ae-muted uppercase tracking-wide px-1">
                  <div className="col-span-1">#</div>
                  <div className="col-span-1">Label</div>
                  <div className="col-span-2">Max Marks</div>
                  <div className="col-span-1">Txt Wt</div>
                  <div className="col-span-2">Type</div>
                  <div className="col-span-4">Reference Answer</div>
                  <div className="col-span-1"></div>
                </div>
                {questions.map((q, i) => (
                  <div key={i} className="grid grid-cols-12 gap-2 items-start">
                    <div className="col-span-1 text-sm text-ae-muted font-mono pt-2">{q.question_number}</div>
                    <div className="col-span-1">
                      <input
                        type="text"
                        className="form-input text-sm py-1.5"
                        value={q.question_label}
                        onChange={(e) => updateQuestion(i, 'question_label', e.target.value)}
                        placeholder="e.g. 1a"
                      />
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        className="form-input text-sm py-1.5"
                        value={q.max_marks}
                        onChange={(e) => updateQuestion(i, 'max_marks', e.target.value)}
                        placeholder="Marks"
                      />
                    </div>
                    <div className="col-span-1">
                      <input
                        type="number"
                        min={0}
                        max={1}
                        step={0.1}
                        className="form-input text-sm py-1.5"
                        value={q.text_weight}
                        onChange={(e) => updateQuestion(i, 'text_weight', e.target.value)}
                      />
                    </div>
                    <div className="col-span-2">
                      <select
                        className="form-select text-sm py-1.5"
                        value={q.question_type}
                        onChange={(e) => updateQuestion(i, 'question_type', e.target.value)}
                      >
                        <option value="both">Both</option>
                        <option value="text">Text only</option>
                        <option value="diagram">Diagram only</option>
                      </select>
                    </div>
                    <div className="col-span-4">
                      <textarea
                        className="form-input text-sm resize-y"
                        rows={2}
                        value={q.reference_answer_text}
                        onChange={(e) => updateQuestion(i, 'reference_answer_text', e.target.value)}
                        placeholder="Enter reference/expected answer text..."
                      />
                    </div>
                    <div className="col-span-1 flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => removeQuestion(i)}
                        className="text-ae-muted hover:text-ae-error p-1 rounded"
                        aria-label="Remove question"
                      >
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded p-4 text-ae-error text-sm">{error}</div>
          )}

          <div className="flex gap-3">
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? 'Creating...' : 'Create Examination'}
            </button>
            <button type="button" onClick={() => navigate('/dashboard')} className="btn-secondary">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
