import React, { useState, useEffect } from 'react';
import { 
  X, 
  ShieldCheck, 
  CheckCircle2, 
  Flag, 
  AlertTriangle, 
  Search, 
  ChevronDown, 
  ChevronUp,
  Loader2
} from 'lucide-react';
import { 
  subscribeToTransactions, 
  updateTransactionStatus, 
  formatETB 
} from '../services/firebaseClient';

export default function VerificationModal({ isOpen, onClose }) {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL', 'VERIFIED', 'NEEDS_RECONCILIATION', 'FLAGGED'
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    const unsub = subscribeToTransactions((list) => {
      setTransactions(list);
      setLoading(false);
    });
    return () => unsub();
  }, [isOpen]);

  if (!isOpen) return null;

  const filtered = transactions.filter(tx => {
    if (statusFilter !== 'ALL' && (tx.status || 'VERIFIED') !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        (tx.bankName || '').toLowerCase().includes(q) ||
        (tx.referenceCode || '').toLowerCase().includes(q) ||
        (tx.sender || '').toLowerCase().includes(q) ||
        (tx.rawMessage || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleSetStatus = async (txId, newStatus) => {
    setUpdatingId(txId);
    try {
      await updateTransactionStatus(txId, newStatus);
    } catch (err) {
      alert('Failed to update status: ' + err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  const counts = {
    ALL: transactions.length,
    VERIFIED: transactions.filter(t => (t.status || 'VERIFIED') === 'VERIFIED').length,
    NEEDS_RECONCILIATION: transactions.filter(t => t.status === 'NEEDS_RECONCILIATION').length,
    FLAGGED: transactions.filter(t => t.status === 'FLAGGED').length,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-2xl bg-[#161C28] border border-[#1E2635] rounded-2xl p-5 space-y-4 max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
          <div className="flex items-center gap-2 text-[#00D1FF]">
            <ShieldCheck size={20} />
            <div>
              <h3 className="text-sm font-bold text-white">Bank Verification & Audit</h3>
              <p className="text-[10px] text-[#8E99AE]">AUTOMATED SMS RECONCILIATION STATUS</p>
            </div>
          </div>
          <button onClick={onClose} className="text-[#8E99AE] hover:text-white">
            <X size={18} />
          </button>
        </div>

        {/* Status Filter Pills + Search */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'ALL', label: `All (${counts.ALL})` },
              { id: 'VERIFIED', label: `Verified (${counts.VERIFIED})` },
              { id: 'NEEDS_RECONCILIATION', label: `Needs Check (${counts.NEEDS_RECONCILIATION})` },
              { id: 'FLAGGED', label: `Flagged (${counts.FLAGGED})` },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-[#00D1FF] text-[#0D121D]'
                    : 'bg-[#0D121D] border border-[#1E2635] text-[#8E99AE] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E99AE]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bank, reference code, sender, SMS..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#0D121D] border border-[#1E2635] text-white text-xs focus:outline-none focus:border-[#00D1FF]"
            />
          </div>
        </div>

        {/* Transactions List */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {loading ? (
            <div className="py-12 flex justify-center text-[#00D1FF]">
              <Loader2 size={22} className="animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#8E99AE]">No transactions matching selected filter.</p>
          ) : (
            filtered.map(tx => {
              const status = tx.status || 'VERIFIED';
              const isVerified = status === 'VERIFIED';
              const isFlagged = status === 'FLAGGED';
              const isExpanded = expandedId === tx.id;
              const statusColor = isVerified ? '#00FF94' : isFlagged ? '#FF4D4D' : '#FFB800';
              const isCredit = tx.isIncome !== false;

              return (
                <div key={tx.id} className="rounded-xl bg-[#0D121D] border border-[#1E2635] overflow-hidden">
                  <div
                    onClick={() => setExpandedId(isExpanded ? null : tx.id)}
                    className="p-3.5 flex items-center justify-between cursor-pointer hover:bg-[#1A2232]/50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        style={{ backgroundColor: `${statusColor}15`, borderColor: `${statusColor}40`, color: statusColor }}
                        className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0"
                      >
                        {isVerified ? <CheckCircle2 size={16} /> : isFlagged ? <Flag size={16} /> : <AlertTriangle size={16} />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">{tx.bankName}</span>
                          <span className="font-mono text-[10px] text-[#00D1FF]">{tx.referenceCode || 'N/A'}</span>
                        </div>
                        <p className="text-[11px] text-[#8E99AE] truncate">
                          {tx.sender || 'Unknown'} · @{tx.forwardedBy || 'system'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className={`text-xs font-black ${isCredit ? 'text-[#00FF94]' : 'text-[#FF4D4D]'}`}>
                          {isCredit ? '+' : '-'}{formatETB(tx.amount)}
                        </div>
                        <span style={{ color: statusColor }} className="text-[10px] font-bold">
                          {status}
                        </span>
                      </div>
                      {isExpanded ? <ChevronUp size={15} className="text-[#8E99AE]" /> : <ChevronDown size={15} className="text-[#8E99AE]" />}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="p-3.5 border-t border-[#1E2635] bg-[#121722] space-y-2.5 text-xs">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                        <div>
                          <span className="text-[#8E99AE] block text-[10px]">Current Balance</span>
                          <strong className="text-white">{formatETB(tx.currentBalance)}</strong>
                        </div>
                        <div>
                          <span className="text-[#8E99AE] block text-[10px]">Type</span>
                          <strong className="text-white">{tx.transactionType}</strong>
                        </div>
                        <div>
                          <span className="text-[#8E99AE] block text-[10px]">Time</span>
                          <strong className="text-white">{tx.dateObj?.toLocaleString() || 'Recent'}</strong>
                        </div>
                      </div>

                      <div className="p-2.5 rounded-lg bg-[#0D121D] border border-[#1E2635] font-mono text-[11px] text-[#8E99AE] break-words">
                        {tx.rawMessage || 'No raw SMS payload.'}
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        {status !== 'VERIFIED' && (
                          <button
                            disabled={updatingId === tx.id}
                            onClick={() => handleSetStatus(tx.id, 'VERIFIED')}
                            className="px-3 py-1 rounded-lg bg-[#00FF94]/15 border border-[#00FF94]/40 text-[#00FF94] text-[11px] font-bold hover:bg-[#00FF94]/25"
                          >
                            Mark Verified
                          </button>
                        )}
                        {status !== 'FLAGGED' && (
                          <button
                            disabled={updatingId === tx.id}
                            onClick={() => handleSetStatus(tx.id, 'FLAGGED')}
                            className="px-3 py-1 rounded-lg bg-[#FF4D4D]/15 border border-[#FF4D4D]/40 text-[#FF4D4D] text-[11px] font-bold hover:bg-[#FF4D4D]/25"
                          >
                            Flag Discrepancy
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-[#1E2635]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#1E2635] text-white text-xs font-bold hover:bg-[#2D3748]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
