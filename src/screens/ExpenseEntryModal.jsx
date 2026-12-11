import React, { useState, useEffect } from 'react';
import { X, Receipt, Wallet, Trash2, Send, Plus, CheckCircle2, UserCheck, DollarSign } from 'lucide-react';
import { 
  subscribeToActiveFundAllocation,
  updateFundAllocation,
  watchDailyExpenseReport,
  addExpenseToDailyReport,
  deleteExpenseFromDailyReport,
  submitDailyExpenseReport,
  formatETB 
} from '../services/firebaseClient';
import { subscribeToUsers, AppPermissions } from '../services/rbacService';
import { useAuth } from '../context/AuthContext';

export default function ExpenseEntryModal({ isOpen, onClose }) {
  const { user, isAdmin, hasPermission } = useAuth();
  const canManageFunds = isAdmin || hasPermission(AppPermissions.fundManagement);

  const [users, setUsers] = useState([]);
  const [targetUserId, setTargetUserId] = useState(user?.uid || '');
  const [targetUsername, setTargetUsername] = useState(user?.username || 'dani');

  const [fund, setFund] = useState(null);
  const [dailyReport, setDailyReport] = useState(null);
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Expense form
  const [purpose, setPurpose] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [amount, setAmount] = useState('');
  const [hasReceipt, setHasReceipt] = useState(true);
  const [saving, setSaving] = useState(false);

  // Fund allocation edit form
  const [showFundEdit, setShowFundEdit] = useState(false);
  const [newFundAmount, setNewFundAmount] = useState('');
  const [savingFund, setSavingFund] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setTargetUserId(user?.uid || '');
    setTargetUsername(user?.username || 'dani');
    if (isAdmin || canManageFunds) {
      return subscribeToUsers(setUsers);
    }
  }, [isOpen, user?.uid, isAdmin, canManageFunds]);

  useEffect(() => {
    if (!isOpen || !targetUserId) return;
    const unsubFund = subscribeToActiveFundAllocation(targetUserId, setFund);
    const [y, m, d] = date.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    const unsubRep = watchDailyExpenseReport(targetUserId, dateObj, setDailyReport);
    return () => {
      unsubFund();
      unsubRep();
    };
  }, [isOpen, targetUserId, date]);

  if (!isOpen) return null;

  const notify = (msg, type = 'success') => {
    setFeedback({ msg, type });
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleSaveFund = async (e) => {
    e.preventDefault();
    const amt = parseFloat(newFundAmount) || 0;
    if (amt <= 0) return;
    setSavingFund(true);
    try {
      await updateFundAllocation({
        userId: targetUserId,
        adminId: user?.uid || 'admin',
        amount: amt
      });
      setShowFundEdit(false);
      setNewFundAmount('');
      notify(`Allocated ${formatETB(amt)} active fund for @${targetUsername}.`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingFund(false);
    }
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!purpose.trim() || !amount) return;
    setSaving(true);
    try {
      const [y, m, d] = date.split('-').map(Number);
      await addExpenseToDailyReport({
        userId: targetUserId,
        date: new Date(y, m - 1, d),
        purpose: purpose.trim(),
        quantity: parseInt(quantity, 10) || 1,
        amount: parseFloat(amount) || 0,
        hasReceipt
      });
      setPurpose('');
      setQuantity('1');
      setAmount('');
      setHasReceipt(true);
      notify('Expense logged & deducted from active fund.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (expId) => {
    try {
      const [y, m, d] = date.split('-').map(Number);
      await deleteExpenseFromDailyReport({
        userId: targetUserId,
        date: new Date(y, m - 1, d),
        expenseId: expId
      });
      notify('Expense deleted & refunded to allocation.');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleSubmitReport = async () => {
    if (!window.confirm(`Submit daily expense report for @${targetUsername} on ${date}?`)) return;
    setSaving(true);
    try {
      const [y, m, d] = date.split('-').map(Number);
      await submitDailyExpenseReport(targetUserId, new Date(y, m - 1, d));
      notify('Daily expense report submitted!');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const isSubmitted = dailyReport?.status === 'SUBMITTED' || dailyReport?.status === 'AUTO_SUBMITTED';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-xl bg-[#161C28] border border-[#1E2635] rounded-2xl p-5 space-y-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
          <div className="flex items-center gap-2 text-[#7C4DFF]">
            <Receipt size={18} />
            <div>
              <h3 className="text-sm font-bold text-white">Expense Entry & Fund Wallet</h3>
              <p className="text-[10px] text-[#8E99AE]">Synced with Firestore `fund_allocations` & `daily_reports`</p>
            </div>
          </div>
          <button onClick={onClose} className="text-[#8E99AE] hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 pr-1 text-xs">
          {/* Admin Staff Selector */}
          {(isAdmin || canManageFunds) && users.length > 0 && (
            <div className="p-3 rounded-xl bg-[#0D121D] border border-[#1E2635] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#00D1FF] font-bold">
                <UserCheck size={14} />
                <span>Staff Profile:</span>
              </div>
              <select
                value={targetUserId}
                onChange={(e) => {
                  const selected = users.find(u => (u.uid || u.id) === e.target.value);
                  setTargetUserId(e.target.value);
                  setTargetUsername(selected?.username || 'Staff');
                }}
                className="px-3 py-1.5 rounded-lg bg-[#161C28] border border-[#1E2635] text-white font-semibold focus:outline-none focus:border-[#7C4DFF]"
              >
                {users.map(u => (
                  <option key={u.uid || u.id} value={u.uid || u.id}>
                    @{u.username}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Fund Allocation Card */}
          <div className="p-4 rounded-xl bg-[#0D121D] border border-[#7C4DFF]/30 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet size={16} className="text-[#7C4DFF]" />
                <span className="font-bold text-white">Active Fund Allocation</span>
              </div>
              {canManageFunds && (
                <button
                  type="button"
                  onClick={() => setShowFundEdit(!showFundEdit)}
                  className="px-2.5 py-1 rounded-lg bg-[#7C4DFF]/15 border border-[#7C4DFF]/40 text-[#7C4DFF] text-[10px] font-bold hover:bg-[#7C4DFF]/25"
                >
                  {fund ? 'Reset / Allocate Fund' : '+ Allocate Fund'}
                </button>
              )}
            </div>

            {fund ? (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <span className="text-[10px] text-[#8E99AE] uppercase block">Allocated Limit</span>
                  <span className="text-sm font-black text-white">{formatETB(fund.allocatedAmount)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[#8E99AE] uppercase block">Remaining Balance</span>
                  <span className={`text-sm font-black ${fund.remainingAmount < 0 ? 'text-[#FF4D4D]' : 'text-[#00FF94]'}`}>
                    {formatETB(fund.remainingAmount)}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[#FFB800]">
                No active fund allocation found for @{targetUsername}. Allocate a fund before logging expenses.
              </p>
            )}

            {showFundEdit && canManageFunds && (
              <form onSubmit={handleSaveFund} className="flex gap-2 pt-2 border-t border-[#1E2635]">
                <input
                  type="number"
                  step="any"
                  value={newFundAmount}
                  onChange={(e) => setNewFundAmount(e.target.value)}
                  placeholder="Amount (ETB)"
                  className="flex-1 px-3 py-1.5 rounded-lg bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#7C4DFF]"
                  required
                />
                <button
                  type="submit"
                  disabled={savingFund}
                  className="px-3.5 py-1.5 rounded-lg bg-[#7C4DFF] text-white font-bold"
                >
                  {savingFund ? 'Saving...' : 'Save Fund'}
                </button>
              </form>
            )}
          </div>

          {feedback && (
            <div className={`p-2.5 rounded-xl border text-xs ${
              feedback.type === 'error'
                ? 'bg-[#FF4D4D]/10 border-[#FF4D4D]/30 text-[#FF4D4D]'
                : 'bg-[#00FF94]/10 border-[#00FF94]/30 text-[#00FF94]'
            }`}>
              {feedback.msg}
            </div>
          )}

          {/* Add Expense Form */}
          <form onSubmit={handleAddExpense} className="p-4 rounded-xl bg-[#0D121D] border border-[#1E2635] space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white uppercase text-[11px]">Add Item to Daily Report</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-2.5 py-1 rounded-lg bg-[#161C28] border border-[#1E2635] text-white text-[11px]"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Purpose / Item Description</label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="e.g. Fresh Meat purchase, Cleaning detergents"
                className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#7C4DFF]"
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Qty</label>
                <input
                  type="number"
                  min="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#7C4DFF]"
                  required
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Total Cost (ETB)</label>
                <input
                  type="number"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white font-bold focus:outline-none focus:border-[#7C4DFF]"
                  required
                />
              </div>
              <div className="flex flex-col justify-end">
                <label className="flex items-center gap-2 p-2 rounded-xl bg-[#161C28] border border-[#1E2635] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasReceipt}
                    onChange={(e) => setHasReceipt(e.target.checked)}
                    className="accent-[#7C4DFF]"
                  />
                  <span className="text-[11px] font-semibold text-white">Has Receipt</span>
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving || !fund}
              className="w-full py-2.5 rounded-xl bg-[#7C4DFF] hover:bg-[#7C4DFF]/90 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Plus size={14} />
              <span>{saving ? 'Logging...' : 'Add Expense'}</span>
            </button>
          </form>

          {/* Today's Expenses List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#8E99AE] uppercase">
                Report Items ({dailyReport?.expenses?.length || 0}) · Total: {formatETB(dailyReport?.totalSpent || 0)}
              </span>
              {dailyReport && (
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  isSubmitted ? 'bg-[#00FF94]/15 text-[#00FF94]' : 'bg-[#FFB800]/15 text-[#FFB800]'
                }`}>
                  {dailyReport.status}
                </span>
              )}
            </div>

            {(!dailyReport || !dailyReport.expenses || dailyReport.expenses.length === 0) ? (
              <p className="py-4 text-center text-[#8E99AE] bg-[#0D121D] rounded-xl border border-[#1E2635]">
                No expenses recorded for {date}.
              </p>
            ) : (
              <div className="space-y-1.5">
                {dailyReport.expenses.map(exp => (
                  <div key={exp.id} className="p-2.5 rounded-xl bg-[#0D121D] border border-[#1E2635] flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white block">{exp.purpose}</span>
                      <span className="text-[10px] text-[#8E99AE]">
                        Qty: {exp.quantity} · {exp.hasReceipt ? 'Receipt Attached' : 'No Receipt'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-black text-[#FF4D4D]">-{formatETB(exp.amount)}</span>
                      {!isSubmitted && (
                        <button
                          type="button"
                          onClick={() => handleDelete(exp.id)}
                          className="text-[#8E99AE] hover:text-[#FF4D4D]"
                          title="Delete expense"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-between items-center gap-2 pt-3 border-t border-[#1E2635]">
          {dailyReport && dailyReport.expenses?.length > 0 && !isSubmitted ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleSubmitReport}
              className="px-4 py-2 rounded-xl bg-[#00FF94] text-[#0D121D] text-xs font-bold hover:bg-[#00FF94]/90 flex items-center gap-1.5"
            >
              <Send size={13} />
              <span>Submit Daily Report</span>
            </button>
          ) : (
            <div />
          )}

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
