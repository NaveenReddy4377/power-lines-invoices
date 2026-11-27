'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import DeliveryChallanForm from '@/components/DeliveryChallanForm';
import DeliveryChallanPreview from '@/components/DeliveryChallanPreview';
import LoadingOverlay from '@/components/LoadingOverlay';
import FailureModal from '@/components/FailureModal';
import OverwriteConfirmModal from '@/components/OverwriteConfirmModal';
import { DeliveryChallanData, initialDeliveryChallanData } from '@/types';
import { Printer, RefreshCcw, Save, Loader2, Download, FileSpreadsheet, Sparkles, Edit3, ArrowLeft, CheckCircle2, FolderOpen, Columns2, Eye, ZoomIn, ZoomOut, Clock } from 'lucide-react';
import { saveDeliveryChallanToSpreadsheet, getNextDeliveryChallanNumber, loadDeliveryChallan } from '@/app/actions';
import * as XLSX from 'xlsx';
import Link from 'next/link';

export default function DeliveryChallanPage() {
  return (
    <Suspense fallback={
      <div className="h-full bg-slate-950 flex items-center justify-center text-amber-400 gap-2">
        <Loader2 className="w-6 h-6 animate-spin" />
        <span className="text-sm font-bold">Loading Delivery Challan...</span>
      </div>
    }>
      <DeliveryChallanContent />
    </Suspense>
  );
}

