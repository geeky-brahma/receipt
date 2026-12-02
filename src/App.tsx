/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { toJpeg } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  DonorDetails,
  OrgDetails,
  ReceiptRecord,
  TransactionDetails
} from './types/receipt';
import {
  DEFAULT_ORG_DETAILS,
  SAMPLE_DONOR,
  SAMPLE_TRANSACTION
} from './utils/defaultData';
import { PasswordModal } from './components/PasswordModal';
import { ReceiptPreview } from './components/ReceiptPreview';
import { ReceiptForm } from './components/ReceiptForm';
import { ReceiptHistoryModal } from './components/ReceiptHistoryModal';
import { WhatsAppShareModal } from './components/WhatsAppShareModal';
import { normalizeReceiptRecord, receiptApi } from './utils/receiptApi';
import { sanitizeSheetDate } from './utils/numberToWords';
import {
  History,
  Lock,
  Printer,
  FileCheck2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Sparkles,
  CheckCircle,
  Shield,
  RotateCcw,
  LoaderCircle
} from 'lucide-react';

const AUTO_LOCK_DELAY = 10 * 60 * 1000;
const DRAFT_STORAGE_KEY = 'sansad_receipt_draft';

const getCurrentMonthKey = () => {
  const now = new Date();
  return `${String(now.getMonth() + 1)}${String(now.getFullYear()).slice(-2)}`;
};

const getNextReceiptNo = (records: ReceiptRecord[]): string => {
  const monthPrefix = getCurrentMonthKey();
  const currentMonthRecords = records.filter((record) => {
    const match = record.receiptNo.match(/^SJS-(\d{1,2})(\d{2})\/(\d+)$/i);
    if (!match) return false;
    const [, month, year, serial] = match;
    return `${month}${year}` === monthPrefix && !Number.isNaN(Number(serial));
  });

  const highestSerial = currentMonthRecords.reduce((highest, record) => {
    const match = record.receiptNo.match(/^SJS-(\d{1,2})(\d{2})\/(\d+)$/i);
    if (!match) return highest;
    return Math.max(highest, Number(match[3]));
  }, 0);

  const nextSerial = highestSerial + 1;
  return `SJS-${monthPrefix}/${nextSerial}`;
};

const getReceiptMonthKey = (receiptNo: string): string | null => {
  const match = receiptNo.match(/^SJS-(\d{1,2})(\d{2})\/(\d+)$/i);
  if (!match) return null;
  return `${match[1]}${match[2]}`;
};

interface ReceiptDraft {
  org: OrgDetails;
  donor: DonorDetails;
  transaction: TransactionDetails;
  savedAt: string;
}

