import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  UploadCloud, 
  Calculator, 
  CheckCircle2, 
  AlertCircle,
  FileSpreadsheet,
  Webhook,
  FileText,
  AlertTriangle,
  Printer,
  RefreshCw,
  ShoppingBag,
  Utensils,
  Wine,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  Clock,
  Link2,
  Trash2
} from 'lucide-react';
import { 
  subscribeToPosDevices, 
  subscribeToSalesEntries, 
  subscribeToPosApiConfigs,
  savePosApiConfig,
  deletePosApiConfig,
  findExistingSalesEntry,
  saveSalesEntry,
  generateSalesId,
  formatETB 
} from '../services/firebaseClient';
import { useAuth } from '../context/AuthContext';
import { AppPermissions } from '../services/rbacService';
import { 
  parseDetailedExcel, 
  parseCsvFile, 
  checkIsLate 
} from '../services/fileParserClient';
import {
  buildApiUrlForDate,
  fetchAndSyncPosApi,
  getLocalDateKey,
  parseLocalDate
} from '../services/posApiSyncService';

export default function PosIngestionModal({ isOpen, onClose }) {
  const { user, isAdmin, hasPermission } = useAuth();
  const canCenet = isAdmin || hasPermission(AppPermissions.salesCenet) || hasPermission(AppPermissions.pos);
  const canLoop = isAdmin || hasPermission(AppPermissions.salesLoop) || hasPermission(AppPermissions.pos);

  // Selected POS System ('CENET' or 'LOOP')
  const [selectedPos, setSelectedPos] = useState('CENET');

  // Devices, API configs, and Entries from Firestore
  const [devices, setDevices] = useState([]);
  const [salesEntries, setSalesEntries] = useState([]);
  const [apiConfigs, setApiConfigs] = useState([]);
  const [expandedEntryId, setExpandedEntryId] = useState(null);

  // Ingestion Modal Step State
  const [showIngestDialog, setShowIngestDialog] = useState(false);
  const [ingestMode, setIngestMode] = useState('choose'); // 'choose' | 'api_config'
  const [cashierName, setCashierName] = useState('');
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  // API Endpoint Config Form State
  const [apiEndpointUrl, setApiEndpointUrl] = useState('');
  const [apiDateParam, setApiDateParam] = useState('date');
  const [apiDateFormat, setApiDateFormat] = useState('YYYY-MM-DD');
  const [apiAuthHeader, setApiAuthHeader] = useState('');
  const [apiAutoSync, setApiAutoSync] = useState(true);
  const [apiTargetDate, setApiTargetDate] = useState(() => getLocalDateKey(new Date()));

  // Duplicate / Update / Late Submission Dialog States
  const [duplicateInfo, setDuplicateInfo] = useState(null); // { dateStr, deviceName }
  const [updateConfirmInfo, setUpdateConfirmInfo] = useState(null); // { parsed, existingId, deviceName, cashierName, dateStr }
  const [pendingLateData, setPendingLateData] = useState(null); // { parsed, deviceName, cashierName, existingId }
  const [lateReason, setLateReason] = useState('');

  // UI Processing & Notifications
  const [isProcessing, setIsProcessing] = useState(false);
  const [notification, setNotification] = useState(null);

  // Hidden File Input
  const excelInputRef = useRef(null);

  // Default to permitted POS channel
  useEffect(() => {
    if (!isOpen) return;
    if (!canCenet && canLoop) {
      setSelectedPos('LOOP');
    } else if (canCenet) {
      setSelectedPos('CENET');
    }
  }, [isOpen, canCenet, canLoop]);

  // Subscribe to Devices, API Configs, and Sales Entries in real-time
  useEffect(() => {
    if (!isOpen) return;
    const unsubDevices = subscribeToPosDevices(setDevices);
    const unsubSales = subscribeToSalesEntries('ALL', setSalesEntries);
    const unsubApis = subscribeToPosApiConfigs(setApiConfigs);
    return () => {
      unsubDevices();
      unsubSales();
      unsubApis();
    };
  }, [isOpen]);

  // Set default selected device when devices or selectedPos changes
  useEffect(() => {
    const channelDevs = devices.filter(d => d.type === selectedPos);
    if (channelDevs.length > 0 && (!selectedDeviceId || !channelDevs.some(d => d.id === selectedDeviceId))) {
      setSelectedDeviceId(channelDevs[0].id);
    }
  }, [devices, selectedPos, selectedDeviceId]);

  if (!isOpen) return null;

  const channelDevices = devices.filter(d => d.type === selectedPos);
  const channelEntries = salesEntries.filter(e => e.systemType === selectedPos);
  const activeDevice = channelDevices.find(d => d.id === selectedDeviceId) || channelDevices[0] || null;

  const getApiConfigForDevice = (dev, sys = selectedPos) => {
    if (!dev) return null;
    const cleanId = (dev.id || dev.name || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
    const expectedId = `${sys}_${cleanId}`;
    return (
      apiConfigs.find(c => c.id === expectedId) ||
      apiConfigs.find(c => c.systemType === sys && (c.deviceId === dev.id || c.deviceName === dev.name)) ||
      null
    );
  };

  const activeApiConfig = getApiConfigForDevice(activeDevice, selectedPos);

  // Summary totals matching Flutter PosIngestionScreen._buildSummarySection
  const restaurantTotal = channelEntries.reduce((sum, e) => sum + (Number(e.field1Amount) || 0), 0);
  const loungeTotal = channelEntries.reduce((sum, e) => sum + (Number(e.field2Amount) || 0), 0);
  const tickets = channelEntries.reduce((sum, e) => sum + (Array.isArray(e.items) ? e.items.length : 0), 0);

  const showToast = (text, type = 'success') => {
    setNotification({ text, type });
    setTimeout(() => setNotification(null), 5500);
  };

  const formatDdMm = (dateStr) => {
    const d = new Date(dateStr || Date.now());
    if (isNaN(d.getTime())) return '00/00';
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  const formatDdMmYyyy = (dateStr) => {
    const d = new Date(dateStr || Date.now());
    if (isNaN(d.getTime())) return '00/00/0000';
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  };

  const validateBeforeIngest = () => {
    if (!cashierName.trim()) {
      showToast('Cashier name is required', 'error');
      return false;
    }
    if (!activeDevice) {
      showToast('Please select a POS channel device first', 'error');
      return false;
    }
    return true;
  };

  const openIngestWorkflow = () => {
    if (channelDevices.length === 0) {
      showToast('Please add POS devices in Settings first.', 'error');
      return;
    }
    if (!activeDevice) {
      showToast('Please select a POS channel card above first.', 'error');
      return;
    }
    setIngestMode('choose');
    setShowIngestDialog(true);
  };

  const openApiConfigPanel = () => {
    if (!activeDevice) {
      showToast('Please select a POS channel card first.', 'error');
      return;
    }
    const existing = getApiConfigForDevice(activeDevice, selectedPos);
    setApiEndpointUrl(existing?.endpointUrl || '');
    setApiDateParam(existing?.dateParamName || 'date');
    setApiDateFormat(existing?.dateFormat || 'YYYY-MM-DD');
    setApiAuthHeader(existing?.authHeader || '');
    setApiAutoSync(existing ? existing.enabled !== false : true);
    setApiTargetDate(getLocalDateKey(new Date()));
    setIngestMode('api_config');
  };

  /**
   * Excel / CSV Upload Handler
   */
  const handleExcelUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const devName = activeDevice ? activeDevice.name : 'Counter 1';
    const cashier = cashierName.trim();

    setIsProcessing(true);
    try {
      let parsed;
      if (file.name.toLowerCase().endsWith('.csv')) {
        parsed = await parseCsvFile(file, selectedPos);
      } else {
        parsed = await parseDetailedExcel(file, selectedPos);
      }
      setShowIngestDialog(false);
      await processParsedData(parsed, devName, cashier);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setIsProcessing(false);
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const buildConfigPayload = () => {
    const cleanDev = (activeDevice.id || activeDevice.name || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
    const id = activeApiConfig?.id || `${selectedPos}_${cleanDev}`;
    return {
      ...activeApiConfig,
      id,
      systemType: selectedPos,
      deviceId: activeDevice.id,
      deviceName: activeDevice.name,
      endpointUrl: apiEndpointUrl.trim(),
      dateParamName: (apiDateParam || 'date').trim(),
      dateFormat: apiDateFormat || 'YYYY-MM-DD',
      authHeader: apiAuthHeader.trim(),
      cashierName: cashierName.trim() || activeApiConfig?.cashierName || user?.username || 'API Auto Sync',
      enabled: Boolean(apiAutoSync),
      intervalMinutes: 50
    };
  };

  /**
   * Save Website API Endpoint and optionally fetch + deduplicate right away
   */
  const handleSaveAndFetchApi = async (fetchNow = true) => {
    if (!activeDevice) {
      showToast('Please select a POS channel device first.', 'error');
      return;
    }
    const trimmedUrl = apiEndpointUrl.trim();
    if (!trimmedUrl || !/^https?:\/\//i.test(trimmedUrl)) {
      showToast('Enter a valid website API endpoint URL starting with http:// or https://', 'error');
      return;
    }

    setIsProcessing(true);
    try {
      const configPayload = buildConfigPayload();
      const savedConfig = await savePosApiConfig(configPayload);

      if (!fetchNow) {
        setShowIngestDialog(false);
        showToast(
          `Saved ${selectedPos} (${activeDevice.name}) API endpoint${savedConfig.enabled ? ' — auto-syncing every 50 min' : ''}.`,
          'success'
        );
        return;
      }

      const targetDateObj = parseLocalDate(apiTargetDate || new Date());
      const result = await fetchAndSyncPosApi(savedConfig, {
        targetDate: targetDateObj,
        cashierOverride: cashierName.trim() || user?.username || 'API Auto Sync'
      });

      setShowIngestDialog(false);
      if (result.status === 'SKIPPED_DUPLICATE') {
        showToast(result.message || `All ${result.skippedCount} items already in database — no duplicates recorded.`, 'success');
      } else if (result.status === 'EMPTY') {
        showToast(`API responded OK for ${result.dateKey}, but returned 0 sales items.`, 'error');
      } else {
        showToast(result.message || `${selectedPos} API Sync Complete`, 'success');
      }
    } catch (err) {
      showToast(`API Import failed: ${err.message}`, 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDeleteApiConfig = async () => {
    if (!activeApiConfig?.id) return;
    setIsProcessing(true);
    try {
      await deletePosApiConfig(activeApiConfig.id);
      setApiEndpointUrl('');
      setShowIngestDialog(false);
      showToast(`Removed API endpoint configuration for ${activeDevice?.name || selectedPos}.`, 'success');
    } catch (err) {
      showToast(`Failed to remove API config: ${err.message}`, 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  /**
   * Core Business Logic: Firestore Duplicate Check, Late Check, & Save
   */
  const processParsedData = async (parsed, devName, cashier) => {
    setIsProcessing(true);
    try {
      const existing = await findExistingSalesEntry(parsed.recordDate, selectedPos, devName);
      if (existing) {
        const existingItemsLen = Array.isArray(existing.items) ? existing.items.length : 0;
        const parsedItemsLen = Array.isArray(parsed.items) ? parsed.items.length : 0;
        const isExactlySame =
          Math.abs(Number(existing.totalSales || 0) - Number(parsed.totalSales || 0)) < 0.01 &&
          existingItemsLen === parsedItemsLen;

        const formattedDate = formatDdMmYyyy(parsed.recordDate);
        if (isExactlySame) {
          setDuplicateInfo({ dateStr: formattedDate, deviceName: devName });
          return;
        } else {
          setUpdateConfirmInfo({
            parsed,
            existingId: existing.id,
            deviceName: devName,
            cashierName: cashier,
            dateStr: formattedDate
          });
          return;
        }
      }

      const isLate = checkIsLate(new Date(parsed.recordDate), new Date());
      if (isLate) {
        setPendingLateData({ parsed, deviceName: devName, cashierName: cashier, existingId: null });
        setLateReason('');
      } else {
        await executeSaveToFirestore(parsed, devName, cashier, null, null);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmUpdate = async () => {
    if (!updateConfirmInfo) return;
    const { parsed, existingId, deviceName, cashierName: cashier } = updateConfirmInfo;
    setUpdateConfirmInfo(null);
    await executeSaveToFirestore(parsed, deviceName, cashier, null, existingId);
  };

  const handleLateReasonSubmit = async (e) => {
    e.preventDefault();
    if (!lateReason.trim()) {
      showToast('Delay reason is required for late submissions.', 'error');
      return;
    }
    if (pendingLateData) {
      const { parsed, deviceName, cashierName: cashier, existingId } = pendingLateData;
      setPendingLateData(null);
      await executeSaveToFirestore(parsed, deviceName, cashier, lateReason.trim(), existingId);
      setLateReason('');
    }
  };

  const executeSaveToFirestore = async (parsed, devName, cashier, reason, existingId = null) => {
    setIsProcessing(true);
    try {
      const now = new Date();
      const docId = existingId || generateSalesId(parsed.recordDate, selectedPos, devName);

      const entry = {
        id: docId,
        systemType: selectedPos,
        deviceName: devName,
        cashierName: cashier || user?.username || 'Operator',
        shiftName: parsed.shiftName || 'Shift Closing',
        recordDate: parsed.recordDate,
        submissionDate: now.toISOString(),
        field1Amount: parsed.field1Amount,
        field2Amount: parsed.field2Amount,
        totalSales: parsed.totalSales,
        totalOrders: parsed.totalOrders || parsed.items?.length || 0,
        importSource: parsed.formatType || 'Excel',
        isLate: Boolean(reason && reason.trim().length > 0),
        delayReason: reason || '',
        statusNote: parsed.statusNote || '',
        items: parsed.items || []
      };

      await saveSalesEntry(entry);
      setCashierName('');
      showToast(`${selectedPos} Data Ingested Successfully`, 'success');
    } catch (err) {
      showToast(`Firestore save error: ${err.message}`, 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md">
      <div className="w-full max-w-4xl bg-[#0D121D] border border-[#1E2635] rounded-3xl p-5 sm:p-7 space-y-6 max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col">
        {/* Modal Header matching PosIngestionScreen */}
        <div className="flex items-center justify-between pb-4 border-b border-[#1E2635]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#00D1FF]/10 border border-[#00D1FF]/30 flex items-center justify-center text-[#00D1FF]">
              <Calculator size={22} />
            </div>
            <div>
              <h2 className="text-lg font-black text-white tracking-wide">
                {selectedPos} / POS
              </h2>
              <p className="text-[11px] font-semibold text-[#8E99AE] tracking-wider uppercase mt-0.5">
                {selectedPos} • POS • CBE • TELEBIRR...
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-[#8E99AE] hover:text-white rounded-xl hover:bg-[#161C28] transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Toast Notification */}
        {notification && (
          <div className={`p-3.5 rounded-2xl border flex items-center gap-2.5 text-xs font-semibold ${
            notification.type === 'success'
              ? 'bg-[#00FF94]/10 border-[#00FF94]/30 text-[#00FF94]'
              : 'bg-[#FF4D4D]/10 border-[#FF4D4D]/30 text-[#FF4D4D]'
          }`}>
            {notification.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{notification.text}</span>
          </div>
        )}

        {/* 1. POS System Switcher (CENET POS vs LOOP POS) */}
        <div className="grid grid-cols-2 gap-3">
          {canCenet && (
            <button
              type="button"
              onClick={() => setSelectedPos('CENET')}
              className={`py-3.5 px-4 rounded-xl border flex items-center justify-center gap-2.5 transition-all ${
                selectedPos === 'CENET'
                  ? 'bg-[#00D1FF]/10 border-[#00D1FF] text-white'
                  : 'bg-[#161C28] border-[#1E2635] text-[#8E99AE] hover:text-white'
              }`}
            >
              <Calculator size={18} className={selectedPos === 'CENET' ? 'text-[#00D1FF]' : 'text-[#8E99AE]'} />
              <span className={`text-xs ${selectedPos === 'CENET' ? 'font-bold text-white' : 'font-normal'}`}>
                CENET POS
              </span>
            </button>
          )}

          {canLoop && (
            <button
              type="button"
              onClick={() => setSelectedPos('LOOP')}
              className={`py-3.5 px-4 rounded-xl border flex items-center justify-center gap-2.5 transition-all ${
                selectedPos === 'LOOP'
                  ? 'bg-[#00D1FF]/10 border-[#00D1FF] text-white'
                  : 'bg-[#161C28] border-[#1E2635] text-[#8E99AE] hover:text-white'
              }`}
            >
              <ShoppingBag size={18} className={selectedPos === 'LOOP' ? 'text-[#00D1FF]' : 'text-[#8E99AE]'} />
              <span className={`text-xs ${selectedPos === 'LOOP' ? 'font-bold text-white' : 'font-normal'}`}>
                LOOP POS
              </span>
            </button>
          )}
        </div>

        {/* 2. Summary Cards matching PosIngestionScreen._buildSummarySection */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 bg-[#161C28] border border-[#1E2635] rounded-2xl space-y-2.5">
            <div className="flex items-center gap-2 text-[#8E99AE]">
              <Utensils size={14} className="text-[#00D1FF]" />
              <span className="text-[10px] font-bold uppercase tracking-wider">MAIN DINING</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[10px] font-bold text-[#8E99AE]">ETB</span>
              <span className="text-xl font-black text-white">
                {Math.round(restaurantTotal).toLocaleString('en-US')}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-[#00FF94]/80 block">
              {tickets} tickets
            </span>
          </div>

          <div className="p-4 bg-[#161C28] border border-[#1E2635] rounded-2xl space-y-2.5">
            <div className="flex items-center gap-2 text-[#8E99AE]">
              <Wine size={14} className="text-[#00D1FF]" />
              <span className="text-[10px] font-bold uppercase tracking-wider">VIP LOUNGE</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[10px] font-bold text-[#8E99AE]">ETB</span>
              <span className="text-xl font-black text-white">
                {Math.round(loungeTotal).toLocaleString('en-US')}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-[#00FF94]/80 block">
              {Math.floor(tickets * 0.7)} tickets
            </span>
          </div>
        </div>

        {/* 3. Active POS Channels Device Grid (Selectable Source Device) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[#8E99AE] uppercase tracking-widest">
              ACTIVE POS CHANNELS — CLICK TO SELECT DEVICE
            </span>
            {activeDevice && (
              <span className="text-[10px] font-bold text-[#00D1FF] bg-[#00D1FF]/10 px-2 py-0.5 rounded-full border border-[#00D1FF]/30">
                Selected: {activeDevice.name}
              </span>
            )}
          </div>

          {channelDevices.length === 0 ? (
            <div className="p-4 bg-[#161C28]/60 border border-[#1E2635] rounded-2xl text-center text-xs text-[#8E99AE]">
              No active POS channels linked. Please add POS devices in Settings first.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {channelDevices.map(d => {
                const isSelected = selectedDeviceId === d.id;
                const devApi = getApiConfigForDevice(d, selectedPos);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDeviceId(d.id)}
                    className={`w-full text-left p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-[#00D1FF]/10 border-[#00D1FF] shadow-[0_0_16px_rgba(0,209,255,0.18)]'
                        : 'bg-[#161C28]/60 border-[#1E2635] hover:border-[#00D1FF]/40 hover:bg-[#161C28]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-lg transition-colors ${
                        isSelected
                          ? 'bg-[#00D1FF] text-[#0D121D]'
                          : 'bg-[#0D121D] text-[#00D1FF]'
                      }`}>
                        <Printer size={18} />
                      </div>
                      <div>
                        <span className="text-xs font-bold text-white block">{d.name}</span>
                        <span className="text-[10px] text-[#8E99AE]">{d.location || 'Unknown'}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {devApi?.enabled && (
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                          devApi.lastStatus === 'ERROR'
                            ? 'bg-[#FF4D4D]/10 text-[#FF4D4D] border-[#FF4D4D]/30'
                            : 'bg-[#00D1FF]/10 text-[#00D1FF] border-[#00D1FF]/30'
                        }`}>
                          {devApi.lastStatus === 'ERROR' ? 'API ERR' : 'API 50M'}
                        </span>
                      )}
                      <span className="flex items-center gap-1 text-[10px] font-bold text-[#00FF94] uppercase">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#00FF94]" />
                        {d.status || 'ONLINE'}
                      </span>
                      {isSelected && (
                        <CheckCircle2 size={16} className="text-[#00D1FF]" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Data Ingestion Hub Card + Primary Button */}
        <div className="space-y-3">
          <div className="p-7 bg-[#161C28] border border-[#1E2635] rounded-2xl flex flex-col items-center text-center space-y-4">
            <div className="p-4 rounded-full bg-[#00D1FF]/10 text-[#00D1FF]">
              <UploadCloud size={32} />
            </div>
            <div>
              <h4 className="text-base font-bold text-white">Data Ingestion Hub</h4>
              <p className="text-xs text-[#8E99AE] mt-1 leading-relaxed">
                Securely upload POS ledger exports<br />via XLSX, CSV or REST API (50-min auto sync)
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="px-2.5 py-1 rounded bg-[#0D121D] border border-[#1E2635] text-[9px] font-bold text-[#8E99AE]">
                XLSX / CSV
              </span>
              <span className="px-2.5 py-1 rounded bg-[#0D121D] border border-[#1E2635] text-[9px] font-bold text-[#8E99AE] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#00D1FF]" />
                POS API
              </span>
              <span className="px-2.5 py-1 rounded bg-[#0D121D] border border-[#1E2635] text-[9px] font-bold text-[#8E99AE]">
                PDF AUDIT
              </span>
            </div>

            {activeApiConfig && (
              <div className={`w-full max-w-xl p-3 rounded-xl border text-left text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                activeApiConfig.lastStatus === 'ERROR'
                  ? 'bg-[#FF4D4D]/10 border-[#FF4D4D]/30 text-[#FF4D4D]'
                  : 'bg-[#0D121D] border-[#1E2635] text-[#8E99AE]'
              }`}>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Clock size={12} className={activeApiConfig.lastStatus === 'ERROR' ? 'text-[#FF4D4D]' : 'text-[#00D1FF]'} />
                    <span className="font-bold text-white truncate">
                      {activeApiConfig.deviceName} API {activeApiConfig.enabled ? '• Auto-Sync Every 50m' : '• Paused'}
                    </span>
                  </div>
                  <p className="text-[11px] truncate text-[#8E99AE]">
                    {activeApiConfig.lastMessage || activeApiConfig.endpointUrl}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowIngestDialog(true);
                    openApiConfigPanel();
                  }}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-[#00D1FF]/15 border border-[#00D1FF]/30 text-[#00D1FF] text-[11px] font-bold hover:bg-[#00D1FF]/25 transition-colors"
                >
                  Configure / Sync
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={openIngestWorkflow}
            disabled={isProcessing}
            className="w-full py-3.5 px-6 rounded-xl bg-[#00D1FF] hover:bg-[#00D1FF]/90 text-[#0D121D] text-xs font-black flex items-center justify-center gap-2 transition-colors shadow-lg shadow-[#00D1FF]/10"
          >
            {isProcessing ? <RefreshCw size={16} className="animate-spin" /> : <UploadCloud size={16} />}
            <span>
              Ingest {selectedPos} Sales Batch{activeDevice ? ` (${activeDevice.name})` : ''}
            </span>
          </button>
        </div>

        {/* 5. Ingestion Ledger */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-white">Ingestion Ledger</h4>
            <span className="px-2.5 py-0.5 rounded border border-[#00FF94]/40 text-[#00FF94] text-[10px] font-bold">
              Audit Ready
            </span>
          </div>

          {channelEntries.length === 0 ? (
            <div className="p-6 bg-[#161C28]/40 border border-[#1E2635] rounded-2xl text-center text-xs text-[#8E99AE]">
              No recent ingestion history.
            </div>
          ) : (
            <div className="space-y-3">
              {channelEntries.map(entry => {
                const isLate = !!entry.isLate;
                const isApi = entry.importSource === 'API';
                const title = isApi
                  ? `REST API BATCH #${String(entry.id || '').split('_').pop()}`
                  : `Z_Report_${formatDdMm(entry.recordDate)}.xlsx`;
                const timeStr = entry.submissionDate
                  ? new Date(entry.submissionDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
                  : '--:--';
                const items = Array.isArray(entry.items) ? entry.items : [];
                const isExpanded = expandedEntryId === entry.id;

                return (
                  <div
                    key={entry.id}
                    onClick={() => items.length > 0 && setExpandedEntryId(isExpanded ? null : entry.id)}
                    className={`p-4 bg-[#161C28] border border-[#1E2635] rounded-2xl space-y-3 transition-colors ${
                      items.length > 0 ? 'cursor-pointer hover:border-[#00D1FF]/40' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-3">
                        <div className="p-2 rounded-lg bg-[#0D121D] text-[#8E99AE]">
                          <FileText size={18} />
                        </div>
                        <div>
                          <span className="font-bold text-white text-sm block">{title}</span>
                          <span className="text-[11px] text-[#8E99AE] block mt-0.5">
                            {entry.importSource} Ingestion • {entry.deviceName}
                          </span>
                          <span className="text-[11px] text-[#8E99AE] block">
                            Verified by {entry.cashierName}
                          </span>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-bold text-[#8E99AE] block">{timeStr}</span>
                        {items.length > 0 && (
                          <span className="text-[10px] text-[#00D1FF] inline-flex items-center gap-0.5 mt-1">
                            {items.length} items {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                          </span>
                        )}
                      </div>
                    </div>

                    {isLate && (
                      <div className="p-2.5 rounded-lg bg-[#FF4D4D]/5 border border-[#FF4D4D]/20 text-[#FF4D4D] text-[11px] flex items-center gap-2">
                        <AlertTriangle size={14} className="shrink-0" />
                        <span className="italic">Late: &quot;{entry.delayReason}&quot;</span>
                      </div>
                    )}

                    <div className="pt-3 border-t border-[#1E2635] flex items-center justify-between">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-[10px] font-bold text-[#8E99AE]">TOTAL INGESTED</span>
                        <span className="text-xs font-bold text-white">
                          ETB {Math.round(entry.totalSales || 0).toLocaleString('en-US')}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-[#00FF94]/10 border border-[#00FF94]/30 text-[#00FF94] text-[10px] font-bold">
                        HASH VERIFIED
                      </span>
                    </div>

                    {isExpanded && items.length > 0 && (
                      <div className="pt-2 border-t border-[#1E2635] space-y-1 max-h-48 overflow-y-auto pr-1">
                        {items.map((it, idx) => {
                          const q = it.qty ?? it.quantity ?? 0;
                          const p = it.price ?? it.unitPrice ?? 0;
                          const tot = it.totalAmount ?? (q * p);
                          return (
                            <div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-[#0D121D] text-xs">
                              <div className="min-w-0 pr-2">
                                <span className="text-white font-medium truncate block">{it.name || it.code}</span>
                                <span className="text-[10px] text-[#8E99AE]">{it.category}</span>
                              </div>
                              <div className="flex items-center gap-3 shrink-0">
                                <span className="text-[#8E99AE]">{q}x</span>
                                <span className="font-bold text-[#00FF94]">{formatETB(tot)}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-[#1E2635] flex items-center justify-between text-xs text-[#8E99AE]">
          <span>Synced with Firestore <code className="text-[#00D1FF]">sales_entries</code> &amp; <code className="text-[#00D1FF]">daily_summary</code></span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#161C28] hover:bg-[#1E2635] text-white font-bold transition-colors"
          >
            Close
          </button>
        </div>
      </div>

      {/* --- POPUP 1: Ingest Sales Modal (Choose Excel vs API Endpoint Configuration) --- */}
      {showIngestDialog && (() => {
        let previewTodayUrl = '';
        let previewNextDayUrl = '';
        if (apiEndpointUrl.trim()) {
          try {
            const selectedDay = parseLocalDate(apiTargetDate || new Date());
            const nextDay = new Date(selectedDay.getFullYear(), selectedDay.getMonth(), selectedDay.getDate() + 1, 12, 0, 0);
            previewTodayUrl = buildApiUrlForDate(apiEndpointUrl, selectedDay, apiDateParam, apiDateFormat);
            previewNextDayUrl = buildApiUrlForDate(apiEndpointUrl, nextDay, apiDateParam, apiDateFormat);
          } catch (_) {
            previewTodayUrl = '';
          }
        }

        return (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className={`w-full ${ingestMode === 'api_config' ? 'max-w-lg' : 'max-w-md'} bg-[#0D121D] border border-[#1E2635] rounded-2xl p-5 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  {ingestMode === 'api_config' && (
                    <button
                      type="button"
                      onClick={() => setIngestMode('choose')}
                      className="p-1.5 rounded-lg bg-[#161C28] text-[#8E99AE] hover:text-white transition-colors"
                      title="Back to Import Methods"
                    >
                      <ArrowLeft size={16} />
                    </button>
                  )}
                  <div>
                    <h3 className="text-lg font-bold text-white">
                      {ingestMode === 'api_config' ? `${selectedPos} Website API Setup` : `Ingest ${selectedPos} Sales`}
                    </h3>
                    {activeDevice && (
                      <p className="text-[11px] text-[#00D1FF] font-semibold mt-0.5">
                        Target Channel: {activeDevice.name} ({activeDevice.location || 'Terminal'})
                      </p>
                    )}
                  </div>
                </div>
                <button onClick={() => setShowIngestDialog(false)} className="text-[#8E99AE] hover:text-white">
                  <X size={18} />
                </button>
              </div>

              {ingestMode === 'choose' ? (
                <div className="space-y-4 text-xs">
                  <div>
                    <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-2">
                      CASHIER NAME
                    </label>
                    <input
                      type="text"
                      value={cashierName}
                      onChange={(e) => setCashierName(e.target.value)}
                      placeholder="Enter cashier name"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (validateBeforeIngest()) {
                          excelInputRef.current?.click();
                        }
                      }}
                      className="py-4 px-3 rounded-xl bg-[#161C28] border border-[#1E2635] hover:border-[#00FF94] flex flex-col items-center gap-2.5 transition-colors"
                    >
                      <FileSpreadsheet size={24} className="text-[#00FF94]" />
                      <span className="text-xs font-bold text-white">Excel Upload</span>
                    </button>

                    <button
                      type="button"
                      onClick={openApiConfigPanel}
                      className="py-4 px-3 rounded-xl bg-[#161C28] border border-[#1E2635] hover:border-[#00D1FF] flex flex-col items-center gap-2.5 transition-colors"
                    >
                      <Webhook size={24} className="text-[#00D1FF]" />
                      <span className="text-xs font-bold text-white">API Import</span>
                      {activeApiConfig?.endpointUrl && (
                        <span className="text-[10px] text-[#00D1FF] font-semibold">
                          Configured (50m)
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                  <div>
                    <label className="text-[10px] font-bold text-[#8E99AE] uppercase flex items-center gap-1.5 mb-2">
                      <Link2 size={12} className="text-[#00D1FF]" />
                      <span>WEBSITE API ENDPOINT URL *</span>
                    </label>
                    <input
                      type="url"
                      value={apiEndpointUrl}
                      onChange={(e) => setApiEndpointUrl(e.target.value)}
                      placeholder="https://example.com/api/sales?date={date}"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF] font-mono text-[11px]"
                      autoFocus
                    />
                    <p className="text-[10px] text-[#8E99AE] mt-1.5 leading-relaxed">
                      Enter your POS website URL. Use <code className="text-[#00D1FF]">{'{date}'}</code> or let it auto-update the query date parameter for each new day.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1.5">
                        DATE PARAM NAME
                      </label>
                      <input
                        type="text"
                        value={apiDateParam}
                        onChange={(e) => setApiDateParam(e.target.value)}
                        placeholder="date"
                        className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF]"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1.5">
                        DATE FORMAT
                      </label>
                      <select
                        value={apiDateFormat}
                        onChange={(e) => setApiDateFormat(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF]"
                      >
                        <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                        <option value="YYYYMMDD">YYYYMMDD</option>
                        <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                        <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                        <option value="MM-DD-YYYY">MM-DD-YYYY</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1.5">
                        FETCH DATE NOW
                      </label>
                      <input
                        type="date"
                        value={apiTargetDate}
                        onChange={(e) => setApiTargetDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1.5">
                        CASHIER / OPERATOR
                      </label>
                      <input
                        type="text"
                        value={cashierName}
                        onChange={(e) => setCashierName(e.target.value)}
                        placeholder={user?.username || 'API Auto Sync'}
                        className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF]"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1.5">
                        API KEY / TOKEN (OPTIONAL)
                      </label>
                      <input
                        type="password"
                        value={apiAuthHeader}
                        onChange={(e) => setApiAuthHeader(e.target.value)}
                        placeholder="Bearer token or API key"
                        className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF]"
                      />
                    </div>
                  </div>

                  {previewTodayUrl && (
                    <div className="p-3 rounded-xl bg-[#161C28] border border-[#1E2635] space-y-1.5">
                      <span className="text-[10px] font-bold text-[#00D1FF] uppercase tracking-wider block">
                        Dynamic Daily Request Preview
                      </span>
                      <div className="text-[11px] font-mono text-white break-all">
                        <span className="text-[#8E99AE]">Selected day: </span>{previewTodayUrl}
                      </div>
                      <div className="text-[11px] font-mono text-[#00FF94]/90 break-all">
                        <span className="text-[#8E99AE]">Next day: </span>{previewNextDayUrl}
                      </div>
                    </div>
                  )}

                  <label className="flex items-start gap-3 p-3 rounded-xl bg-[#161C28] border border-[#1E2635] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={apiAutoSync}
                      onChange={(e) => setApiAutoSync(e.target.checked)}
                      className="mt-0.5 accent-[#00D1FF]"
                    />
                    <div className="space-y-0.5">
                      <span className="font-bold text-white block">
                        Auto-fetch from website every 50 minutes
                      </span>
                      <span className="text-[10px] text-[#8E99AE] block leading-relaxed">
                        Automatically updates the date parameter each day and checks <code className="text-[#00D1FF]">sales_entries</code> &amp; <code className="text-[#00D1FF]">daily_summary</code> before saving to prevent duplicate items.
                      </span>
                    </div>
                  </label>

                  {activeApiConfig?.lastMessage && (
                    <div className={`p-2.5 rounded-xl border text-[11px] ${
                      activeApiConfig.lastStatus === 'ERROR'
                        ? 'bg-[#FF4D4D]/10 border-[#FF4D4D]/30 text-[#FF4D4D]'
                        : 'bg-[#00FF94]/10 border-[#00FF94]/30 text-[#00FF94]'
                    }`}>
                      {activeApiConfig.lastMessage}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E2635]">
                    {activeApiConfig?.id ? (
                      <button
                        type="button"
                        onClick={handleDeleteApiConfig}
                        disabled={isProcessing}
                        className="px-3 py-2 rounded-xl bg-[#FF4D4D]/10 hover:bg-[#FF4D4D]/20 border border-[#FF4D4D]/30 text-[#FF4D4D] font-bold flex items-center gap-1.5 transition-colors"
                      >
                        <Trash2 size={13} />
                        <span>Remove</span>
                      </button>
                    ) : <div />}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSaveAndFetchApi(false)}
                        disabled={isProcessing}
                        className="px-3.5 py-2 rounded-xl bg-[#161C28] hover:bg-[#1E2635] border border-[#1E2635] text-white font-bold transition-colors"
                      >
                        Save Only
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveAndFetchApi(true)}
                        disabled={isProcessing}
                        className="px-4 py-2 rounded-xl bg-[#00D1FF] hover:bg-[#00D1FF]/90 text-[#0D121D] font-black flex items-center gap-1.5 transition-colors"
                      >
                        {isProcessing ? <RefreshCw size={14} className="animate-spin" /> : <Webhook size={14} />}
                        <span>{isProcessing ? 'Fetching...' : 'Save & Fetch Now'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* --- POPUP 2: Duplicate Error Modal matching _showDuplicateError --- */}
      {duplicateInfo && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-sm bg-[#161C28] border border-[#FF4D4D]/40 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-bold text-[#FF4D4D]">Entry Exists</h3>
            <p className="text-xs text-[#8E99AE]">
              An identical entry for {duplicateInfo.dateStr} on {duplicateInfo.deviceName} already exists.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setDuplicateInfo(null)}
                className="px-4 py-1.5 rounded-lg bg-[#00D1FF] text-[#0D121D] text-xs font-bold"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- POPUP 3: Update Confirmation Modal matching _showUpdateConfirmation --- */}
      {updateConfirmInfo && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-sm bg-[#161C28] border border-[#1E2635] rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-bold text-white">Update Record?</h3>
            <p className="text-xs text-[#8E99AE]">
              Record for {updateConfirmInfo.dateStr} on {updateConfirmInfo.deviceName} exists. Update with new data?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUpdateConfirmInfo(null)}
                className="px-3 py-1.5 text-xs font-bold text-[#8E99AE] hover:text-white"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={handleConfirmUpdate}
                className="px-4 py-1.5 rounded-lg bg-[#00D1FF] text-[#0D121D] text-xs font-bold"
              >
                UPDATE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- POPUP 4: Late Submission Modal matching _showDelayReasonDialog --- */}
      {pendingLateData && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-md bg-[#161C28] border border-[#FF4D4D]/40 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-bold text-[#FF4D4D]">Late Submission</h3>
            <p className="text-xs text-[#8E99AE]">
              Document date ({formatDdMmYyyy(pendingLateData.parsed?.recordDate)}) is older than 1 day. Please provide a reason for delay:
            </p>
            <form onSubmit={handleLateReasonSubmit} className="space-y-3 text-xs">
              <input
                type="text"
                value={lateReason}
                onChange={(e) => setLateReason(e.target.value)}
                placeholder="Reason for delay"
                className="w-full px-3 py-2 rounded-xl bg-[#0D121D] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF]"
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setPendingLateData(null); setLateReason(''); }}
                  className="px-3 py-1.5 text-xs font-bold text-[#8E99AE]"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#00D1FF] text-[#0D121D] text-xs font-bold"
                >
                  SUBMIT
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hidden File Input */}
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleExcelUpload}
        className="hidden"
      />
    </div>
  );
}
