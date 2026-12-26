import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ImagePlus,
  Loader2,
  Presentation,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { OFFICE_INFO } from '../types/claims';
import {
  generateHrPresentationPptx,
  getImageDimensions,
  HR_PPT_SCREENSHOT_SLOTS,
  HR_PPT_TOTAL_SLIDES,
  HrPptMeta,
  UploadedScreenshot,
} from '../utils/hrPresentationPpt';

const META_STORAGE_KEY = 'hr_ppt_meta_v1';
const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB safety cap

function getTodayFormatted(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function loadSavedMeta(): HrPptMeta {
  const defaults: HrPptMeta = {
    submittedBy: '',
    designation: '',
    submissionDate: getTodayFormatted(),
    officeName: OFFICE_INFO.dispensary,
    portalUrl: (() => {
      try {
        return window.localStorage.getItem('ack_public_base_url_v1') || '';
      } catch {
        return '';
      }
    })(),
  };
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<HrPptMeta>;
    return {
      submittedBy: typeof parsed.submittedBy === 'string' ? parsed.submittedBy : '',
      designation: typeof parsed.designation === 'string' ? parsed.designation : '',
      submissionDate:
        typeof parsed.submissionDate === 'string' && parsed.submissionDate.trim()
          ? parsed.submissionDate
          : defaults.submissionDate,
      officeName:
        typeof parsed.officeName === 'string' && parsed.officeName.trim()
          ? parsed.officeName
          : defaults.officeName,
      portalUrl:
        typeof parsed.portalUrl === 'string'
          ? parsed.portalUrl
          : defaults.portalUrl,
    };
  } catch {
    return defaults;
  }
}

