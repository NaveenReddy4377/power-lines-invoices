'use client';

import { useState, useMemo, useEffect } from 'react';
import { 
  Search, 
  X, 
  Filter, 
  Calendar, 
  ChevronRight, 
  ChevronLeft, 
  ChevronDown,
  Edit3, 
  FileText, 
  Quote, 
  ArrowRight,
  Monitor,
  LayoutGrid,
  List as ListIcon,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Truck,
  FileSpreadsheet,
  Image as ImageIcon,
  ExternalLink,
  Download,
  Sparkles,
  ArrowUpDown,
  Receipt,
  RefreshCw
} from 'lucide-react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import { updateRecordStatus, syncInvoiceStatusesFromGoogleSheets, loadInvoice, loadQuotation, loadDeliveryChallan, loadCashBill } from '@/app/actions';
import InvoicePreview from '@/components/InvoicePreview';
import QuotationPreview from '@/components/QuotationPreview';
import DeliveryChallanPreview from '@/components/DeliveryChallanPreview';
import CashBillPreview from '@/components/CashBillPreview';

export interface Record {
  id: string;
  date: string;
  customer: string;
  amount: number;
  status: 'Pending' | 'Cleared';
  dueDate?: string;
  gstin?: string;
  sumTotal?: number;
  cgst?: number;
  sgst?: number;
  poNumber?: string;
  poDate?: string;
  validUntil?: string;
  rgpNo?: string;
  rgpDate?: string;
  linkedInvoiceNo?: string;
  clearanceDetails?: {
    paymentMode?: string;
    transactionRef?: string;
    clearedDate?: string;
    poNumber?: string;
    invoiceNo?: string;
    remarks?: string;
  } | null;
}

export interface DeliveryChallanRecord {
  id: string;
  date: string;
  customer: string;
  rgpNo?: string;
  rgpDate?: string;
  quotationRaised?: string;
  type?: string;
  status?: string;
  rgpPhotoUrl?: string;
  rawData?: any;
}

export interface CashBillRecord {
  id: string;
  date: string;
  customer: string;
  phone?: string;
  paymentMode?: string;
  amount: number;
  status?: string;
  rawData?: any;
}

export function isStatusCleared(status?: string): boolean {
  if (!status) return false;
  const s = status.trim().toLowerCase();
  return s === 'cleared' || s === 'paid' || s === 'cleared / paid';
}

