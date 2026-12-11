import React, { useState } from 'react';
import { X, Banknote, Calendar } from 'lucide-react';
import { recordCashIncome, formatETB } from '../services/firebaseClient';
import { useAuth } from '../context/AuthContext';

export default function RecordCashIncomeModal({ isOpen, onClose }) {
  const { user } = useAuth();
  const [amount, setAmount] = useState('');
  const [sender, setSender] = useState('Customer');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const amt = parseFloat(String(amount).replace(/,/g, '').trim()) || 0;
    if (amt <= 0) {
      alert('Please enter an amount greater than 0');
      return;
    }
    setSaving(true);

    try {
      const now = new Date();
      const [y, m, d] = date.split('-').map(Number);
      const txDate = new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds());

      await recordCashIncome({
        username: user?.username || 'dani',
        amount: amt,
        dateTime: txDate,
        receivedFrom: sender.trim() || 'Customer',
        remark: notes.trim()
      });

      setAmount('');
      setNotes('');
      onClose();
    } catch (err) {
      alert('Error recording cash income: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#161C28] border border-[#1E2635] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
          <div className="flex items-center gap-2 text-[#00FF94]">
            <Banknote size={18} />
            <h3 className="text-sm font-bold text-white">Record Cash Income</h3>
          </div>
          <button onClick={onClose} className="text-[#8E99AE] hover:text-white">
            <X size={18} />
          </button>
        </div>

        <p className="text-[11px] text-[#8E99AE]">
          Record physical cash collected. Saved under the <strong className="text-white">"Cash"</strong> channel with updated running vault balance.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Cash Amount (ETB)*</label>
            <input
              type="number"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 1500"
              className="w-full px-3 py-2 rounded-xl bg-[#0D121D] border border-[#1E2635] text-white text-base font-bold focus:outline-none focus:border-[#00FF94]"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Received From</label>
              <input
                type="text"
                value={sender}
                onChange={(e) => setSender(e.target.value)}
                placeholder="Customer, Branch, Client"
                className="w-full px-3 py-2 rounded-xl bg-[#0D121D] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF]"
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Date</label>
              <div className="relative">
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D121D] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF]"
                  required
                />
              </div>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Remark / Purpose (Optional)</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Daily cash intake, counter sales"
              rows={2}
              className="w-full px-3 py-2 rounded-xl bg-[#0D121D] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#1E2635]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-[#8E99AE] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#00FF94] text-[#0D121D] text-xs font-bold hover:bg-[#00FF94]/90"
            >
              {saving ? 'Saving...' : 'Save Cash Income'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
