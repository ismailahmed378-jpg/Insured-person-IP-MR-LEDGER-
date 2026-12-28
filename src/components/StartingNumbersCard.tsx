import React, { useEffect, useState } from 'react';
import { Hash, RefreshCw, Save } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useNudi } from '../contexts/NudiContext';
import {
  CounterKind,
  getCounterLastSeq,
  getCurrentFyLong,
  getCurrentFyShort,
  setAdminNextStartingNumber,
} from '../services/sequenceAndDuplicateService';

interface StartingNumbersCardProps {
  adminUid: string;
}

interface RowConfig {
  kind: CounterKind;
  fy: string;
  labelEn: string;
  labelKn: string;
  hint: string;
}

export const StartingNumbersCard: React.FC<StartingNumbersCardProps> = ({
  adminUid,
}) => {
  const confirmAction = useConfirm();
  const { bi } = useNudi();
  const fyLong = getCurrentFyLong();
  const fyShort = getCurrentFyShort();

  const rows: RowConfig[] = [
    {
      kind: 'claims',
      fy: fyLong,
      labelEn: `Bill Receive S.No. (FY ${fyLong})`,
      labelKn: `ಬಿಲ್ ಸ್ವೀಕೃತಿ ಸಂಖ್ಯೆ (${fyLong})`,
      hint: `e.g. if paper register is at 450, enter 451`,
    },
    {
      kind: 'dc',
      fy: fyShort,
      labelEn: `DC Bill Number (FY ${fyShort})`,
      labelKn: `ಡಿ.ಸಿ ಬಿಲ್ ಸಂಖ್ಯೆ (${fyShort})`,
      hint: `e.g. if manual DC Bill is at 210, enter 211`,
    },
    {
      kind: 'payment',
      fy: fyShort,
      labelEn: `Payment Letter No. (FY ${fyShort})`,
      labelKn: `ಪಾವತಿ ಪತ್ರ ಸಂಖ್ಯೆ (${fyShort})`,
      hint: `Optional starting sequence for bank payment letters`,
    },
  ];

  const [values, setValues] = useState<Partial<Record<CounterKind, string>>>({
    claims: '',
    dc: '',
    payment: '',
  });
  const [currentLast, setCurrentLast] = useState<Partial<Record<CounterKind, number | null>>>({
    claims: null,
    dc: null,
    payment: null,
  });
  const [loading, setLoading] = useState(true);
  const [savingKind, setSavingKind] = useState<CounterKind | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadCounters = async () => {
    setLoading(true);
    setNotice(null);
    try {
      const [c, d, p] = await Promise.all([
        getCounterLastSeq('claims', fyLong),
        getCounterLastSeq('dc', fyShort),
        getCounterLastSeq('payment', fyShort),
      ]);
      setCurrentLast({ claims: c, dc: d, payment: p });
      setValues({
        claims: c !== null ? String(c + 1) : '',
        dc: d !== null ? String(d + 1) : '',
        payment: p !== null ? String(p + 1) : '',
      });
    } catch {
      setNotice({
        type: 'err',
        text: 'Could not read current starting numbers. Check internet connection.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCounters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fyLong, fyShort]);

  const handleSave = async (row: RowConfig) => {
    const raw = (values[row.kind] || '').trim();
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 99999) {
      setNotice({
        type: 'err',
        text: 'Enter a valid next number between 1 and 99999.',
      });
      return;
    }
    const ok = await confirmAction({
      tone: 'save',
      title: `Set Next ${row.labelEn}?`,
      message: `The next new ${row.kind === 'claims' ? 'Bill Receive receipt' : row.kind === 'dc' ? 'DC Bill' : 'Payment Letter'} will start at number ${parsed}. Use this only to continue after your manual paper register.`,
      details: [
        { label: 'Register', value: row.labelEn },
        {
          label: 'Previous Last Used',
          value:
            currentLast[row.kind] !== null && currentLast[row.kind] !== undefined
              ? String(currentLast[row.kind])
              : 'Not set yet',
        },
        { label: 'New Next Number', value: String(parsed) },
      ],
      confirmLabel: `Set Next = ${parsed}`,
    });
    if (!ok) return;

    setSavingKind(row.kind);
    setNotice(null);
    try {
      const nextNum = await setAdminNextStartingNumber({
        kind: row.kind,
        fy: row.fy,
        nextNumber: parsed,
        uid: adminUid,
      });
      setCurrentLast((prev) => ({ ...prev, [row.kind]: nextNum - 1 }));
      setValues((prev) => ({ ...prev, [row.kind]: String(nextNum) }));
      setNotice({
        type: 'ok',
        text: `${row.labelEn} locked — next new entry will use #${nextNum}.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to update starting number.',
      });
    } finally {
      setSavingKind(null);
    }
  };

  return (
    <section className="mb-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-3.5 py-3 sm:px-6 sm:py-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Hash className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {bi(
                'Starting Bill Numbers (Admin Only)',
                'ಆರಂಭಿಕ ಬಿಲ್ ಸಂಖ್ಯೆಗಳು (ಆಡಳಿತ ಮಾತ್ರ)'
              )}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {bi(
                'Locked counters keep two staff from getting the same number. Set the next number here if you are switching mid-year from a manual register.',
                'ಇಬ್ಬರು ಸಿಬ್ಬಂದಿಗೆ ಒಂದೇ ಸಂಖ್ಯೆ ಬರದಂತೆ ಲಾಕ್ ಆಗಿದೆ. ಮ್ಯಾನ್ಯುವಲ್ ಪುಸ್ತಕದಿಂದ ಮುಂದುವರಿಸಲು ಮುಂದಿನ ಸಂಖ್ಯೆ ಇಲ್ಲಿ ನಮೂದಿಸಿ.'
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadCounters()}
          disabled={loading}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{bi('Refresh', 'ರಿಫ್ರೆಶ್')}</span>
        </button>
      </div>

      <div className="p-3.5 sm:p-5 space-y-3">
        {notice && (
          <div
            role="status"
            className={`px-3 py-2 rounded-lg border text-xs font-medium ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {notice.text}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {rows.map((row) => (
            <div
              key={row.kind}
              className="p-3.5 border border-slate-200 rounded-xl bg-slate-50/40 space-y-2.5 flex flex-col justify-between"
            >
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  {bi(row.labelEn, row.labelKn)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {currentLast[row.kind] !== null && currentLast[row.kind] !== undefined
                    ? `Last used: ${currentLast[row.kind]}`
                    : 'Not locked yet (auto-seeds on next save)'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">{row.hint}</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={99999}
                  step={1}
                  value={values[row.kind] ?? ''}
                  onChange={(e) =>
                    setValues((prev) => ({
                      ...prev,
                      [row.kind]: e.target.value,
                    }))
                  }
                  placeholder="Next #"
                  aria-label={`Next ${row.labelEn}`}
                  disabled={loading || savingKind === row.kind}
                  className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
                <button
                  type="button"
                  onClick={() => void handleSave(row)}
                  disabled={loading || savingKind === row.kind || !(values[row.kind] ?? '').trim()}
                  className="h-9 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center gap-1 shrink-0 disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingKind === row.kind ? '...' : 'Set'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">
          {bi(
            'Note: Office Bill Memo Numbers are entered manually on every bill inside Office Bills and do not use an automatic counter.',
            'ಸೂಚನೆ: ಕಛೇರಿ ಬಿಲ್ ಜ್ಞಾಪನ ಸಂಖ್ಯೆಗಳನ್ನು ಪ್ರತಿ ಬಿಲ್‌ಗೆ ಕೈಯಿಂದ ನಮೂದಿಸಬೇಕು; ಅವುಗಳಿಗೆ ಸ್ವಯಂ ಸಂಖ್ಯೆ ಇಲ್ಲ.'
          )}
        </p>
      </div>
    </section>
  );
};
