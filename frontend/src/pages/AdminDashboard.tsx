import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import api from '../api/client';

interface TeacherRow {
  id: number;
  email: string;
  is_active: boolean;
  created_at: string;
  exam_count: number;
  submission_count: number;
}

interface Stats {
  total_teachers: number;
  total_exams: number;
  total_submissions: number;
  pending_reviews: number;
  approved_results: number;
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [teachersRes, statsRes] = await Promise.all([
        api.get('/admin/teachers'),
        api.get('/admin/stats'),
      ]);
      setTeachers(teachersRes.data || []);
      setStats(statsRes.data);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to load admin data.');
    } finally {
      setLoading(false);
    }
  };

  const toggleTeacher = async (id: number, currentlyActive: boolean) => {
    setActionLoading(id);
    try {
      const action = currentlyActive ? 'deactivate' : 'activate';
      await api.post(`/admin/teachers/${id}/${action}`);
      await fetchData();
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Action failed.');
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="min-h-screen bg-ae-bg flex flex-col">
      <Navbar role="admin" />
      <div className="flex-1 max-w-6xl mx-auto w-full px-6 py-8">
        <div className="mb-6">
          <h1 className="page-title">Administrator Dashboard</h1>
          <p className="text-ae-muted text-sm mt-1">System overview and account management</p>
        </div>

        {/* Stats */}
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
            {[
              { label: 'Teachers', value: stats.total_teachers },
              { label: 'Examinations', value: stats.total_exams },
              { label: 'Submissions', value: stats.total_submissions },
              { label: 'Pending Reviews', value: stats.pending_reviews },
              { label: 'Approved', value: stats.approved_results },
            ].map((s) => (
              <div key={s.label} className="card p-4">
                <p className="text-xs text-ae-muted uppercase tracking-wide mb-1">{s.label}</p>
                <p className="text-2xl font-semibold text-ae-text">{s.value}</p>
              </div>
            ))}
          </div>
        )}

        {/* Quick links */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
          {[
            { label: 'View Evaluation History', href: '/history' },
            { label: 'View Audit Logs', href: '/admin/audit-logs' },
          ].map((l) => (
            <button
              key={l.label}
              onClick={() => navigate(l.href)}
              className="card p-4 text-left hover:bg-ae-bg transition-colors"
            >
              <p className="text-sm font-medium text-ae-magenta">{l.label}</p>
            </button>
          ))}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded p-4 mb-6 text-ae-error text-sm">{error}</div>
        )}

        {/* Teachers Table */}
        <div>
          <h2 className="section-title mb-4">Teacher Accounts</h2>
          <div className="card overflow-hidden">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th">Email</th>
                  <th className="table-th text-center">Status</th>
                  <th className="table-th text-right">Exams</th>
                  <th className="table-th text-right">Submissions</th>
                  <th className="table-th">Registered</th>
                  <th className="table-th">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className="table-td text-center py-10 text-ae-muted">Loading...</td>
                  </tr>
                ) : teachers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="table-td text-center py-10 text-ae-muted">No teacher accounts found.</td>
                  </tr>
                ) : (
                  teachers.map((t) => (
                    <tr key={t.id} className="hover:bg-ae-bg transition-colors">
                      <td className="table-td font-medium">{t.email}</td>
                      <td className="table-td text-center">
                        <span className={t.is_active ? 'badge-approved' : 'badge-pending'}>
                          {t.is_active ? 'ACTIVE' : 'INACTIVE'}
                        </span>
                      </td>
                      <td className="table-td text-right">{t.exam_count}</td>
                      <td className="table-td text-right">{t.submission_count}</td>
                      <td className="table-td text-sm">{new Date(t.created_at).toLocaleDateString()}</td>
                      <td className="table-td">
                        <button
                          onClick={() => toggleTeacher(t.id, t.is_active)}
                          disabled={actionLoading === t.id}
                          className={`text-xs px-3 py-1 rounded border font-medium transition-colors ${
                            t.is_active
                              ? 'border-ae-error text-ae-error hover:bg-red-50'
                              : 'border-ae-success text-ae-success hover:bg-green-50'
                          } disabled:opacity-50`}
                        >
                          {actionLoading === t.id ? '...' : t.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
