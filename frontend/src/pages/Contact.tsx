import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/client';
import PublicShell from '../components/PublicShell';

export default function Contact() {
  const navigate = useNavigate();

  // Form states
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [institutionName, setInstitutionName] = useState('');
  const [subject, setSubject] = useState('');
  const [enquiryType, setEnquiryType] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedName, setSubmittedName] = useState('');
  const [submitStatusLabel, setSubmitStatusLabel] = useState('Request saved, email sent.');
  const [error, setError] = useState('');

  const INSTITUTION_EMAIL_REGEX = /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanInst = institutionName.trim();
    const cleanSubj = subject.trim();
    const cleanEnq = enquiryType.trim();
    const cleanMsg = message.trim();

    if (!cleanName || !cleanEmail || !cleanInst || !cleanSubj || !cleanEnq || !cleanMsg) {
      setError('Please fill out all required fields marked with an asterisk (*).');
      return;
    }

    if (!INSTITUTION_EMAIL_REGEX.test(cleanEmail)) {
      setError('Please provide a valid institutional email address (e.g. faculty@institution.edu, student@college.edu.in).');
      return;
    }

    if (cleanMsg.length < 10) {
      setError('Message must be at least 10 characters long.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/contact', {
        full_name: cleanName,
        email: cleanEmail,
        institution_name: cleanInst,
        subject: cleanSubj,
        enquiry_type: cleanEnq,
        message: cleanMsg,
      });

      setSubmitStatusLabel(res.data?.status_label || 'Request saved, email sent (accepted by mail provider).');
      setSubmittedName(cleanName);
      setSubmitted(true);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Request could not be completed. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetForm = () => {
    setSubmitted(false);
    setSubmittedName('');
    setFullName('');
    setEmail('');
    setInstitutionName('');
    setSubject('');
    setEnquiryType('');
    setMessage('');
    setError('');
  };

  return (
    <PublicShell>
      <div className="max-w-5xl mx-auto space-y-8">
        <div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="ae-btn-secondary h-10 px-4 text-sm"
          >
            ← Back
          </button>
        </div>

        <div className="max-w-2xl space-y-3">
          <h1 className="text-3xl sm:text-5xl font-medium text-[#232323] tracking-tight leading-tight">
            Contact Our Team
          </h1>
          <p className="text-base text-[#686868] leading-relaxed">
            Reach out for institutional onboarding, document evaluation support, or administrator account assistance.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Form */}
          <div className="lg:col-span-7 ae-card p-6 sm:p-8">
            <h2 className="text-xl font-medium text-[#232323] tracking-tight">Send Us a Message</h2>
            <p className="text-sm text-[#686868] mt-1 mb-6">
              Fill out the fields below and we will reply to your institutional email.
            </p>

            {submitted ? (
              <div className="bg-[#E9FFF3] border border-[#6BE3A4] rounded-2xl p-6 sm:p-8 text-center space-y-4">
                <div className="w-12 h-12 bg-[#A1FFCB] text-[#145A38] border border-[#6BE3A4] rounded-full flex items-center justify-center mx-auto font-semibold text-lg">
                  ✓
                </div>
                <h3 className="text-lg font-medium text-[#232323]">{submitStatusLabel}</h3>
                <p className="text-sm text-[#232323]/80 max-w-md mx-auto leading-relaxed">
                  {submittedName ? `Thank you, ${submittedName}. ` : ''}Your request has been saved and our mail provider accepted the notification for delivery. Our team responds within 24 hours.
                </p>
                <div className="p-4 bg-white rounded-xl border border-[#232323]/10 text-xs text-[#686868] text-left space-y-1">
                  <p><strong className="text-[#232323]">Institution:</strong> {institutionName}</p>
                  <p><strong className="text-[#232323]">Enquiry Type:</strong> {enquiryType}</p>
                  <p><strong className="text-[#232323]">Subject:</strong> {subject}</p>
                </div>
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="ae-btn-primary text-sm"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
                    <strong>Error: </strong>{error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="contact-name" className="ae-label">
                      Full Name <span className="text-[#145A38]">*</span>
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your full name"
                      className="ae-input"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-email" className="ae-label">
                      Institution Email <span className="text-[#145A38]">*</span>
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@institution.edu"
                      className="ae-input"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="contact-inst" className="ae-label">
                    Institution Name <span className="text-[#145A38]">*</span>
                  </label>
                  <input
                    id="contact-inst"
                    type="text"
                    value={institutionName}
                    onChange={(e) => setInstitutionName(e.target.value)}
                    placeholder="University, college, or department name"
                    className="ae-input"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="contact-subject" className="ae-label">
                      Subject <span className="text-[#145A38]">*</span>
                    </label>
                    <select
                      id="contact-subject"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="ae-input"
                      required
                    >
                      <option value="">Select a subject</option>
                      <option value="Product Demonstration">Product Demonstration</option>
                      <option value="Institutional Licensing">Institutional Licensing</option>
                      <option value="Technical Integration">Technical Integration</option>
                      <option value="Account Support">Account Support</option>
                      <option value="General Inquiry">General Inquiry</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="contact-type" className="ae-label">
                      Enquiry Type <span className="text-[#145A38]">*</span>
                    </label>
                    <select
                      id="contact-type"
                      value={enquiryType}
                      onChange={(e) => setEnquiryType(e.target.value)}
                      className="ae-input"
                      required
                    >
                      <option value="">Select enquiry type</option>
                      <option value="University / College">University / College</option>
                      <option value="Examination Department">Examination Department</option>
                      <option value="Faculty / Department">Faculty / Department</option>
                      <option value="Academic Administrator">Academic Administrator</option>
                      <option value="Individual Educator">Individual Educator</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="contact-message" className="ae-label">
                    Message <span className="text-[#145A38]">*</span>
                  </label>
                  <textarea
                    id="contact-message"
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Write your message here..."
                    className="ae-input resize-none"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="ae-btn-primary w-full h-12 text-sm"
                >
                  {loading ? 'Submitting Enquiry...' : 'Submit Request'}
                </button>
              </form>
            )}
          </div>

          {/* Right: Support Services */}
          <div className="lg:col-span-5 bg-[#F3F3F3] border border-[#232323]/10 rounded-[20px] p-6 sm:p-8 space-y-6">
            <div>
              <h2 className="text-xl font-medium text-[#232323] tracking-tight">Support Services</h2>
              <p className="text-sm text-[#686868] mt-1">How our team assists your institution.</p>
            </div>

            <div className="divide-y divide-[#232323]/10 space-y-5">
              <div className="pt-1">
                <h3 className="text-base font-medium text-[#232323]">Product &amp; Technical Support</h3>
                <p className="text-sm text-[#686868] mt-1 leading-relaxed">
                  Assistance with document uploads, OCR extraction, diagram scoring, and evaluation workflows.
                </p>
              </div>
              <div className="pt-5">
                <h3 className="text-base font-medium text-[#232323]">Institutional Partnerships</h3>
                <p className="text-sm text-[#686868] mt-1 leading-relaxed">
                  Discuss university rollout, examination department needs, and batch grading capacity.
                </p>
              </div>
              <div className="pt-5">
                <h3 className="text-base font-medium text-[#232323]">Account &amp; Access Support</h3>
                <p className="text-sm text-[#686868] mt-1 leading-relaxed">
                  Help with administrator credentials, password resets, and workspace permissions.
                </p>
              </div>
              <div className="pt-5">
                <h3 className="text-base font-medium text-[#232323]">Demonstrations</h3>
                <p className="text-sm text-[#686868] mt-1 leading-relaxed">
                  Walk through AutoEval with sample answer sheets and grading rubrics for your department.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
