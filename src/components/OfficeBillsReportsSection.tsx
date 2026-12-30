import React, { useEffect, useMemo, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { FileSpreadsheet, Printer, RotateCcw } from 'lucide-react';
import { useNudi } from '../contexts/NudiContext';
import { exportOfficeBillsToExcel } from '../services/officeBillsService';
import { buildRecentFyShortOptions } from '../services/sequenceAndDuplicateService';
import {
  buildMonthFilterOptions,
  daysBetweenDdMmYyyyAndToday,
  formatRsOffice,
  getCategoryMeta,
  getMonthLabelEn,
  getMonthLabelKn,
  getPrimaryKebMonthKey,
  isDoctorSalaryCategory,
  OFFICE_BILL_CATEGORIES,
  OfficeBillCategory,
  OfficeBillRecord,
  OfficeBillStatus,
  parseMonthKeysJson,
  parseSalaryRowsJson,
} from '../types/officeBills';
import { attachSafePrintCleanup, setTempPrintTitle } from '../utils/printLayout';
import { OfficeLetterhead } from './OfficeLetterhead';

interface OfficeBillsReportsSectionProps {
  bills: OfficeBillRecord[];
  selectedFyFilter: string;
  onChangeFyFilter: (fy: string) => void;
}

type ReportSubTab = 'register' | 'summary' | 'doctor_pt' | 'keb' | 'pending' | 'tds';

export const OfficeBillsReportsSection: React.FC<OfficeBillsReportsSectionProps> = ({
  bills,
  selectedFyFilter,
  onChangeFyFilter,
}) => {
  const { uiLang, bi } = useNudi();
  const fyOptions = useMemo(() => buildRecentFyShortOptions(10), []);

  const renderMonthLabel = (mk: string) =>
    uiLang === 'kn'
      ? getMonthLabelKn(mk)
      : uiLang === 'both'
        ? `${getMonthLabelEn(mk)} / ${getMonthLabelKn(mk)}`
        : getMonthLabelEn(mk);

  const [reportTab, setReportTab] = useState<ReportSubTab>('register');
  const [catFilter, setCatFilter] = useState<'all' | OfficeBillCategory>('all');
  const [doctorTypeFilter, setDoctorTypeFilter] = useState<'all' | 'doctor_salary' | 'rural_doctor_salary'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | OfficeBillStatus>('all');
  const [monthFilter, setMonthFilter] = useState<string>('');
  const [printing, setPrinting] = useState(false);
  const monthOptions = useMemo(() => buildMonthFilterOptions(bills), [bills]);

  const filteredBills = useMemo(() => {
    return bills.filter((b) => {
      if (selectedFyFilter && b.fyShort !== selectedFyFilter) return false;
      if (reportTab === 'pending' && b.status !== 'sent') return false;
      if (reportTab === 'keb' && b.category !== 'keb') return false;
      if (reportTab === 'tds' && b.category !== 'tds') return false;
      if (reportTab === 'doctor_pt') {
        if (!isDoctorSalaryCategory(b.category)) return false;
        if (doctorTypeFilter !== 'all' && b.category !== doctorTypeFilter) return false;
      }
      if (reportTab === 'register' || reportTab === 'summary') {
        if (catFilter !== 'all' && b.category !== catFilter) return false;
        if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      }
      if (monthFilter) {
        if (b.category === 'keb') {
          if (getPrimaryKebMonthKey(b) !== monthFilter) return false;
        } else {
          const months = parseMonthKeysJson(b.monthKeysJson);
          if (!months.includes(monthFilter) && !b.billDate.includes(monthFilter.slice(5, 7) + '-' + monthFilter.slice(0, 4))) {
            return false;
          }
        }
      }
      return true;
    });
  }, [bills, selectedFyFilter, reportTab, catFilter, doctorTypeFilter, statusFilter, monthFilter]);

  const totals = useMemo(() => {
    const gross = filteredBills.reduce((s, b) => s + (b.grossAmount || 0), 0);
    const pt = filteredBills.reduce((s, b) => s + (b.ptDeduction || 0), 0);
    const net = filteredBills.reduce((s, b) => s + (b.netAmount || 0), 0);
    const paid = filteredBills
      .filter((b) => b.status === 'paid')
      .reduce((s, b) => s + (b.netAmount || 0), 0);
    return { count: filteredBills.length, gross, pt, net, paid, pending: Math.max(0, net - paid) };
  }, [filteredBills]);

  const categorySummary = useMemo(() => {
    return OFFICE_BILL_CATEGORIES.map((meta) => {
      const list = filteredBills.filter((b) => b.category === meta.id);
      const gross = list.reduce((s, b) => s + (b.grossAmount || 0), 0);
      const pt = list.reduce((s, b) => s + (b.ptDeduction || 0), 0);
      const net = list.reduce((s, b) => s + (b.netAmount || 0), 0);
      const paid = list
        .filter((b) => b.status === 'paid')
        .reduce((s, b) => s + (b.netAmount || 0), 0);
      return { meta, count: list.length, gross, pt, net, paid, pending: Math.max(0, net - paid) };
    });
  }, [filteredBills]);

  const doctorPtRows = useMemo(() => {
    const rows: Array<{
      key: string;
      category: OfficeBillCategory;
      memoNumber: string;
      doctorName: string;
      monthKey: string;
      daysInMonth: number;
      paidDays: number;
      absentCount: number;
      mlCount: number;
      clCount: number;
      permCount: number;
      gross: number;
      pt: number;
      net: number;
      paymentDate: string;
      utr: string;
      status: OfficeBillStatus;
    }> = [];
    for (const b of filteredBills.filter((x) => isDoctorSalaryCategory(x.category))) {
      for (const r of parseSalaryRowsJson(b.salaryRowsJson)) {
        if (monthFilter && r.monthKey !== monthFilter) continue;
        rows.push({
          key: `${b.id}_${r.monthKey}`,
          category: b.category,
          memoNumber: b.memoNumber,
          doctorName: b.payeeNameKn ? bi(b.payeeNameEn, b.payeeNameKn) : b.payeeNameEn,
          monthKey: r.monthKey,
          daysInMonth: r.daysInMonth,
          paidDays: r.paidDays,
          absentCount: r.absentCount,
          mlCount: r.mlCount,
          clCount: r.clCount,
          permCount: r.permCount,
          gross: r.grossAmount,
          pt: r.ptAmount,
          net: r.netAmount,
          paymentDate: b.paymentDate || '',
          utr: b.bankUtrNumber || '',
          status: b.status,
        });
      }
    }
    return rows.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [filteredBills, uiLang, monthFilter]);

  const reportTitles: Record<ReportSubTab, { en: string; kn: string }> = {
    register: { en: 'Main Office Bills Register', kn: 'ಮುಖ್ಯ ಕಚೇರಿ ಬಿಲ್‌ಗಳ ರಿಜಿಸ್ಟರ್' },
    summary: { en: 'Category-Wise Summary', kn: 'ವರ್ಗವಾರು ಸಾರಾಂಶ' },
    doctor_pt: { en: 'Doctor Salary & PT Register (Contract + Rural)', kn: 'ವೈದ್ಯರ ವೇತನ & PT ರಿಜಿಸ್ಟರ್ (ಗುತ್ತಿಗೆ + ಗ್ರಾಮೀಣ)' },
    keb: { en: 'KEB / Electricity Register', kn: 'ವಿದ್ಯುತ್ (KEB) ರಿಜಿಸ್ಟರ್' },
    pending: { en: 'Pending Payment (Sent — Awaiting UTR)', kn: 'ಬಾಕಿ ಪಾವತಿ (UTR ಬಾಕಿ)' },
    tds: { en: 'TDS e-Filing Register', kn: 'ಇ-ಟಿಡಿಎಸ್ ಫೈಲಿಂಗ್ ರಿಜಿಸ್ಟರ್' },
  };

  useEffect(() => {
    return () => {
      document.body.classList.remove('printing-office-report');
      document.getElementById('dynamic-office-report-print-style')?.remove();
    };
  }, []);

  const handlePrintReport = () => {
    flushSync(() => setPrinting(true));
    const styleId = 'dynamic-office-report-print-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { size: A4 landscape; margin: 10mm 6mm 8mm 6mm; } }`;
    document.body.classList.add('printing-office-report');
    const restoreTitle = setTempPrintTitle(
      `Office-Bills-Report-${reportTab}-${selectedFyFilter || 'Recent'}`
    );
    attachSafePrintCleanup(() => {
      restoreTitle();
      document.body.classList.remove('printing-office-report');
      styleEl?.remove();
      setPrinting(false);
    });
    try {
      window.print();
    } catch {
      restoreTitle();
      document.body.classList.remove('printing-office-report');
      styleEl?.remove();
      setPrinting(false);
    }
  };

  const handleExportExcel = async () => {
    const scopeParts = [selectedFyFilter || 'Recent 2 FYs'];
    if ((reportTab === 'register' || reportTab === 'summary') && catFilter !== 'all') {
      scopeParts.push(getCategoryMeta(catFilter).shortEn);
    }
    if (monthFilter) scopeParts.push(getMonthLabelEn(monthFilter));
    const slugParts = [
      'Office_Bills',
      reportTab,
      selectedFyFilter || 'Recent',
      monthFilter || '',
    ].filter(Boolean);
    await exportOfficeBillsToExcel({
      bills: filteredBills,
      title: `${reportTitles[reportTab].en} — ${scopeParts.join(' · ')}`,
      fileName: slugParts.join('_'),
      reportMode: reportTab,
    });
  };

  const renderStatusBadge = (st: OfficeBillStatus) => {
    if (st === 'paid') {
      return (
        <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded whitespace-nowrap">
          {bi('Paid', 'ಪಾವತಿ')}
        </span>
      );
    }
    if (st === 'sent') {
      return (
        <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded whitespace-nowrap">
          {bi('Sent', 'ಕಳುಹಿಸಿದೆ')}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded whitespace-nowrap">
        {bi('Draft', 'ಕರಡು')}
      </span>
    );
  };

  const renderTable = (forPrint = false) => {
    const cellCls = forPrint
      ? 'border border-slate-800 px-1 py-1 text-[10px] leading-snug'
      : 'px-2.5 py-2 border-b border-slate-200 text-xs';
    const headCls = forPrint
      ? 'border border-slate-800 px-1 py-1 text-[10px] leading-snug font-bold bg-slate-100'
      : 'px-2.5 py-2.5 border-b border-slate-200 text-xs font-semibold text-slate-700 bg-slate-50';

    if (reportTab === 'summary') {
      return (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${headCls} text-left`}>{bi('Category', 'ವರ್ಗ')}</th>
              <th className={`${headCls} text-center`}>{bi('Bills', 'ಬಿಲ್‌ಗಳು')}</th>
              <th className={`${headCls} text-right`}>{bi('Gross (Rs.)', 'ಒಟ್ಟು (Gross)')}</th>
              <th className={`${headCls} text-right`}>{bi('PT Deducted', 'ವೃತ್ತಿ ತೆರಿಗೆ (PT)')}</th>
              <th className={`${headCls} text-right`}>{bi('Net Sanctioned', 'ನಿವ್ವಳ (Net)')}</th>
              <th className={`${headCls} text-right`}>{bi('Paid (UTR)', 'ಪಾವತಿ')}</th>
              <th className={`${headCls} text-right`}>{bi('Pending', 'ಬಾಕಿ')}</th>
            </tr>
          </thead>
          <tbody>
            {categorySummary.map((row) => (
              <tr key={row.meta.id}>
                <td className={`${cellCls} font-medium`}>{bi(row.meta.labelEn, row.meta.labelKn)}</td>
                <td className={`${cellCls} text-center font-mono`}>{row.count}</td>
                <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(row.gross)}</td>
                <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(row.pt)}</td>
                <td className={`${cellCls} text-right font-mono font-semibold`}>{formatRsOffice(row.net)}</td>
                <td className={`${cellCls} text-right font-mono text-emerald-700`}>{formatRsOffice(row.paid)}</td>
                <td className={`${cellCls} text-right font-mono text-amber-700`}>{formatRsOffice(row.pending)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 font-bold">
              <td className={cellCls}>{bi('GRAND TOTAL', 'ಒಟ್ಟು ಮೊತ್ತ')}</td>
              <td className={`${cellCls} text-center font-mono`}>{totals.count}</td>
              <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(totals.gross)}</td>
              <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(totals.pt)}</td>
              <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(totals.net)}</td>
              <td className={`${cellCls} text-right font-mono text-emerald-800`}>{formatRsOffice(totals.paid)}</td>
              <td className={`${cellCls} text-right font-mono text-amber-800`}>{formatRsOffice(totals.pending)}</td>
            </tr>
          </tfoot>
        </table>
      );
    }

    if (reportTab === 'doctor_pt') {
      const sumG = doctorPtRows.reduce((s, r) => s + r.gross, 0);
      const sumP = doctorPtRows.reduce((s, r) => s + r.pt, 0);
      const sumN = doctorPtRows.reduce((s, r) => s + r.net, 0);
      return (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${headCls} text-center`}>#</th>
              <th className={`${headCls} text-left`}>{bi('Memo No.', 'ಜ್ಞಾಪನ ಸಂ.')}</th>
              <th className={`${headCls} text-left`}>{bi('Type', 'ವಿಧ')}</th>
              <th className={`${headCls} text-left`}>{bi('Doctor', 'ವೈದ್ಯರು')}</th>
              <th className={`${headCls} text-center`}>{bi('Month', 'ತಿಂಗಳು')}</th>
              <th className={`${headCls} text-center`}>{bi('Paid/Days', 'ದಿನಗಳು')}</th>
              <th className={`${headCls} text-center`}>Abs / ML / CL / P</th>
              <th className={`${headCls} text-right`}>{bi('Gross', 'ಒಟ್ಟು')}</th>
              <th className={`${headCls} text-right`}>{bi('PT', 'PT')}</th>
              <th className={`${headCls} text-right`}>{bi('Net', 'ನಿವ್ವಳ')}</th>
              <th className={`${headCls} text-center`}>{bi('Pay Date / UTR', 'ಪಾವತಿ / UTR')}</th>
              <th className={`${headCls} text-center`}>{bi('Status', 'ಸ್ಥಿತಿ')}</th>
            </tr>
          </thead>
          <tbody>
            {doctorPtRows.length === 0 ? (
              <tr>
                <td colSpan={12} className={`${cellCls} text-center text-slate-500 py-6`}>
                  {bi('No Doctor salary records in this filter.', 'ಈ ಆಯ್ಕೆಯಲ್ಲಿ ವೈದ್ಯರ ವೇತನ ದಾಖಲೆಗಳಿಲ್ಲ.')}
                </td>
              </tr>
            ) : (
              doctorPtRows.map((r, i) => {
                const catMeta = getCategoryMeta(r.category);
                return (
                <tr key={r.key}>
                  <td className={`${cellCls} text-center font-mono`}>{i + 1}</td>
                  <td className={`${cellCls} font-mono`}>{r.memoNumber}</td>
                  <td className={`${cellCls} whitespace-nowrap`}>
                    <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${r.category === 'rural_doctor_salary' ? 'bg-indigo-50 text-indigo-800 border-indigo-200' : 'bg-teal-50 text-teal-800 border-teal-200'}`}>
                      {bi(catMeta.shortEn, catMeta.shortKn)}
                    </span>
                  </td>
                  <td className={`${cellCls} font-medium`}>{r.doctorName}</td>
                  <td className={`${cellCls} text-center whitespace-nowrap`}>{renderMonthLabel(r.monthKey)}</td>
                  <td className={`${cellCls} text-center font-mono`}>{r.paidDays}/{r.daysInMonth}</td>
                  <td className={`${cellCls} text-center font-mono text-[11px]`}>
                    {r.absentCount} / {r.mlCount} / {r.clCount} / {r.permCount}
                  </td>
                  <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(r.gross)}</td>
                  <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(r.pt)}</td>
                  <td className={`${cellCls} text-right font-mono font-semibold`}>{formatRsOffice(r.net)}</td>
                  <td className={`${cellCls} text-center font-mono`}>
                    <div>{r.paymentDate || '—'}</div>
                    {r.utr && <div className="text-[11px] text-slate-500">{r.utr}</div>}
                  </td>
                  <td className={`${cellCls} text-center`}>{forPrint ? r.status.toUpperCase() : renderStatusBadge(r.status)}</td>
                </tr>
                );
              })
            )}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 font-bold">
              <td colSpan={7} className={`${cellCls} text-right`}>{bi('TOTAL', 'ಒಟ್ಟು')}</td>
              <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(sumG)}</td>
              <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(sumP)}</td>
              <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(sumN)}</td>
              <td colSpan={2} className={cellCls} />
            </tr>
          </tfoot>
        </table>
      );
    }

    if (reportTab === 'keb') {
      const sumKeb = filteredBills.reduce((s, b) => s + (b.netAmount || 0), 0);
      return (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${headCls} text-center`}>#</th>
              <th className={`${headCls} text-left`}>{bi('Memo No. & Date', 'ಜ್ಞಾಪನ ಸಂ. & ದಿನಾಂಕ')}</th>
              <th className={`${headCls} text-left`}>{bi('Payee / Board', 'ಪಾವತಿದಾರರು / ಮಂಡಳಿ')}</th>
              <th className={`${headCls} text-left`}>{bi('Billing Period (From–To)', 'ಬಿಲ್ ಅವಧಿ')}</th>
              <th className={`${headCls} text-left`}>RR No.</th>
              <th className={`${headCls} text-left`}>{bi('KEB Bill No. & Date', 'ಬಿಲ್ ಸಂ. & ದಿನಾಂಕ')}</th>
              <th className={`${headCls} text-right`}>{bi('Amount (Rs.)', 'ಮೊತ್ತ (ರೂ.)')}</th>
              <th className={`${headCls} text-center`}>{bi('Sent Date', 'ಕಳುಹಿಸಿದ ದಿನ')}</th>
              <th className={`${headCls} text-center`}>{bi('Pay Date / UTR', 'ಪಾವತಿ / UTR')}</th>
              <th className={`${headCls} text-center`}>{bi('Status', 'ಸ್ಥಿತಿ')}</th>
            </tr>
          </thead>
          <tbody>
            {filteredBills.length === 0 ? (
              <tr>
                <td colSpan={10} className={`${cellCls} text-center text-slate-500 py-6`}>
                  {bi('No KEB / Electricity bills in this filter.', 'ಈ ಆಯ್ಕೆಯಲ್ಲಿ ವಿದ್ಯುತ್ (KEB) ಬಿಲ್‌ಗಳಿಲ್ಲ.')}
                </td>
              </tr>
            ) : (
              filteredBills.map((b, i) => (
                <tr key={b.id}>
                  <td className={`${cellCls} text-center font-mono`}>{i + 1}</td>
                  <td className={`${cellCls} font-mono`}>
                    <div className="font-semibold">{b.memoNumber}</div>
                    <div className="text-[11px] text-slate-500">{b.billDate || '—'}</div>
                  </td>
                  <td className={`${cellCls} font-medium`}>
                    {b.payeeNameKn ? bi(b.payeeNameEn, b.payeeNameKn) : b.payeeNameEn}
                  </td>
                  <td className={cellCls}>
                    {b.periodLabelKn
                      ? bi(b.periodLabelEn || '—', b.periodLabelKn)
                      : b.periodLabelEn || '—'}
                  </td>
                  <td className={`${cellCls} font-mono`}>{b.rrNumber || '—'}</td>
                  <td className={`${cellCls} font-mono`}>
                    <div>{b.invoiceNumber || '—'}</div>
                    {b.invoiceDate && (
                      <div className="text-[11px] text-slate-500">{b.invoiceDate}</div>
                    )}
                  </td>
                  <td className={`${cellCls} text-right font-mono font-semibold`}>
                    {formatRsOffice(b.netAmount)}
                  </td>
                  <td className={`${cellCls} text-center font-mono`}>{b.sentDate || '—'}</td>
                  <td className={`${cellCls} text-center font-mono`}>
                    <div>{b.paymentDate || '—'}</div>
                    {b.bankUtrNumber && <div className="text-[11px] text-slate-500">{b.bankUtrNumber}</div>}
                  </td>
                  <td className={`${cellCls} text-center`}>
                    {forPrint ? b.status.toUpperCase() : renderStatusBadge(b.status)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 font-bold">
              <td colSpan={6} className={`${cellCls} text-right`}>{bi('TOTAL', 'ಒಟ್ಟು')}</td>
              <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(sumKeb)}</td>
              <td colSpan={3} className={cellCls} />
            </tr>
          </tfoot>
        </table>
      );
    }

    if (reportTab === 'tds') {
      return (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${headCls} text-center`}>#</th>
              <th className={`${headCls} text-left`}>{bi('Memo No.', 'ಜ್ಞಾಪನ ಸಂ.')}</th>
              <th className={`${headCls} text-center`}>{bi('Date', 'ದಿನಾಂಕ')}</th>
              <th className={`${headCls} text-left`}>{bi('Agency', 'ಸಂಸ್ಥೆ')}</th>
              <th className={`${headCls} text-left`}>{bi('Quarter / Form Ref', 'ತ್ರೈಮಾಸಿಕ / ಫಾರ್ಮ್')}</th>
              <th className={`${headCls} text-right`}>{bi('Amount', 'ಮೊತ್ತ')}</th>
              <th className={`${headCls} text-center`}>{bi('Sent Date', 'ಕಳುಹಿಸಿದ ದಿನ')}</th>
              <th className={`${headCls} text-center`}>{bi('Pay Date / UTR', 'ಪಾವತಿ / UTR')}</th>
              <th className={`${headCls} text-center`}>{bi('Challan No.', 'ಚಲನ್ ಸಂ.')}</th>
              <th className={`${headCls} text-center`}>{bi('Status', 'ಸ್ಥಿತಿ')}</th>
            </tr>
          </thead>
          <tbody>
            {filteredBills.length === 0 ? (
              <tr>
                <td colSpan={10} className={`${cellCls} text-center text-slate-500 py-6`}>
                  {bi('No TDS e-Filing bills in this filter.', 'ಈ ಆಯ್ಕೆಯಲ್ಲಿ ಇ-ಟಿಡಿಎಸ್ ಬಿಲ್‌ಗಳಿಲ್ಲ.')}
                </td>
              </tr>
            ) : (
              filteredBills.map((b, i) => (
                <tr key={b.id}>
                  <td className={`${cellCls} text-center font-mono`}>{i + 1}</td>
                  <td className={`${cellCls} font-mono`}>{b.memoNumber}</td>
                  <td className={`${cellCls} text-center font-mono`}>{b.billDate}</td>
                  <td className={`${cellCls} font-medium`}>{b.payeeNameKn ? bi(b.payeeNameEn, b.payeeNameKn) : b.payeeNameEn}</td>
                  <td className={cellCls}>{b.quarterFormRef || b.periodLabelEn || '—'}</td>
                  <td className={`${cellCls} text-right font-mono font-semibold`}>{formatRsOffice(b.netAmount)}</td>
                  <td className={`${cellCls} text-center font-mono`}>{b.sentDate || '—'}</td>
                  <td className={`${cellCls} text-center font-mono`}>
                    <div>{b.paymentDate || '—'}</div>
                    {b.bankUtrNumber && <div className="text-[11px] text-slate-500">{b.bankUtrNumber}</div>}
                  </td>
                  <td className={`${cellCls} text-center font-mono`}>{b.challanNumber || '—'}</td>
                  <td className={`${cellCls} text-center`}>{forPrint ? b.status.toUpperCase() : renderStatusBadge(b.status)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      );
    }

    return (
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={`${headCls} text-center`}>#</th>
            <th className={`${headCls} text-left`}>{bi('Memo No.', 'ಜ್ಞಾಪನ ಸಂ.')}</th>
            <th className={`${headCls} text-left`}>{bi('Category', 'ವರ್ಗ')}</th>
            <th className={`${headCls} text-left`}>{bi('Payee', 'ಪಾವತಿದಾರರು')}</th>
            <th className={`${headCls} text-left`}>{bi('Period / Ref', 'ತಿಂಗಳು / ವಿವರ')}</th>
            <th className={`${headCls} text-right`}>{bi('Gross', 'ಒಟ್ಟು')}</th>
            <th className={`${headCls} text-right`}>{bi('PT', 'PT')}</th>
            <th className={`${headCls} text-right`}>{bi('Net', 'ನಿವ್ವಳ')}</th>
            <th className={`${headCls} text-center`}>{bi('Sent Date', 'ಕಳುಹಿಸಿದ ದಿನ')}</th>
            {reportTab === 'pending' && (
              <th className={`${headCls} text-center`}>{bi('Days Waiting', 'ಬಾಕಿ ದಿನ')}</th>
            )}
            <th className={`${headCls} text-center`}>{bi('Pay Date / UTR', 'ಪಾವತಿ / UTR')}</th>
            <th className={`${headCls} text-center`}>{bi('Status', 'ಸ್ಥಿತಿ')}</th>
          </tr>
        </thead>
        <tbody>
          {filteredBills.length === 0 ? (
            <tr>
              <td colSpan={reportTab === 'pending' ? 12 : 11} className={`${cellCls} text-center text-slate-500 py-6`}>
                {bi('No Office Bills found for this filter.', 'ಈ ಆಯ್ಕೆಯಲ್ಲಿ ಯಾವುದೇ ಕಚೇರಿ ಬಿಲ್‌ಗಳಿಲ್ಲ.')}
              </td>
            </tr>
          ) : (
            filteredBills.map((b, i) => {
              const cat = getCategoryMeta(b.category);
              const waiting = daysBetweenDdMmYyyyAndToday(b.sentDate || b.billDate);
              return (
                <tr key={b.id}>
                  <td className={`${cellCls} text-center font-mono`}>{i + 1}</td>
                  <td className={`${cellCls} font-mono font-semibold`}>{b.memoNumber}</td>
                  <td className={cellCls}>{bi(cat.shortEn, cat.shortKn)}</td>
                  <td className={`${cellCls} font-medium`}>{b.payeeNameKn ? bi(b.payeeNameEn, b.payeeNameKn) : b.payeeNameEn}</td>
                  <td className={cellCls}>
                    <div>
                      {b.periodLabelKn
                        ? bi(b.periodLabelEn || b.quarterFormRef || '—', b.periodLabelKn)
                        : b.periodLabelEn || b.quarterFormRef || '—'}
                    </div>
                    {(b.invoiceNumber || b.rrNumber || (b.category === 'keb' && b.invoiceDate)) && (
                      <div className="text-[11px] text-slate-500 font-mono">
                        {[
                          b.rrNumber ? `RR: ${b.rrNumber}` : '',
                          b.invoiceNumber
                            ? b.invoiceDate
                              ? `Bill: ${b.invoiceNumber} (${b.invoiceDate})`
                              : `Bill: ${b.invoiceNumber}`
                            : b.category === 'keb' && b.invoiceDate
                              ? `Date: ${b.invoiceDate}`
                              : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                  </td>
                  <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(b.grossAmount)}</td>
                  <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(b.ptDeduction)}</td>
                  <td className={`${cellCls} text-right font-mono font-semibold`}>{formatRsOffice(b.netAmount)}</td>
                  <td className={`${cellCls} text-center font-mono`}>{b.sentDate || '—'}</td>
                  {reportTab === 'pending' && (
                    <td className={`${cellCls} text-center font-mono font-semibold text-amber-800`}>
                      {waiting !== null ? `${waiting}d` : '—'}
                    </td>
                  )}
                  <td className={`${cellCls} text-center font-mono`}>
                    <div>{b.paymentDate || '—'}</div>
                    {b.bankUtrNumber && <div className="text-[11px] text-slate-500">{b.bankUtrNumber}</div>}
                    {b.challanNumber && <div className="text-[11px] text-slate-500">Ch: {b.challanNumber}</div>}
                  </td>
                  <td className={`${cellCls} text-center`}>{forPrint ? b.status.toUpperCase() : renderStatusBadge(b.status)}</td>
                </tr>
              );
            })
          )}
        </tbody>
        <tfoot>
          <tr className="bg-slate-50 font-bold">
            <td colSpan={5} className={`${cellCls} text-right`}>{bi('TOTAL', 'ಒಟ್ಟು')}</td>
            <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(totals.gross)}</td>
            <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(totals.pt)}</td>
            <td className={`${cellCls} text-right font-mono`}>{formatRsOffice(totals.net)}</td>
            <td colSpan={reportTab === 'pending' ? 4 : 3} className={cellCls} />
          </tr>
        </tfoot>
      </table>
    );
  };

  let printPortal: React.ReactPortal | null = null;
  if (printing && typeof document !== 'undefined') {
    let portalEl = document.getElementById('office-report-print-portal');
    if (!portalEl) {
      portalEl = document.createElement('div');
      portalEl.id = 'office-report-print-portal';
      portalEl.className = 'hidden print:block';
      document.body.appendChild(portalEl);
    }
    printPortal = createPortal(
      <div className="p-2 bg-white text-slate-900">
        <div className="mb-2 pb-2 border-b-2 border-slate-800">
          <OfficeLetterhead compact lang="both" />
        </div>
        <h2 className="text-center text-sm font-bold mb-1">
          {`${reportTitles[reportTab].en} — ${reportTitles[reportTab].kn}`}
        </h2>
        <p className="text-center text-[11px] text-slate-600 mb-3">
          FY: {selectedFyFilter || 'Recent 2 FYs'}
          {(reportTab === 'register' || reportTab === 'summary') && catFilter !== 'all'
            ? ` · Category: ${getCategoryMeta(catFilter).shortEn}`
            : ''}
          {monthFilter ? ` · Month: ${getMonthLabelEn(monthFilter)}` : ''} · Bills: {totals.count} · Gross: ₹{formatRsOffice(totals.gross)} · PT: ₹{formatRsOffice(totals.pt)} · Net: ₹{formatRsOffice(totals.net)}
        </p>
        {renderTable(true)}
      </div>,
      portalEl
    );
  }

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap bg-white border border-slate-200 rounded-xl p-1.5">
        {(['register', 'summary', 'doctor_pt', 'keb', 'pending', 'tds'] as ReportSubTab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setReportTab(tab)}
            className={`min-h-[38px] sm:min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              reportTab === tab
                ? 'bg-teal-700 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {bi(reportTitles[tab].en, reportTitles[tab].kn)}
          </button>
        ))}
      </div>

      {/* Filters & Export bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-end gap-2.5">
          <div className="min-w-0">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {bi('Financial Year (10 Yrs)', 'ಆರ್ಥಿಕ ವರ್ಷ (10 ವರ್ಷ)')}
            </label>
            <select
              value={selectedFyFilter}
              onChange={(e) => onChangeFyFilter(e.target.value)}
              className="w-full sm:w-auto h-10 sm:h-9 px-2.5 text-base sm:text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="">{bi('Recent 2 FYs', 'ಕಳೆದ 2 ವರ್ಷಗಳು')}</option>
              {fyOptions.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {bi('Month', 'ತಿಂಗಳು')}
            </label>
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="w-full sm:w-auto h-10 sm:h-9 px-2.5 text-base sm:text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="">{bi('All Months', 'ಎಲ್ಲಾ ತಿಂಗಳುಗಳು')}</option>
              {monthOptions.map((mk) => (
                <option key={mk} value={mk}>
                  {renderMonthLabel(mk)}
                </option>
              ))}
            </select>
          </div>
          {reportTab === 'doctor_pt' && (
            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {bi('Doctor Type', 'ವೈದ್ಯರ ವಿಧ')}
              </label>
              <select
                value={doctorTypeFilter}
                onChange={(e) => setDoctorTypeFilter(e.target.value as 'all' | 'doctor_salary' | 'rural_doctor_salary')}
                className="w-full sm:w-auto h-10 sm:h-9 px-2.5 text-base sm:text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="all">{bi('All Doctors', 'ಎಲ್ಲಾ ವೈದ್ಯರು')}</option>
                <option value="doctor_salary">{bi('Contract Doctor', 'ಗುತ್ತಿಗೆ ವೈದ್ಯರು')}</option>
                <option value="rural_doctor_salary">{bi('Rural Doctor', 'ಗ್ರಾಮೀಣ ವೈದ್ಯರು')}</option>
              </select>
            </div>
          )}
          {(reportTab === 'register' || reportTab === 'summary') && (
            <>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi('Category', 'ವರ್ಗ')}
                </label>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value as 'all' | OfficeBillCategory)}
                  className="w-full sm:w-auto h-10 sm:h-9 px-2.5 text-base sm:text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">{bi('All 6 Categories', 'ಎಲ್ಲಾ 6 ವರ್ಗಗಳು')}</option>
                  {OFFICE_BILL_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {bi(c.labelEn, c.labelKn)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi('Status', 'ಸ್ಥಿತಿ')}
                </label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | OfficeBillStatus)}
                  className="w-full sm:w-auto h-10 sm:h-9 px-2.5 text-base sm:text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="all">{bi('All Status', 'ಎಲ್ಲಾ ಸ್ಥಿತಿ')}</option>
                  <option value="draft">{bi('Draft', 'ಕರಡು')}</option>
                  <option value="sent">{bi('Sent (Awaiting UTR)', 'ಕಳುಹಿಸಿದೆ (UTR ಬಾಕಿ)')}</option>
                  <option value="paid">{bi('Paid', 'ಪಾವತಿ')}</option>
                </select>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setCatFilter('all');
              setDoctorTypeFilter('all');
              setStatusFilter('all');
              setMonthFilter('');
            }}
            className="col-span-2 sm:col-span-1 h-10 sm:h-9 px-3 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 inline-flex items-center justify-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{bi('Reset', 'ಮರುಹೊಂದಿಸಿ')}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleExportExcel()}
            className="h-10 sm:h-9 px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 inline-flex items-center justify-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>{bi('Excel', 'ಎಕ್ಸೆಲ್')}</span>
          </button>
          <button
            type="button"
            onClick={handlePrintReport}
            className="h-10 sm:h-9 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg inline-flex items-center justify-center gap-1.5"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>{bi('Print A4', 'ಮುದ್ರಿಸಿ')}</span>
          </button>
        </div>
      </div>

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
        {[
          { label: bi('Total Bills', 'ಒಟ್ಟು ಬಿಲ್‌ಗಳು'), value: String(totals.count), cls: 'text-slate-900' },
          { label: bi('Total Gross', 'ಒಟ್ಟು ಮೊತ್ತ (Gross)'), value: `₹${formatRsOffice(totals.gross)}`, cls: 'text-slate-900' },
          { label: bi('PT Deducted', 'ವೃತ್ತಿ ತೆರಿಗೆ (PT)'), value: `₹${formatRsOffice(totals.pt)}`, cls: 'text-indigo-700' },
          { label: bi('Net Sanctioned', 'ನಿವ್ವಳ (Net)'), value: `₹${formatRsOffice(totals.net)}`, cls: 'text-teal-800' },
          { label: bi('Total Paid', 'ಪಾವತಿ'), value: `₹${formatRsOffice(totals.paid)}`, cls: 'text-emerald-700' },
          { label: bi('Pending Payment', 'ಬಾಕಿ ಪಾವತಿ'), value: `₹${formatRsOffice(totals.pending)}`, cls: 'text-amber-700' },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-3">
            <p className="text-xs text-slate-600 leading-snug">{k.label}</p>
            <p className={`mt-1 text-sm font-bold font-mono tabular-nums break-all leading-tight ${k.cls}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <p className="md:hidden px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
          {bi('Swipe left/right on the table to view all columns.', 'ಎಲ್ಲಾ ಕಾಲಮ್‌ಗಳನ್ನು ನೋಡಲು ಎಡ/ಬಲ ಸ್ಕ್ರೋಲ್ ಮಾಡಿ.')}
        </p>
        <div className="overflow-x-auto">{renderTable(false)}</div>
      </div>

      {printPortal}
    </div>
  );
};