export const HrPresentationBuilder: React.FC = () => {
  const [meta, setMeta] = useState<HrPptMeta>(loadSavedMeta);
  const [screenshots, setScreenshots] = useState<Record<string, UploadedScreenshot>>({});
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [progressText, setProgressText] = useState<string>('');
  const [doneNotice, setDoneNotice] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
    } catch {
      // Ignore storage quota errors
    }
  }, [meta]);

  const uploadedCount = Object.keys(screenshots).length;
  const totalSlots = HR_PPT_SCREENSHOT_SLOTS.length;

  const processImageFile = async (slotId: string, file: File | undefined) => {
    if (!file) return;
    setError(null);
    setDoneNotice(false);
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (PNG, JPG, or WebP).');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Image is too large (max 12 MB). Take a regular screenshot or crop it first.');
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read the selected image.'));
        reader.readAsDataURL(file);
      });
      const dims = await getImageDimensions(dataUrl);
      setScreenshots((prev) => ({
        ...prev,
        [slotId]: {
          dataUrl,
          fileName: file.name,
          width: dims.width,
          height: dims.height,
        },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load image.');
    }
  };

  const removeScreenshot = (slotId: string) => {
    setScreenshots((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
  };

  const handleDownload = async () => {
    setError(null);
    setDoneNotice(false);
    setGenerating(true);
    setProgressText('Preparing slides...');
    try {
      await generateHrPresentationPptx(meta, screenshots, (status) => {
        setProgressText(status);
      });
      setDoneNotice(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to generate PowerPoint file right now. Please try again.'
      );
    } finally {
      setGenerating(false);
      setProgressText('');
    }
  };

  return (
    <div className="space-y-4">
      {/* Privacy & Local-Only Notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-950">
        <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <p className="font-bold">Privacy Reminder — Before Submitting to HR</p>
          <p className="text-amber-900 mt-0.5">
            Use <strong>dummy/test bills</strong> or blur real IP numbers, mobile numbers, and bank account digits before uploading screenshots. All screenshots stay <strong>strictly inside your browser</strong> — nothing is uploaded to the database or any server.
          </p>
        </div>
      </div>

      {/* Cover Slide Details + Primary Export Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Presentation className="w-4 h-4 text-teal-700 shrink-0" />
              <span>Cover Slide Details ({HR_PPT_TOTAL_SLIDES}-Slide Widescreen Deck)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Includes cover, before/after summary, workflow diagram, {HR_PPT_SCREENSHOT_SLOTS.length} module slides, Below ₹10k vs Above ₹10k (30 vouchers) flows, 7 double-entry checks, 10-year free-tier capacity, sign-off checklist &amp; built-in PowerPoint speaker notes.
            </p>
          </div>
          <span className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-teal-50 border border-teal-200 text-teal-800 whitespace-nowrap">
            {uploadedCount} / {totalSlots} screenshots added
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div>
            <label htmlFor="hr-ppt-name" className="block font-medium text-slate-700 mb-1">
              Submitted By (Name)
            </label>
            <input
              id="hr-ppt-name"
              type="text"
              value={meta.submittedBy}
              onChange={(e) => setMeta((p) => ({ ...p, submittedBy: e.target.value }))}
              placeholder="e.g. Dr. Ismail Ahmed"
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label htmlFor="hr-ppt-role" className="block font-medium text-slate-700 mb-1">
              Designation
            </label>
            <input
              id="hr-ppt-role"
              type="text"
              value={meta.designation}
              onChange={(e) => setMeta((p) => ({ ...p, designation: e.target.value }))}
              placeholder="e.g. Administrative Insurance Medical Officer"
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label htmlFor="hr-ppt-date" className="block font-medium text-slate-700 mb-1">
              Submission Date
            </label>
            <input
              id="hr-ppt-date"
              type="text"
              value={meta.submissionDate}
              onChange={(e) => setMeta((p) => ({ ...p, submissionDate: e.target.value }))}
              placeholder="DD-MM-YYYY"
              className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-1">
            <label htmlFor="hr-ppt-office" className="block font-medium text-slate-700 mb-1">
              Office / Dispensary
            </label>
            <input
              id="hr-ppt-office"
              type="text"
              value={meta.officeName}
              onChange={(e) => setMeta((p) => ({ ...p, officeName: e.target.value }))}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="hr-ppt-url" className="block font-medium text-slate-700 mb-1">
              Live Portal URL (Optional)
            </label>
            <input
              id="hr-ppt-url"
              type="url"
              value={meta.portalUrl}
              onChange={(e) => setMeta((p) => ({ ...p, portalUrl: e.target.value }))}
              placeholder="https://esidbelwadimysore.ai.studio"
              className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
        </div>

        {/* Progress bar + Actions */}
        <div className="pt-2 space-y-3">
          <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-700 rounded-full transition-all duration-300"
              style={{ width: `${Math.round((uploadedCount / totalSlots) * 100)}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <p className="text-xs text-slate-500">
              Empty slots automatically show a clean placeholder box so you can download now and add any remaining screenshots later in PowerPoint.
            </p>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {uploadedCount > 0 && (
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => {
                    setScreenshots({});
                    setDoneNotice(false);
                  }}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear All</span>
                </button>
              )}
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleDownload()}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-2 disabled:opacity-60 shadow-xs"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{progressText || 'Building .pptx...'}</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Download HR PPT (.pptx)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {error}
            </div>
          )}

          {doneNotice && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Downloaded <strong>ESIS_IP_MR_Ledger_HR_Presentation.pptx</strong> ({HR_PPT_TOTAL_SLIDES} slides with speaker notes, {uploadedCount} embedded screenshot{uploadedCount === 1 ? '' : 's'}).
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Module Screenshot Upload Slots */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {HR_PPT_SCREENSHOT_SLOTS.map((slot) => {
          const shot = screenshots[slot.id];
          const isOver = dragOverId === slot.id;
          const inputId = `hr-ppt-upload-${slot.id}`;

          return (
            <article
              key={slot.id}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverId(slot.id);
              }}
              onDragLeave={() => setDragOverId((prev) => (prev === slot.id ? null : prev))}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverId(null);
                void processImageFile(slot.id, e.dataTransfer.files?.[0]);
              }}
              className={`bg-white border rounded-xl p-3.5 space-y-2.5 transition-colors ${
                isOver
                  ? 'border-teal-600 bg-teal-50/40'
                  : shot
                    ? 'border-emerald-200'
                    : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 text-[11px] font-mono font-bold bg-slate-100 text-slate-700 rounded">
                      Slide {slot.slideNumber}
                    </span>
                    {shot && (
                      <span className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Added
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                    {slot.title}
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                    {slot.captureHint}
                  </p>
                </div>
              </div>

              <input
                id={inputId}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void processImageFile(slot.id, file);
                }}
              />

              {shot ? (
                <div className="space-y-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 overflow-hidden h-36 flex items-center justify-center">
                    <img
                      src={shot.dataUrl}
                      alt={slot.title}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-slate-500 truncate">
                      {shot.fileName}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <label
                        htmlFor={inputId}
                        className="px-2.5 py-1 font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Replace</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeScreenshot(slot.id)}
                        className="px-2.5 py-1 font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <label
                  htmlFor={inputId}
                  className="h-28 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-teal-50/40 hover:border-teal-500 cursor-pointer flex flex-col items-center justify-center gap-1.5 text-center px-3 transition-colors"
                >
                  <ImagePlus className="w-5 h-5 text-teal-700" />
                  <span className="text-xs font-semibold text-slate-700">
                    Click or drop screenshot
                  </span>
                  <span className="text-[11px] text-slate-500">
                    PNG, JPG or WebP · Max 12 MB
                  </span>
                </label>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
};
