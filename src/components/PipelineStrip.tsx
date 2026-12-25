import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';

export interface PipelineCounts {
  received: number;
  toVerify: number;
  paymentReady: number;
  settled: number;
  objections: number;
}

export type PipelineTargetTab = 'queue' | 'intake' | 'casework' | 'payment';

interface PipelineStripProps {
  counts: PipelineCounts;
  activeTab: PipelineTargetTab;
  allowedTabs: string[];
  onNavigate: (tab: PipelineTargetTab) => void;
}

export const PipelineStrip: React.FC<PipelineStripProps> = ({
  counts,
  activeTab,
  allowedTabs,
  onNavigate,
}) => {
  const { bi } = useNudi();

  const canGo = (tab: PipelineTargetTab) => allowedTabs.includes(tab);

  const steps: Array<{
    id: string;
    label: string;
    count: number;
    target: PipelineTargetTab;
    highlight?: 'warn' | 'ok';
  }> = [
    {
      id: 'received',
      label: bi('1. Received', '1. ಸ್ವೀಕೃತ'),
      count: counts.received,
      target: canGo('intake') ? 'intake' : 'queue',
    },
    {
      id: 'verify',
      label: bi('2. To Verify', '2. ಪರಿಶೀಲನೆ ಬಾಕಿ'),
      count: counts.toVerify,
      target: canGo('casework') ? 'casework' : 'queue',
    },
    {
      id: 'payment',
      label: bi('3. Payment Ready', '3. ಪಾವತಿಗೆ ಸಿದ್ಧ'),
      count: counts.paymentReady,
      target: canGo('payment') ? 'payment' : 'queue',
    },
    {
      id: 'settled',
      label: bi('4. Settled / UTR', '4. ಇತ್ಯರ್ಥ / UTR'),
      count: counts.settled,
      target: canGo('payment') ? 'payment' : 'queue',
      highlight: 'ok',
    },
  ];

  if (counts.objections > 0) {
    steps.push({
      id: 'objections',
      label: bi('Objections', 'ಆಕ್ಷೇಪಣೆಗಳು'),
      count: counts.objections,
      target: canGo('intake') ? 'intake' : 'queue',
      highlight: 'warn',
    });
  }

  return (
    <div
      aria-label="Reimbursement bill workflow stages"
      className="no-print mb-4 -mx-1 px-1 overflow-x-auto"
    >
      <div className="inline-flex sm:flex items-center gap-1 min-w-full bg-white border border-slate-200 rounded-xl p-1.5">
        {steps.map((step, idx) => {
          const isCurrent =
            (step.id === 'received' && activeTab === 'intake') ||
            (step.id === 'verify' && activeTab === 'casework') ||
            (step.id === 'payment' && activeTab === 'payment');
          const clickable = canGo(step.target);

          return (
            <React.Fragment key={step.id}>
              <button
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onNavigate(step.target)}
                className={`flex-1 min-w-[112px] sm:min-w-0 px-3 py-1.5 rounded-lg text-left transition-colors flex items-center justify-between gap-2 whitespace-nowrap ${
                  isCurrent
                    ? 'bg-teal-50 text-teal-900 border border-teal-200'
                    : step.highlight === 'warn'
                      ? 'bg-amber-50/70 text-amber-900 border border-amber-200/80 hover:bg-amber-50'
                      : 'text-slate-700 border border-transparent hover:bg-slate-50'
                }`}
              >
                <span className="text-[11px] font-medium truncate">
                  {step.label}
                </span>
                <span
                  className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                    step.highlight === 'warn'
                      ? 'text-amber-800'
                      : step.highlight === 'ok'
                        ? 'text-emerald-700'
                        : isCurrent
                          ? 'text-teal-800'
                          : 'text-slate-900'
                  }`}
                >
                  {step.count}
                </span>
              </button>
              {idx < steps.length - 1 && (
                <ChevronRight
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-slate-300 shrink-0 hidden sm:block"
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
