import { useNavigate } from 'react-router-dom';
import PublicShell from '../components/PublicShell';

export default function About() {
  const navigate = useNavigate();

  return (
    <PublicShell>
      <div className="max-w-5xl mx-auto space-y-10">
        <div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="ae-btn-secondary h-10 px-4 text-sm"
          >
            ← Back
          </button>
        </div>

        <div className="max-w-3xl space-y-4">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4]">
            Platform Overview
          </span>
          <h1 className="text-3xl sm:text-5xl font-medium text-[#232323] tracking-tight leading-tight">
            About AutoEval
          </h1>
          <p className="text-base sm:text-lg text-[#686868] leading-relaxed">
            AutoEval is an examination evaluation platform built to simplify assessing handwritten student answer sheets. Educators organize question papers, score responses with AI assistance, review suggested marks, and approve final grades in one workspace.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="ae-card p-7 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-[#145A38]" />
              <h2 className="text-xl font-medium text-[#232323] tracking-tight">Our Mission</h2>
            </div>
            <p className="text-sm sm:text-base text-[#686868] leading-relaxed">
              Help academic institutions cut repetitive grading workload through consistent OCR extraction, semantic comparison, and educator-controlled final mark approval.
            </p>
          </div>

          <div className="ae-card p-7 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-[#145A38]" />
              <h2 className="text-xl font-medium text-[#232323] tracking-tight">Our Vision</h2>
            </div>
            <p className="text-sm sm:text-base text-[#686868] leading-relaxed">
              Build a dependable, transparent evaluation workflow for universities and examination departments where every automated suggestion remains inspectable and editable by faculty.
            </p>
          </div>

          <div className="ae-card p-7 space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-[#145A38]" />
              <h2 className="text-xl font-medium text-[#232323] tracking-tight">Core Capabilities</h2>
            </div>
            <ul className="space-y-2.5 text-sm text-[#232323]">
              <li className="flex items-start gap-2.5">
                <span className="text-[#145A38] font-semibold">✓</span>
                <span>Reduced manual answer-sheet evaluation effort across batches</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#145A38] font-semibold">✓</span>
                <span>Lockable subject, semester, rubric, and question paper controls</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#145A38] font-semibold">✓</span>
                <span>Handwriting OCR, SBERT semantic matching, and OpenCLIP diagram scoring</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#145A38] font-semibold">✓</span>
                <span>Full educator authority to edit marks and write remarks before approval</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="text-[#145A38] font-semibold">✓</span>
                <span>Folder organization, CSV/Excel exports, and expiring student share links</span>
              </li>
            </ul>
          </div>

          <div className="ae-card p-7 space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-[#145A38]" />
              <h2 className="text-xl font-medium text-[#232323] tracking-tight">Who Uses AutoEval</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                'Universities',
                'Colleges',
                'Educational Institutions',
                'Examination Departments',
                'Faculty Members',
                'Academic Administrators',
              ].map((item) => (
                <div
                  key={item}
                  className="bg-[#F3F3F3] border border-[#232323]/10 rounded-xl py-3 px-4 text-sm font-medium text-[#232323]"
                >
                  {item}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
