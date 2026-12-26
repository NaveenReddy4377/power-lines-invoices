'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import {
  Building2,
  Search,
  X,
  FileText,
  Quote,
  Receipt,
  Truck,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  Filter
} from 'lucide-react';
import { isStatusCleared } from '@/components/DashboardManager';

interface CompanySummaryClientProps {
  invoices: any[];
  quotations: any[];
  cashBills: any[];
  deliveryChallans: any[];
}

interface CompanyGroup {
  key: string;
  name: string;
  gstin: string;
  invoices: any[];
  pendingInvoices: any[];
  quotations: any[];
  pendingQuotations: any[];
  cashBills: any[];
  pendingCashBills: any[];
  deliveryChallans: any[];
  pendingInvoiceAmount: number;
  pendingCashBillAmount: number;
  totalPendingAmount: number;
  totalQuotationAmount: number;
  totalRecords: number;
}

function normalizeCompanyKey(name?: string): string {
  if (!name) return 'UNKNOWN / UNSPECIFIED';
  const cleaned = name
    .trim()
    .toUpperCase()
    .replace(/[.,()'"`]/g, ' ')
    .replace(/[-–—_/]+/g, ' ')
    .replace(/\bPVT\b/g, 'PRIVATE')
    .replace(/\bLTD\b/g, 'LIMITED')
    .replace(/\bSPECIALITIES\b|\bSPECIALTIES\b/g, 'SPECIALITY')
    .replace(/\bINDUSTRIES\b/g, 'INDUSTRY')
    .replace(/\bLABORATORIES\b/g, 'LABORATORY')
    .replace(/\bTECHNOLOGIES\b/g, 'TECHNOLOGY')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((word) => {
      // Normalize singular/plural differences (e.g. FORMULATIONS vs FORMULATION)
      if (word.length >= 6 && word.endsWith('S') && !word.endsWith('SS') && !word.endsWith('US') && !word.endsWith('IS')) {
        return word.slice(0, -1);
      }
      return word;
    })
    .join(' ');
  return cleaned || 'UNKNOWN / UNSPECIFIED';
}

function matchesFlexibleSearch(query: string, fields: Array<string | number | undefined | null>): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;

  const fieldStrings = fields
    .filter((f) => f !== null && f !== undefined && f !== '')
    .map((f) => String(f).toLowerCase());

  const rawText = fieldStrings.join(' ');
  if (fieldStrings.some((f) => f.includes(trimmed))) return true;

  const compactQuery = trimmed.replace(/[^a-z0-9]/g, '');
  if (compactQuery && fieldStrings.some((f) => f.replace(/[^a-z0-9]/g, '').includes(compactQuery))) {
    return true;
  }

  const spacedText = ' ' + rawText.replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  const compactText = rawText.replace(/[^a-z0-9]/g, '');
  const tokens = trimmed.replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);

  if (
    tokens.length > 0 &&
    tokens.every((tok) => {
      if (/^\d$/.test(tok)) {
        return spacedText.includes(` ${tok} `);
      }
      return rawText.includes(tok) || spacedText.includes(` ${tok} `) || compactText.includes(tok);
    })
  ) {
    return true;
  }

  return false;
}

