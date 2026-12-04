import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import api from '../api/client';

interface ExamSummary {
  id: number;
  name: string;
  subject: string;
  course: string;
  max_marks: number;
  exam_date: string | null;
  question_paper_filename: string | null;
  answer_key_filename: string | null;
  created_at: string;
}

interface PendingReview {
  submission_id: number;
  usn: string;
  exam_name: string;
  created_at: string;
  ai_score: number | null;
}

interface Stats {
  total_exams: number;
  total_submissions: number;
  pending_reviews: number;
  approved_results: number;
}

export default function TeacherDashboard() {
  const navigate = useNavigate();
  const userJson = localStorage.getItem('ae_user');
  const user = userJson ? JSON.parse(userJson) : {};

  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [pending, setPending] = useState<PendingReview[]>([]);
  const [stats, setStats] = useState<Stats>({ total_exams: 0, total_submissions: 0, pending_reviews: 0, approved_results: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [examsRes, pendingRes] = await Promise.all([
          api.get('/exams/list'),
          api.get('/history', { params: { status: 'pending', page_size: 10 } }),
        ]);
        const examData: ExamSummary[] = examsRes.data || [];
        setExams(examData);

        const histItems = pendingRes.data?.items || pendingRes.data?.records || [];
        setPending(histItems.map((h: any) => ({
          submission_id: h.submission_id ?? h.id,
          usn: h.usn,
          exam_name: h.exam_name,
          created_at: h.date ?? h.created_at,
          ai_score: h.ai_score,
        })));

        setStats({
          total_exams: examData.length,
          total_submissions: pendingRes.data?.total || 0,
          pending_reviews: histItems.length,
          approved_results: 0,
        });
      } catch {
        // fail silently, show empty state
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  return (
    <div className="min-h-screen bg-ae-bg flex flex-col">
      <Navbar role="teacher" />
      <div className="flex flex-1">
        {/* Sidebar */}
        <aside className="hidden md:flex w-52 bg-white border-r border-ae-border flex-col py-6 px-4 gap-1">
          <p className="text-xs font-semibold text-ae-muted uppercase tracking-wider px-2 mb-2">Navigation</p>
          {[
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Create Examination', href: '/exams/create' },
            { label: 'Evaluation History', href: '/history' },
            { label: 'Profile', href: '/profile' },
          ].map((item) => (
            <Link
              key={item.href}
              to={item.href}
              className="text-sm text-ae-text px-3 py-2 rounded hover:bg-ae-bg transition-colors no-underline"
            >
              {item.label}
            </Link>
          ))}
        </aside>

        {/* Main content */}
        <main className="flex-1 px-6 py-8 max-w-5xl">
          <div className="mb-6">
            <h1 className="page-title">Dashboard</h1>
            <p className="text-ae-muted text-sm mt-1">Welcome back, {user.email}</p>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            {[
              { label: 'Examinations', value: stats.total_exams },
              { label: 'Total Submissions', value: stats.total_submissions },
              { label: 'Pending Reviews', value: stats.pending_reviews },
              { label: 'Approved', value: stats.approved_results },
            ].map((s) => (
              <div key={s.label} className="card p-4">
                <p className="text-xs text-ae-muted uppercase tracking-wide mb-1">{s.label}</p>
                <p className="text-2xl font-semibold text-ae-text">
                  {loading ? <span className="text-ae-muted text-base">Loading...</span> : s.value}
                </p>
              </div>
            ))}
          </div>

          {/* Recent Examinations */}
          <div className="mb-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="section-title">Examinations</h2>
              <Link to="/exams/create" className="btn-primary text-sm">Create Examination</Link>
            </div>

            {loading ? (
              <div className="card p-8 text-center text-ae-muted text-sm">Loading...</div>
            ) : exams.length === 0 ? (
              <div className="card p-10 text-center">
                <p className="text-ae-muted text-sm mb-4">No examinations yet. Create your first examination to get started.</p>
                <Link to="/exams/create" className="btn-primary text-sm">Create Examination</Link>
              </div>
            ) : (
              <div className="card overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className="table-th">Examination</th>
                      <th className="table-th">Subject</th>
                      <th className="table-th text-right">Max Marks</th>
                      <th className="table-th">Date</th>
                      <th className="table-th">Files</th>
                      <th className="table-th">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exams.map((exam) => (
                      <tr key={exam.id} className="hover:bg-ae-bg transition-colors">
                        <td className="table-td font-medium">{exam.name}</td>
                        <td className="table-td text-ae-muted">{exam.subject}</td>
                        <td className="table-td text-right">{exam.max_marks}</td>
                        <td className="table-td text-sm">
                          {exam.exam_date ? new Date(exam.exam_date).toLocaleDateString() : '-'}
                        </td>
                        <td className="table-td text-xs">
                          <span className={`mr-2 ${exam.question_paper_filename ? 'text-ae-success' : 'text-ae-muted'}`}>
                            QP {exam.question_paper_filename ? '✓' : '—'}
                          </span>
                          <span className={exam.answer_key_filename ? 'text-ae-success' : 'text-ae-muted'}>
                            AK {exam.answer_key_filename ? '✓' : '—'}
                          </span>
                        </td>
                        <td className="table-td">
                          <div className="flex gap-2">
                            <button
                              onClick={() => navigate(`/exams/${exam.id}`)}
                              className="btn-primary text-xs px-3 py-1"
                            >
                              Evaluate
                            </button>
                            <button
                              onClick={() => navigate(`/exams/${exam.id}`)}
                              className="btn-ghost text-xs"
                            >
                              View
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

          {/* Pending Reviews */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="section-title">Pending Reviews</h2>
              <Link to="/history" className="text-sm text-ae-magenta hover:underline no-underline">View All</Link>
            </div>
            {pending.length === 0 ? (
              <div className="card p-6 text-center text-ae-muted text-sm">No pending reviews.</div>
            ) : (
              <div className="card overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className="table-th">USN</th>
                      <th className="table-th">Examination</th>
                      <th className="table-th">Date</th>
                      <th className="table-th text-right">AI Score</th>
                      <th className="table-th">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pending.map((r) => (
                      <tr key={r.submission_id} className="hover:bg-ae-bg transition-colors">
                        <td className="table-td font-mono text-sm">{r.usn}</td>
                        <td className="table-td">{r.exam_name}</td>
                        <td className="table-td text-sm">{new Date(r.created_at).toLocaleDateString()}</td>
                        <td className="table-td text-right">
                          {r.ai_score !== null ? r.ai_score : <span className="text-ae-muted">-</span>}
                        </td>
                        <td className="table-td">
                          <button
                            onClick={() => navigate(`/submissions/${r.submission_id}/evaluation`)}
                            className="btn-primary text-xs px-3 py-1"
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
