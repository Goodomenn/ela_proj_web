import React, { useState, useEffect } from 'react';
import { 
  Receipt, 
  Calendar, 
  Search, 
  Plus, 
  ChevronDown, 
  ChevronUp, 
  UserCheck 
} from 'lucide-react';
import FintechHeader from '../components/FintechHeader';
import { FintechBadge } from '../components/FintechCard';
import { 
  subscribeToDailyReportLogs, 
  subscribeToExpenses, 
  formatETB 
} from '../services/firebaseClient';
import { subscribeToUsers } from '../services/rbacService';
import { useAuth } from '../context/AuthContext';

export default function ExpenseHistoryScreen({ onBack, onOpenAddExpense }) {
  const { user, isAdmin } = useAuth();
  const [reports, setReports] = useState([]);
  const [legacyExpenses, setLegacyExpenses] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    const filterUid = isAdmin ? (selectedUserId === 'ALL' ? null : selectedUserId) : user?.uid;
    const unsubRep = subscribeToDailyReportLogs(filterUid, setReports);
    const unsubLeg = subscribeToExpenses((list) => {
      setLegacyExpenses(list.filter(e => e.isLegacy));
    }, filterUid);
    const unsubUsers = isAdmin ? subscribeToUsers(setUsers) : () => {};
    return () => {
      unsubRep();
      unsubLeg();
      unsubUsers();
    };
  }, [isAdmin, selectedUserId, user?.uid]);

  const getUsername = (uid) => {
    const found = users.find(u => (u.uid || u.id) === uid);
    return found?.username || uid?.slice(0, 8) || 'Staff';
  };

  const filteredReports = reports.filter(rep => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const uname = getUsername(rep.userId).toLowerCase();
    const dateStr = (rep.reportDate || '').toLowerCase();
    const hasMatchItem = (rep.expenses || []).some(e => (e.purpose || '').toLowerCase().includes(q));
    return uname.includes(q) || dateStr.includes(q) || hasMatchItem;
  });

  const totalSpent = filteredReports.reduce((sum, r) => sum + (Number(r.totalSpent) || 0), 0)
    + legacyExpenses.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);

  return (
    <div className="flex-1 flex flex-col min-h-screen">
      <FintechHeader
        title="Expense & Report Log"
        subtitle="DAILY EXPENSE REPORTS & FUND SPENDING"
        category="F&B Operations"
        showBackButton={true}
        showMenu={false}
        onBack={onBack}
        actions={
          <button
            onClick={onOpenAddExpense}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#7C4DFF] hover:bg-[#7C4DFF]/90 text-white text-xs font-bold transition-colors shadow-lg shadow-[#7C4DFF]/20"
          >
            <Plus size={14} />
            <span className="hidden sm:inline">Expense Entry / Funds</span>
          </button>
        }
      />

      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Total Spending Banner Card */}
        <div className="p-6 rounded-2xl bg-gradient-to-r from-[#161C28] via-[#1A2234] to-[#1F2338] border border-[#1E2635] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-[10px] text-[#8E99AE] uppercase font-bold tracking-wider block">
              Total Verified Operational Spending
            </span>
            <div className="text-2xl sm:text-3xl font-black text-white mt-1">
              {formatETB(totalSpent)}
            </div>
            <p className="text-xs text-[#8E99AE] mt-1">
              Across {filteredReports.length} daily expense report(s) synced with mobile app.
            </p>
          </div>

          <div className="w-12 h-12 rounded-2xl bg-[#7C4DFF]/15 border border-[#7C4DFF]/30 flex items-center justify-center text-[#7C4DFF]">
            <Receipt size={24} />
          </div>
        </div>

        {/* Toolbar */}
        <div className="p-4 bg-[#161C28] border border-[#1E2635] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {isAdmin && users.length > 0 ? (
            <div className="flex items-center gap-2 text-xs">
              <UserCheck size={15} className="text-[#00D1FF]" />
              <span className="text-[#8E99AE] font-semibold">Staff:</span>
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-[#0D121D] border border-[#1E2635] text-white font-semibold focus:outline-none focus:border-[#7C4DFF]"
              >
                <option value="ALL">All Staff Members</option>
                {users.map(u => (
                  <option key={u.uid || u.id} value={u.uid || u.id}>@{u.username}</option>
                ))}
              </select>
            </div>
          ) : <div />}

          <div className="relative min-w-[260px]">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8E99AE]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search expense purpose, staff, date..."
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-[#0D121D] border border-[#1E2635] text-white placeholder-[#8E99AE] text-xs focus:outline-none focus:border-[#7C4DFF] transition-colors"
            />
          </div>
        </div>

        {/* Daily Reports Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredReports.length === 0 ? (
            <div className="col-span-full p-12 text-center bg-[#161C28]/50 border border-[#1E2635] rounded-2xl">
              <p className="text-sm text-[#8E99AE]">No daily expense reports found in Firestore.</p>
            </div>
          ) : (
            filteredReports.map(rep => {
              const isExpanded = expandedId === rep.id;
              const status = rep.status || 'DRAFT';
              const statusColor = status === 'SUBMITTED' ? '#00FF94' : status === 'AUTO_SUBMITTED' ? '#00D1FF' : '#FFB800';
              const dateLabel = rep.reportDate ? new Date(rep.reportDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : rep.id;

              return (
                <div key={rep.id} className="p-5 bg-[#161C28] border border-[#1E2635] rounded-2xl space-y-3 hover:border-[#7C4DFF]/40 transition-colors flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
                      <div className="flex items-center gap-2">
                        <Calendar size={14} className="text-[#00D1FF]" />
                        <div>
                          <span className="text-xs font-bold text-white block">{dateLabel}</span>
                          <span className="text-[10px] text-[#8E99AE]">@{getUsername(rep.userId)}</span>
                        </div>
                      </div>
                      <FintechBadge label={status} color={statusColor} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 py-3 border-b border-[#1E2635] text-xs">
                      <div className="p-2 rounded-lg bg-[#0D121D] border border-[#1E2635]">
                        <span className="text-[9px] text-[#8E99AE] uppercase font-bold block">Allocated</span>
                        <span className="text-white font-bold">{formatETB(rep.allocatedAmount || 0, 0)}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-[#0D121D] border border-[#1E2635]">
                        <span className="text-[9px] text-[#8E99AE] uppercase font-bold block">Spent</span>
                        <span className="text-[#FF4D4D] font-bold">-{formatETB(rep.totalSpent || 0, 0)}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-[#0D121D] border border-[#1E2635]">
                        <span className="text-[9px] text-[#8E99AE] uppercase font-bold block">Balance</span>
                        <span className="text-[#00FF94] font-bold">{formatETB(rep.remainingAmount || 0, 0)}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-2 text-[#8E99AE]">
                      <span>{(rep.expenses || []).length} Expense items</span>
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : rep.id)}
                        className="text-[#00D1FF] font-semibold flex items-center gap-1 hover:underline"
                      >
                        <span>{isExpanded ? 'Hide Items' : 'View Items'}</span>
                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </button>
                    </div>
                  </div>

                  {isExpanded && rep.expenses && rep.expenses.length > 0 && (
                    <div className="pt-2 border-t border-[#1E2635] space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {rep.expenses.map(item => (
                        <div key={item.id} className="p-2 rounded-lg bg-[#0D121D] border border-[#1E2635] flex justify-between items-center text-xs">
                          <div>
                            <span className="text-white font-medium block">{item.purpose}</span>
                            <span className="text-[10px] text-[#8E99AE]">
                              {item.quantity}x · {item.hasReceipt ? 'Receipt' : 'No Receipt'}
                            </span>
                          </div>
                          <span className="font-bold text-[#FF4D4D]">-{formatETB(item.amount)}</span>
                        </div>
                      ))}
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
