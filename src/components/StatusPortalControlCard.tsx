import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Power,
  PowerOff,
  Save,
} from 'lucide-react';
import {
  DEFAULT_STATUS_PORTAL_MESSAGE_EN,
  DEFAULT_STATUS_PORTAL_MESSAGE_KN,
  fetchPublicStatusSettings,
  formatStatusPortalLastChanged,
  saveStatusPortalSettings,
} from '../services/publicBillStatusService';

interface StatusPortalControlCardProps {
  actorUid: string;
  actorUsername: string;
  actorEmail?: string;
}

const MAX_MSG_LEN = 300;

export const StatusPortalControlCard: React.FC<StatusPortalControlCardProps> = ({
  actorUid,
  actorUsername,
  actorEmail,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [messageEn, setMessageEn] = useState(DEFAULT_STATUS_PORTAL_MESSAGE_EN);
  const [messageKn, setMessageKn] = useState(DEFAULT_STATUS_PORTAL_MESSAGE_KN);
  const [updatedBy, setUpdatedBy] = useState('');
  const [updatedAtMs, setUpdatedAtMs] = useState(0);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const s = await fetchPublicStatusSettings();
      setEnabled(s.enabled);
      setMessageEn(s.messageEn);
      setMessageKn(s.messageKn);
      setUpdatedBy(s.updatedBy);
      setUpdatedAtMs(s.updatedAtMs);
    } catch {
      setNotice({
        tone: 'err',
        text: 'Could not load current Bill Status portal settings. Please retry.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const persist = async (
    nextEnabled: boolean,
    nextEn: string,
    nextKn: string,
    actionLabel: string
  ) => {
    setSaving(true);
    setNotice(null);
    try {
      await saveStatusPortalSettings(
        {
          enabled: nextEnabled,
          messageEn: nextEn,
          messageKn: nextKn,
        },
        {
          uid: actorUid,
          username: actorUsername,
          email: actorEmail,
        }
      );
      const refreshed = await fetchPublicStatusSettings();
      setEnabled(refreshed.enabled);
      setMessageEn(refreshed.messageEn);
      setMessageKn(refreshed.messageKn);
      setUpdatedBy(refreshed.updatedBy);
      setUpdatedAtMs(refreshed.updatedAtMs);
      setNotice({ tone: 'ok', text: actionLabel });
    } catch (err) {
      setNotice({
        tone: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to save Bill Status portal settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = () => {
    if (saving || loading) return;
    const next = !enabled;
    void persist(
      next,
      messageEn,
      messageKn,
      next
        ? 'Bill Status Portal is now ON — public lookups and QR links are live.'
        : 'Bill Status Portal is now OFF — visitors see the pause notice. No bill data was deleted.'
    );
  };

  const handleResetDefaults = () => {
    if (saving || loading) return;
    setMessageEn(DEFAULT_STATUS_PORTAL_MESSAGE_EN);
    setMessageKn(DEFAULT_STATUS_PORTAL_MESSAGE_KN);
    setNotice(null);
  };

  const handleSaveMessages = (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || loading) return;
    void persist(
      enabled,
      messageEn,
      messageKn,
      'Bill Status Portal settings saved.'
    );
  };

  const lastChangedText = formatStatusPortalLastChanged(updatedBy, updatedAtMs);

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-3.5 py-3 sm:px-6 sm:py-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {enabled ? (
            <Power className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <PowerOff className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          )}
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Public Bill Status Portal (ON / OFF)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Controls whether insured persons can check bill status publicly by
              Reference No., Serial No., or QR code. Turning it OFF hides public
              lookups immediately without deleting any data.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggle}
          disabled={loading || saving}
          className={`px-3.5 py-2 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-60 ${
            enabled
              ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
              : 'text-rose-800 bg-rose-50 border-rose-200 hover:bg-rose-100'
          }`}
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : enabled ? (
            <Power className="w-3.5 h-3.5" />
          ) : (
            <PowerOff className="w-3.5 h-3.5" />
          )}
          <span>{enabled ? 'Status: ON (Live)' : 'Status: OFF (Paused)'}</span>
        </button>
      </div>

      <form onSubmit={handleSaveMessages} className="p-3.5 sm:p-6 space-y-4">
        {loading ? (
          <div className="py-4 flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
            <span>Loading portal settings...</span>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="status-portal-msg-en"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Pause / Maintenance Message (English)
                  </label>
                  <span className="text-[11px] font-mono text-slate-400">
                    {messageEn.length}/{MAX_MSG_LEN}
                  </span>
                </div>
                <textarea
                  id="status-portal-msg-en"
                  rows={3}
                  maxLength={MAX_MSG_LEN}
                  value={messageEn}
                  onChange={(e) => setMessageEn(e.target.value.slice(0, MAX_MSG_LEN))}
                  placeholder={DEFAULT_STATUS_PORTAL_MESSAGE_EN}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="status-portal-msg-kn"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Pause / Maintenance Message (ಕನ್ನಡ)
                  </label>
                  <span className="text-[11px] font-mono text-slate-400">
                    {messageKn.length}/{MAX_MSG_LEN}
                  </span>
                </div>
                <textarea
                  id="status-portal-msg-kn"
                  rows={3}
                  maxLength={MAX_MSG_LEN}
                  value={messageKn}
                  onChange={(e) => setMessageKn(e.target.value.slice(0, MAX_MSG_LEN))}
                  placeholder={DEFAULT_STATUS_PORTAL_MESSAGE_KN}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                />
              </div>
            </div>

            {notice && (
              <div
                className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
                  notice.tone === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {notice.tone === 'ok' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                <span>{notice.text}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-500">
                {lastChangedText || 'No changes recorded yet.'}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  disabled={saving}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
                >
                  Use Default
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{saving ? 'Saving...' : 'Save Messages'}</span>
                </button>
              </div>
            </div>
          </>
        )}
      </form>
    </section>
  );
};
