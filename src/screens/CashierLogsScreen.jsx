import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Calculator, 
  CheckCircle2, 
  Unlock, 
  Building2, 
  UserCheck 
} from 'lucide-react';
import FintechHeader from '../components/FintechHeader';
import { FintechBadge } from '../components/FintechCard';
import { 
  subscribeToCashierReports, 
  confirmCashierReport, 
  unlockCashierReport, 
  formatETB 
} from '../services/firebaseClient';
import { subscribeToUsers } from '../services/rbacService';
import { useAuth } from '../context/AuthContext';

export default function CashierLogsScreen({ onBack, onOpenAddCashierSale }) {
  const { user, isAdmin } = useAuth();
  const [reports, setReports] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedCashierId, setSelectedCashierId] = useState('ALL');
  const [expandedId, setExpandedId] = useState(null);
  const [actingId, setActingId] = useState(null);

  useEffect(() => {
    const filterId = isAdmin ? (selectedCashierId === 'ALL' ? null : selectedCashierId) : user?.uid;
    const unsub = subscribeToCashierReports(setReports, filterId);
    const unsubU = isAdmin ? subscribeToUsers(setUsers) : () => {};
    return () => {
      unsub();
      unsubU();
    };
  }, [isAdmin, selectedCashierId, user?.uid]);

  const handleConfirm = async (repId) => {
    setActingId(repId);
    try {
      await confirmCashierReport(repId, user?.username || 'dani', isAdmin);
    } catch (err) {
      alert('Failed to confirm report: ' + err.message);
    } finally {
      setActingId(null);
    }
  };

  const handleUnlock = async (repId) => {
    setActingId(repId);
    try {
      await unlockCashierReport(repId);
    } catch (err) {
      alert('Failed to unlock report: ' + err.message);
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-screen">
      <FintechHeader
        title="Cashier Daily Logs & Shift Closures"
        subtitle="MANUAL SALES, DRAWER TOTALS & SHORTAGES"
        category="Register Audit"
        showBackButton={true}
        showMenu={false}
        onBack={onBack}
        actions={
          <button
            onClick={onOpenAddCashierSale}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#00D1FF] hover:bg-[#00D1FF]/90 text-[#0D121D] text-xs font-bold transition-colors shadow-lg shadow-[#00D1FF]/20"
          >
            <Plus size={14} />
            <span className="hidden sm:inline">Manual Cashier Entry</span>
          </button>
        }
      />

      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="p-6 rounded-2xl bg-[#161C28] border border-[#1E2635] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Calculator size={16} className="text-[#00D1FF]" />
              <span className="text-[10px] font-bold text-[#00D1FF] tracking-wider uppercase">
                Drawer Audits
              </span>
            </div>
            <h2 className="text-xl font-black text-white">Daily Cashier Drawer Reports</h2>
            <p className="text-xs text-[#8E99AE] mt-0.5">
              Synced with Firestore <code className="text-white">cashier_daily_reports/sales</code> subcollection.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {isAdmin && users.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <UserCheck size={14} className="text-[#00D1FF]" />
                <select
                  value={selectedCashierId}
                  onChange={(e) => setSelectedCashierId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-[#0D121D] border border-[#1E2635] text-white font-semibold"
                >
                  <option value="ALL">All Cashiers</option>
                  {users.map(u => (
                    <option key={u.uid || u.id} value={u.uid || u.id}>@{u.username}</option>
                  ))}
                </select>
              </div>
            )}

            <span className="px-3 py-1.5 rounded-xl bg-[#0D121D] border border-[#1E2635] text-xs font-bold text-[#00D1FF]">
              {reports.length} Cashier Reports
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {reports.length === 0 ? (
            <div className="col-span-full p-12 text-center bg-[#161C28]/50 border border-[#1E2635] rounded-2xl">
              <p className="text-sm text-[#8E99AE]">No cashier reports logged yet in Firestore.</p>
            </div>
          ) : (
            reports.map(rep => {
              const isExpanded = expandedId === rep.id;
              const isOver = rep.discrepancyType === 'OVER';
              const discAmt = Number(rep.discrepancyAmount ?? rep.dailyShortage ?? 0);
              const isShort = rep.discrepancyType === 'SHORT' || (!isOver && discAmt > 0);
              const statusLabel = rep.isFinanceApproved ? 'FINANCE APPROVED' : rep.isConfirmed ? 'CONFIRMED' : (rep.status || 'SUBMITTED');
              const badgeColor = rep.isConfirmed ? '#00FF94' : rep.status === 'SUBMITTED' ? '#00D1FF' : '#FFB800';

              return (
                <div key={rep.id} className="p-5 bg-[#161C28] border border-[#1E2635] rounded-2xl space-y-4 hover:border-[#00D1FF]/40 transition-colors flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-[#00D1FF]/10 text-[#00D1FF] flex items-center justify-center font-bold text-xs uppercase">
                          {(rep.cashierName || rep.cashierId || 'C').slice(0, 2)}
                        </div>
                        <div>
                          <span className="text-xs font-bold text-white block">
                            {rep.cashierName || rep.cashierId || 'Cashier'}
                          </span>
                          <span className="text-[10px] text-[#8E99AE]">
                            {rep.reportDate ? String(rep.reportDate).split('T')[0] : 'Today'}
                          </span>
                        </div>
                      </div>

                      <FintechBadge label={statusLabel} color={badgeColor} />
                    </div>

                    <div className="grid grid-cols-2 gap-3 py-3 border-b border-[#1E2635] text-xs">
                      <div className="p-2.5 rounded-xl bg-[#0D121D] border border-[#1E2635]">
                        <span className="text-[10px] text-[#8E99AE] uppercase font-bold block">Money Received</span>
                        <span className="text-sm font-black text-[#00FF94] mt-0.5 block">{formatETB(rep.totalMoneyReceived)}</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#0D121D] border border-[#1E2635]">
                        <span className="text-[10px] text-[#8E99AE] uppercase font-bold block">
                          {isOver ? 'Overage' : 'Shortage'}
                        </span>
                        <span className={`text-sm font-black mt-0.5 block ${
                          isOver ? 'text-[#00FF94]' : isShort ? 'text-[#FF4D4D]' : 'text-white'
                        }`}>
                          {isOver ? `+${formatETB(discAmt)}` : isShort ? `-${formatETB(discAmt)}` : formatETB(0)}
                        </span>
                      </div>
                    </div>

                    {(rep.transferBank || rep.xzReportTotal != null || rep.loopReportTotal != null || rep.remark) && (
                      <div className="py-2.5 border-b border-[#1E2635] space-y-1 text-[11px] text-[#8E99AE]">
                        {rep.transferBank && (
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1"><Building2 size={11} /> Transfer Bank:</span>
                            <strong className="text-[#00D1FF]">{rep.transferBank}</strong>
                          </div>
                        )}
                        {rep.xzReportTotal != null && (
                          <div className="flex items-center justify-between">
                            <span>XZ Report Total:</span>
                            <strong className="text-white">{formatETB(rep.xzReportTotal)}</strong>
                          </div>
                        )}
                        {rep.loopReportTotal != null && (
                          <div className="flex items-center justify-between">
                            <span>LOOP Report Total:</span>
                            <strong className="text-white">{formatETB(rep.loopReportTotal)}</strong>
                          </div>
                        )}
                        {rep.remark && (
                          <p className="text-[#8E99AE] italic pt-1">Note: {rep.remark}</p>
                        )}
                      </div>
                    )}

                    <div className="flex justify-between items-center text-xs text-[#8E99AE] pt-2">
                      <span>{rep.totalItemsSold || (rep.sales?.length || 0)} items logged</span>
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : rep.id)}
                        className="text-[#00D1FF] hover:underline font-semibold"
                      >
                        {isExpanded ? 'Hide Details' : 'View Breakdown'}
                      </button>
                    </div>
                  </div>

                  {isExpanded && rep.sales && rep.sales.length > 0 && (
                    <div className="pt-3 border-t border-[#1E2635] space-y-1.5">
                      <span className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Itemized Sales Breakdown</span>
                      <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                        {rep.sales.map((sale, idx) => (
                          <div key={sale.id || idx} className="flex justify-between items-center p-2 rounded-lg bg-[#0D121D] border border-[#1E2635] text-xs">
                            <span className="text-white font-medium truncate max-w-[150px]">{sale.itemName}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-[#8E99AE]">{sale.quantity}x</span>
                              <span className="text-[#00FF94] font-bold">
                                {formatETB(sale.moneyReceived ?? sale.totalPrice ?? 0)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {isAdmin && (
                    <div className="pt-2 border-t border-[#1E2635]">
                      {rep.isConfirmed ? (
                        <button
                          disabled={actingId === rep.id}
                          onClick={() => handleUnlock(rep.id)}
                          className="w-full py-2 rounded-xl bg-[#1E2635] hover:bg-[#2A3447] text-[#FFB800] text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Unlock size={13} />
                          <span>Unlock Report</span>
                        </button>
                      ) : (
                        <button
                          disabled={actingId === rep.id}
                          onClick={() => handleConfirm(rep.id)}
                          className="w-full py-2 rounded-xl bg-[#00FF94]/15 hover:bg-[#00FF94]/25 border border-[#00FF94]/40 text-[#00FF94] text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <CheckCircle2 size={13} />
                          <span>Confirm & Approve Report</span>
                        </button>
                      )}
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
