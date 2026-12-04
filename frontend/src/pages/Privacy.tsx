import { useNavigate, Link } from 'react-router-dom';
import PublicShell from '../components/PublicShell';

const SECTIONS = [
  {
    title: '1. Information We Collect',
    content:
      'AutoEval collects email addresses and authentication tokens for account creation and access. For Google sign-in, we store only the verified email and Google account identifier. We also store uploaded answer sheets, extracted text, evaluation scores, and teacher corrections associated with your account.',
  },
  {
    title: '2. How We Use Your Information',
    content:
      'Collected information is used exclusively to provide examination evaluation services, maintain evaluation history, and support account authentication. We never sell or use your data for advertising.',
  },
  {
    title: '3. Data Storage and Security',
    content:
      'Passwords are encrypted using bcrypt hashing. Uploaded documents and evaluation records are restricted to authenticated educators and platform administrators using JWT-based sessions with automatic expiration.',
  },
  {
    title: '4. Student Data Protection',
    content:
      'Student USNs and answer sheets uploaded for evaluation are kept confidential within the educator’s examination records and shared only via explicit, expiring read-only result links.',
  },
  {
    title: '5. Data Retention & Control',
    content:
      'Evaluation records and uploaded files are retained for the lifetime of your educator account. You can export or delete records at any time from History or Folders.',
  },
  {
    title: '6. Contact Us',
    content:
      'For questions regarding this Privacy Policy or your data, please reach out through our Contact page.',
  },
];

export default function Privacy() {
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
              Privacy Policy
            </h1>
            <p className="text-sm text-[#686868] mt-2">Last updated: November 2026</p>
          </div>

          <div className="space-y-6">
            {SECTIONS.map((section) => (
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
