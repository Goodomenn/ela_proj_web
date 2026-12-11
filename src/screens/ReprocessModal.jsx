import React, { useState } from 'react';
import { X, Zap, RefreshCw, CheckCircle2, Eye, Play } from 'lucide-react';
import { reprocessTransactionsAudit } from '../services/firebaseClient';

export default function ReprocessModal({ isOpen, onClose }) {
  const [mode, setMode] = useState('CBE'); // 'CBE', 'TELEBIRR', 'ALL'
  const [processing, setProcessing] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);

  if (!isOpen) return null;

  const handleRun = async (isDryRun) => {
    if (!isDryRun && !window.confirm(`Apply reprocessing & duplicate merge to Firestore (${mode})?`)) {
      return;
    }
    setProcessing(true);
    setError(null);
    try {
      const res = await reprocessTransactionsAudit(mode, isDryRun);
      setReport({ ...res, isDryRun });
    } catch (err) {
      setError(err.message || 'Reprocessing failed');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-xl bg-[#161C28] border border-[#1E2635] rounded-2xl p-5 space-y-4 max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
          <div className="flex items-center gap-2 text-[#FFB800]">
            <Zap size={18} />
            <div>
              <h3 className="text-sm font-bold text-white">Bank Data Reprocessing & Migration</h3>
              <p className="text-[10px] text-[#8E99AE]">CBE Parser Normalization & Telebirr Deduplication</p>
            </div>
          </div>
          <button onClick={onClose} className="text-[#8E99AE] hover:text-white">
            <X size={18} />
          </button>
        </div>

        {/* Channel Mode Selector */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'CBE', label: 'CBE PARSER' },
            { id: 'TELEBIRR', label: 'TELEBIRR MERGE' },
            { id: 'ALL', label: 'FULL AUDIT' },
          ].map(m => (
            <button
              key={m.id}
              onClick={() => { setMode(m.id); setReport(null); }}
              className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                mode === m.id
                  ? 'bg-[#FFB800]/15 border-[#FFB800] text-[#FFB800]'
                  : 'bg-[#0D121D] border-[#1E2635] text-[#8E99AE] hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <p className="text-xs text-[#8E99AE] leading-relaxed">
          {mode === 'CBE'
            ? 'Re-extract missing amounts, balances, and reference numbers from CBE raw SMS payloads.'
            : mode === 'TELEBIRR'
            ? 'Detect duplicate Telebirr reference numbers across SMS alerts and merge duplicate entries.'
            : 'Scan all transactions across CBE, Telebirr, Awash & BOA to repair missing fields and merge duplicates.'}
        </p>

        {error && (
          <div className="p-3 rounded-xl bg-[#FF4D4D]/10 border border-[#FF4D4D]/30 text-[#FF4D4D] text-xs">
            {error}
          </div>
        )}

        {report && (
          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            <div className="p-3.5 rounded-xl bg-[#0D121D] border border-[#1E2635] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-[#00FF94]" />
                  {report.isDryRun ? 'Dry-Run Preview Complete' : 'Live Migration Applied'}
                </span>
                <span className="text-[10px] font-bold text-[#FFB800]">{mode}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
                <div className="p-2 rounded-lg bg-[#161C28]">
                  <span className="text-[10px] text-[#8E99AE] block">Scanned</span>
                  <strong className="text-white">{report.scanned}</strong>
                </div>
                <div className="p-2 rounded-lg bg-[#161C28]">
                  <span className="text-[10px] text-[#8E99AE] block">Fields Fixed</span>
                  <strong className="text-[#00D1FF]">{report.updated}</strong>
                </div>
                <div className="p-2 rounded-lg bg-[#161C28]">
                  <span className="text-[10px] text-[#8E99AE] block">Duplicates</span>
                  <strong className="text-[#FFB800]">{report.duplicatesMerged}</strong>
                </div>
                <div className="p-2 rounded-lg bg-[#161C28]">
                  <span className="text-[10px] text-[#8E99AE] block">Verified</span>
                  <strong className="text-[#00FF94]">{report.verified}</strong>
                </div>
              </div>
            </div>

            {report.logs && report.logs.length > 0 && (
              <div className="p-3 rounded-xl bg-[#0D121D] border border-[#1E2635] font-mono text-[10px] text-[#8E99AE] space-y-1 max-h-40 overflow-y-auto">
                {report.logs.map((l, idx) => (
                  <div key={idx}>{l}</div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#1E2635]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-[#8E99AE] hover:text-white"
          >
            Close
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={() => handleRun(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E2635] hover:bg-[#2A3447] text-white text-xs font-bold"
          >
            <Eye size={14} />
            <span>Preview (Dry Run)</span>
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={() => handleRun(false)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FFB800] text-[#0D121D] text-xs font-bold hover:bg-[#FFB800]/90"
          >
            <RefreshCw size={14} className={processing ? 'animate-spin' : ''} />
            <span>{processing ? 'Processing...' : 'Apply Changes'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