export default function CompanySummaryClient({
  invoices,
  quotations,
  cashBills,
  deliveryChallans,
}: CompanySummaryClientProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'pending_bills' | 'quotations' | 'cash_bills' | 'delivery_challans'>('all');
  const [sortBy, setSortBy] = useState<'pending_amount' | 'records' | 'name'>('pending_amount');
  const [expandedCompany, setExpandedCompany] = useState<string | null>(null);
  const [innerSearch, setInnerSearch] = useState('');
  const [activeTabByCompany, setActiveTabByCompany] = useState<Record<string, 'invoices' | 'quotations' | 'cashBills' | 'deliveryChallans'>>({});
  const [pendingOnlyInvoices, setPendingOnlyInvoices] = useState(true);

  const companies = useMemo(() => {
    const map = new Map<string, CompanyGroup>();

    const getOrCreate = (rawName?: string, gstin?: string): CompanyGroup => {
      const key = normalizeCompanyKey(rawName);
      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          name: rawName?.trim() || 'Unknown / Unspecified',
          gstin: gstin?.trim() || '',
          invoices: [],
          pendingInvoices: [],
          quotations: [],
          pendingQuotations: [],
          cashBills: [],
          pendingCashBills: [],
          deliveryChallans: [],
          pendingInvoiceAmount: 0,
          pendingCashBillAmount: 0,
          totalPendingAmount: 0,
          totalQuotationAmount: 0,
          totalRecords: 0,
        };
        map.set(key, entry);
      } else {
        if (gstin?.trim() && !entry.gstin) {
          entry.gstin = gstin.trim();
        }
        if (rawName?.trim() && entry.name === 'Unknown / Unspecified') {
          entry.name = rawName.trim();
        }
      }
      return entry;
    };

    invoices.forEach((inv) => {
      const g = getOrCreate(inv.customer, inv.gstin);
      g.invoices.push(inv);
      if (!isStatusCleared(inv.status)) {
        g.pendingInvoices.push(inv);
        g.pendingInvoiceAmount += Number(inv.amount || 0);
      }
    });

    quotations.forEach((q) => {
      const g = getOrCreate(q.customer, q.gstin);
      g.quotations.push(q);
      g.totalQuotationAmount += Number(q.amount || 0);
      if (!isStatusCleared(q.status)) {
        g.pendingQuotations.push(q);
      }
    });

    cashBills.forEach((cb) => {
      const g = getOrCreate(cb.customer);
      g.cashBills.push(cb);
      const isPaid = String(cb.status || '').trim().toLowerCase() === 'paid' || isStatusCleared(cb.status);
      if (!isPaid) {
        g.pendingCashBills.push(cb);
        g.pendingCashBillAmount += Number(cb.amount || 0);
      }
    });

    deliveryChallans.forEach((dc) => {
      const g = getOrCreate(dc.customer);
      g.deliveryChallans.push(dc);
    });

    const list = Array.from(map.values()).map((g) => ({
      ...g,
      totalPendingAmount: g.pendingInvoiceAmount + g.pendingCashBillAmount,
      totalRecords:
        g.invoices.length + g.quotations.length + g.cashBills.length + g.deliveryChallans.length,
    }));

    return list;
  }, [invoices, quotations, cashBills, deliveryChallans]);

  const filteredCompanies = useMemo(() => {
    let list = companies;

    if (activeFilter === 'pending_bills') {
      list = list.filter((c) => c.pendingInvoices.length > 0 || c.pendingCashBills.length > 0);
    } else if (activeFilter === 'quotations') {
      list = list.filter((c) => c.quotations.length > 0);
    } else if (activeFilter === 'cash_bills') {
      list = list.filter((c) => c.cashBills.length > 0);
    } else if (activeFilter === 'delivery_challans') {
      list = list.filter((c) => c.deliveryChallans.length > 0);
    }

    if (searchQuery.trim()) {
      list = list.filter((c) =>
        matchesFlexibleSearch(searchQuery, [
          c.name,
          c.gstin,
          ...c.invoices.flatMap((i) => [i.id, i.poNumber]),
          ...c.quotations.flatMap((q) => [q.id, q.rgpNo, q.poNumber, q.linkedInvoiceNo]),
          ...c.cashBills.flatMap((cb) => [cb.id, cb.phone, cb.paymentMode]),
          ...c.deliveryChallans.flatMap((dc) => [dc.id, dc.rgpNo]),
        ])
      );
    }

    return [...list].sort((a, b) => {
      if (sortBy === 'pending_amount') {
        if (b.totalPendingAmount !== a.totalPendingAmount) {
          return b.totalPendingAmount - a.totalPendingAmount;
        }
        return b.totalRecords - a.totalRecords;
      }
      if (sortBy === 'records') {
        return b.totalRecords - a.totalRecords;
      }
      return a.name.localeCompare(b.name);
    });
  }, [companies, activeFilter, searchQuery, sortBy]);

  const globalTotals = useMemo(() => {
    return companies.reduce(
      (acc, c) => {
        acc.pendingInvCount += c.pendingInvoices.length;
        acc.pendingInvAmount += c.pendingInvoiceAmount;
        acc.pendingCbCount += c.pendingCashBills.length;
        acc.pendingCbAmount += c.pendingCashBillAmount;
        acc.quotCount += c.quotations.length;
        acc.dcCount += c.deliveryChallans.length;
        return acc;
      },
      {
        pendingInvCount: 0,
        pendingInvAmount: 0,
        pendingCbCount: 0,
        pendingCbAmount: 0,
        quotCount: 0,
        dcCount: 0,
      }
    );
  }, [companies]);

  const getActiveTab = (company: CompanyGroup) => {
    if (activeTabByCompany[company.key]) return activeTabByCompany[company.key];
    if (company.pendingInvoices.length > 0 || company.invoices.length > 0) return 'invoices';
    if (company.quotations.length > 0) return 'quotations';
    if (company.cashBills.length > 0) return 'cashBills';
    return 'deliveryChallans';
  };

  const handleExportAllCompanies = () => {
    try {
      const rows = filteredCompanies.map((c, idx) => ({
        'S.No': idx + 1,
        'Company Name': c.name,
        'GSTIN': c.gstin || '-',
        'Pending Invoices': c.pendingInvoices.length,
        'Pending Invoice Amount (₹)': Number(c.pendingInvoiceAmount.toFixed(2)),
        'Total Invoices': c.invoices.length,
        'Quotations (Total)': c.quotations.length,
        'Quotations (Pending)': c.pendingQuotations.length,
        'Cash Bills (Total)': c.cashBills.length,
        'Cash Bills (Pending)': c.pendingCashBills.length,
        'Pending Cash Bill Amount (₹)': Number(c.pendingCashBillAmount.toFixed(2)),
        'Total Pending Dues (₹)': Number(c.totalPendingAmount.toFixed(2)),
        'Delivery Challans': c.deliveryChallans.length,
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [
        { wch: 6 }, { wch: 38 }, { wch: 18 }, { wch: 16 }, { wch: 24 },
        { wch: 14 }, { wch: 16 }, { wch: 18 }, { wch: 16 }, { wch: 18 },
        { wch: 24 }, { wch: 22 }, { wch: 16 }
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Company Summary');
      const dateStr = new Date().toISOString().split('T')[0];
      XLSX.writeFile(wb, `Company_Wise_Summary_${dateStr}.xlsx`);
    } catch (e: any) {
      alert('Failed to export summary: ' + e.message);
    }
  };

  const handleExportSingleCompany = (company: CompanyGroup) => {
    try {
      const wb = XLSX.utils.book_new();
      if (company.invoices.length > 0) {
        const invRows = company.invoices.map((i, idx) => ({
          'S.No': idx + 1,
          'Invoice No': i.id,
          'Date': i.date,
          'Due Date': i.dueDate || '-',
          'PO Number': i.poNumber || '-',
          'Amount (₹)': Number(i.amount || 0),
          'Status': i.status || 'Pending',
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(invRows), 'Invoices');
      }
      if (company.quotations.length > 0) {
        const qRows = company.quotations.map((q, idx) => ({
          'S.No': idx + 1,
          'Quotation No': q.id,
          'Date': q.date,
          'RGP No': q.rgpNo || '-',
          'Amount (₹)': Number(q.amount || 0),
          'Status': q.status || 'Pending',
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(qRows), 'Quotations');
      }
      if (company.cashBills.length > 0) {
        const cbRows = company.cashBills.map((cb, idx) => ({
          'S.No': idx + 1,
          'Bill No': cb.id,
          'Date': cb.date,
          'Payment Mode': cb.paymentMode || 'None',
          'Amount (₹)': Number(cb.amount || 0),
          'Status': cb.status || 'Pending',
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cbRows), 'Cash Bills');
      }
      if (company.deliveryChallans.length > 0) {
        const dcRows = company.deliveryChallans.map((dc, idx) => ({
          'S.No': idx + 1,
          'DC No': dc.id,
          'DC Date': dc.date,
          'RGP No': dc.rgpNo || '-',
          'RGP Date': dc.rgpDate || '-',
          'Quotation Raised': dc.quotationRaised || 'No',
          'Status': dc.status || 'Pending',
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dcRows), 'Delivery Challans');
      }
      const safeName = company.name.replace(/[/\\?%*:|"<>]/g, '_').slice(0, 40);
      XLSX.writeFile(wb, `${safeName}_Records.xlsx`);
    } catch (e: any) {
      alert('Failed to export company records: ' + e.message);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 font-sans pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 md:px-8 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors shadow-xs"
              title="Back to Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
                <Building2 className="w-6 h-6 text-blue-600" />
                <span>Company-Wise Accounts & Documents</span>
              </h1>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                View pending bills, quotations, cash bills, and delivery challans grouped by company
              </p>
            </div>
          </div>

          <button
            onClick={handleExportAllCompanies}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition-colors cursor-pointer self-start sm:self-auto"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export Summary Excel ({filteredCompanies.length})</span>
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Companies</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{companies.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Active across all modules</div>
          </div>

          <div className="bg-white rounded-xl border border-red-200/80 p-4 shadow-xs">
            <div className="text-[11px] font-bold text-red-600 uppercase tracking-wider">Pending GST Invoices</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              ₹{globalTotals.pendingInvAmount.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-red-600 font-semibold mt-0.5">
              {globalTotals.pendingInvCount} unpaid invoices
            </div>
          </div>

          <div className="bg-white rounded-xl border border-amber-200/80 p-4 shadow-xs">
            <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Pending Cash Bills</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              ₹{globalTotals.pendingCbAmount.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-amber-700 font-semibold mt-0.5">
              {globalTotals.pendingCbCount} pending cash bills
            </div>
          </div>

          <div className="bg-white rounded-xl border border-purple-200/80 p-4 shadow-xs">
            <div className="text-[11px] font-bold text-purple-700 uppercase tracking-wider">Quotations & DCs</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              {globalTotals.quotCount} <span className="text-sm font-bold text-slate-400">/</span> {globalTotals.dcCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Quotations / Delivery Challans</div>
          </div>
        </div>

        {/* Search + Filter Toolbar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Company Name, GSTIN, Invoice No, PO, RGP No, or Cash Bill..."
                className="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[11px] font-bold text-slate-500 uppercase">Sort:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
              >
                <option value="pending_amount">Highest Pending Dues</option>
                <option value="records">Most Records</option>
                <option value="name">Company Name (A-Z)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {[
              { id: 'all', label: `All Companies (${companies.length})` },
              { id: 'pending_bills', label: 'Has Pending Bills' },
              { id: 'quotations', label: 'Has Quotations' },
              { id: 'cash_bills', label: 'Has Cash Bills' },
              { id: 'delivery_challans', label: 'Has Delivery Challans' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveFilter(tab.id as any)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  activeFilter === tab.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Company Cards List */}
        <div className="space-y-3">
          {filteredCompanies.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 text-sm font-medium">
              No companies found matching your filters.
            </div>
          ) : (
            filteredCompanies.map((company) => {
              const isExpanded = expandedCompany === company.key;
              const activeTab = getActiveTab(company);
              const baseInvoices = pendingOnlyInvoices ? company.pendingInvoices : company.invoices;
              const displayedInvoices = innerSearch.trim()
                ? baseInvoices.filter((inv) =>
                    matchesFlexibleSearch(innerSearch, [inv.id, inv.date, inv.dueDate, inv.poNumber, inv.amount, inv.status])
                  )
                : baseInvoices;
              const displayedQuotations = innerSearch.trim()
                ? company.quotations.filter((q) =>
                    matchesFlexibleSearch(innerSearch, [q.id, q.date, q.rgpNo, q.poNumber, q.linkedInvoiceNo, q.amount, q.status])
                  )
                : company.quotations;
              const displayedCashBills = innerSearch.trim()
                ? company.cashBills.filter((cb) =>
                    matchesFlexibleSearch(innerSearch, [cb.id, cb.date, cb.phone, cb.paymentMode, cb.amount, cb.status])
                  )
                : company.cashBills;
              const displayedDCs = innerSearch.trim()
                ? company.deliveryChallans.filter((dc) =>
                    matchesFlexibleSearch(innerSearch, [dc.id, dc.date, dc.rgpNo, dc.rgpDate, dc.quotationRaised, dc.status])
                  )
                : company.deliveryChallans;

              return (
                <div
                  key={company.key}
                  className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden transition-all"
                >
                  {/* Company Header Row */}
                  <div
                    onClick={() => {
                      setExpandedCompany(isExpanded ? null : company.key);
                      setInnerSearch('');
                    }}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h2 className="text-sm sm:text-base font-extrabold text-slate-900 break-words">
                          {company.name}
                        </h2>
                        {company.gstin && (
                          <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                            GSTIN: {company.gstin}
                          </span>
                        )}
                      </div>

                      {/* 4 Module Pills */}
                      <div className="flex flex-wrap items-center gap-2 mt-2.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            company.pendingInvoices.length > 0
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          <FileText className="w-3 h-3" />
                          {company.pendingInvoices.length > 0
                            ? `${company.pendingInvoices.length} Pending Inv (₹${company.pendingInvoiceAmount.toLocaleString('en-IN')})`
                            : `${company.invoices.length} Inv (All Cleared)`}
                        </span>

                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                          <Quote className="w-3 h-3" />
                          {company.quotations.length} Quotations
                          {company.pendingQuotations.length > 0 && ` (${company.pendingQuotations.length} Pending)`}
                        </span>

                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <Receipt className="w-3 h-3" />
                          {company.cashBills.length} Cash Bills
                          {company.pendingCashBills.length > 0 &&
                            ` (${company.pendingCashBills.length} Pending · ₹${company.pendingCashBillAmount.toLocaleString('en-IN')})`}
                        </span>

                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                          <Truck className="w-3 h-3" />
                          {company.deliveryChallans.length} DCs
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <div className="text-left lg:text-right">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Total Pending Dues
                        </div>
                        <div
                          className={`text-lg font-extrabold tabular-nums ${
                            company.totalPendingAmount > 0 ? 'text-red-600' : 'text-emerald-600'
                          }`}
                        >
                          ₹{company.totalPendingAmount.toLocaleString('en-IN')}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleExportSingleCompany(company);
                        }}
                        title="Export all records for this company to Excel"
                        className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors cursor-pointer"
                      >
                        <FileSpreadsheet className="w-4 h-4" />
                      </button>

                      <div className="p-2 rounded-xl bg-slate-100 text-slate-600">
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </div>
                    </div>
                  </div>

                  {/* Expanded Detail Tabs */}
                  {isExpanded && (
                    <div className="border-t border-slate-200 bg-slate-50/70">
                      {/* Tab Bar + Inside-Company Search */}
                      <div className="px-5 pt-3 pb-3 border-b border-slate-200 bg-white space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              {
                                id: 'invoices',
                                label: `Invoices (${company.invoices.length})`,
                                badge: company.pendingInvoices.length > 0 ? `${company.pendingInvoices.length} Pending` : undefined,
                              },
                              { id: 'quotations', label: `Quotations (${company.quotations.length})` },
                              { id: 'cashBills', label: `Cash Bills (${company.cashBills.length})` },
                              { id: 'deliveryChallans', label: `Delivery Challans (${company.deliveryChallans.length})` },
                            ].map((t) => (
                              <button
                                key={t.id}
                                onClick={() =>
                                  setActiveTabByCompany((prev) => ({ ...prev, [company.key]: t.id as any }))
                                }
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                                  activeTab === t.id
                                    ? 'bg-slate-900 text-white shadow-xs'
                                    : 'text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                <span>{t.label}</span>
                                {t.badge && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-red-500 text-white">
                                    {t.badge}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>

                          {activeTab === 'invoices' && (
                            <button
                              onClick={() => setPendingOnlyInvoices((v) => !v)}
                              className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                                pendingOnlyInvoices
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-white text-slate-600 border-slate-200'
                              }`}
                            >
                              {pendingOnlyInvoices ? 'Showing Pending Only (Show All)' : 'Showing All Invoices (Pending Only)'}
                            </button>
                          )}
                        </div>

                        {/* Search inside this company's entries */}
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={innerSearch}
                            onChange={(e) => setInnerSearch(e.target.value)}
                            placeholder={`Search inside ${company.name} (ID, RGP No, PO No, Date, Amount, Status)...`}
                            className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                          />
                          {innerSearch && (
                            <button
                              type="button"
                              onClick={() => setInnerSearch('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Tab Content Table */}
                      <div className="overflow-x-auto max-h-[420px] overflow-y-auto bg-white">
                        {activeTab === 'invoices' && (
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase sticky top-0 z-10">
                              <tr>
                                <th className="px-5 py-2.5">Invoice No</th>
                                <th className="px-5 py-2.5">Date</th>
                                <th className="px-5 py-2.5">Due Date</th>
                                <th className="px-5 py-2.5">PO Number</th>
                                <th className="px-5 py-2.5 text-right">Amount</th>
                                <th className="px-5 py-2.5 text-center">Status</th>
                                <th className="px-5 py-2.5 text-center">Open</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {displayedInvoices.length === 0 ? (
                                <tr>
                                  <td colSpan={7} className="px-5 py-6 text-center text-slate-400">
                                    {pendingOnlyInvoices ? 'No pending invoices for this company.' : 'No invoices found.'}
                                  </td>
                                </tr>
                              ) : (
                                displayedInvoices.map((inv, i) => (
                                  <tr key={`${inv.id}-${i}`} className="hover:bg-slate-50">
                                    <td className="px-5 py-2.5 font-mono font-bold text-blue-700">#{inv.id}</td>
                                    <td className="px-5 py-2.5 text-slate-600">{inv.date}</td>
                                    <td className="px-5 py-2.5 text-slate-500">{inv.dueDate || '—'}</td>
                                    <td className="px-5 py-2.5 text-slate-600">{inv.poNumber || '—'}</td>
                                    <td className="px-5 py-2.5 text-right font-bold text-slate-900">
                                      ₹{Number(inv.amount || 0).toLocaleString('en-IN')}
                                    </td>
                                    <td className="px-5 py-2.5 text-center">
                                      <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                          isStatusCleared(inv.status)
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                                        }`}
                                      >
                                        {isStatusCleared(inv.status) ? (
                                          <CheckCircle2 className="w-3 h-3" />
                                        ) : (
                                          <AlertCircle className="w-3 h-3" />
                                        )}
                                        {inv.status || 'Pending'}
                                      </span>
                                    </td>
                                    <td className="px-5 py-2.5 text-center">
                                      <Link
                                        href={`/invoices/new?edit=${encodeURIComponent(inv.id)}`}
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                                      >
                                        <span>Edit</span>
                                        <ExternalLink className="w-3 h-3" />
                                      </Link>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        )}

                        {activeTab === 'quotations' && (
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase sticky top-0 z-10">
                              <tr>
                                <th className="px-5 py-2.5">Quotation No</th>
                                <th className="px-5 py-2.5">Date</th>
                                <th className="px-5 py-2.5">RGP No</th>
                                <th className="px-5 py-2.5">PO / Linked Inv</th>
                                <th className="px-5 py-2.5 text-right">Amount</th>
                                <th className="px-5 py-2.5 text-center">Status</th>
                                <th className="px-5 py-2.5 text-center">Open</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {displayedQuotations.length === 0 ? (
                                <tr>
                                  <td colSpan={7} className="px-5 py-6 text-center text-slate-400">
                                    No quotations matching your search for this company.
                                  </td>
                                </tr>
                              ) : (
                                displayedQuotations.map((q, i) => (
                                  <tr key={`${q.id}-${i}`} className="hover:bg-slate-50">
                                    <td className="px-5 py-2.5 font-mono font-bold text-purple-700">#{q.id}</td>
                                    <td className="px-5 py-2.5 text-slate-600">{q.date}</td>
                                    <td className="px-5 py-2.5 text-slate-600">{q.rgpNo || '—'}</td>
                                    <td className="px-5 py-2.5 text-slate-600">
                                      {[q.poNumber && `PO: ${q.poNumber}`, q.linkedInvoiceNo && `Inv: ${q.linkedInvoiceNo}`]
                                        .filter(Boolean)
                                        .join(' · ') || '—'}
                                    </td>
                                    <td className="px-5 py-2.5 text-right font-bold text-slate-900">
                                      ₹{Number(q.amount || 0).toLocaleString('en-IN')}
                                    </td>
                                    <td className="px-5 py-2.5 text-center">
                                      <span
                                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                          isStatusCleared(q.status)
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                                        }`}
                                      >
                                        {q.status || 'Pending'}
                                      </span>
                                    </td>
                                    <td className="px-5 py-2.5 text-center">
                                      <Link
                                        href={`/quotations/new?edit=${encodeURIComponent(q.id)}`}
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-600 hover:underline"
                                      >
                                        <span>Edit</span>
                                        <ExternalLink className="w-3 h-3" />
                                      </Link>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        )}

                        {activeTab === 'cashBills' && (
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase sticky top-0 z-10">
                              <tr>
                                <th className="px-5 py-2.5">Bill No</th>
                                <th className="px-5 py-2.5">Date</th>
                                <th className="px-5 py-2.5">Phone</th>
                                <th className="px-5 py-2.5 text-center">Payment Mode</th>
                                <th className="px-5 py-2.5 text-right">Amount</th>
                                <th className="px-5 py-2.5 text-center">Status</th>
                                <th className="px-5 py-2.5 text-center">Open</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {displayedCashBills.length === 0 ? (
                                <tr>
                                  <td colSpan={7} className="px-5 py-6 text-center text-slate-400">
                                    No cash bills matching your search for this company.
                                  </td>
                                </tr>
                              ) : (
                                displayedCashBills.map((cb, i) => (
                                  <tr key={`${cb.id}-${i}`} className="hover:bg-slate-50">
                                    <td className="px-5 py-2.5 font-mono font-bold text-emerald-700">{cb.id}</td>
                                    <td className="px-5 py-2.5 text-slate-600">{cb.date}</td>
                                    <td className="px-5 py-2.5 text-slate-500">{cb.phone || '—'}</td>
                                    <td className="px-5 py-2.5 text-center">{cb.paymentMode || 'None'}</td>
                                    <td className="px-5 py-2.5 text-right font-bold text-slate-900">
                                      ₹{Number(cb.amount || 0).toLocaleString('en-IN')}
                                    </td>
                                    <td className="px-5 py-2.5 text-center">
                                      <span
                                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                          cb.status === 'Paid'
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                                        }`}
                                      >
                                        {cb.status || 'Pending'}
                                      </span>
                                    </td>
                                    <td className="px-5 py-2.5 text-center">
                                      <Link
                                        href={`/cash-bills/new?edit=${encodeURIComponent(cb.id)}`}
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 hover:underline"
                                      >
                                        <span>Edit</span>
                                        <ExternalLink className="w-3 h-3" />
                                      </Link>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        )}

                        {activeTab === 'deliveryChallans' && (
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase sticky top-0 z-10">
                              <tr>
                                <th className="px-5 py-2.5">DC No</th>
                                <th className="px-5 py-2.5">DC Date</th>
                                <th className="px-5 py-2.5">RGP / Gatepass No</th>
                                <th className="px-5 py-2.5">RGP Date</th>
                                <th className="px-5 py-2.5 text-center">Quotation Raised</th>
                                <th className="px-5 py-2.5 text-center">Status</th>
                                <th className="px-5 py-2.5 text-center">Open</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {displayedDCs.length === 0 ? (
                                <tr>
                                  <td colSpan={7} className="px-5 py-6 text-center text-slate-400">
                                    No delivery challans matching your search for this company.
                                  </td>
                                </tr>
                              ) : (
                                displayedDCs.map((dc, i) => (
                                  <tr key={`${dc.id}-${i}`} className="hover:bg-slate-50">
                                    <td className="px-5 py-2.5 font-mono font-bold text-amber-700">#{dc.id}</td>
                                    <td className="px-5 py-2.5 text-slate-600">{dc.date}</td>
                                    <td className="px-5 py-2.5 text-slate-700 font-semibold">{dc.rgpNo || '—'}</td>
                                    <td className="px-5 py-2.5 text-slate-500">{dc.rgpDate || '—'}</td>
                                    <td className="px-5 py-2.5 text-center">{dc.quotationRaised || 'No'}</td>
                                    <td className="px-5 py-2.5 text-center">
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                        {dc.status || 'Pending'}
                                      </span>
                                    </td>
                                    <td className="px-5 py-2.5 text-center">
                                      <Link
                                        href={`/delivery-challan?edit=${encodeURIComponent(dc.id)}`}
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 hover:underline"
                                      >
                                        <span>Edit</span>
                                        <ExternalLink className="w-3 h-3" />
                                      </Link>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
