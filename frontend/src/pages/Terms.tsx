import { useNavigate, Link } from 'react-router-dom';
import PublicShell from '../components/PublicShell';

const TERMS = [
  {
    title: '1. Acceptance of Terms',
    content:
      'By accessing or using the AutoEval platform, you agree to comply with and be bound by these Terms of Service. If you do not agree, please do not use the service.',
  },
  {
    title: '2. Permitted Educational Use',
    content:
      'AutoEval is provided to assist academic educators and institutions with student examination evaluation. You agree not to misuse the platform, circumvent security boundaries, or upload malicious content.',
  },
  {
    title: '3. Platform Access & Usage',
    content:
      'Access to AutoEval is provided for educators and academic institutions. Users must maintain valid credentials and adhere to institutional data guidelines.',
  },
  {
    title: '4. Educator Decision Authority',
    content:
      'AI-assisted evaluation suggestions are generated to speed up assessment. Educators maintain full final authority and responsibility for reviewing, modifying, and approving all student marks.',
  },
  {
    title: '5. Account Security',
    content:
      'You are responsible for safeguarding your login credentials. AutoEval cannot be held liable for unauthorized access stemming from compromised personal accounts.',
  },
];

export default function Terms() {
  const navigate = useNavigate();

  return (
    <PublicShell>
      <div className="max-w-4xl mx-auto space-y-8">
        <div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="ae-btn-secondary h-10 px-4 text-sm"
          >
            ← Back
          </button>
        </div>

        <div className="ae-card p-8 sm:p-10 space-y-8">
          <div className="border-b border-[#232323]/10 pb-6">
            <h1 className="text-3xl sm:text-4xl font-medium text-[#232323] tracking-tight">
              Terms of Service
            </h1>
            <p className="text-sm text-[#686868] mt-2">Last updated: November 2026</p>
          </div>

          <div className="space-y-6">
            {TERMS.map((section) => (
              <div key={section.title} className="border-l-2 border-[#145A38] pl-4">
                <h2 className="text-base font-medium text-[#232323] mb-1.5">{section.title}</h2>
                <p className="text-sm text-[#686868] leading-relaxed">{section.content}</p>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-[#232323]/10">
            <Link to="/" className="text-sm text-[#232323] font-medium hover:underline no-underline">
              ← Return to Home
            </Link>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
