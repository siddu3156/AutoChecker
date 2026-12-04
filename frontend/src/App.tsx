import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';

// Public pages
import PublicHome from './pages/PublicHome';
import About from './pages/About';
import Privacy from './pages/Privacy';
import Terms from './pages/Terms';
import Contact from './pages/Contact';
import NotFound from './pages/NotFound';
import ResetPassword from './pages/ResetPassword';
import StudentSharedResult from './pages/StudentSharedResult';

// Workspace pages
import ExaminationEvaluation from './pages/ExaminationEvaluation';
import EvaluationHistory from './pages/EvaluationHistory';
import FoldersPage from './pages/FoldersPage';

function App() {
  return (
    <Routes>
      {/* Public Pages */}
      <Route path="/" element={<PublicHome />} />
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route path="/teacher/login" element={<Navigate to="/" replace />} />
      <Route path="/free-trial" element={<Navigate to="/" replace />} />
      <Route path="/about" element={<About />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/shared/results/:token" element={<StudentSharedResult />} />

      {/* Main Examination Evaluation Workspace (Default dashboard for Teacher & Admin) */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute requiredRole="any">
            <ExaminationEvaluation />
          </ProtectedRoute>
        }
      />
      <Route
        path="/evaluation"
        element={
          <ProtectedRoute requiredRole="any">
            <ExaminationEvaluation />
          </ProtectedRoute>
        }
      />

      {/* Account-Isolated Evaluation History */}
      <Route
        path="/history"
        element={
          <ProtectedRoute requiredRole="any">
            <EvaluationHistory />
          </ProtectedRoute>
        }
      />

      {/* Account-Isolated Folders System */}
      <Route
        path="/folders"
        element={
          <ProtectedRoute requiredRole="any">
            <FoldersPage />
          </ProtectedRoute>
        }
      />

      {/* Legacy redirects */}
      <Route path="/admin/dashboard" element={<Navigate to="/dashboard" replace />} />
      <Route path="/profile" element={<Navigate to="/dashboard" replace />} />
      <Route path="/exams/*" element={<Navigate to="/dashboard" replace />} />

      {/* 404 */}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export default App;