const readSavedDraft = (): ReceiptDraft | null => {
  try {
    const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
};

export default function App() {
  // 1. Auth State
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    return localStorage.getItem('sansad_auth_unlocked') === 'true';
  });

  const [savedDraft] = useState<ReceiptDraft | null>(() => readSavedDraft());

  // 2. Organization State
  const [org, setOrg] = useState<OrgDetails>(() => {
    let savedLogo = localStorage.getItem('sansad_savedLogo');
    // If previously saved logo was any vector SVG or older placeholder, reset to the direct user image
    if (savedLogo && (savedLogo.startsWith('data:image/svg') || savedLogo.includes('<svg') || savedLogo.includes('Chaka'))) {
      savedLogo = null;
      localStorage.removeItem('sansad_savedLogo');
    }
    const savedSignatory = savedDraft?.org.signatory || DEFAULT_ORG_DETAILS.signatory;
    return {
      ...DEFAULT_ORG_DETAILS,
      ...(savedDraft?.org || {}),
      logoUrl: savedLogo || savedDraft?.org.logoUrl || DEFAULT_ORG_DETAILS.logoUrl,
      signatory: savedSignatory,
      signatureUrl: savedSignatory === 'biranchi' ? '/biranchi_sign.png' : '/sunil_sign.jpg'
    };
  });

  // 3. Donor State
  const [donor, setDonor] = useState<DonorDetails>(savedDraft?.donor || {
    name: '',
    relationType: null,
    relationName: '',
    address: '',
    gotra: '',
    idType: 'ପ୍ୟାନ୍',
    idNumber: '',
    phone: '',
    email: ''
  });

  // 4. Transaction State
  const [transaction, setTransaction] = useState<TransactionDetails>(() => ({
    receiptNo: getNextReceiptNo([]),
    amount: 0,
    mode: '',
    txnId: '',
    selectedAnudan: [],
    selectedDaan: [],
    anudanType: savedDraft?.transaction.anudanType || 'ସାମୟିକ',
    customSeva: '',
    showUpiQr: false,
    signatory: savedDraft?.transaction.signatory || (savedDraft?.org?.signatory ?? DEFAULT_ORG_DETAILS.signatory),
    ...savedDraft?.transaction,
    date: sanitizeSheetDate(
      savedDraft?.transaction.date || new Date().toISOString().split('T')[0],
      'iso'
    ),
    sevaDate: sanitizeSheetDate(savedDraft?.transaction.sevaDate || '', 'display'),
    anudanPurpose: savedDraft?.transaction.anudanPurpose || ''
  }));

  // 5. History / Registry State
  const [records, setRecords] = useState<ReceiptRecord[]>(() => {
    try {
      const saved = localStorage.getItem('sansad_receipt_records');
      return saved ? (JSON.parse(saved) as ReceiptRecord[]).map(normalizeReceiptRecord) : [];
    } catch {
      return [];
    }
  });
  const [isSyncingRecords, setIsSyncingRecords] = useState(false);
  const [isSavingRecord, setIsSavingRecord] = useState(false);
  const [recordMode, setRecordMode] = useState<'new' | 'view' | 'edit'>('new');
  const [activeRecord, setActiveRecord] = useState<ReceiptRecord | null>(null);

  // 6. UI Modals & Notifications
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // 7. Preview Zoom & Scaling
  const [manualZoom, setManualZoom] = useState<number | null>(null);
  const previewWrapperRef = useRef<HTMLDivElement>(null);
  const receiptRef = useRef<HTMLDivElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  useEffect(() => {
    let isMounted = true;
    const syncRecords = async (updateNextReceiptNumber = false) => {
      setIsSyncingRecords(true);
      try {
        await receiptApi.syncPending();
        const sharedRecords = await receiptApi.list();
        const pendingRecords = receiptApi.getPending();
        const pendingIds = new Set(pendingRecords.map((record) => record.id));
        const syncedRecords = [
          ...pendingRecords,
          ...sharedRecords.filter((record) => !pendingIds.has(record.id))
        ];
        if (isMounted) {
          setRecords(syncedRecords);
          localStorage.setItem('sansad_receipt_records', JSON.stringify(syncedRecords));
          if (updateNextReceiptNumber) {
            setTransaction((previous) => ({
              ...previous,
              receiptNo: getNextReceiptNo(syncedRecords)
            }));
          }
        }
      } catch (error) {
        console.error('Google Sheets sync failed:', error);
        if (isMounted) {
          const message = error instanceof Error ? error.message : 'Google Sheet unavailable.';
          showToast(`⚠️ ${message} Pending receipts remain saved on this device.`);
        }
      } finally {
        if (isMounted) setIsSyncingRecords(false);
      }
    };
    void syncRecords(true);
    const syncInterval = window.setInterval(() => void syncRecords(), 30_000);
    const handleOnline = () => void syncRecords();
    window.addEventListener('online', handleOnline);
    return () => {
      isMounted = false;
      window.clearInterval(syncInterval);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const saveDraft = () => {
    if (recordMode === 'view') return;
    const draft: ReceiptDraft = {
      org,
      donor,
      transaction,
      savedAt: new Date().toISOString()
    };
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  };

  useEffect(() => {
    if (!isUnlocked) return;

    let lockTimer: number;
    const lockAfterInactivity = () => {
      saveDraft();
      localStorage.removeItem('sansad_auth_unlocked');
      setIsUnlocked(false);
    };
    const resetLockTimer = () => {
      window.clearTimeout(lockTimer);
      lockTimer = window.setTimeout(lockAfterInactivity, AUTO_LOCK_DELAY);
    };
    const activityEvents = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart'];

    resetLockTimer();
    activityEvents.forEach((eventName) => window.addEventListener(eventName, resetLockTimer));

    return () => {
      window.clearTimeout(lockTimer);
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, resetLockTimer));
    };
  }, [isUnlocked, org, donor, transaction]);

  // Compute responsive auto-scale for A4 container (794px width)
  const [autoScale, setAutoScale] = useState<number>(0.85);

  const updateScale = () => {
    if (previewWrapperRef.current) {
      const containerWidth = previewWrapperRef.current.clientWidth - 48; // padding margin
      const scale = Math.min(1.05, Math.max(0.35, containerWidth / 794));
      setAutoScale(scale);
    }
  };

  useEffect(() => {
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [isUnlocked]);

  const currentScale = manualZoom !== null ? manualZoom : autoScale;

  // Save to Receipt Register (creates new record or updates existing when editing)
  const handleSaveToHistory = async (): Promise<boolean> => {
    if (isSavingRecord || recordMode === 'view') return false;

    if (!donor.name.trim() && transaction.amount === 0) {
      showToast('⚠️ Please enter donor name or amount before saving.');
      return false;
    }

    const isEditingExisting = recordMode === 'edit' && activeRecord !== null;
    const receiptNo = isEditingExisting
      ? transaction.receiptNo.trim() || activeRecord.receiptNo
      : getNextReceiptNo(records);
    const signatory = transaction.signatory || org.signatory;
    const transactionToSave = { ...transaction, receiptNo, signatory };
    setTransaction(transactionToSave);
    const recordToSave: ReceiptRecord = {
      id: isEditingExisting
        ? activeRecord.id
        : `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      receiptNo,
      date: transactionToSave.date,
      createdAt: isEditingExisting ? activeRecord.createdAt : new Date().toISOString(),
      donor: { ...donor },
      transaction: transactionToSave,
      totalAmount: transactionToSave.amount,
      signatory
    };

    try {
      setIsSavingRecord(true);
      receiptApi.queueSave(recordToSave);
      await receiptApi.syncPending();
      const updated = isEditingExisting
        ? records.map((record) => (record.id === recordToSave.id ? recordToSave : record))
        : [recordToSave, ...records.filter((record) => record.id !== recordToSave.id)];
      setRecords(updated);
      localStorage.setItem('sansad_receipt_records', JSON.stringify(updated));
      if (isEditingExisting) {
        setActiveRecord(recordToSave);
        showToast(`✅ ରସିଦ୍ ${recordToSave.receiptNo} ଅପଡେଟ୍ ହେଲା!`);
      } else {
        showToast(`✅ ରସିଦ୍ ${recordToSave.receiptNo} ସଫଳତାର ସହିତ ସଞ୍ଚିତ ହେଲା!`);
      }
      return true;
    } catch (error) {
      console.error('Google Sheets save failed:', error);
      const updated = isEditingExisting
        ? records.map((record) => (record.id === recordToSave.id ? recordToSave : record))
        : [recordToSave, ...records.filter((record) => record.id !== recordToSave.id)];
      setRecords(updated);
      localStorage.setItem('sansad_receipt_records', JSON.stringify(updated));
      if (isEditingExisting) {
        setActiveRecord(recordToSave);
      }
      showToast('📥 Saved on this device. It will sync to Google Sheets when internet returns.');
      return true;
    } finally {
      setIsSavingRecord(false);
    }
  };

  const applyRecordToForm = (record: ReceiptRecord) => {
    const normalized = normalizeReceiptRecord(record);
    const signatory = normalized.signatory || normalized.transaction.signatory || org.signatory;
    setDonor({ ...normalized.donor });
    setTransaction({
      ...normalized.transaction,
      signatory,
      receiptNo: normalized.receiptNo
    });
    setOrg((prev) => ({
      ...prev,
      signatory,
      signatureUrl: signatory === 'biranchi' ? '/biranchi_sign.png' : '/sunil_sign.jpg'
    }));
  };

  // View Record from History (read-only)
  const handleViewRecord = (record: ReceiptRecord) => {
    applyRecordToForm(record);
    setActiveRecord(record);
    setRecordMode('view');
    showToast(`👁️ Viewing receipt ${record.receiptNo} (Read-only)`);
  };

  // Edit Record from History (updates existing record)
  const handleEditRecord = (record: ReceiptRecord) => {
    applyRecordToForm(record);
    setActiveRecord(record);
    setRecordMode('edit');
    showToast(`✏️ Editing receipt ${record.receiptNo}`);
  };

  // Delete Record from History
  const handleDeleteRecord = async (id: string) => {
    try {
      setIsSyncingRecords(true);
      await receiptApi.remove(id);
      const updated = records.filter((r) => r.id !== id);
      setRecords(updated);
      localStorage.setItem('sansad_receipt_records', JSON.stringify(updated));
      showToast('Record deleted from Google Sheets.');
    } catch (error) {
      console.error('Google Sheets delete failed:', error);
      showToast('❌ Could not delete the record from Google Sheets.');
    } finally {
      setIsSyncingRecords(false);
    }
  };

  // Clear All Records
  const handleClearAllRecords = async () => {
    try {
      setIsSyncingRecords(true);
      await receiptApi.clear();
      setRecords([]);
      localStorage.removeItem('sansad_receipt_records');
      showToast('All records cleared from Google Sheets.');
    } catch (error) {
      console.error('Google Sheets clear failed:', error);
      showToast('❌ Could not clear Google Sheets records.');
    } finally {
      setIsSyncingRecords(false);
    }
  };

  // High Resolution PDF Generation via html-to-image & jspdf
  const handleGeneratePdf = async () => {
    if (!receiptRef.current) return;
    setIsGeneratingPdf(true);

    try {
      const element = receiptRef.current;

      // Ensure any images are fully decoded
      const imgs = element.querySelectorAll('img');
      await Promise.all(
        Array.from(imgs).map(async (img) => {
          if (!img.complete) {
            await new Promise((resolve) => {
              img.onload = resolve;
              img.onerror = resolve;
            });
          }
        })
      );

      // Capture receipt DOM element directly
      const imgData = await toJpeg(element, {
        quality: 0.98,
        pixelRatio: 2, // 2x high resolution (1588 x 2246 px)
        backgroundColor: '#ffffff',
        width: 794,
        height: 1123,
        skipFonts: true,
        cacheBust: false
      });

      if (!imgData || imgData.length < 1500) {
        throw new Error('Image capture returned an empty buffer');
      }

      const pdf = new jsPDF('p', 'mm', 'a4');
      pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);

      const fileName = `${transaction.receiptNo || 'Receipt'}_Donation.pdf`;
      pdf.save(fileName);

      // Save/update only when creating or editing; viewing an old record just downloads its PDF.
      if (recordMode === 'view') {
        showToast(`📄 PDF ଡାଉନଲୋଡ୍ ସମ୍ପୂର୍ଣ୍ଣ: ${fileName}`);
      } else {
        const saved = await handleSaveToHistory();
        if (saved) {
          showToast(`📄 PDF ଡାଉନଲୋଡ୍ ସମ୍ପୂର୍ଣ୍ଣ: ${fileName}`);
        }
      }
    } catch (err) {
      console.error('PDF Generation Error:', err);
      showToast('❌ Failed to generate PDF. You can also use the Direct Print button.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Direct Print handler
  const handleDirectPrint = () => {
    window.print();
  };

  // Fill Sample Data
  const handleFillSample = () => {
    setDonor(SAMPLE_DONOR);
    setTransaction(SAMPLE_TRANSACTION);
    showToast('✨ Sample devotee data filled for Sri Jagannath Sansad!');
  };

  // Reset form to blank new receipt
  const handleNewReceipt = () => {
    setActiveRecord(null);
    setRecordMode('new');
    setDonor({
      name: '',
      relationType: null,
      relationName: '',
      address: '',
      gotra: '',
      idType: 'ପ୍ୟାନ୍',
      idNumber: '',
      phone: '',
      email: ''
    });
    setTransaction({
      receiptNo: getNextReceiptNo(records),
      date: new Date().toISOString().split('T')[0],
      amount: 0,
      mode: '',
      txnId: '',
      selectedAnudan: [],
      selectedDaan: [],
      anudanType: 'ସାମୟିକ',
      anudanPurpose: '',
      customSeva: '',
      sevaDate: '',
      showUpiQr: false,
      signatory: org.signatory
    });
    showToast('✨ New blank receipt created.');
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-800">
      
      {/* Password Overlay Modal */}
      <PasswordModal
        isOpen={!isUnlocked}
        onSuccess={() => setIsUnlocked(true)}
      />

      {/* History Register Modal */}
      <ReceiptHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        records={records}
        onViewRecord={handleViewRecord}
        onEditRecord={handleEditRecord}
        onDeleteRecord={handleDeleteRecord}
        onClearAll={handleClearAllRecords}
      />

      {/* WhatsApp Share Modal */}
      <WhatsAppShareModal
        isOpen={isWhatsAppOpen}
        onClose={() => setIsWhatsAppOpen(false)}
        donor={donor}
        transaction={transaction}
        org={org}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-2xl text-xs font-bold border border-slate-700 animate-in fade-in slide-in-from-top-3 flex items-center gap-2">
          <span>{toastMessage}</span>
        </div>
      )}

      {isSavingRecord && (
        <div className="fixed inset-0 z-[60] bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-emerald-200 px-7 py-6 flex flex-col items-center gap-3 text-center">
            <LoaderCircle className="w-10 h-10 text-emerald-700 animate-spin" />
            <div>
              <p className="font-black text-slate-800">Saving receipt</p>
              <p className="text-sm text-slate-500 mt-1">Syncing details with Google Sheets...</p>
            </div>
          </div>
        </div>
      )}

      {/* TOP APPLICATION BAR */}
      <header className="bg-gradient-to-r from-orange-700 via-orange-800 to-amber-900 text-white shadow-md z-30 no-print">
        <div className="max-w-[1700px] mx-auto px-4 py-2.5 flex items-center justify-between">
          
          {/* Logo & Title */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white p-0.5 shadow-md flex items-center justify-center overflow-hidden border border-orange-300">
              <img
                src={org.logoUrl || '/images.jpg'}
                alt="Emblem"
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div>
              <h1 className="font-black text-lg md:text-xl tracking-tight leading-tight">
                ଶ୍ରୀ ଜଗନ୍ନାଥ ସଂସଦ ରସିଦ୍ ବହି
              </h1>
              <p className="text-[11px] text-orange-200 font-semibold tracking-wider uppercase">
                Official Donation Receipt & Invoice Maker • Garoi Ashram
              </p>
            </div>
          </div>

          {/* Top Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleNewReceipt}
              className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 border border-white/20"
              title="Start a new blank receipt"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">ନୂଆ ରସିଦ୍ (New)</span>
            </button>

            <button
              onClick={() => setIsHistoryOpen(true)}
              className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 border border-white/20 relative"
              title="Open receipts registry and collection stats"
            >
              <History className="w-3.5 h-3.5 text-orange-200" />
              <span className="hidden sm:inline">ରସିଦ୍ ଖାତା (Records)</span>
              {records.length > 0 && (
                <span className="bg-amber-400 text-slate-900 text-[10px] font-black px-1.5 py-0.2 rounded-full">
                  {records.length}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                saveDraft();
                localStorage.removeItem('sansad_auth_unlocked');
                setIsUnlocked(false);
              }}
              className="px-2.5 py-1.5 bg-black/20 hover:bg-black/40 text-orange-200 hover:text-white rounded-lg text-xs font-semibold transition flex items-center gap-1"
              title="Lock receipt system"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      {/* MAIN TWO-COLUMN SPLIT INTERFACE */}
      <main
        className={`flex-1 max-w-[1700px] w-full mx-auto p-3 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 overflow-hidden transition-all duration-300 ${
          !isUnlocked ? 'filter blur-sm select-none pointer-events-none' : ''
        }`}
      >
        {/* LEFT COLUMN: RECEIPT FORM (5 cols on wide screens) */}
        <section className="lg:col-span-5 h-[calc(100vh-85px)] overflow-y-auto pr-1 no-print">
          <ReceiptForm
            donor={donor}
            setDonor={setDonor}
            transaction={transaction}
            setTransaction={setTransaction}
            org={org}
            setOrg={setOrg}
            recordMode={recordMode}
            onStartNewReceipt={handleNewReceipt}
            onSwitchToEdit={() => {
              if (activeRecord) {
                setRecordMode('edit');
                showToast(`✏️ Editing receipt ${activeRecord.receiptNo}`);
              }
            }}
            onGeneratePdf={handleGeneratePdf}
            onDirectPrint={handleDirectPrint}
            onSaveToHistory={handleSaveToHistory}
            onFillSample={handleFillSample}
            onShareWhatsApp={() => setIsWhatsAppOpen(true)}
            isGeneratingPdf={isGeneratingPdf}
            isSavingRecord={isSavingRecord}
          />
        </section>

        {/* RIGHT COLUMN: LIVE A4 RECEIPT PREVIEW (7 cols on wide screens) */}
        <section
          ref={previewWrapperRef}
          className="lg:col-span-7 h-[calc(100vh-85px)] bg-slate-200/80 rounded-2xl border border-slate-300 shadow-inner flex flex-col overflow-hidden relative"
        >
          {/* Preview Toolbar */}
          <div className="bg-slate-100/90 backdrop-blur-sm border-b border-slate-300 px-4 py-2.5 flex items-center justify-between no-print z-20">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="text-xs font-bold text-slate-700">
                Live A4 Print Preview
              </span>
              <span className="text-[10px] text-slate-500 font-mono hidden sm:inline">
                (794 × 1123 px standard A4 portrait)
              </span>
            </div>

            {/* Zoom / Scaling Controls */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setManualZoom(Math.max(0.4, (currentScale - 0.1)))}
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200 rounded-lg transition"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>

              <span className="text-[11px] font-mono font-bold text-slate-600 w-12 text-center">
                {Math.round(currentScale * 100)}%
              </span>

              <button
                onClick={() => setManualZoom(Math.min(1.3, (currentScale + 0.1)))}
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200 rounded-lg transition"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>

              <button
                onClick={() => setManualZoom(null)}
                className="px-2 py-1 bg-white hover:bg-slate-200 border border-slate-300 rounded text-[11px] font-semibold text-slate-700 transition ml-1"
                title="Fit to Screen"
              >
                Fit
              </button>

              <button
                onClick={() => setManualZoom(1.0)}
                className="px-2 py-1 bg-white hover:bg-slate-200 border border-slate-300 rounded text-[11px] font-semibold text-slate-700 transition"
                title="100% Real Size"
              >
                100%
              </button>
            </div>
          </div>

          {/* Scaled Preview Viewport */}
          <div className="flex-1 overflow-auto p-4 flex justify-center items-start">
            <div
              style={{
                transform: `scale(${currentScale})`,
                transformOrigin: 'top center',
                transition: 'transform 0.15s ease-out'
              }}
              className="shrink-0 shadow-2xl rounded-sm my-2"
            >
              <ReceiptPreview
                ref={receiptRef}
                donor={donor}
                transaction={transaction}
                org={org}
              />
            </div>
          </div>
        </section>
      </main>

      {/* PRINT-ONLY CONTAINER (ACTIVATED ONLY DURING WINDOW.PRINT) */}
      <div className="print-only-container hidden">
        <ReceiptPreview
          donor={donor}
          transaction={transaction}
          org={org}
          id="print-section"
        />
      </div>

    </div>
  );
}