function isOverdue(r: any) {
  if (isStatusCleared(r.status) || !r.dueDate) return false;
  const due = new Date(r.dueDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return due < today;
}

interface DashboardManagerProps {
  invoices: Record[];
  quotations: Record[];
  deliveryChallans?: DeliveryChallanRecord[];
  cashBills?: CashBillRecord[];
}

export default function DashboardManager({ invoices, quotations, deliveryChallans = [], cashBills = [] }: DashboardManagerProps) {
  const [invoicesState, setInvoicesState] = useState<Record[]>(invoices);
  const [quotationsState, setQuotationsState] = useState<Record[]>(quotations);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [viewAllType, setViewAllType] = useState<'invoices' | 'quotations' | 'deliveryChallans' | 'cashBills' | null>(null);
  const [clearModal, setClearModal] = useState<{
    type: 'invoices' | 'quotations';
    record: Record;
    paymentMode: string;
    transactionRef: string;
    clearedDate: string;
    poNumber: string;
    invoiceNo: string;
    remarks: string;
  } | null>(null);
  const [isSavingClearance, setIsSavingClearance] = useState(false);

  useEffect(() => {
    setInvoicesState(invoices);
  }, [invoices]);

  useEffect(() => {
    setQuotationsState(quotations);
  }, [quotations]);
  
  // Filtering states for Invoices & Quotations
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'this_month' | 'last_month' | 'this_fy' | 'overdue' | 'custom'>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Pending' | 'Cleared'>('all');
  
  // Delivery Challan search & filter state
  const [dcSearchQuery, setDcSearchQuery] = useState('');
  const [dcDateFilter, setDcDateFilter] = useState<'all' | 'this_month' | 'last_month'>('all');

  // Dedicated Export Hub Modal state
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportModalTab, setExportModalTab] = useState<'invoices' | 'quotations' | 'deliveryChallans' | 'all'>('invoices');
  const [exportModalDatePreset, setExportModalDatePreset] = useState<'all' | 'this_month' | 'last_month' | 'this_fy' | 'custom'>('all');
  const [exportModalStartDate, setExportModalStartDate] = useState('');
  const [exportModalEndDate, setExportModalEndDate] = useState('');
  const [exportModalStatus, setExportModalStatus] = useState<'all' | 'Pending' | 'Cleared'>('all');
  const [exportModalSearch, setExportModalSearch] = useState('');

  // Single document download states
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [activeDownload, setActiveDownload] = useState<{
    id: string;
    type: 'invoices' | 'quotations' | 'deliveryChallans' | 'cashBills';
    data: any;
  } | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutsideClick = () => setOpenMenuId(null);
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, [openMenuId]);

  function matchesFlexibleSearch(query: string, fields: Array<string | number | undefined | null>): boolean {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return true;

    const fieldStrings = fields
      .filter((f) => f !== null && f !== undefined && f !== '')
      .map((f) => String(f).toLowerCase());

    const rawText = fieldStrings.join(' ');

    // 1. Direct substring match inside any individual field
    if (fieldStrings.some((f) => f.includes(trimmed))) return true;

    // 2. Space & symbol-stripped match within any individual field (e.g. "UNIT - 1" matches "UNIT-1" / "UNIT1")
    const compactQuery = trimmed.replace(/[^a-z0-9]/g, '');
    if (compactQuery && fieldStrings.some((f) => f.replace(/[^a-z0-9]/g, '').includes(compactQuery))) {
      return true;
    }

    // 3. Tokenized match across fields (handles reordered/skipped words, while keeping single digits like "1" exact)
    const spacedText = ' ' + rawText.replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
    const compactText = rawText.replace(/[^a-z0-9]/g, '');
    const tokens = trimmed.replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);

    if (
      tokens.length > 0 &&
      tokens.every((tok) => {
        if (/^\d$/.test(tok)) {
          // Single-digit numbers (e.g. Unit "1", "2", "3") must match as a standalone token, not inside GSTIN/dates
          return spacedText.includes(` ${tok} `);
        }
        return rawText.includes(tok) || spacedText.includes(` ${tok} `) || compactText.includes(tok);
      })
    ) {
      return true;
    }

    return false;
  }

  // Filtering implementation
  function filterRecords(
    records: Record[], 
    query: string, 
    dateF: string, 
    statusF: string, 
    startD?: string, 
    endD?: string
  ) {
    let filtered = records;
    
    if (query && query.trim()) {
      filtered = filtered.filter(r =>
        matchesFlexibleSearch(query, [
          r.id,
          r.customer,
          r.gstin,
          r.poNumber,
          r.rgpNo,
          r.linkedInvoiceNo,
          r.clearanceDetails?.paymentMode,
          r.clearanceDetails?.transactionRef,
          r.clearanceDetails?.poNumber,
          r.clearanceDetails?.invoiceNo,
          r.clearanceDetails?.remarks,
          r.date,
          r.amount,
          r.status
        ])
      );
    }

    if (statusF !== 'all') {
      filtered = filtered.filter(r => {
        if (statusF === 'Cleared') return isStatusCleared(r.status);
        if (statusF === 'Pending') return !isStatusCleared(r.status);
        return true;
      });
    }

    if (dateF === 'overdue') {
      filtered = filtered.filter(r => isOverdue(r));
    } else if (dateF === 'custom') {
      if (startD) {
        filtered = filtered.filter(r => r.date >= startD);
      }
      if (endD) {
        filtered = filtered.filter(r => r.date <= endD);
      }
    } else if (dateF === 'this_fy') {
      const now = new Date();
      const currentYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      const startFY = `${currentYear}-04-01`;
      const endFY = `${currentYear + 1}-03-31`;
      filtered = filtered.filter(r => r.date >= startFY && r.date <= endFY);
    } else if (dateF !== 'all') {
      const now = new Date();
      const thisMonth = now.getMonth();
      const thisYear = now.getFullYear();

      filtered = filtered.filter(r => {
        const d = new Date(r.date);
        if (isNaN(d.getTime())) return true;
        
        if (dateF === 'this_month') {
          return d.getMonth() === thisMonth && d.getFullYear() === thisYear;
        }
        if (dateF === 'last_month') {
          const lastMonth = thisMonth === 0 ? 11 : thisMonth - 1;
          const lastMonthYear = thisMonth === 0 ? thisYear - 1 : thisYear;
          return d.getMonth() === lastMonth && d.getFullYear() === lastMonthYear;
        }
        return true;
      });
    }

    return filtered;
  }

  const filteredInvoices = useMemo(() => {
    return filterRecords(invoicesState, searchQuery, dateFilter, statusFilter, customStartDate, customEndDate);
  }, [invoicesState, searchQuery, dateFilter, statusFilter, customStartDate, customEndDate]);

  const filteredQuotations = useMemo(() => {
    return filterRecords(quotationsState, searchQuery, dateFilter, statusFilter, customStartDate, customEndDate);
  }, [quotationsState, searchQuery, dateFilter, statusFilter, customStartDate, customEndDate]);

  const filteredDeliveryChallans = useMemo(() => {
    let filtered = deliveryChallans;
    if (dcSearchQuery && dcSearchQuery.trim()) {
      filtered = filtered.filter(dc =>
        matchesFlexibleSearch(dcSearchQuery, [
          dc.id,
          dc.customer,
          dc.rgpNo,
          dc.rgpDate,
          dc.date,
          dc.status
        ])
      );
    }
    if (dcDateFilter !== 'all') {
      const now = new Date();
      const thisMonth = now.getMonth();
      const thisYear = now.getFullYear();

      filtered = filtered.filter(dc => {
        const d = new Date(dc.date);
        if (isNaN(d.getTime())) return true;
        
        if (dcDateFilter === 'this_month') {
          return d.getMonth() === thisMonth && d.getFullYear() === thisYear;
        }
        if (dcDateFilter === 'last_month') {
          const lastMonth = thisMonth === 0 ? 11 : thisMonth - 1;
          const lastMonthYear = thisMonth === 0 ? thisYear - 1 : thisYear;
          return d.getMonth() === lastMonth && d.getFullYear() === lastMonthYear;
        }
        return true;
      });
    }
    return filtered;
  }, [deliveryChallans, dcSearchQuery, dcDateFilter]);

  // Total amounts of filtered sets
  const filteredInvoicesTotal = useMemo(() => {
    return filteredInvoices.reduce((sum, inv) => sum + (inv.amount || 0), 0);
  }, [filteredInvoices]);

  const filteredQuotationsTotal = useMemo(() => {
    return filteredQuotations.reduce((sum, q) => sum + (q.amount || 0), 0);
  }, [filteredQuotations]);

  // ────────────────────── EXCEL EXPORT HANDLERS ──────────────────────

  const handleExportInvoicesExcel = (recordsToExport = filteredInvoices, customLabel = '') => {
    try {
      if (recordsToExport.length === 0) {
        alert('No invoice records found matching your filters to export.');
        return;
      }

      let totalTaxable = 0;
      let totalCgst = 0;
      let totalSgst = 0;
      let totalGrand = 0;

      const excelRows: any[] = recordsToExport.map((inv, idx) => {
        const grandTot = inv.amount || 0;
        const subTot = inv.sumTotal !== undefined ? inv.sumTotal : Math.round((grandTot / 1.18) * 100) / 100;
        const cgstVal = inv.cgst !== undefined ? inv.cgst : Math.round((subTot * 0.09) * 100) / 100;
        const sgstVal = inv.sgst !== undefined ? inv.sgst : Math.round((subTot * 0.09) * 100) / 100;

        totalTaxable += subTot;
        totalCgst += cgstVal;
        totalSgst += sgstVal;
        totalGrand += grandTot;

        return {
          'S.No': idx + 1,
          'Invoice No': inv.id,
          'Invoice Date': inv.date,
          'Due Date': inv.dueDate || '-',
          'Customer / Party Name': inv.customer || '',
          'GSTIN': inv.gstin || '',
          'PO Number': inv.poNumber || '-',
          'PO Date': inv.poDate || '-',
          'Taxable Value (₹)': Number(subTot.toFixed(2)),
          'CGST 9% (₹)': Number(cgstVal.toFixed(2)),
          'SGST 9% (₹)': Number(sgstVal.toFixed(2)),
          'Grand Total (₹)': Number(grandTot.toFixed(2)),
          'Payment Status': inv.status || 'Pending'
        };
      });

      // Total summary row
      excelRows.push({
        'S.No': '' as any,
        'Invoice No': 'TOTAL',
        'Invoice Date': '',
        'Due Date': '',
        'Customer / Party Name': `${recordsToExport.length} INVOICES`,
        'GSTIN': '',
        'PO Number': '',
        'PO Date': '',
        'Taxable Value (₹)': Number(totalTaxable.toFixed(2)),
        'CGST 9% (₹)': Number(totalCgst.toFixed(2)),
        'SGST 9% (₹)': Number(totalSgst.toFixed(2)),
        'Grand Total (₹)': Number(totalGrand.toFixed(2)),
        'Payment Status': ''
      });

      const worksheet = XLSX.utils.json_to_sheet(excelRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Invoices');

      worksheet['!cols'] = [
        { wch: 6 },  // S.No
        { wch: 16 }, // Invoice No
        { wch: 14 }, // Date
        { wch: 14 }, // Due Date
        { wch: 38 }, // Customer
        { wch: 18 }, // GSTIN
        { wch: 18 }, // PO Number
        { wch: 13 }, // PO Date
        { wch: 18 }, // Taxable Value
        { wch: 14 }, // CGST
        { wch: 14 }, // SGST
        { wch: 18 }, // Grand Total
        { wch: 16 }  // Payment Status
      ];

      const dateStr = new Date().toISOString().split('T')[0];
      const tag = customLabel ? `_${customLabel}` : (dateFilter !== 'all' ? `_${dateFilter}` : '');
      XLSX.writeFile(workbook, `Invoices_Export${tag}_${dateStr}.xlsx`);
    } catch (err: any) {
      alert('Failed to export Invoices to Excel: ' + err.message);
    }
  };

  const handleExportQuotationsExcel = (recordsToExport = filteredQuotations, customLabel = '') => {
    try {
      if (recordsToExport.length === 0) {
        alert('No quotation records found matching your filters to export.');
        return;
      }

      let totalTaxable = 0;
      let totalCgst = 0;
      let totalSgst = 0;
      let totalGrand = 0;

      const excelRows: any[] = recordsToExport.map((q, idx) => {
        const grandTot = q.amount || 0;
        const subTot = q.sumTotal !== undefined ? q.sumTotal : Math.round((grandTot / 1.18) * 100) / 100;
        const cgstVal = q.cgst !== undefined ? q.cgst : Math.round((subTot * 0.09) * 100) / 100;
        const sgstVal = q.sgst !== undefined ? q.sgst : Math.round((subTot * 0.09) * 100) / 100;

        totalTaxable += subTot;
        totalCgst += cgstVal;
        totalSgst += sgstVal;
        totalGrand += grandTot;

        return {
          'S.No': idx + 1,
          'Quotation No': q.id,
          'Quotation Date': q.date,
          'Valid Until': q.validUntil || '-',
          'Customer / Party Name': q.customer || '',
          'GSTIN': q.gstin || '',
          'RGP / Gatepass No': q.rgpNo || '-',
          'RGP Date': q.rgpDate || '-',
          'Estimated Subtotal (₹)': Number(subTot.toFixed(2)),
          'CGST 9% (₹)': Number(cgstVal.toFixed(2)),
          'SGST 9% (₹)': Number(sgstVal.toFixed(2)),
          'Grand Total (₹)': Number(grandTot.toFixed(2)),
          'Status': q.status || 'Pending'
        };
      });

      // Total summary row
      excelRows.push({
        'S.No': '' as any,
        'Quotation No': 'TOTAL',
        'Quotation Date': '',
        'Valid Until': '',
        'Customer / Party Name': `${recordsToExport.length} QUOTATIONS`,
        'GSTIN': '',
        'RGP / Gatepass No': '',
        'RGP Date': '',
        'Estimated Subtotal (₹)': Number(totalTaxable.toFixed(2)),
        'CGST 9% (₹)': Number(totalCgst.toFixed(2)),
        'SGST 9% (₹)': Number(totalSgst.toFixed(2)),
        'Grand Total (₹)': Number(totalGrand.toFixed(2)),
        'Status': ''
      });

      const worksheet = XLSX.utils.json_to_sheet(excelRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Quotations');

      worksheet['!cols'] = [
        { wch: 6 },  // S.No
        { wch: 16 }, // Quotation No
        { wch: 14 }, // Date
        { wch: 14 }, // Valid Until
        { wch: 38 }, // Customer
        { wch: 18 }, // GSTIN
        { wch: 20 }, // RGP No
        { wch: 14 }, // RGP Date
        { wch: 22 }, // Subtotal
        { wch: 14 }, // CGST
        { wch: 14 }, // SGST
        { wch: 18 }, // Grand Total
        { wch: 14 }  // Status
      ];

      const dateStr = new Date().toISOString().split('T')[0];
      const tag = customLabel ? `_${customLabel}` : (dateFilter !== 'all' ? `_${dateFilter}` : '');
      XLSX.writeFile(workbook, `Quotations_Export${tag}_${dateStr}.xlsx`);
    } catch (err: any) {
      alert('Failed to export Quotations to Excel: ' + err.message);
    }
  };

  const handleExportDCExcel = () => {
    try {
      if (filteredDeliveryChallans.length === 0) {
        alert('No delivery challans found matching your filters to export.');
        return;
      }

      const excelRows = filteredDeliveryChallans.map((dc, idx) => ({
        'S.No': idx + 1,
        'DC No': dc.id,
        'DC Date': dc.date,
        'Customer / Party Name': dc.customer || '',
        'RGP / Gatepass No': dc.rgpNo || '',
        'RGP / Gatepass Date': dc.rgpDate || '',
        'Quotation Raised': dc.quotationRaised || 'No',
        'Challan Type': dc.type || 'Returnable',
        'Status': dc.status || 'Pending',
        'RGP Photo URL': dc.rawData?.rgpPhotoUrl || ''
      }));

      const worksheet = XLSX.utils.json_to_sheet(excelRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Delivery Challans');

      worksheet['!cols'] = [
        { wch: 6 }, { wch: 16 }, { wch: 12 }, { wch: 35 }, { wch: 22 },
        { wch: 15 }, { wch: 16 }, { wch: 15 }, { wch: 12 }, { wch: 35 }
      ];

      const dateStr = new Date().toISOString().split('T')[0];
      XLSX.writeFile(workbook, `Delivery_Challans_Filtered_${dateStr}.xlsx`);
    } catch (err: any) {
      alert('Failed to export Excel file: ' + err.message);
    }
  };

  // Export Combined Multi-Sheet Workbook
  const handleExportCombinedExcel = () => {
    try {
      const workbook = XLSX.utils.book_new();

      // Sheet 1: Invoices
      if (filteredInvoices.length > 0) {
        const invRows = filteredInvoices.map((inv, idx) => ({
          'S.No': idx + 1,
          'Invoice No': inv.id,
          'Invoice Date': inv.date,
          'Due Date': inv.dueDate || '-',
          'Customer / Party Name': inv.customer || '',
          'GSTIN': inv.gstin || '',
          'PO Number': inv.poNumber || '-',
          'Grand Total (₹)': inv.amount || 0,
          'Status': inv.status || 'Pending'
        }));
        const invSheet = XLSX.utils.json_to_sheet(invRows);
        invSheet['!cols'] = [{ wch: 6 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 35 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(workbook, invSheet, 'Invoices');
      }

      // Sheet 2: Quotations
      if (filteredQuotations.length > 0) {
        const quotRows = filteredQuotations.map((q, idx) => ({
          'S.No': idx + 1,
          'Quotation No': q.id,
          'Quotation Date': q.date,
          'Valid Until': q.validUntil || '-',
          'Customer / Party Name': q.customer || '',
          'GSTIN': q.gstin || '',
          'RGP No': q.rgpNo || '-',
          'Grand Total (₹)': q.amount || 0,
          'Status': q.status || 'Pending'
        }));
        const quotSheet = XLSX.utils.json_to_sheet(quotRows);
        quotSheet['!cols'] = [{ wch: 6 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 35 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(workbook, quotSheet, 'Quotations');
      }

      // Sheet 3: Delivery Challans
      if (filteredDeliveryChallans.length > 0) {
        const dcRows = filteredDeliveryChallans.map((dc, idx) => ({
          'S.No': idx + 1,
          'DC No': dc.id,
          'DC Date': dc.date,
          'Customer / Party Name': dc.customer || '',
          'RGP No': dc.rgpNo || '',
          'Quotation Raised': dc.quotationRaised || 'No',
          'Status': dc.status || 'Pending'
        }));
        const dcSheet = XLSX.utils.json_to_sheet(dcRows);
        dcSheet['!cols'] = [{ wch: 6 }, { wch: 16 }, { wch: 14 }, { wch: 35 }, { wch: 20 }, { wch: 16 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(workbook, dcSheet, 'Delivery Challans');
      }

      const dateStr = new Date().toISOString().split('T')[0];
      XLSX.writeFile(workbook, `Power_Lines_Complete_Financial_Export_${dateStr}.xlsx`);
    } catch (err: any) {
      alert('Failed to export multi-sheet workbook: ' + err.message);
    }
  };

  const filteredCashBills = useMemo(() => {
    let filtered = cashBills;
    if (searchQuery && searchQuery.trim()) {
      filtered = filtered.filter(cb =>
        matchesFlexibleSearch(searchQuery, [
          cb.id,
          cb.customer,
          cb.phone,
          cb.paymentMode,
          cb.date,
          cb.amount,
          cb.status
        ])
      );
    }
    if (statusFilter !== 'all') {
      filtered = filtered.filter(cb => {
        const isPaid = String(cb.status || '').trim().toLowerCase() === 'paid' || isStatusCleared(cb.status);
        if (statusFilter === 'Cleared') return isPaid;
        if (statusFilter === 'Pending') return !isPaid;
        return true;
      });
    }
    if (dateFilter === 'custom') {
      if (customStartDate) filtered = filtered.filter(cb => cb.date >= customStartDate);
      if (customEndDate) filtered = filtered.filter(cb => cb.date <= customEndDate);
    } else if (dateFilter === 'this_fy') {
      const now = new Date();
      const currentYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      const startFY = `${currentYear}-04-01`;
      const endFY = `${currentYear + 1}-03-31`;
      filtered = filtered.filter(cb => cb.date >= startFY && cb.date <= endFY);
    } else if (dateFilter === 'this_month' || dateFilter === 'last_month') {
      const now = new Date();
      const thisMonth = now.getMonth();
      const thisYear = now.getFullYear();
      filtered = filtered.filter(cb => {
        const d = new Date(cb.date);
        if (isNaN(d.getTime())) return true;
        if (dateFilter === 'this_month') return d.getMonth() === thisMonth && d.getFullYear() === thisYear;
        const lastMonth = thisMonth === 0 ? 11 : thisMonth - 1;
        const lastMonthYear = thisMonth === 0 ? thisYear - 1 : thisYear;
        return d.getMonth() === lastMonth && d.getFullYear() === lastMonthYear;
      });
    }
    return filtered;
  }, [cashBills, searchQuery, statusFilter, dateFilter, customStartDate, customEndDate]);

  const activeRecords = viewAllType === 'invoices' ? filteredInvoices : viewAllType === 'quotations' ? filteredQuotations : [];
  const title = viewAllType === 'invoices' ? 'Invoice Management' : viewAllType === 'quotations' ? 'Quotation History' : viewAllType === 'cashBills' ? 'Cash Bills History' : 'Delivery Challan Management';
  const accentColor = viewAllType === 'invoices' ? 'blue' : viewAllType === 'quotations' ? 'purple' : viewAllType === 'cashBills' ? 'emerald' : 'amber';

  const handleToggleStatus = async (type: 'invoices' | 'quotations', id: string, currentStatus: string) => {
    const isCurrentlyCleared = isStatusCleared(currentStatus);

    // If marking from Pending -> Cleared, open modal to ask for transaction / PO / invoice details
    if (!isCurrentlyCleared) {
      const list = type === 'invoices' ? invoicesState : quotationsState;
      const rec = list.find(r => r.id === id);
      if (rec) {
        setClearModal({
          type,
          record: rec,
          paymentMode: rec.clearanceDetails?.paymentMode || 'NEFT',
          transactionRef: rec.clearanceDetails?.transactionRef || '',
          clearedDate: rec.clearanceDetails?.clearedDate || new Date().toISOString().split('T')[0],
          poNumber: rec.poNumber || rec.clearanceDetails?.poNumber || '',
          invoiceNo: rec.linkedInvoiceNo || rec.clearanceDetails?.invoiceNo || '',
          remarks: rec.clearanceDetails?.remarks || ''
        });
        return;
      }
    }

    const newStatus: 'Cleared' | 'Pending' = isCurrentlyCleared ? 'Pending' : 'Cleared';
    
    // Optimistic update
    if (type === 'invoices') {
      setInvoicesState(prev => prev.map(r => r.id === id ? { ...r, status: newStatus } : r));
    } else {
      setQuotationsState(prev => prev.map(r => r.id === id ? { ...r, status: newStatus } : r));
    }

    try {
      const res = await updateRecordStatus(type, id, newStatus);
      if (!res.success) {
        alert('Failed to update status: ' + res.error);
        // Rollback
        if (type === 'invoices') {
          setInvoicesState(prev => prev.map(r => r.id === id ? { ...r, status: currentStatus as any } : r));
        } else {
          setQuotationsState(prev => prev.map(r => r.id === id ? { ...r, status: currentStatus as any } : r));
        }
      }
    } catch (err: any) {
      alert('Error: ' + err.message);
    }
  };

  const handleConfirmClearance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clearModal) return;

    const { type, record, paymentMode, transactionRef, clearedDate, poNumber, invoiceNo, remarks } = clearModal;
    const clearanceDetails =
      type === 'invoices'
        ? {
            paymentMode: paymentMode.trim(),
            transactionRef: transactionRef.trim(),
            clearedDate: clearedDate.trim(),
            remarks: remarks.trim()
          }
        : {
            poNumber: poNumber.trim(),
            invoiceNo: invoiceNo.trim(),
            clearedDate: clearedDate.trim(),
            remarks: remarks.trim()
          };

    setIsSavingClearance(true);
    try {
      const res = await updateRecordStatus(type, record.id, 'Cleared', clearanceDetails);
      if (res.success) {
        if (type === 'invoices') {
          setInvoicesState(prev =>
            prev.map(r => (r.id === record.id ? { ...r, status: 'Cleared', clearanceDetails } : r))
          );
        } else {
          setQuotationsState(prev =>
            prev.map(r =>
              r.id === record.id
                ? {
                    ...r,
                    status: 'Cleared',
                    clearanceDetails,
                    ...(clearanceDetails.poNumber ? { poNumber: clearanceDetails.poNumber } : {}),
                    ...(clearanceDetails.invoiceNo ? { linkedInvoiceNo: clearanceDetails.invoiceNo } : {})
                  }
                : r
            )
          );
        }
        setClearModal(null);
      } else {
        alert('Failed to mark as Cleared: ' + (res.error || 'Unknown error'));
      }
    } catch (err: any) {
      alert('Error: ' + err.message);
    } finally {
      setIsSavingClearance(false);
    }
  };

  const handleSyncGoogleSheets = async () => {
    setIsSyncing(true);
    try {
      const res = await syncInvoiceStatusesFromGoogleSheets();
      if (res.success) {
        setSyncToast(res.message || 'Synced successfully with Google Sheets!');
        setTimeout(() => setSyncToast(null), 4000);
        window.location.reload();
      } else {
        alert('Sync notice: ' + (res.error || 'Could not sync with Google Sheets'));
      }
    } catch (e: any) {
      alert('Sync error: ' + e.message);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportCashBillsExcel = () => {
    try {
      const rows = cashBills.map((cb, idx) => ({
        'S.No': idx + 1,
        'Bill No': cb.id,
        'Date': cb.date,
        'Customer Name': cb.customer,
        'Phone': cb.phone || '',
        'Payment Mode': cb.paymentMode || '',
        'Amount (₹)': Number(cb.amount || 0),
        'Status': cb.status || 'Pending'
      }));

      const totalAmount = cashBills.reduce((sum, cb) => sum + Number(cb.amount || 0), 0);
      rows.push({
        'S.No': '',
        'Bill No': 'TOTAL',
        'Date': '',
        'Customer Name': '',
        'Phone': '',
        'Payment Mode': '',
        'Amount (₹)': totalAmount,
        'Status': ''
      } as any);

      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Cash Bills');
      worksheet['!cols'] = [{ wch: 8 }, { wch: 18 }, { wch: 14 }, { wch: 32 }, { wch: 18 }, { wch: 16 }, { wch: 16 }, { wch: 14 }];
      XLSX.writeFile(workbook, `Cash_Bills_Export_${new Date().toISOString().split('T')[0]}.xlsx`);
    } catch (e: any) {
      alert('Failed to export Cash Bills: ' + e.message);
    }
  };

  // Single Document Excel Export Helper
  const exportSingleDocToExcel = (
    type: 'invoices' | 'quotations' | 'deliveryChallans' | 'cashBills',
    id: string,
    data: any
  ) => {
    try {
      const safeId = String(id).replace(/[/\\?%*:|"<>]/g, '_');

      if (type === 'deliveryChallans') {
        const items = data.items || [];
        const rows = items.map((item: any, idx: number) => ({
          'DC No': data.dcNo || id,
          'DC Date': data.dcDate || '',
          'Challan Type': data.challanType || 'Returnable',
          'Customer / Party Name': data.customerName || '',
          'Customer Address': data.customerAddress || '',
          'Customer GSTIN': data.customerGstin || '',
          'RGP No': data.rgpNo || '',
          'RGP Date': data.rgpDate || '',
          'PO No': data.poNo || '',
          'PO Date': data.poDate || '',
          'Vehicle No': data.vehicleNo || '',
          'Transport Mode': data.modeOfTransport || '',
          'Item S.No': idx + 1,
          'Material Code': item.materialCode || '',
          'Material Description': item.description || '',
          'UOM': item.uom || 'NOS',
          'Quantity': Number(item.quantity || 1),
          'Weight': item.weight || '',
          'Item Remarks': item.remarks || '',
          'General Remarks': data.remarks || ''
        }));
        const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'DC No': id, 'Customer': data.customerName || '' }]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Delivery Challan');
        XLSX.writeFile(wb, `${safeId}.xlsx`);
      } else if (type === 'cashBills') {
        const items = data.items || [];
        const rows = items.map((item: any, idx: number) => ({
          'Bill No': data.billNo || id,
          'Date': data.billDate || '',
          'Customer Name': data.customerName || '',
          'Phone': data.phone || '',
          'Payment Mode': data.paymentMode || '',
          'Item S.No': idx + 1,
          'Description': item.description || '',
          'Quantity': Number(item.quantity || 1),
          'Rate (₹)': Number(item.rate || 0),
          'Amount (₹)': Number(item.quantity || 1) * Number(item.rate || 0)
        }));
        const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'Bill No': id, 'Customer': data.customerName || '' }]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Cash Bill');
        XLSX.writeFile(wb, `${safeId}.xlsx`);
      } else if (type === 'invoices') {
        const items = data.items || [];
        const rows = items.map((item: any, idx: number) => ({
          'Invoice No': data.invoiceNo || id,
          'Invoice Date': data.invoiceDate || '',
          'Due Date': data.dueDate || '',
          'Customer Name': data.billTo?.name || '',
          'Customer GSTIN': data.billTo?.gstin || '',
          'Customer Address': data.billTo?.address || '',
          'PO Number': data.poNumber || '',
          'Item S.No': idx + 1,
          'Description': item.description || '',
          'HSN/SAC': item.hsn || '',
          'Quantity': Number(item.quantity || 1),
          'Unit Price (₹)': Number(item.price || 0),
          'Discount': item.discount || 0,
          'Taxable Value (₹)': Number(item.quantity || 1) * Number(item.price || 0)
        }));
        const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'Invoice No': id, 'Customer': data.billTo?.name || '' }]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Invoice');
        XLSX.writeFile(wb, `${safeId}.xlsx`);
      } else if (type === 'quotations') {
        const items = data.items || [];
        const rows = items.map((item: any, idx: number) => ({
          'Quotation No': data.quotationNo || id,
          'Date': data.quotationDate || '',
          'Valid Until': data.validUntil || '',
          'Customer Name': data.billTo?.name || '',
          'Customer GSTIN': data.billTo?.gstin || '',
          'RGP No': data.rgpNumber || '',
          'Item S.No': idx + 1,
          'Description': item.description || '',
          'Quantity': Number(item.quantity || 1),
          'Unit Price (₹)': Number(item.price || 0),
          'Total (₹)': Number(item.quantity || 1) * Number(item.price || 0)
        }));
        const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'Quotation No': id, 'Customer': data.billTo?.name || '' }]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Quotation');
        XLSX.writeFile(wb, `${safeId}.xlsx`);
      }
    } catch (e: any) {
      alert('Failed to export Excel: ' + e.message);
    }
  };

  // Automated PDF Capture Effect
  useEffect(() => {
    if (!activeDownload) return;

    let isMounted = true;
    const executePdfDownload = async () => {
      try {
        await new Promise((resolve) => setTimeout(resolve, 350));

        const container = document.getElementById('offscreen-pdf-renderer');
        if (!container) throw new Error('PDF render container not ready');

        const element: HTMLElement | null =
          container.querySelector('#dc-capture-area') ||
          container.querySelector('#cb-capture-area') ||
          container.querySelector('#quotation-capture-area') ||
          container.querySelector('#pdf-wrapper') ||
          (container.firstElementChild as HTMLElement);

        if (!element) throw new Error('Document preview element could not be captured');

        const domtoimage = (await import('dom-to-image')).default;
        const { jsPDF } = await import('jspdf');

        const dataUrl = await domtoimage.toJpeg(element, {
          quality: 0.92,
          bgcolor: '#ffffff',
          style: {
            transform: 'scale(1)',
            transformOrigin: 'top left'
          }
        });

        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
          compress: true
        });

        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = (element.offsetHeight * pdfWidth) / (element.offsetWidth || 1);

        pdf.addImage(dataUrl, 'JPEG', 0, 0, pdfWidth, pdfHeight, undefined, 'FAST');

        const safeId = String(activeDownload.id).replace(/[/\\?%*:|"<>]/g, '_');
        pdf.save(`${safeId}.pdf`);
      } catch (err: any) {
        console.error('PDF generation error:', err);
        alert('Failed to download document: ' + (err.message || 'Error generating PDF'));
      } finally {
        if (isMounted) {
          setActiveDownload(null);
          setDownloadingId(null);
        }
      }
    };

    executePdfDownload();

    return () => {
      isMounted = false;
    };
  }, [activeDownload]);

  // Main Download Trigger Handler
  const handleDownloadRecord = async (
    type: 'invoices' | 'quotations' | 'deliveryChallans' | 'cashBills',
    id: string,
    format: 'pdf' | 'excel' = 'pdf'
  ) => {
    if (downloadingId) return;
    setDownloadingId(id);

    try {
      let docData: any = null;

      if (type === 'deliveryChallans') {
        const existing = deliveryChallans.find((d) => d.id === id);
        if (existing?.rawData && existing.rawData.items?.length) {
          docData = existing.rawData;
        } else {
          const res = await loadDeliveryChallan(id);
          if (!res.success || !res.data) throw new Error(res.error || 'Delivery Challan record not found');
          docData = res.data;
        }
      } else if (type === 'cashBills') {
        const existing = cashBills.find((c) => c.id === id);
        if (existing?.rawData && existing.rawData.items?.length) {
          docData = existing.rawData;
        } else {
          const res = await loadCashBill(id);
          if (!res.success || !res.data) throw new Error(res.error || 'Cash bill record not found');
          docData = res.data;
        }
      } else if (type === 'invoices') {
        const res = await loadInvoice(id);
        if (!res.success || !res.data) throw new Error(res.error || 'Invoice record not found');
        docData = res.data;
      } else if (type === 'quotations') {
        const res = await loadQuotation(id);
        if (!res.success || !res.data) throw new Error(res.error || 'Quotation record not found');
        docData = res.data;
      }

      if (!docData) throw new Error('Unable to retrieve document details');
      if (!docData.items) docData.items = [];

      if (format === 'excel') {
        exportSingleDocToExcel(type, id, docData);
        setDownloadingId(null);
      } else {
        setActiveDownload({ id, type, data: docData });
      }
    } catch (err: any) {
      console.error('Download error:', err);
      alert('Failed to load document for download: ' + (err.message || 'Unknown error'));
      setDownloadingId(null);
    }
  };

  return (
    <>
      {/* Quick Excel Export Hub Action Banner */}
      <div className="bg-gradient-to-r from-emerald-50 via-teal-50/50 to-white rounded-xl border border-emerald-200/80 p-4 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-slate-900 text-sm">Export Financial Data to Excel</h3>
              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                XLSX Ready
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Filter by date range, customer name, or payment status, and export structured Excel spreadsheets.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => handleExportInvoicesExcel(filteredInvoices)}
            className="text-xs font-bold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 transition shadow-sm flex items-center gap-1.5"
            title="Quick export Invoices to Excel"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />
            <span>Export Invoices ({filteredInvoices.length})</span>
          </button>

          <button
            onClick={() => handleExportQuotationsExcel(filteredQuotations)}
            className="text-xs font-bold text-purple-700 bg-white hover:bg-purple-50 border border-purple-200 rounded-lg px-3 py-2 transition shadow-sm flex items-center gap-1.5"
            title="Quick export Quotations to Excel"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-purple-600" />
            <span>Export Quotations ({filteredQuotations.length})</span>
          </button>

          <button
            onClick={handleSyncGoogleSheets}
            disabled={isSyncing}
            className="text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg px-3 py-2 transition shadow-sm flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
            title="Sync all statuses and latest changes from Google Sheets"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-amber-600' : 'text-slate-500'}`} />
            <span>{isSyncing ? 'Syncing...' : 'Sync Sheet'}</span>
          </button>

          <button
            onClick={() => setShowExportModal(true)}
            className="text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg px-3.5 py-2 transition shadow-sm flex items-center gap-1.5 shrink-0"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Advanced Export Hub</span>
          </button>
        </div>
      </div>

      {syncToast && (
        <div className="fixed bottom-6 right-6 z-[400] bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 border border-slate-700 animate-in fade-in slide-in-from-bottom-2 text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{syncToast}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Invoice Summary List */}
        <RecordList 
          title="Invoice Management"
          icon={<FileText className="w-4 h-4 text-blue-600" />}
          records={invoicesState.slice(0, 10)}
          totalCount={invoicesState.length}
          clearedCount={invoicesState.filter(r => isStatusCleared(r.status)).length}
          pendingCount={invoicesState.filter(r => !isStatusCleared(r.status)).length}
          type="invoices"
          onViewAll={() => setViewAllType('invoices')}
          onExportExcel={() => handleExportInvoicesExcel()}
          onToggleStatus={(id: string, status: string) => handleToggleStatus('invoices', id, status)}
          onDownloadRecord={(t: any, id: string) => handleDownloadRecord(t, id, 'pdf')}
          downloadingId={downloadingId}
          accentColor="blue"
        />

        {/* Quotation Summary List */}
        <RecordList 
          title="Quotation History"
          icon={<Quote className="w-4 h-4 text-purple-600" />}
          records={quotationsState.slice(0, 10)}
          totalCount={quotationsState.length}
          clearedCount={quotationsState.filter(r => isStatusCleared(r.status)).length}
          pendingCount={quotationsState.filter(r => !isStatusCleared(r.status)).length}
          type="quotations"
          onViewAll={() => setViewAllType('quotations')}
          onExportExcel={() => handleExportQuotationsExcel()}
          onToggleStatus={(id: string, status: string) => handleToggleStatus('quotations', id, status)}
          onDownloadRecord={(t: any, id: string) => handleDownloadRecord(t, id, 'pdf')}
          downloadingId={downloadingId}
          accentColor="purple"
        />
      </div>

      {/* Delivery Challans Table Section */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden mt-6">
        {/* Card Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-6 py-4 border-b border-slate-100 bg-white gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-50 border border-amber-100">
              <Truck className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">Delivery Challan Management</h3>
              <p className="text-xs text-slate-500 font-medium">Recent Delivery Challans & RGP / Gate Pass Records</p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button 
              onClick={() => setViewAllType('deliveryChallans')}
              className="text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg px-3 py-2 transition shadow-sm"
            >
              VIEW ALL ({deliveryChallans.length})
            </button>

            <button
              onClick={handleExportDCExcel}
              className="text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg px-3 py-2 transition shadow-sm flex items-center gap-1.5"
              title="Export filtered Delivery Challans to Excel spreadsheet"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Export Excel</span>
            </button>

            <Link 
              href="/delivery-challan" 
              className="text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg px-3.5 py-2 transition shadow-sm flex items-center gap-1.5 shrink-0"
            >
              NEW DC <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Toolbar with Search and Date Filters */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-100 flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="relative flex-1 w-full max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Filter by Customer, DC No, RGP No, or RGP Date..."
              className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 focus:outline-none transition-all shadow-sm"
              value={dcSearchQuery}
              onChange={(e) => setDcSearchQuery(e.target.value)}
            />
            {dcSearchQuery && (
              <button
                onClick={() => setDcSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto">
            <div className="flex bg-white border border-slate-200 rounded-lg p-0.5 shadow-sm">
              <FilterButton 
                active={dcDateFilter === 'all'} 
                onClick={() => setDcDateFilter('all')}
                label="All"
              />
              <FilterButton 
                active={dcDateFilter === 'this_month'} 
                onClick={() => setDcDateFilter('this_month')}
                label="This Month"
              />
              <FilterButton 
                active={dcDateFilter === 'last_month'} 
                onClick={() => setDcDateFilter('last_month')}
                label="Last Month"
              />
            </div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
              {filteredDeliveryChallans.length} records
            </span>
          </div>
        </div>

        {/* Table View */}
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">DC No.</th>
                <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">DC Date</th>
                <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">Customer / Party Name</th>
                <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">RGP / Gatepass No.</th>
                <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">RGP / Gatepass Date</th>
                <th className="px-6 py-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">Quotation Raised</th>
                <th className="px-6 py-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">Status</th>
                <th className="px-6 py-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">Action</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-slate-100">
              {filteredDeliveryChallans.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-slate-400 text-xs font-medium">
                    No matching delivery challan records found. Click "NEW DC" to create one.
                  </td>
                </tr>
              ) : (
                filteredDeliveryChallans.slice(0, 10).map((dc, idx) => (
                  <tr key={`${dc.id}-${idx}`} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-6 py-3.5 whitespace-nowrap">
                      <span className="text-xs font-mono font-bold text-amber-700">#{dc.id}</span>
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-xs font-medium text-slate-600">
                      {dc.date}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-xs font-bold text-slate-800">
                      {dc.customer || '-'}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-xs font-semibold text-blue-900">
                      <div className="flex items-center gap-1.5">
                        <span>{dc.rgpNo || '-'}</span>
                        {(dc.rgpPhotoUrl || dc.rawData?.rgpPhotoUrl) && (
                          <a
                            href={dc.rgpPhotoUrl || dc.rawData?.rgpPhotoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center p-1 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200 transition-colors"
                            title="View RGP Document / Photo"
                          >
                            <ImageIcon className="w-3 h-3 text-amber-600" />
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-xs font-medium text-slate-600">
                      {dc.rgpDate || '-'}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-center">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${dc.quotationRaised === 'Yes' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600 border border-slate-200'}`}>
                        {dc.quotationRaised || 'No'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        {dc.status || 'Pending'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <Link
                          href={`/delivery-challan?edit=${encodeURIComponent(dc.id)}`}
                          className="inline-flex items-center gap-1 text-[10px] font-extrabold px-3 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 transition-colors shadow-sm"
                        >
                          <Edit3 className="w-3 h-3 text-amber-600" /> EDIT
                        </Link>
                        <DownloadButton
                          id={dc.id}
                          type="deliveryChallans"
                          downloadingId={downloadingId}
                          openMenuId={openMenuId}
                          setOpenMenuId={setOpenMenuId}
                          onDownload={handleDownloadRecord}
                          accent="amber"
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cash Bills (Non-GST) Table Section */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden mt-6">
        {/* Card Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-6 py-4 border-b border-slate-100 bg-white gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-xs">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-slate-900 tracking-tight">Cash Bills (Non-GST)</h3>
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {cashBills.length} Bills
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  0% GST
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">Counter cash sales, motor repairs, and non-tax retail bills</p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              onClick={handleExportCashBillsExcel}
              className="text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg px-3 py-1.5 transition shadow-xs flex items-center gap-1.5 cursor-pointer"
              title="Export Cash Bills to Excel"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Export Excel</span>
            </button>

            <button
              onClick={() => setViewAllType('cashBills')}
              className="text-xs font-bold text-emerald-700 bg-white hover:bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 transition shadow-xs cursor-pointer"
            >
              VIEW ALL ({cashBills.length})
            </button>

            <Link
              href="/cash-bills/new"
              className="text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg px-3 py-1.5 transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <span>+ New Cash Bill</span>
            </Link>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50/75 border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="px-6 py-3">Bill No</th>
                <th className="px-6 py-3">Date</th>
                <th className="px-6 py-3">Customer / Party</th>
                <th className="px-6 py-3">Phone</th>
                <th className="px-6 py-3 text-center">Payment Mode</th>
                <th className="px-6 py-3 text-right">Amount (₹)</th>
                <th className="px-6 py-3 text-center">Status</th>
                <th className="px-6 py-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cashBills.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-slate-400 font-medium">
                    No cash bills recorded yet. Click &ldquo;+ New Cash Bill&rdquo; to create your first non-GST cash bill.
                  </td>
                </tr>
              ) : (
                cashBills.slice(0, 10).map((cb) => (
                  <tr key={cb.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-6 py-3.5 font-bold text-slate-900 whitespace-nowrap">
                      {cb.id}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-slate-500">
                      {cb.date}
                    </td>
                    <td className="px-6 py-3.5 font-semibold text-slate-800">
                      {cb.customer || '—'}
                    </td>
                    <td className="px-6 py-3.5 text-slate-500 whitespace-nowrap">
                      {cb.phone || '—'}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-center">
                      {cb.paymentMode ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          {cb.paymentMode}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs italic">
                          None
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-right font-bold text-slate-900 whitespace-nowrap">
                      ₹{Number(cb.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-center">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        cb.status === 'Paid'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}>
                        {cb.status || 'Paid'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <Link
                          href={`/cash-bills/new?edit=${encodeURIComponent(cb.id)}`}
                          className="inline-flex items-center gap-1 text-[10px] font-extrabold px-3 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors shadow-xs"
                        >
                          <Edit3 className="w-3 h-3 text-emerald-600" /> EDIT
                        </Link>
                        <DownloadButton
                          id={cb.id}
                          type="cashBills"
                          downloadingId={downloadingId}
                          openMenuId={openMenuId}
                          setOpenMenuId={setOpenMenuId}
                          onDownload={handleDownloadRecord}
                          accent="emerald"
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View All Overlay Modal */}
      {viewAllType && (
        <div className="fixed inset-0 z-[300] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 md:p-6 animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-7xl h-full max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            
            {/* Overlay Header */}
            <div className={`px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r ${accentColor === 'blue' ? 'from-blue-50/70' : accentColor === 'purple' ? 'from-purple-50/70' : accentColor === 'emerald' ? 'from-emerald-50/70' : 'from-amber-50/70'} to-transparent shrink-0`}>
              <div className="flex items-center gap-3">
                <div className={`p-2.5 rounded-xl shadow-sm ${accentColor === 'blue' ? 'bg-blue-600 text-white' : accentColor === 'purple' ? 'bg-purple-600 text-white' : accentColor === 'emerald' ? 'bg-emerald-600 text-white' : 'bg-amber-600 text-white'}`}>
                  {viewAllType === 'invoices' ? <FileText className="w-5 h-5" /> : viewAllType === 'quotations' ? <Quote className="w-5 h-5" /> : viewAllType === 'cashBills' ? <Receipt className="w-5 h-5" /> : <Truck className="w-5 h-5" />}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-extrabold text-slate-900">{title}</h2>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                      {viewAllType === 'deliveryChallans' ? filteredDeliveryChallans.length : viewAllType === 'cashBills' ? filteredCashBills.length : activeRecords.length} records
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium">Search, filter, edit, and export to Excel</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {viewAllType === 'invoices' && (
                  <button
                    onClick={handleSyncGoogleSheets}
                    disabled={isSyncing}
                    className="text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl px-3.5 py-2 transition shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    title="Pull latest status changes directly from Google Sheets"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-amber-600' : 'text-slate-500'}`} />
                    <span>{isSyncing ? 'Syncing...' : 'Sync Sheet'}</span>
                  </button>
                )}

                {/* Export Button inside Modal Header */}
                {viewAllType === 'invoices' && (
                  <button
                    onClick={() => handleExportInvoicesExcel(filteredInvoices)}
                    className="text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 rounded-xl px-4 py-2 transition shadow-sm flex items-center gap-2"
                    title="Export currently filtered Invoices to Excel spreadsheet"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Export to Excel ({filteredInvoices.length})</span>
                  </button>
                )}

                {viewAllType === 'quotations' && (
                  <button
                    onClick={() => handleExportQuotationsExcel(filteredQuotations)}
                    className="text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 rounded-xl px-4 py-2 transition shadow-sm flex items-center gap-2"
                    title="Export currently filtered Quotations to Excel spreadsheet"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Export to Excel ({filteredQuotations.length})</span>
                  </button>
                )}

                {viewAllType === 'deliveryChallans' && (
                  <button
                    onClick={handleExportDCExcel}
                    className="text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 rounded-xl px-4 py-2 transition shadow-sm flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Export to Excel ({filteredDeliveryChallans.length})</span>
                  </button>
                )}

                {viewAllType === 'cashBills' && (
                  <button
                    onClick={handleExportCashBillsExcel}
                    className="text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 rounded-xl px-4 py-2 transition shadow-sm flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Export to Excel ({filteredCashBills.length})</span>
                  </button>
                )}

                <button 
                  onClick={() => setViewAllType(null)}
                  className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-400 hover:text-slate-600"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            {/* Filter Toolbar */}
            <div className="px-6 py-3.5 bg-slate-50/80 border-b border-slate-200 flex flex-col gap-3 shrink-0">
              <div className="flex flex-col md:flex-row items-center gap-3">
                <div className="relative flex-1 w-full">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input 
                    type="text"
                    placeholder={
                      viewAllType === 'deliveryChallans'
                        ? "Search by Customer Name, DC No, RGP No..."
                        : viewAllType === 'cashBills'
                        ? "Search by Customer, Bill No (e.g. PLEW-CB-...), Phone, or Payment Mode..."
                        : "Search by Customer, ID (e.g. PLEW00...), GSTIN, or PO..."
                    }
                    className="w-full pl-10 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-slate-300 focus:outline-none transition-all shadow-sm"
                    value={viewAllType === 'deliveryChallans' ? dcSearchQuery : searchQuery}
                    onChange={(e) => viewAllType === 'deliveryChallans' ? setDcSearchQuery(e.target.value) : setSearchQuery(e.target.value)}
                  />
                  {(viewAllType === 'deliveryChallans' ? dcSearchQuery : searchQuery) && (
                    <button
                      onClick={() => viewAllType === 'deliveryChallans' ? setDcSearchQuery('') : setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Date Filter Buttons */}
                <div className="flex items-center gap-1.5 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
                  <div className="flex bg-white border border-slate-200 rounded-xl p-0.5 shadow-sm shrink-0">
                    {viewAllType === 'deliveryChallans' ? (
                      <>
                        <FilterButton active={dcDateFilter === 'all'} onClick={() => setDcDateFilter('all')} label="All Time" />
                        <FilterButton active={dcDateFilter === 'this_month'} onClick={() => setDcDateFilter('this_month')} label="This Month" />
                        <FilterButton active={dcDateFilter === 'last_month'} onClick={() => setDcDateFilter('last_month')} label="Last Month" />
                      </>
                    ) : (
                      <>
                        <FilterButton active={dateFilter === 'all'} onClick={() => setDateFilter('all')} label="All Time" />
                        <FilterButton active={dateFilter === 'this_month'} onClick={() => setDateFilter('this_month')} label="This Month" />
                        <FilterButton active={dateFilter === 'last_month'} onClick={() => setDateFilter('last_month')} label="Last Month" />
                        <FilterButton active={dateFilter === 'this_fy'} onClick={() => setDateFilter('this_fy')} label="This FY" />
                        {viewAllType === 'invoices' && (
                          <FilterButton active={dateFilter === 'overdue'} onClick={() => setDateFilter('overdue')} label="Overdue" />
                        )}
                        <FilterButton active={dateFilter === 'custom'} onClick={() => setDateFilter('custom')} label="Custom" />
                      </>
                    )}
                  </div>
                </div>

                {/* Status Filter for Invoices / Quotations */}
                {viewAllType !== 'deliveryChallans' && (
                  <div className="flex bg-white border border-slate-200 rounded-xl p-0.5 shadow-sm shrink-0">
                    <FilterButton active={statusFilter === 'all'} onClick={() => setStatusFilter('all')} label="All Status" />
                    <FilterButton active={statusFilter === 'Pending'} onClick={() => setStatusFilter('Pending')} label="Pending" />
                    <FilterButton active={statusFilter === 'Cleared'} onClick={() => setStatusFilter('Cleared')} label="Cleared" />
                  </div>
                )}
              </div>

              {/* Custom Date Range Row when selected */}
              {dateFilter === 'custom' && viewAllType !== 'deliveryChallans' && (
                <div className="flex items-center gap-3 pt-1 border-t border-slate-200/60 animate-in fade-in slide-in-from-top-1 duration-150">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>From Date:</span>
                    <input
                      type="date"
                      value={customStartDate}
                      onChange={(e) => setCustomStartDate(e.target.value)}
                      className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 shadow-sm focus:outline-none focus:ring-1 focus:ring-slate-400"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                    <span>To Date:</span>
                    <input
                      type="date"
                      value={customEndDate}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                      className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 shadow-sm focus:outline-none focus:ring-1 focus:ring-slate-400"
                    />
                  </div>
                  {(customStartDate || customEndDate) && (
                    <button
                      onClick={() => { setCustomStartDate(''); setCustomEndDate(''); }}
                      className="text-[11px] font-bold text-red-600 hover:text-red-700 underline ml-2"
                    >
                      Clear Range
                    </button>
                  )}
                </div>
              )}

              {/* Status and Total Summary Bar */}
              {viewAllType !== 'deliveryChallans' && (
                <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-slate-200/50">
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-slate-700">
                      Filtered: <strong className="text-slate-900">{activeRecords.length}</strong> {viewAllType}
                    </span>
                    <span>•</span>
                    <span className="font-semibold text-slate-700">
                      Total Value: <strong className="text-emerald-700">₹ {(viewAllType === 'invoices' ? filteredInvoicesTotal : filteredQuotationsTotal).toLocaleString('en-IN')}</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setSearchQuery('');
                        setDateFilter('all');
                        setStatusFilter('all');
                        setCustomStartDate('');
                        setCustomEndDate('');
                      }}
                      className="text-[10px] font-bold text-slate-400 hover:text-slate-600 uppercase tracking-widest"
                    >
                      Reset Filters
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Records Table */}
            <div className="flex-1 overflow-y-auto p-0 min-h-0">
              <div className="min-w-full inline-block align-middle">
                <div className="overflow-hidden border-b border-gray-200">
                  {viewAllType === 'deliveryChallans' ? (
                    <table className="min-w-full divide-y divide-slate-100">
                      <thead className="bg-slate-50/70 sticky top-0 z-10">
                        <tr>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">DC No.</th>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">DC Date</th>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">Customer / Party Name</th>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">RGP / Gatepass No.</th>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">RGP / Gatepass Date</th>
                          <th className="px-6 py-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">Quotation Raised</th>
                          <th className="px-6 py-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">Status</th>
                          <th className="px-6 py-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">Action</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-50">
                        {filteredDeliveryChallans.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="px-6 py-20 text-center">
                              <div className="flex flex-col items-center justify-center text-slate-400">
                                <Search className="w-10 h-10 mb-2 opacity-20" />
                                <p className="text-sm font-medium">No matching delivery challans found</p>
                                <button 
                                  onClick={() => { setDcSearchQuery(''); setDcDateFilter('all'); }}
                                  className="mt-2 text-xs text-amber-600 hover:underline font-bold"
                                >
                                  Clear filters
                                </button>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          filteredDeliveryChallans.map((dc, idx) => (
                            <tr key={`${dc.id}-${idx}`} className="hover:bg-slate-50/50 transition-colors group">
                              <td className="px-6 py-3.5 whitespace-nowrap">
                                <span className="text-xs font-mono font-bold text-amber-700">#{dc.id}</span>
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-xs font-medium text-slate-600">
                                {dc.date}
                              </td>
                              <td className="px-6 py-3.5 min-w-[200px] text-xs font-bold text-slate-800 leading-snug break-words">
                                {dc.customer || '-'}
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-xs font-semibold text-blue-900">
                                <div className="flex items-center gap-1.5">
                                  <span>{dc.rgpNo || '-'}</span>
                                  {(dc.rgpPhotoUrl || dc.rawData?.rgpPhotoUrl) && (
                                    <a
                                      href={dc.rgpPhotoUrl || dc.rawData?.rgpPhotoUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center p-1 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200 transition-colors"
                                      title="View RGP Document / Photo"
                                    >
                                      <ImageIcon className="w-3 h-3 text-amber-600" />
                                    </a>
                                  )}
                                </div>
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-xs font-medium text-slate-600">
                                {dc.rgpDate || '-'}
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-center">
                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${dc.quotationRaised === 'Yes' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600 border border-slate-200'}`}>
                                  {dc.quotationRaised || 'No'}
                                </span>
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-center">
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                  {dc.status || 'Pending'}
                                </span>
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <Link
                                    href={`/delivery-challan?edit=${encodeURIComponent(dc.id)}`}
                                    className="inline-flex items-center gap-1 text-[10px] font-extrabold px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 transition-all shadow-sm"
                                  >
                                    <Edit3 className="w-3 h-3 text-amber-600" /> EDIT
                                  </Link>
                                  <DownloadButton
                                    id={dc.id}
                                    type="deliveryChallans"
                                    downloadingId={downloadingId}
                                    openMenuId={openMenuId}
                                    setOpenMenuId={setOpenMenuId}
                                    onDownload={handleDownloadRecord}
                                    accent="amber"
                                  />
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  ) : viewAllType === 'cashBills' ? (
                    <table className="min-w-full divide-y divide-slate-100">
                      <thead className="bg-slate-50/70 sticky top-0 z-10">
                        <tr>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">Bill No</th>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">Date</th>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">Customer / Party</th>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">Phone</th>
                          <th className="px-6 py-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">Payment Mode</th>
                          <th className="px-6 py-3 text-right text-[10px] font-bold text-slate-400 uppercase tracking-widest">Amount (₹)</th>
                          <th className="px-6 py-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">Status</th>
                          <th className="px-6 py-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">Action</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-50">
                        {filteredCashBills.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="px-6 py-20 text-center">
                              <div className="flex flex-col items-center justify-center text-slate-400">
                                <Search className="w-10 h-10 mb-2 opacity-20" />
                                <p className="text-sm font-medium">No matching cash bills found</p>
                                <button 
                                  onClick={() => { 
                                    setSearchQuery(''); 
                                    setDateFilter('all'); 
                                    setStatusFilter('all');
                                    setCustomStartDate('');
                                    setCustomEndDate('');
                                  }}
                                  className="mt-2 text-xs text-emerald-600 hover:underline font-bold"
                                >
                                  Clear all filters
                                </button>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          filteredCashBills.map((cb, idx) => (
                            <tr key={`${cb.id}-${idx}`} className="hover:bg-slate-50/50 transition-colors">
                              <td className="px-6 py-3.5 whitespace-nowrap">
                                <span className="text-xs font-mono font-bold text-slate-900">{cb.id}</span>
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-xs text-slate-500 font-medium">
                                {cb.date}
                              </td>
                              <td className="px-6 py-3.5 min-w-[200px] text-xs font-bold text-slate-800 leading-snug break-words">
                                {cb.customer || '—'}
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-xs text-slate-500">
                                {cb.phone || '—'}
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-center">
                                {cb.paymentMode ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                    {cb.paymentMode}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 text-xs italic">None</span>
                                )}
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-right font-bold text-slate-900 text-xs">
                                ₹{Number(cb.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-center">
                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                  cb.status === 'Paid'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}>
                                  {cb.status || 'Pending'}
                                </span>
                              </td>
                              <td className="px-6 py-3.5 whitespace-nowrap text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <Link
                                    href={`/cash-bills/new?edit=${encodeURIComponent(cb.id)}`}
                                    className="inline-flex items-center gap-1 text-[10px] font-extrabold px-3 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors shadow-xs"
                                  >
                                    <Edit3 className="w-3 h-3 text-emerald-600" /> EDIT
                                  </Link>
                                  <DownloadButton
                                    id={cb.id}
                                    type="cashBills"
                                    downloadingId={downloadingId}
                                    openMenuId={openMenuId}
                                    setOpenMenuId={setOpenMenuId}
                                    onDownload={handleDownloadRecord}
                                    accent="emerald"
                                  />
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  ) : (
                    <table className="min-w-full divide-y divide-slate-100">
                      <thead className="bg-slate-50/70 sticky top-0 z-10">
                        <tr>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">ID</th>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">Date</th>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">Customer</th>
                          <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                            {viewAllType === 'invoices' ? 'PO Number' : 'RGP No'}
                          </th>
                          <th className="px-6 py-3 text-right text-[10px] font-bold text-slate-400 uppercase tracking-widest">Amount</th>
                          <th className="px-6 py-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">Status</th>
                          <th className="px-6 py-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">Action</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-50">
                        {activeRecords.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-6 py-20 text-center">
                              <div className="flex flex-col items-center justify-center text-slate-400">
                                <Search className="w-10 h-10 mb-2 opacity-20" />
                                <p className="text-sm font-medium">No matching records found</p>
                                <button 
                                  onClick={() => { 
                                    setSearchQuery(''); 
                                    setDateFilter('all'); 
                                    setStatusFilter('all');
                                    setCustomStartDate('');
                                    setCustomEndDate('');
                                  }}
                                  className="mt-2 text-xs text-blue-500 hover:underline font-bold"
                                >
                                  Clear all filters
                                </button>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          activeRecords.map((r) => (
                            <tr key={r.id} className="hover:bg-slate-50/50 transition-colors group">
                              <td className="px-6 py-3 whitespace-nowrap">
                                <span className="text-xs font-mono font-bold text-slate-700">#{r.id}</span>
                              </td>
                              <td className="px-6 py-3 whitespace-nowrap">
                                <span className="text-xs text-slate-500 font-medium">{r.date}</span>
                              </td>
                              <td className="px-6 py-3 min-w-[220px]">
                                <div className="text-sm font-semibold text-slate-800 leading-snug break-words">{r.customer}</div>
                                {r.gstin && <div className="text-[10px] text-slate-400 font-mono">GSTIN: {r.gstin}</div>}
                                {isStatusCleared(r.status) && r.clearanceDetails && (
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                    {viewAllType === 'invoices' ? (
                                      <>
                                        {r.clearanceDetails.paymentMode && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                            {r.clearanceDetails.paymentMode}
                                          </span>
                                        )}
                                        {r.clearanceDetails.transactionRef && (
                                          <span className="text-[10px] font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                                            Ref: {r.clearanceDetails.transactionRef}
                                          </span>
                                        )}
                                        {r.clearanceDetails.clearedDate && (
                                          <span className="text-[10px] text-slate-400">
                                            Cleared {r.clearanceDetails.clearedDate}
                                          </span>
                                        )}
                                      </>
                                    ) : (
                                      <>
                                        {(r.clearanceDetails.poNumber || r.poNumber) && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold">
                                            PO: {r.clearanceDetails.poNumber || r.poNumber}
                                          </span>
                                        )}
                                        {(r.clearanceDetails.invoiceNo || r.linkedInvoiceNo) && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                            Inv: {r.clearanceDetails.invoiceNo || r.linkedInvoiceNo}
                                          </span>
                                        )}
                                      </>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="px-6 py-3 whitespace-nowrap text-xs text-slate-600 font-medium">
                                {viewAllType === 'invoices' ? (r.poNumber || '-') : (r.rgpNo || '-')}
                              </td>
                              <td className="px-6 py-3 whitespace-nowrap text-right">
                                <span className="text-sm font-bold text-slate-900">₹ {r.amount.toLocaleString('en-IN')}</span>
                              </td>
                              <td className="px-6 py-3 whitespace-nowrap text-center">
                                <StatusBadge
                                  status={r.status}
                                  overdue={isOverdue(r)}
                                  onClick={() => handleToggleStatus(viewAllType!, r.id, r.status)}
                                />
                              </td>
                              <td className="px-6 py-3 whitespace-nowrap text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <Link 
                                    href={`/${viewAllType === 'invoices' ? 'invoices' : 'quotations'}/new?edit=${r.id}`}
                                    className={`text-[10px] font-bold px-3.5 py-1.5 rounded-lg border transition-all ${accentColor === 'blue' ? 'text-blue-600 bg-blue-50 border-blue-100 hover:bg-blue-100 hover:border-blue-200' : 'text-purple-600 bg-purple-50 border-purple-100 hover:bg-purple-100 hover:border-purple-200'}`}
                                  >
                                    EDIT
                                  </Link>
                                  <DownloadButton
                                    id={r.id}
                                    type={viewAllType === 'invoices' ? 'invoices' : 'quotations'}
                                    downloadingId={downloadingId}
                                    openMenuId={openMenuId}
                                    setOpenMenuId={setOpenMenuId}
                                    onDownload={handleDownloadRecord}
                                    accent={accentColor}
                                  />
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-widest shrink-0">
              <div className="flex items-center gap-3">
                <span>
                  Showing {viewAllType === 'deliveryChallans' ? filteredDeliveryChallans.length : viewAllType === 'cashBills' ? filteredCashBills.length : activeRecords.length} records
                </span>
                {viewAllType !== 'deliveryChallans' && (
                  <>
                    <span>•</span>
                    <span className="text-slate-600">
                      Total: ₹ {(
                        viewAllType === 'invoices'
                          ? filteredInvoicesTotal
                          : viewAllType === 'cashBills'
                          ? filteredCashBills.reduce((s, cb) => s + Number(cb.amount || 0), 0)
                          : filteredQuotationsTotal
                      ).toLocaleString('en-IN')}
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (viewAllType === 'invoices') handleExportInvoicesExcel(filteredInvoices);
                    else if (viewAllType === 'quotations') handleExportQuotationsExcel(filteredQuotations);
                    else if (viewAllType === 'cashBills') handleExportCashBillsExcel();
                    else handleExportDCExcel();
                  }}
                  className="text-emerald-700 hover:text-emerald-800 flex items-center gap-1 font-bold lowercase tracking-normal text-xs bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200 hover:bg-emerald-100 transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>download .xlsx</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Advanced Export Hub Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-[350] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 md:p-6 animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/10 rounded-xl">
                  <FileSpreadsheet className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h3 className="font-extrabold text-lg text-white">Financial Export Hub</h3>
                  <p className="text-xs text-emerald-100 font-medium">Generate clean Excel (.xlsx) reports with custom filters</p>
                </div>
              </div>
              <button 
                onClick={() => setShowExportModal(false)}
                className="p-1.5 rounded-full hover:bg-white/20 text-white/80 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 overflow-y-auto max-h-[75vh]">
              {/* Step 1: Select Type */}
              <div>
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-2">
                  1. What would you like to export?
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    onClick={() => setExportModalTab('invoices')}
                    className={`p-3 rounded-xl border text-center transition-all flex flex-col items-center gap-1.5 ${
                      exportModalTab === 'invoices' 
                        ? 'border-blue-500 bg-blue-50/70 text-blue-900 font-bold ring-2 ring-blue-500/20 shadow-sm' 
                        : 'border-slate-200 hover:border-slate-300 text-slate-600'
                    }`}
                  >
                    <FileText className="w-5 h-5 text-blue-600" />
                    <span className="text-xs">Invoices</span>
                    <span className="text-[10px] font-mono text-slate-500">({invoicesState.length})</span>
                  </button>

                  <button
                    onClick={() => setExportModalTab('quotations')}
                    className={`p-3 rounded-xl border text-center transition-all flex flex-col items-center gap-1.5 ${
                      exportModalTab === 'quotations' 
                        ? 'border-purple-500 bg-purple-50/70 text-purple-900 font-bold ring-2 ring-purple-500/20 shadow-sm' 
                        : 'border-slate-200 hover:border-slate-300 text-slate-600'
                    }`}
                  >
                    <Quote className="w-5 h-5 text-purple-600" />
                    <span className="text-xs">Quotations</span>
                    <span className="text-[10px] font-mono text-slate-500">({quotationsState.length})</span>
                  </button>

                  <button
                    onClick={() => setExportModalTab('deliveryChallans')}
                    className={`p-3 rounded-xl border text-center transition-all flex flex-col items-center gap-1.5 ${
                      exportModalTab === 'deliveryChallans' 
                        ? 'border-amber-500 bg-amber-50/70 text-amber-900 font-bold ring-2 ring-amber-500/20 shadow-sm' 
                        : 'border-slate-200 hover:border-slate-300 text-slate-600'
                    }`}
                  >
                    <Truck className="w-5 h-5 text-amber-600" />
                    <span className="text-xs">Challans</span>
                    <span className="text-[10px] font-mono text-slate-500">({deliveryChallans.length})</span>
                  </button>

                  <button
                    onClick={() => setExportModalTab('all')}
                    className={`p-3 rounded-xl border text-center transition-all flex flex-col items-center gap-1.5 ${
                      exportModalTab === 'all' 
                        ? 'border-emerald-500 bg-emerald-50/70 text-emerald-900 font-bold ring-2 ring-emerald-500/20 shadow-sm' 
                        : 'border-slate-200 hover:border-slate-300 text-slate-600'
                    }`}
                  >
                    <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                    <span className="text-xs">Multi-Sheet</span>
                    <span className="text-[10px] font-mono text-slate-500">(All 3)</span>
                  </button>
                </div>
              </div>

              {/* Step 2: Date Filters */}
              <div>
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-2">
                  2. Select Date Period
                </label>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  <FilterButton active={exportModalDatePreset === 'all'} onClick={() => setExportModalDatePreset('all')} label="All Time" />
                  <FilterButton active={exportModalDatePreset === 'this_month'} onClick={() => setExportModalDatePreset('this_month')} label="This Month" />
                  <FilterButton active={exportModalDatePreset === 'last_month'} onClick={() => setExportModalDatePreset('last_month')} label="Last Month" />
                  <FilterButton active={exportModalDatePreset === 'this_fy'} onClick={() => setExportModalDatePreset('this_fy')} label="This FY (Apr-Mar)" />
                  <FilterButton active={exportModalDatePreset === 'custom'} onClick={() => setExportModalDatePreset('custom')} label="Custom Dates" />
                </div>

                {exportModalDatePreset === 'custom' && (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <span className="text-[11px] font-bold text-slate-500 block mb-1">From Date:</span>
                      <input 
                        type="date"
                        value={exportModalStartDate}
                        onChange={(e) => setExportModalStartDate(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] font-bold text-slate-500 block mb-1">To Date:</span>
                      <input 
                        type="date"
                        value={exportModalEndDate}
                        onChange={(e) => setExportModalEndDate(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Step 3: Status & Search Filter */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-2">
                    3. Status
                  </label>
                  <div className="flex bg-slate-100 border border-slate-200 rounded-xl p-0.5">
                    <FilterButton active={exportModalStatus === 'all'} onClick={() => setExportModalStatus('all')} label="All" />
                    <FilterButton active={exportModalStatus === 'Pending'} onClick={() => setExportModalStatus('Pending')} label="Pending" />
                    <FilterButton active={exportModalStatus === 'Cleared'} onClick={() => setExportModalStatus('Cleared')} label="Cleared" />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-2">
                    Filter by Party / Keyword
                  </label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                    <input 
                      type="text"
                      placeholder="e.g. Aurobindo, Granules..."
                      value={exportModalSearch}
                      onChange={(e) => setExportModalSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                </div>
              </div>

              {/* Summary of what will be exported */}
              {(() => {
                let targetList: Record[] = [];
                if (exportModalTab === 'invoices') targetList = invoicesState;
                else if (exportModalTab === 'quotations') targetList = quotationsState;
                
                const filtered = filterRecords(
                  targetList, 
                  exportModalSearch, 
                  exportModalDatePreset, 
                  exportModalStatus, 
                  exportModalStartDate, 
                  exportModalEndDate
                );

                const sumAmount = filtered.reduce((s, r) => s + (r.amount || 0), 0);

                return (
                  <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-xl flex items-center justify-between">
                    <div>
                      <div className="text-xs text-emerald-800 font-semibold">Ready to Generate Spreadsheet:</div>
                      <div className="text-sm font-extrabold text-emerald-950 mt-0.5">
                        {exportModalTab === 'all' 
                          ? `${invoicesState.length} Invoices + ${quotationsState.length} Quotations + ${deliveryChallans.length} Challans`
                          : `${filtered.length} matching ${exportModalTab} records`}
                      </div>
                      {exportModalTab !== 'all' && (
                        <div className="text-xs text-emerald-700 font-bold mt-0.5">
                          Total Value: ₹ {sumAmount.toLocaleString('en-IN')}
                        </div>
                      )}
                    </div>
                    <FileSpreadsheet className="w-8 h-8 text-emerald-500 shrink-0 opacity-80" />
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                onClick={() => setShowExportModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 transition-colors"
              >
                Cancel
              </button>

              <button
                onClick={() => {
                  if (exportModalTab === 'all') {
                    handleExportCombinedExcel();
                  } else if (exportModalTab === 'invoices') {
                    const toExport = filterRecords(
                      invoicesState, 
                      exportModalSearch, 
                      exportModalDatePreset, 
                      exportModalStatus, 
                      exportModalStartDate, 
                      exportModalEndDate
                    );
                    handleExportInvoicesExcel(toExport, exportModalDatePreset);
                  } else if (exportModalTab === 'quotations') {
                    const toExport = filterRecords(
                      quotationsState, 
                      exportModalSearch, 
                      exportModalDatePreset, 
                      exportModalStatus, 
                      exportModalStartDate, 
                      exportModalEndDate
                    );
                    handleExportQuotationsExcel(toExport, exportModalDatePreset);
                  } else {
                    handleExportDCExcel();
                  }
                  setShowExportModal(false);
                }}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-bold transition shadow-md shadow-emerald-600/20 flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Download Excel Sheet (.xlsx)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden Offscreen Container for Generating High-Resolution PDF Downloads */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-10000px',
          top: 0,
          width: '210mm',
          minHeight: '297mm',
          backgroundColor: '#ffffff',
          zIndex: -9999,
          pointerEvents: 'none',
          opacity: 1,
          overflow: 'visible'
        }}
      >
        <div id="offscreen-pdf-renderer" style={{ width: '210mm', backgroundColor: '#ffffff' }}>
          {activeDownload?.type === 'invoices' && activeDownload.data && (
            <InvoicePreview data={activeDownload.data} />
          )}
          {activeDownload?.type === 'quotations' && activeDownload.data && (
            <QuotationPreview data={activeDownload.data} />
          )}
          {activeDownload?.type === 'deliveryChallans' && activeDownload.data && (
            <DeliveryChallanPreview data={activeDownload.data} />
          )}
          {activeDownload?.type === 'cashBills' && activeDownload.data && (
            <CashBillPreview data={activeDownload.data} />
          )}
        </div>
      </div>

      {/* Clearance Details Modal (Pending -> Cleared) */}
      {clearModal && (
        <div className="fixed inset-0 z-[450] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150">
            <div className={`px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r ${clearModal.type === 'invoices' ? 'from-blue-50 to-emerald-50/40' : 'from-purple-50 to-emerald-50/40'}`}>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Mark {clearModal.type === 'invoices' ? 'Invoice' : 'Quotation'} as Cleared
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500">
                    #{clearModal.record.id} · ₹{Number(clearModal.record.amount || 0).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSavingClearance && setClearModal(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmClearance} className="p-5 space-y-4">
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Customer / Party</div>
                <div className="text-xs font-bold text-slate-800 mt-0.5 break-words">{clearModal.record.customer}</div>
              </div>

              {clearModal.type === 'invoices' ? (
                <>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                      Payment Mode
                    </label>
                    <select
                      value={clearModal.paymentMode}
                      onChange={(e) => setClearModal({ ...clearModal, paymentMode: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                    >
                      <option value="NEFT">NEFT / RTGS / Bank Transfer</option>
                      <option value="GPay / UPI">GPay / PhonePe / UPI</option>
                      <option value="Cheque">Cheque</option>
                      <option value="Cash">Cash</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                      Transaction / UTR / Cheque No.
                    </label>
                    <input
                      type="text"
                      value={clearModal.transactionRef}
                      onChange={(e) => setClearModal({ ...clearModal, transactionRef: e.target.value })}
                      placeholder="e.g. UTR 42891924192 or Chq #48102"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                      autoFocus
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                      PO Number (Optional)
                    </label>
                    <input
                      type="text"
                      value={clearModal.poNumber}
                      onChange={(e) => setClearModal({ ...clearModal, poNumber: e.target.value })}
                      placeholder="e.g. PO/26-27/0142"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/30 focus:border-purple-500"
                      autoFocus
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                      Invoice Number (Optional)
                    </label>
                    <input
                      type="text"
                      value={clearModal.invoiceNo}
                      onChange={(e) => setClearModal({ ...clearModal, invoiceNo: e.target.value })}
                      placeholder="e.g. PLEW001348"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/30 focus:border-purple-500"
                    />
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                    Cleared Date
                  </label>
                  <input
                    type="date"
                    value={clearModal.clearedDate}
                    onChange={(e) => setClearModal({ ...clearModal, clearedDate: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                    Remarks (Optional)
                  </label>
                  <input
                    type="text"
                    value={clearModal.remarks}
                    onChange={(e) => setClearModal({ ...clearModal, remarks: e.target.value })}
                    placeholder="Any note..."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setClearModal(null)}
                  disabled={isSavingClearance}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingClearance}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSavingClearance ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Confirm & Mark Cleared</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

function DownloadButton({
  id,
  type,
  downloadingId,
  openMenuId,
  setOpenMenuId,
  onDownload,
  accent = 'emerald'
}: {
  id: string;
  type: 'invoices' | 'quotations' | 'deliveryChallans' | 'cashBills';
  downloadingId: string | null;
  openMenuId: string | null;
  setOpenMenuId: (id: string | null) => void;
  onDownload: (type: any, id: string, format: 'pdf' | 'excel') => void;
  accent?: string;
}) {
  const isDownloading = downloadingId === id;
  const isMenuOpen = openMenuId === id;

  return (
    <div className="relative inline-flex items-center rounded-lg shadow-sm">
      <button
        onClick={() => onDownload(type, id, 'pdf')}
        disabled={isDownloading}
        className="inline-flex items-center gap-1 text-[10px] font-extrabold pl-2.5 pr-2 py-1.5 rounded-l-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-all disabled:opacity-50 cursor-pointer"
        title="Download PDF Document"
      >
        {isDownloading ? (
          <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
        ) : (
          <Download className="w-3 h-3 text-emerald-600" />
        )}
        <span>{isDownloading ? 'DOWNLOADING...' : 'DOWNLOAD'}</span>
      </button>

      <button
        onClick={(e) => {
          e.stopPropagation();
          setOpenMenuId(isMenuOpen ? null : id);
        }}
        className="px-1.5 py-1.5 text-[10px] font-bold rounded-r-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-y border-r border-emerald-200 transition-all cursor-pointer"
        title="More formats (PDF / Excel)"
      >
        <ChevronDown className="w-3 h-3" />
      </button>

      {isMenuOpen && (
        <div 
          className="absolute right-0 top-full mt-1 w-44 bg-white rounded-xl shadow-2xl border border-slate-200 py-1.5 z-50 animate-in fade-in zoom-in-95"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3 py-1 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider border-b border-slate-100">
            Download Format
          </div>
          <button
            onClick={() => {
              setOpenMenuId(null);
              onDownload(type, id, 'pdf');
            }}
            className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center gap-2 cursor-pointer transition-colors"
          >
            <div className="w-5 h-5 rounded bg-red-50 text-red-600 flex items-center justify-center font-bold text-[10px]">
              PDF
            </div>
            <span>PDF Document</span>
          </button>
          <button
            onClick={() => {
              setOpenMenuId(null);
              onDownload(type, id, 'excel');
            }}
            className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 flex items-center gap-2 cursor-pointer transition-colors"
          >
            <div className="w-5 h-5 rounded bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-[10px]">
              XLS
            </div>
            <span>Excel Spreadsheet</span>
          </button>
        </div>
      )}
    </div>
  );
}

function RecordList({ title, icon, records, totalCount, clearedCount, pendingCount, type, onViewAll, onExportExcel, onToggleStatus, onDownloadRecord, downloadingId, accentColor }: any) {
  const isBlue = accentColor === 'blue';
  const submitted = totalCount ?? records.length;
  const cleared = clearedCount ?? 0;
  const pending = pendingCount ?? 0;
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col h-full">
      <div className={`border-b border-slate-100 bg-gradient-to-r ${isBlue ? 'from-blue-50/60 via-white to-white' : 'from-purple-50/60 via-white to-white'} sticky top-0 z-10 shrink-0`}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center border shadow-xs ${isBlue ? 'bg-blue-50 border-blue-100' : 'bg-purple-50 border-purple-100'}`}>
              {icon}
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm leading-tight whitespace-nowrap">{title}</h3>
              <p className="text-[10px] font-medium text-slate-400">Showing latest {records.length} of {submitted}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {onExportExcel && (
              <button
                onClick={onExportExcel}
                className="text-[10px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg px-2.5 py-1.5 transition shadow-xs flex items-center gap-1 cursor-pointer"
                title={`Export ${title} to Excel`}
              >
                <FileSpreadsheet className="w-3 h-3 text-emerald-600" />
                <span>EXCEL</span>
              </button>
            )}

            <button 
              onClick={onViewAll}
              className={`text-[10px] font-bold ${isBlue ? 'text-blue-600 hover:bg-blue-50/70' : 'text-purple-600 hover:bg-purple-50/70'} border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white transition shadow-xs cursor-pointer`}
            >
              VIEW ALL
            </button>

            <Link 
              href={`/${type}/new`} 
              className={`text-[10px] font-bold text-white ${isBlue ? 'bg-blue-600 hover:bg-blue-700' : 'bg-purple-600 hover:bg-purple-700'} rounded-lg px-2.5 py-1.5 transition shadow-xs flex items-center gap-1`}
            >
              NEW <ArrowRight className="w-2.5 h-2.5" />
            </Link>
          </div>
        </div>

        {/* Submitted / Cleared / Pending Summary Strip */}
        <div className="grid grid-cols-3 gap-2 px-5 pb-3.5">
          <div className={`rounded-xl px-3 py-2 border ${isBlue ? 'bg-blue-50/50 border-blue-100' : 'bg-purple-50/50 border-purple-100'}`}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Submitted</div>
            <div className={`text-base font-extrabold tabular-nums ${isBlue ? 'text-blue-700' : 'text-purple-700'}`}>{submitted}</div>
          </div>
          <div className="rounded-xl px-3 py-2 border bg-emerald-50/60 border-emerald-100">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Cleared</div>
            <div className="text-base font-extrabold tabular-nums text-emerald-700">{cleared}</div>
          </div>
          <div className="rounded-xl px-3 py-2 border bg-amber-50/60 border-amber-100">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Pending</div>
            <div className="text-base font-extrabold tabular-nums text-amber-700">{pending}</div>
          </div>
        </div>
      </div>

      <div className="flex-1 max-h-[430px] overflow-y-auto divide-y divide-slate-100/90 no-scrollbar">
        {records.length === 0 ? (
          <div className="px-6 py-12 text-center opacity-40 text-xs font-medium">No records found.</div>
        ) : (
          records.map((r: any, idx: number) => (
            <div key={`${r.id}-${idx}`} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/80 transition-colors group">
              {/* Left: Badge ID + Date + Full Company Name */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                    isBlue
                      ? 'bg-blue-50/80 text-blue-700 border-blue-100'
                      : 'bg-purple-50/80 text-purple-700 border-purple-100'
                  }`}>
                    #{r.id}
                  </span>
                  <span className="text-[11px] text-slate-400 font-medium">{r.date}</span>
                </div>
                <div className="text-[13px] font-bold text-slate-800 leading-snug break-words">
                  {r.customer || '—'}
                </div>
                {isStatusCleared(r.status) && r.clearanceDetails && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    {type === 'invoices' ? (
                      <>
                        {r.clearanceDetails.paymentMode && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold">
                            {r.clearanceDetails.paymentMode}
                          </span>
                        )}
                        {r.clearanceDetails.transactionRef && (
                          <span className="text-[10px] font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                            {r.clearanceDetails.transactionRef}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        {(r.clearanceDetails.poNumber || r.poNumber) && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[9px] font-bold">
                            PO: {r.clearanceDetails.poNumber || r.poNumber}
                          </span>
                        )}
                        {(r.clearanceDetails.invoiceNo || r.linkedInvoiceNo) && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold">
                            Inv: {r.clearanceDetails.invoiceNo || r.linkedInvoiceNo}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Right: Amount + Status + Actions */}
              <div className="flex items-center gap-2.5 shrink-0">
                <div className="text-right">
                  <div className="text-sm font-extrabold text-slate-900 tabular-nums whitespace-nowrap">
                    ₹{Number(r.amount || 0).toLocaleString('en-IN')}
                  </div>
                </div>

                <button 
                  onClick={() => onToggleStatus(r.id, r.status)}
                  className="p-1 rounded-full hover:bg-slate-100 transition-transform active:scale-95 cursor-pointer"
                  title={`Mark as ${isStatusCleared(r.status) ? 'Pending' : 'Cleared'}`}
                >
                  {isStatusCleared(r.status) ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 fill-emerald-50" />
                  ) : isOverdue(r) ? (
                    <div className="relative">
                      <AlertCircle className="w-4 h-4 text-red-600 fill-red-50 relative z-10" />
                      <div className="absolute inset-0 bg-red-400 rounded-full animate-ping blur-[2px] opacity-40"></div>
                    </div>
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-500 fill-amber-50" />
                  )}
                </button>

                <div className="flex items-center gap-1">
                  <Link 
                    href={`/${type}/new?edit=${r.id}`}
                    title="Edit"
                    className={`p-1.5 rounded-lg border flex items-center justify-center transition-all shadow-2xs ${
                      isBlue
                        ? 'text-blue-600 border-blue-100 bg-blue-50/40 hover:bg-blue-100/70'
                        : 'text-purple-600 border-purple-100 bg-purple-50/40 hover:bg-purple-100/70'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </Link>
                  {onDownloadRecord && (
                    <button
                      onClick={() => onDownloadRecord(type, r.id)}
                      disabled={downloadingId === r.id}
                      title={`Download ${type === 'invoices' ? 'Invoice' : 'Quotation'} PDF`}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-emerald-700 hover:border-emerald-200 hover:bg-emerald-50 flex items-center justify-center transition-all disabled:opacity-50 cursor-pointer shadow-2xs"
                    >
                      {downloadingId === r.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function FilterButton({ active, onClick, label }: { active: boolean, onClick: () => void, label: string }) {
  return (
    <button 
      onClick={onClick}
      className={`px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-lg transition-all ${
        active 
          ? 'bg-slate-900 text-white shadow-sm' 
          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700'
      }`}
    >
      {label}
    </button>
  );
}

function StatusBadge({ status, onClick, overdue }: { status: string, onClick: () => void, overdue?: boolean }) {
  const isCleared = isStatusCleared(status);
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-bold transition-all active:scale-95 ${
        isCleared 
          ? 'bg-emerald-50 text-emerald-700 border-emerald-100 hover:bg-emerald-100' 
          : overdue 
            ? 'text-red-700 border-red-200 bg-red-50 hover:bg-red-100'
            : 'bg-amber-50 text-amber-700 border-amber-100 hover:bg-amber-100'
      }`}
    >
      {isCleared ? (
        <><CheckCircle2 className="w-3 h-3" /> CLEARED</>
      ) : overdue ? (
        <><AlertCircle className="w-3 h-3 text-red-600" /> OVERDUE</>
      ) : (
        <><AlertCircle className="w-3 h-3" /> PENDING</>
      )}
    </button>
  );
}
