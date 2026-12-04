import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import api from '../api/client';

interface OcrPage {
  page_number: number;
  extracted_text: string;
  corrected_text: string | null;
  is_corrected: boolean;
  image_path?: string;
  error?: string;
}

export default function OcrReview() {
  const { submissionId } = useParams<{ submissionId: string }>();
  const navigate = useNavigate();
  const role = localStorage.getItem('ae_role') as 'admin' | 'teacher' | null;

  const [pages, setPages] = useState<OcrPage[]>([]);
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [ocrError, setOcrError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [submissionInfo, setSubmissionInfo] = useState<{ usn: string; exam_name?: string } | null>(null);

  useEffect(() => {
    loadOcr();
  }, [submissionId]);

  const loadOcr = async () => {
    setLoading(true);
    setOcrError('');
    try {
      // Load submission info
      const subRes = await api.get(`/submissions/${submissionId}`);
      setSubmissionInfo({ usn: subRes.data.usn });

      // Trigger OCR (or load existing results)
      const ocrRes = await api.get(`/submissions/${submissionId}/ocr`);
      const pageData: OcrPage[] = ocrRes.data || [];
      setPages(pageData);

      // Pre-fill edit state with corrected text if already corrected
      const initialEdits: Record<number, string> = {};
      pageData.forEach((p) => {
        initialEdits[p.page_number] = p.corrected_text ?? p.extracted_text ?? '';
      });
      setEdits(initialEdits);
    } catch (err: any) {
      setOcrError(err.response?.data?.detail || 'OCR processing failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCorrections = async () => {
    setSaving(true);
    setSaveSuccess(false);
    try {
      const correctedPages = pages.map((p) => ({
        page_number: p.page_number,
        corrected_text: edits[p.page_number] ?? p.extracted_text ?? '',
      }));
      await api.put(`/submissions/${submissionId}/ocr`, { pages: correctedPages });
      setSaveSuccess(true);
      await loadOcr();
    } catch (err: any) {
      setOcrError(err.response?.data?.detail || 'Failed to save corrections.');
    } finally {
      setSaving(false);
    }
  };

  const hasEdits = pages.some(
    (p) => (edits[p.page_number] ?? '') !== (p.corrected_text ?? p.extracted_text ?? '')
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-ae-bg flex flex-col">
        <Navbar role={role} />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin h-10 w-10 border-2 border-ae-magenta border-t-transparent rounded-full mx-auto mb-4" />
            <p className="text-ae-text font-medium">Running OCR on your document...</p>
            <p className="text-ae-muted text-sm mt-1">This may take a moment depending on the number of pages.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ae-bg flex flex-col">
      <Navbar role={role} />
      <div className="flex-1 max-w-6xl mx-auto w-full px-6 py-8">

        {/* Header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="page-title">OCR Review</h1>
            {submissionInfo && (
              <p className="text-ae-muted text-sm mt-1">USN: <span className="font-mono font-medium text-ae-text">{submissionInfo.usn}</span></p>
            )}
          </div>
          <div className="flex gap-3">
            <button
              onClick={handleSaveCorrections}
              disabled={saving || !hasEdits}
              className="btn-secondary disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Corrections'}
            </button>
            <button
              onClick={() => navigate(`/submissions/${submissionId}/evaluation`)}
              className="btn-primary"
            >
              Proceed to Evaluation
            </button>
          </div>
        </div>

        {ocrError && (
          <div className="bg-red-50 border border-red-200 rounded p-4 mb-6 text-ae-error text-sm">{ocrError}</div>
        )}
        {saveSuccess && (
          <div className="bg-green-50 border border-green-200 rounded p-4 mb-6 text-ae-success text-sm">Corrections saved successfully.</div>
        )}

        {/* Instructions */}
        <div className="bg-ae-magenta-light border border-pink-200 rounded p-4 mb-6 text-sm text-ae-text">
          Review the extracted text on the right. Edit any OCR mistakes, then save corrections before proceeding to evaluation.
        </div>

        {pages.length === 0 ? (
          <div className="card p-10 text-center text-ae-muted">
            No text was extracted from this document. The file may be empty or unreadable.
          </div>
        ) : (
          <div className="space-y-6">
            {pages.map((page) => (
              <div key={page.page_number} className="card overflow-hidden">
                <div className="bg-ae-bg px-5 py-3 border-b border-ae-border flex items-center justify-between">
                  <span className="text-sm font-medium text-ae-text">Page {page.page_number}</span>
                  <div className="flex items-center gap-2">
                    {page.is_corrected && (
                      <span className="badge-approved text-xs">Corrected</span>
                    )}
                    {page.error && (
                      <span className="badge-pending text-xs">OCR Error</span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-0">
                  {/* Left: original page image */}
                  <div className="border-r border-ae-border p-5">
                    <p className="text-xs font-medium text-ae-muted uppercase tracking-wide mb-3">Original Page</p>
                    {page.image_path ? (
                      <img
                        src={`http://localhost:8000/files/${page.image_path}`}
                        alt={`Page ${page.page_number}`}
                        className="w-full h-auto rounded border border-ae-border"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="bg-ae-bg rounded border border-ae-border h-48 flex items-center justify-center text-ae-muted text-sm">
                        Image preview not available
                      </div>
                    )}
                  </div>

                  {/* Right: extracted / editable text */}
                  <div className="p-5">
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-xs font-medium text-ae-muted uppercase tracking-wide">
                        Extracted Text (Page {page.page_number})
                      </p>
                      {edits[page.page_number] !== (page.corrected_text ?? page.extracted_text) && (
                        <span className="text-xs text-ae-warning">Unsaved changes</span>
                      )}
                    </div>

                    {page.error ? (
                      <div className="bg-red-50 border border-red-200 rounded p-3 text-ae-error text-sm mb-3">
                        OCR failed for this page: {page.error}
                      </div>
                    ) : null}

                    <textarea
                      className="form-input resize-y font-mono text-sm"
                      rows={16}
                      value={edits[page.page_number] ?? ''}
                      onChange={(e) =>
                        setEdits((prev) => ({ ...prev, [page.page_number]: e.target.value }))
                      }
                      placeholder={page.error ? 'OCR failed for this page.' : 'No text extracted from this page.'}
                      spellCheck={false}
                    />
                    <p className="text-xs text-ae-muted mt-1">
                      {(edits[page.page_number] ?? '').length} characters
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Bottom action bar */}
        {pages.length > 0 && (
          <div className="flex justify-between items-center mt-8 pt-6 border-t border-ae-border">
            <button onClick={() => navigate(-1)} className="btn-secondary">Back</button>
            <div className="flex gap-3">
              <button
                onClick={handleSaveCorrections}
                disabled={saving || !hasEdits}
                className="btn-secondary disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Corrections'}
              </button>
              <button
                onClick={() => navigate(`/submissions/${submissionId}/evaluation`)}
                className="btn-primary"
              >
                Proceed to Evaluation
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