function DeliveryChallanContent() {
  const [mounted, setMounted] = useState(false);
  const [data, setData] = useState<DeliveryChallanData>(initialDeliveryChallanData);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingDocId, setLoadingDocId] = useState<string>('');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isDownloadingExcel, setIsDownloadingExcel] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [failureModal, setFailureModal] = useState<{ isOpen: boolean; message: string; details?: string; onRetry?: () => void }>({
    isOpen: false,
    message: '',
    details: ''
  });
  const [overwriteModal, setOverwriteModal] = useState<{
    isOpen: boolean;
    existingRecord?: any;
    pendingAction: 'save' | 'print';
  }>({
    isOpen: false,
    pendingAction: 'save'
  });

  const [viewMode, setViewMode] = useState<'split' | 'form' | 'preview'>('split');
  const [previewZoom, setPreviewZoom] = useState<number>(0.85);

  const searchParams = useSearchParams();
  const editId = searchParams.get('edit');
  const router = useRouter();
  const hasInitializedRef = useRef<string | null>(null);

  useEffect(() => {
    setMounted(true);
    // Responsive viewMode detection for mobile and tablets
    if (typeof window !== 'undefined') {
      if (window.innerWidth < 640) {
        setViewMode('form');
        setPreviewZoom(0.48);
      } else if (window.innerWidth < 1024) {
        setViewMode('form');
        setPreviewZoom(0.75);
      }
    }
    // Replace the static placeholder item ID with a real UUID after hydration
    setData((prev) => ({
      ...prev,
      items: prev.items.map(item =>
        item.id === 'item-default-1' ? { ...item, id: crypto.randomUUID() } : item
      )
    }));

    const key = editId || 'new';
    if (hasInitializedRef.current === key) return;
    const prevKey = hasInitializedRef.current;
    hasInitializedRef.current = key;

    if (editId) {
      handleLoad(editId);
    } else if (prevKey && prevKey !== 'new') {
      resetForm();
    } else {
      initDcNumber();
    }
  }, [editId]);

  async function initDcNumber() {
    setIsLoading(true);
    setLoadingDocId('Auto-Sequencing...');
    try {
      const nextNo = await getNextDeliveryChallanNumber();
      setData((prev) => ({ ...prev, dcNo: nextNo }));
    } catch (e) {
      console.error('Failed to auto-fetch DC number:', e);
    } finally {
      setIsLoading(false);
      setLoadingDocId('');
    }
  }

  const resetForm = async () => {
    hasInitializedRef.current = 'new';
    if (editId) {
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', '/delivery-challan');
      }
      router.replace('/delivery-challan');
    }
    setIsLoading(true);
    setLoadingDocId('Next Delivery Challan...');
    try {
      const nextNo = await getNextDeliveryChallanNumber();
      setData({
        ...initialDeliveryChallanData,
        dcNo: nextNo,
        dcDate: new Date().toISOString().split('T')[0],
        items: [
          {
            id: crypto.randomUUID(),
            materialCode: '',
            description: '',
            uom: 'NOS',
            quantity: 1,
            weight: '',
            remarks: ''
          }
        ]
      });
    } catch (e) {
      console.error('Failed to reset Delivery Challan:', e);
      setData({
        ...initialDeliveryChallanData,
        dcDate: new Date().toISOString().split('T')[0],
        items: [
          {
            id: crypto.randomUUID(),
            materialCode: '',
            description: '',
            uom: 'NOS',
            quantity: 1,
            weight: '',
            remarks: ''
          }
        ]
      });
    } finally {
      setIsLoading(false);
      setLoadingDocId('');
    }
  };

  const handleLoad = async (dcNumber: string) => {
    if (!dcNumber || !dcNumber.trim()) {
      alert('Please enter a valid DC Number to load.');
      return;
    }
    const targetNo = dcNumber.trim();
    setIsLoading(true);
    setLoadingDocId(targetNo);
    try {
      const res = await loadDeliveryChallan(targetNo);
      if (res.success && res.data) {
        setData(res.data);
        setSaveSuccessMsg(`Loaded Delivery Challan: ${targetNo}`);
        setTimeout(() => setSaveSuccessMsg(null), 4000);
      } else {
        setFailureModal({
          isOpen: true,
          message: `Failed to load Delivery Challan "${targetNo}" from Google Sheets.`,
          details: res.error || 'Record not found in the spreadsheet.',
          onRetry: () => handleLoad(targetNo)
        });
      }
    } catch (e: any) {
      setFailureModal({
        isOpen: true,
        message: `Error fetching Delivery Challan "${targetNo}".`,
        details: e.message || 'Network error occurred.',
        onRetry: () => handleLoad(targetNo)
      });
    } finally {
      setIsLoading(false);
      setLoadingDocId('');
    }
  };

  const handlePromptLoad = () => {
    const entered = prompt('Enter Delivery Challan Number to load from Google Sheets (e.g. PLEW-DC-00001):', data.dcNo);
    if (entered && entered.trim()) {
      handleLoad(entered.trim());
    }
  };

  const handlePrint = async (eOrOverwrite?: React.MouseEvent | boolean) => {
    const allowOverwrite = eOrOverwrite === true;
    if (!data.customerName || !data.customerName.trim()) {
      setFailureModal({
        isOpen: true,
        message: 'Customer / Party name is required before saving and printing.',
        details: 'Please select or enter a Customer name in the form.'
      });
      return;
    }

    setIsSaving(true);
    try {
      // 1. First save to Google Sheets
      const res = await saveDeliveryChallanToSpreadsheet(data, allowOverwrite);
      if (res.requiresConfirmation) {
        setIsSaving(false);
        setOverwriteModal({
          isOpen: true,
          existingRecord: res.existingRecord,
          pendingAction: 'print'
        });
        return;
      }
      if (!res.success) {
        setFailureModal({
          isOpen: true,
          message: `Insertion to Google Sheets failed for Delivery Challan #${data.dcNo}.`,
          details: res.error || 'Unable to append or update row in Google Sheets tab "Delivery Challans".',
          onRetry: handlePrint
        });
        return;
      }

      // 2. Only show print screen after successful save to Google Sheets & Supabase
      setSaveSuccessMsg(`Saved DC #${data.dcNo} to Google Sheets & Supabase!`);
      setTimeout(() => setSaveSuccessMsg(null), 3000);

      const originalTitle = document.title;
      document.title = `${data.dcNo || 'Delivery_Challan'}_${data.customerName}`;
      window.print();
      document.title = originalTitle;

      // 3. Reset all fields after print and save
      await resetForm();
    } catch (err: any) {
      setFailureModal({
        isOpen: true,
        message: `Insertion to Google Sheets failed for Delivery Challan #${data.dcNo}.`,
        details: err.message || 'Network/Server communication error occurred.',
        onRetry: handlePrint
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async (eOrOverwrite?: React.MouseEvent | boolean) => {
    const allowOverwrite = eOrOverwrite === true;
    if (!data.customerName || !data.customerName.trim()) {
      setFailureModal({
        isOpen: true,
        message: 'Customer / Party name is required before saving to Google Sheets.',
        details: 'Please select or enter a Customer name in the form.'
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await saveDeliveryChallanToSpreadsheet(data, allowOverwrite);
      if (res.requiresConfirmation) {
        setIsSaving(false);
        setOverwriteModal({
          isOpen: true,
          existingRecord: res.existingRecord,
          pendingAction: 'save'
        });
        return;
      }
      if (res.success) {
        setSaveSuccessMsg(`Saved Delivery Challan #${data.dcNo} to Google Sheets & Supabase!`);
        setTimeout(() => setSaveSuccessMsg(null), 4000);
        // Reset all fields after successful save
        await resetForm();
      } else {
        setFailureModal({
          isOpen: true,
          message: `Insertion to Google Sheets failed for Delivery Challan #${data.dcNo}.`,
          details: res.error || 'Failed to update or add row in "Delivery Challans" tab.',
          onRetry: () => handleSave(allowOverwrite)
        });
      }
    } catch (err: any) {
      setFailureModal({
        isOpen: true,
        message: `Insertion to Google Sheets failed for Delivery Challan #${data.dcNo}.`,
        details: err.message || 'Network/Server communication error occurred.',
        onRetry: handleSave
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    if (confirm('Create a new Delivery Challan? This will clear current fields.')) {
      await resetForm();
    }
  };

  const handleDownloadExcel = () => {
    setIsDownloadingExcel(true);
    try {
      // Build rows array for Excel spreadsheet
      const excelRows = data.items.map((item, idx) => ({
        'DC No': data.dcNo,
        'DC Date': data.dcDate,
        'Challan Type': data.challanType,
        'Customer / Party Name': data.customerName,
        'Customer Address': data.customerAddress,
        'Customer GSTIN': data.customerGstin,
        'RGP No': data.rgpNo,
        'RGP Date': data.rgpDate,
        'PO No': data.poNo,
        'PO Date': data.poDate,
        'Vehicle No': data.vehicleNo,
        'Transport Mode': data.modeOfTransport,
        'Item S.No': idx + 1,
        'Material Code': item.materialCode || '',
        'Material Description': item.description,
        'UOM': item.uom || 'NOS',
        'Quantity': item.quantity,
        'Weight': item.weight || '',
        'Item Remarks': item.remarks || '',
        'General Remarks': data.remarks || '',
        'RGP Photo URL': data.rgpPhotoUrl || ''
      }));

      const worksheet = XLSX.utils.json_to_sheet(excelRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Delivery Challan');

      // Auto size column widths
      const max_cols = [
        { wch: 15 }, { wch: 12 }, { wch: 15 }, { wch: 30 }, { wch: 35 },
        { wch: 18 }, { wch: 22 }, { wch: 12 }, { wch: 15 }, { wch: 12 },
        { wch: 15 }, { wch: 15 }, { wch: 8 }, { wch: 15 }, { wch: 45 },
        { wch: 8 }, { wch: 8 }, { wch: 12 }, { wch: 20 }, { wch: 35 }
      ];
      worksheet['!cols'] = max_cols;

      XLSX.writeFile(workbook, `${data.dcNo || 'Delivery_Challan'}.xlsx`);
    } catch (err: any) {
      alert('Failed to generate Excel file: ' + err.message);
    } finally {
      setIsDownloadingExcel(false);
    }
  };

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    try {
      if (!data.customerName || !data.customerName.trim()) {
        alert('Please enter or select a Customer name first.');
        setIsDownloadingPdf(false);
        return;
      }

      const element = document.getElementById('dc-capture-area');
      if (!element) {
        // Fallback to native print / save as PDF
        window.print();
        setIsDownloadingPdf(false);
        return;
      }

      const domtoimage = (await import('dom-to-image')).default;
      const { jsPDF } = await import('jspdf');

      const dataUrl = await domtoimage.toJpeg(element, {
        quality: 0.95,
        bgcolor: '#ffffff',
        style: {
          transform: 'none',
          transformOrigin: 'top left',
          margin: '0',
          boxShadow: 'none'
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
      const safeCustomer = (data.customerName || 'Challan').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 30);
      pdf.save(`${data.dcNo || 'Delivery_Challan'}_${safeCustomer}.pdf`);
    } catch (err: any) {
      console.warn('Direct PDF canvas capture notice, falling back to browser print/save as PDF:', err);
      window.print();
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  if (!mounted) {
    return (
      <div className="h-full bg-slate-950 flex items-center justify-center text-amber-400 gap-2">
        <Loader2 className="w-6 h-6 animate-spin" />
        <span className="text-sm font-bold">Loading Delivery Challan...</span>
      </div>
    );
  }

  return (
    <div className="h-full bg-slate-950 font-sans text-slate-100 flex flex-col selection:bg-amber-500/30">

      {/* Page Sticky Header */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-900/80 backdrop-blur-xl px-4 sm:px-6 print:hidden sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="Back to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black tracking-tighter bg-gradient-to-r from-amber-400 to-yellow-500 bg-clip-text text-transparent uppercase leading-none flex items-center gap-2">
                Delivery Challan <Sparkles className="w-4 h-4 text-amber-400" />
              </h1>
              {editId ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                  <Edit3 className="w-3 h-3" /> EDITING: {editId}
                </span>
              ) : (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  NEW
                </span>
              )}
            </div>
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-0.5">
              AI RGP Extraction & Delivery Generator
            </span>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* View Mode Switcher - Responsive across Mobile, Tablet & Desktop */}
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5 shadow-inner">
            <button
              type="button"
              onClick={() => { setViewMode('split'); setPreviewZoom(0.85); }}
              className={`hidden md:flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                viewMode === 'split' ? 'bg-amber-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Split View (Form + Preview)"
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>Split</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('form')}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                viewMode === 'form' ? 'bg-amber-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Form Focus (Maximized data entry)"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Form</span>
            </button>
            <button
              type="button"
              onClick={() => { setViewMode('preview'); setPreviewZoom(typeof window !== 'undefined' && window.innerWidth < 640 ? 0.48 : 1); }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                viewMode === 'preview' ? 'bg-amber-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Preview Focus (Full A4 inspection)"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview</span>
            </button>
          </div>

          {isLoading && (
            <div className="flex items-center gap-1.5 text-xs text-amber-400 font-bold">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="hidden sm:inline">Loading...</span>
            </div>
          )}

          {saveSuccessMsg && (
            <div className="hidden lg:flex items-center gap-1.5 text-xs text-emerald-400 font-bold bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 rounded-lg">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{saveSuccessMsg}</span>
            </div>
          )}

          <button
            onClick={handlePromptLoad}
            className="hidden sm:flex items-center gap-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer"
            title="Load DC by Number"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Load DC</span>
          </button>

          <button
            onClick={handleReset}
            className="hidden sm:flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer"
            title="Create New DC"
          >
            <RefreshCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">New DC</span>
          </button>

          <Link
            href="/rgp-pending-quotations"
            className="hidden sm:flex items-center gap-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/40 px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer"
            title="View all RGPs & Gate Passes pending quotations"
          >
            <Clock className="w-3.5 h-3.5 text-purple-400" />
            <span className="hidden xl:inline">Pending Quotations</span>
          </Link>

          <button
            onClick={handleDownloadExcel}
            disabled={isDownloadingExcel}
            className="hidden lg:flex items-center gap-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/40 px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer"
            title="Download Excel"
          >
            {isDownloadingExcel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
            <span>Excel</span>
          </button>

          {/* Dedicated Download PDF button for Desktop and Mobile */}
          <button
            onClick={handleDownloadPdf}
            disabled={isDownloadingPdf || isLoading}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 sm:px-3 py-2 text-xs font-bold shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-50"
            title="Download Delivery Challan as PDF directly"
          >
            {isDownloadingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>PDF</span>
          </button>

          <button
            onClick={handleSave}
            disabled={isSaving || isLoading}
            className="flex items-center gap-1.5 sm:gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white px-2.5 sm:px-4 py-2 text-xs font-extrabold shadow-lg transition-all active:scale-95 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span className="hidden xs:inline sm:inline">{editId ? 'Save Changes' : 'Save to Sheets'}</span>
            <span className="xs:hidden sm:hidden">Save</span>
          </button>

          <button
            onClick={handlePrint}
            disabled={isSaving || isLoading}
            className="flex items-center gap-1.5 sm:gap-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white px-2.5 sm:px-4 py-2 text-xs font-extrabold shadow-lg transition-all active:scale-95 cursor-pointer disabled:opacity-50"
            title="Save to Google Sheets and Print Challan (Resets all fields)"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
            <span className="hidden sm:inline">Print & Save</span>
            <span className="sm:hidden">Print</span>
          </button>
        </div>
      </header>

      {/* Fullscreen Loading Overlay for Delivery Challan */}
      <LoadingOverlay
        isOpen={isLoading}
        title={loadingDocId?.includes('Next') || loadingDocId?.includes('Auto') ? 'Generating DC Number' : 'Loading Delivery Challan'}
        badge={loadingDocId || data.dcNo}
        subtitle={loadingDocId?.includes('Next') || loadingDocId?.includes('Auto') ? 'Connecting to Google Sheets & fetching latest DC sequence...' : 'Connecting to Google Sheets & loading full Delivery Challan record...'}
        accentColor="amber"
        iconType="delivery-challan"
      />

      {/* Overwrite Confirmation Modal */}
      <OverwriteConfirmModal
        isOpen={overwriteModal.isOpen}
        onClose={() => setOverwriteModal(prev => ({ ...prev, isOpen: false }))}
        onConfirm={() => {
          const action = overwriteModal.pendingAction;
          setOverwriteModal(prev => ({ ...prev, isOpen: false }));
          if (action === 'print') {
            handlePrint(true);
          } else {
            handleSave(true);
          }
        }}
        docType="Delivery Challan"
        docNumber={data.dcNo}
        existingRecordInfo={overwriteModal.existingRecord}
        isSaving={isSaving}
      />

      {/* Failure Popup for Delivery Challan */}
      <FailureModal
        isOpen={failureModal.isOpen}
        onClose={() => setFailureModal(prev => ({ ...prev, isOpen: false }))}
        message={failureModal.message}
        details={failureModal.details}
        onRetry={failureModal.onRetry}
      />

      {/* Main Workspace Layout */}
      <main className="flex-1 flex flex-col md:flex-row overflow-hidden print:block bg-[#020617]">

        {/* Left Input Form Section */}
        <section 
          id="dc-form-container"
          className={`${
            viewMode === 'preview' ? 'hidden' : 'block'
          } border-b md:border-b-0 md:border-r border-slate-900 bg-slate-950/40 overflow-y-auto print:hidden shadow-inner custom-scrollbar ${
            viewMode === 'form' 
              ? 'flex-1 w-full max-w-4xl mx-auto py-6 px-4 sm:px-8' 
              : 'w-full md:w-[500px] lg:w-[550px] xl:w-[600px] flex-shrink-0'
          }`}
        >
          <div className="px-6 py-3 border-b border-white/5 bg-white/[0.02] flex items-center justify-between">
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
              {editId ? `Editing Delivery Challan #${data.dcNo}` : 'AI Input & Data Controls'}
            </p>
            <div className="flex items-center gap-2">
              <span className="text-[10px] bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded font-bold">
                {data.challanType || 'RGP'} Active
              </span>
              {viewMode === 'form' && (
                <button
                  type="button"
                  onClick={() => setViewMode('split')}
                  className="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded font-bold transition-colors cursor-pointer"
                >
                  View Split ➔
                </button>
              )}
            </div>
          </div>
          <DeliveryChallanForm data={data} onChange={setData} onLoad={handleLoad} isLoading={isLoading} />
        </section>

        {/* Right Preview Section - ALWAYS rendered in DOM for Print / PDF capture */}
        <section 
          id="dc-preview-container"
          className={`${
            viewMode === 'form' ? 'hidden md:flex print:block' : 'flex'
          } flex-1 overflow-auto bg-slate-950/90 p-4 sm:p-6 flex-col items-center print:block print:p-0 print:bg-white custom-scrollbar`}
        >
          {/* Zoom Controls Bar */}
          <div className="mb-3 flex items-center justify-between w-full max-w-[210mm] px-2 print:hidden">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="tracking-wide">Live A4 Printable Preview</span>
            </div>
            <div className="flex items-center gap-1.5 bg-slate-900/90 border border-slate-800 rounded-lg p-1 shadow-sm">
              <button
                type="button"
                onClick={() => setPreviewZoom(prev => Math.max(0.5, +(prev - 0.05).toFixed(2)))}
                className="p-1 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded transition-colors cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono font-bold text-amber-400 px-1.5 min-w-[42px] text-center">
                {Math.round(previewZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setPreviewZoom(prev => Math.min(1.4, +(prev + 0.05).toFixed(2)))}
                className="p-1 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded transition-colors cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewZoom(viewMode === 'split' ? 0.85 : 1)}
                className="px-2 py-0.5 text-[10px] font-bold text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded transition-colors cursor-pointer border-l border-slate-800 ml-1"
                title="Reset Zoom"
              >
                Fit
              </button>
            </div>
          </div>

          {/* Scaled Preview Wrapper with Safe Margins to never clip */}
          <div className="w-full flex justify-center overflow-visible print:w-full print:block print:overflow-visible">
            <div 
              className="preview-scale-wrapper transition-transform duration-150 origin-top shadow-[0_20px_50px_rgba(0,0,0,0.6)] print:!transform-none print:!m-0 print:!mb-0 print:!w-full print:shadow-none"
              style={{
                transform: `scale(${previewZoom})`,
                marginBottom: `${Math.max(0, (1 - previewZoom) * -297)}mm`
              }}
            >
              <DeliveryChallanPreview data={data} />
            </div>
          </div>
        </section>
      </main>

      {/* Global CSS for Print Optimization */}
      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #1e293b;
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #334155;
        }

        @media print {
          html, body {
            background: white !important;
            color: black !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            height: auto !important;
          }
          header, #dc-form-container, button, nav, aside {
            display: none !important;
          }
          main {
            display: block !important;
            overflow: visible !important;
            background: white !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
          }
          .preview-scale-wrapper,
          [style*="scale"] {
            transform: none !important;
            -webkit-transform: none !important;
            margin: 0 auto !important;
            margin-bottom: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            box-shadow: none !important;
          }
          #dc-preview-container {
            display: block !important;
            padding: 0 !important;
            margin: 0 auto !important;
            width: 100% !important;
            max-width: 200mm !important;
            overflow: visible !important;
            border: none !important;
            background: white !important;
          }
          #pdf-wrapper {
            display: block !important;
            box-shadow: none !important;
            margin: 0 auto !important;
            padding: 0 !important;
            width: 100% !important;
            max-width: 200mm !important;
          }
          #dc-capture-area {
            box-shadow: none !important;
            margin: 0 auto !important;
            width: 100% !important;
            max-width: 200mm !important;
            min-height: 0 !important;
            height: auto !important;
            padding: 3mm 4mm !important;
            background: white !important;
            color: #0f172a !important;
            page-break-after: avoid !important;
            break-after: avoid !important;
          }
          @page {
            size: A4 portrait;
            margin: 5mm;
          }
        }
      `}</style>
    </div>
  );
}
