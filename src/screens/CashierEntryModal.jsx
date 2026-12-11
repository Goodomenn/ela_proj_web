import React, { useState, useEffect } from 'react';
import { X, Calculator, Plus, Trash2, Send, UserCheck, Building2 } from 'lucide-react';
import { 
  watchCashierDailyReport,
  addCashierSale,
  deleteCashierSale,
  updateCashierReportMetadata,
  submitCashierReport,
  subscribeToTransferBanks,
  formatETB 
} from '../services/firebaseClient';
import { subscribeToUsers } from '../services/rbacService';
import { useAuth } from '../context/AuthContext';

export default function CashierEntryModal({ isOpen, onClose }) {
  const { user, isAdmin } = useAuth();
  const [users, setUsers] = useState([]);
  const [targetUserId, setTargetUserId] = useState(user?.uid || '');
  const [targetUsername, setTargetUsername] = useState(user?.username || 'dani');

  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [report, setReport] = useState(null);
  const [transferBanks, setTransferBanks] = useState([]);

  // Add Sale Line State
  const [channelName, setChannelName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [moneyReceived, setMoneyReceived] = useState('');
  const [saving, setSaving] = useState(false);

  // Settlement & Closure Metadata
  const [bankName, setBankName] = useState('');
  const [discrepancyType, setDiscrepancyType] = useState('NONE');
  const [discrepancyAmount, setDiscrepancyAmount] = useState('');
  const [xzReportTotal, setXzReportTotal] = useState('');
  const [loopReportTotal, setLoopReportTotal] = useState('');
  const [remark, setRemark] = useState('');
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setTargetUserId(user?.uid || '');
    setTargetUsername(user?.username || 'dani');
    const unsubBanks = subscribeToTransferBanks(setTransferBanks);
    const unsubUsers = isAdmin ? subscribeToUsers(setUsers) : () => {};
    return () => {
      unsubBanks();
      unsubUsers();
    };
  }, [isOpen, user?.uid, isAdmin]);

  useEffect(() => {
    if (!isOpen || !targetUserId) return;
    const [y, m, d] = date.split('-').map(Number);
    const unsubRep = watchCashierDailyReport(targetUserId, new Date(y, m - 1, d), (rep) => {
      setReport(rep);
      if (rep) {
        if (rep.transferBank && !bankName) setBankName(rep.transferBank);
        if (rep.discrepancyType) setDiscrepancyType(rep.discrepancyType);
        if (rep.discrepancyAmount != null) setDiscrepancyAmount(String(rep.discrepancyAmount));
        if (rep.xzReportTotal != null) setXzReportTotal(String(rep.xzReportTotal));
        if (rep.loopReportTotal != null) setLoopReportTotal(String(rep.loopReportTotal));
        if (rep.remark) setRemark(rep.remark);
      }
    });
    return () => unsubRep();
  }, [isOpen, targetUserId, date]);

  if (!isOpen) return null;

  const notify = (msg, type = 'success') => {
    setFeedback({ msg, type });
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleAddSale = async (e) => {
    e.preventDefault();
    if (!channelName.trim() || !moneyReceived) return;
    setSaving(true);
    try {
      const [y, m, d] = date.split('-').map(Number);
      await addCashierSale({
        userId: targetUserId,
        userName: targetUsername,
        date: new Date(y, m - 1, d),
        itemName: channelName.trim(),
        quantity: parseInt(quantity, 10) || 1,
        moneyReceived: parseFloat(moneyReceived) || 0
      });
      setChannelName('');
      setQuantity('1');
      setMoneyReceived('');
      notify('Cashier sale added to daily drawer.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSale = async (saleId) => {
    try {
      const [y, m, d] = date.split('-').map(Number);
      await deleteCashierSale({
        userId: targetUserId,
        date: new Date(y, m - 1, d),
        saleId
      });
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleSubmitClosure = async () => {
    if (!window.confirm(`Submit daily cashier report for @${targetUsername} on ${date}?`)) return;
    setSaving(true);
    try {
      const [y, m, d] = date.split('-').map(Number);
      const dateObj = new Date(y, m - 1, d);
      const discAmt = parseFloat(discrepancyAmount) || 0;
      await updateCashierReportMetadata({
        userId: targetUserId,
        date: dateObj,
        shortage: discrepancyType === 'SHORT' ? discAmt : 0,
        bankName: bankName || undefined,
        discrepancyType: discrepancyType === 'NONE' ? null : discrepancyType,
        discrepancyAmount: discrepancyType === 'NONE' ? 0 : discAmt,
        xzReportTotal,
        loopReportTotal,
        remark
      });
      await submitCashierReport(targetUserId, dateObj);
      notify('Daily cashier report submitted!');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const isSubmitted = report?.status === 'SUBMITTED';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-xl bg-[#161C28] border border-[#1E2635] rounded-2xl p-5 space-y-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
          <div className="flex items-center gap-2 text-[#FFAB40]">
            <Calculator size={18} />
            <div>
              <h3 className="text-sm font-bold text-white">Cashier Sales & Shift Closure</h3>
              <p className="text-[10px] text-[#8E99AE]">Synced with Firestore `cashier_daily_reports/sales` subcollection</p>
            </div>
          </div>
          <button onClick={onClose} className="text-[#8E99AE] hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 pr-1 text-xs">
          {isAdmin && users.length > 0 && (
            <div className="p-3 rounded-xl bg-[#0D121D] border border-[#1E2635] flex items-center justify-between gap-2">
              <span className="text-[#00D1FF] font-bold flex items-center gap-1.5">
                <UserCheck size={14} /> Cashier Profile:
              </span>
              <select
                value={targetUserId}
                onChange={(e) => {
                  const sel = users.find(u => (u.uid || u.id) === e.target.value);
                  setTargetUserId(e.target.value);
                  setTargetUsername(sel?.username || 'Staff');
                }}
                className="px-3 py-1.5 rounded-lg bg-[#161C28] border border-[#1E2635] text-white font-semibold"
              >
                {users.map(u => (
                  <option key={u.uid || u.id} value={u.uid || u.id}>@{u.username}</option>
                ))}
              </select>
            </div>
          )}

          {feedback && (
            <div className={`p-2.5 rounded-xl border text-xs ${
              feedback.type === 'error'
                ? 'bg-[#FF4D4D]/10 border-[#FF4D4D]/30 text-[#FF4D4D]'
                : 'bg-[#00FF94]/10 border-[#00FF94]/30 text-[#00FF94]'
            }`}>
              {feedback.msg}
            </div>
          )}

          {/* Add Channel / Sale Form */}
          <form onSubmit={handleAddSale} className="p-4 rounded-xl bg-[#0D121D] border border-[#1E2635] space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white uppercase text-[11px]">Add Payment / Item Entry</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-2.5 py-1 rounded-lg bg-[#161C28] border border-[#1E2635] text-white text-[11px]"
                required
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Channel / Item (e.g. Cash, Bank, POS, Special Tibs)</label>
              <input
                type="text"
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                placeholder="Cash / CBE Transfer / POS / Item Name"
                className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#FFAB40]"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Quantity</label>
                <input
                  type="number"
                  min="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#FFAB40]"
                  required
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Money Received (ETB)</label>
                <input
                  type="number"
                  step="any"
                  value={moneyReceived}
                  onChange={(e) => setMoneyReceived(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white font-bold focus:outline-none focus:border-[#FFAB40]"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving || report?.isConfirmed}
              className="w-full py-2 rounded-xl bg-[#FFAB40] hover:bg-[#FFAB40]/90 disabled:opacity-40 text-[#0D121D] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Plus size={14} />
              <span>{saving ? 'Adding...' : 'Add Cashier Entry'}</span>
            </button>
          </form>

          {/* Current Day Sales List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#8E99AE] uppercase">
                Today's Drawer Entries ({report?.sales?.length || 0}) · Total: {formatETB(report?.totalMoneyReceived || 0)}
              </span>
              {report && (
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  isSubmitted ? 'bg-[#00FF94]/15 text-[#00FF94]' : 'bg-[#FFB800]/15 text-[#FFB800]'
                }`}>
                  {report.status}
                </span>
              )}
            </div>

            {!report?.sales || report.sales.length === 0 ? (
              <p className="py-4 text-center text-[#8E99AE] bg-[#0D121D] rounded-xl border border-[#1E2635]">
                No sales entries logged for {date}.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {report.sales.map(s => (
                  <div key={s.id} className="p-2.5 rounded-xl bg-[#0D121D] border border-[#1E2635] flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white block">{s.itemName}</span>
                      <span className="text-[10px] text-[#8E99AE]">Qty: {s.quantity}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-[#00FF94]">{formatETB(s.moneyReceived ?? s.totalPrice ?? 0)}</span>
                      {!report.isConfirmed && (
                        <button type="button" onClick={() => handleDeleteSale(s.id)} className="text-[#8E99AE] hover:text-[#FF4D4D]">
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Shift Closure Metadata (XZ, LOOP, Transfer Bank, Over/Short) */}
          <div className="p-4 rounded-xl bg-[#0D121D] border border-[#1E2635] space-y-3">
            <span className="font-bold text-white uppercase text-[11px] block">
              Shift Closure & Reconciliation Metadata
            </span>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-[#8E99AE] uppercase block mb-1">XZ Report Total</label>
                <input
                  type="number"
                  step="any"
                  value={xzReportTotal}
                  onChange={(e) => setXzReportTotal(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 rounded-lg bg-[#161C28] border border-[#1E2635] text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8E99AE] uppercase block mb-1">LOOP Report Total</label>
                <input
                  type="number"
                  step="any"
                  value={loopReportTotal}
                  onChange={(e) => setLoopReportTotal(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 rounded-lg bg-[#161C28] border border-[#1E2635] text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-[#8E99AE] uppercase block mb-1">Destination Transfer Bank</label>
                <select
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#161C28] border border-[#1E2635] text-white"
                >
                  <option value="">-- Select Bank --</option>
                  {transferBanks.map(b => (
                    <option key={b.id} value={b.name}>{b.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] text-[#8E99AE] uppercase block mb-1">Over / Shortage</label>
                <div className="flex gap-1.5">
                  <select
                    value={discrepancyType}
                    onChange={(e) => setDiscrepancyType(e.target.value)}
                    className="px-2 py-2 rounded-lg bg-[#161C28] border border-[#1E2635] text-white"
                  >
                    <option value="NONE">Balanced</option>
                    <option value="SHORT">SHORT</option>
                    <option value="OVER">OVER</option>
                  </select>
                  {discrepancyType !== 'NONE' && (
                    <input
                      type="number"
                      step="any"
                      value={discrepancyAmount}
                      onChange={(e) => setDiscrepancyAmount(e.target.value)}
                      placeholder="Amount"
                      className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-[#161C28] border border-[#1E2635] text-white"
                    />
                  )}
                </div>
              </div>
            </div>

            <div>
              <label className="text-[10px] text-[#8E99AE] uppercase block mb-1">Remark / Shift Note</label>
              <input
                type="text"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="Optional cashier remark..."
                className="w-full px-3 py-2 rounded-lg bg-[#161C28] border border-[#1E2635] text-white"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-between items-center gap-2 pt-3 border-t border-[#1E2635]">
          {report?.sales?.length > 0 && !report?.isConfirmed ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleSubmitClosure}
              className="px-4 py-2 rounded-xl bg-[#00FF94] text-[#0D121D] text-xs font-bold hover:bg-[#00FF94]/90 flex items-center gap-1.5"
            >
              <Send size={13} />
              <span>{isSubmitted ? 'Update & Re-submit Report' : 'Submit Daily Report'}</span>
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
