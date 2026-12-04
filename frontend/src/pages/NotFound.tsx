import { Link } from 'react-router-dom';
import PublicShell from '../components/PublicShell';

export default function NotFound() {
  return (
    <PublicShell>
      <div className="max-w-md mx-auto py-16 text-center space-y-5">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#F3F3F3] border border-[#232323]/10">
          <span className="mark" data-mark="stack" aria-hidden="true" />
        </div>
        <h1 className="text-5xl font-medium text-[#232323] tracking-tight">404</h1>
        <p className="text-lg font-medium text-[#232323]">Page Not Found</p>
        <p className="text-sm text-[#686868]">
          The page you are looking for does not exist or has been moved.
        </p>
        <div className="flex gap-3 justify-center pt-2">
          <Link to="/" className="ae-btn-primary no-underline">Go to Home</Link>
          <Link to="/dashboard" className="ae-btn-secondary no-underline">Workspace</Link>
        </div>
      </div>
    </PublicShell>
  );
}
