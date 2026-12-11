import React, { useState, useEffect } from 'react';
import { X, Building2, Plus, Trash2, Loader2 } from 'lucide-react';
import { 
  subscribeToTransferBanks, 
  addTransferBank, 
  deleteTransferBank 
} from '../services/firebaseClient';

export default function ManageBanksModal({ isOpen, onClose }) {
  const [banks, setBanks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    const unsub = subscribeToTransferBanks((list) => {
      setBanks(list);
      setLoading(false);
    });
    return () => unsub();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    try {
      await addTransferBank(newName.trim());
      setNewName('');
    } catch (err) {
      alert('Failed to add bank: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (bank) => {
    try {
      await deleteTransferBank(bank.name || bank.id);
    } catch (err) {
      alert('Failed to delete bank: ' + err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#161C28] border border-[#1E2635] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
          <div className="flex items-center gap-2 text-[#00D1FF]">
            <Building2 size={18} />
            <div>
              <h3 className="text-sm font-bold text-white">Manage Transfer Banks</h3>
              <p className="text-[10px] text-[#8E99AE]">Synced with Firestore `transfer_banks` for cashier selection</p>
            </div>
          </div>
          <button onClick={onClose} className="text-[#8E99AE] hover:text-white">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleAdd} className="flex gap-2 text-xs">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Bank Name (e.g. CBE, Telebirr, Awash)"
            className="flex-1 px-3 py-2 rounded-xl bg-[#0D121D] border border-[#1E2635] text-white focus:outline-none focus:border-[#00D1FF]"
            required
          />
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#00D1FF] text-[#0D121D] font-bold text-xs hover:bg-[#00D1FF]/90 transition-colors flex items-center gap-1.5 shrink-0"
          >
            <Plus size={14} />
            <span>{saving ? 'Adding...' : 'Add'}</span>
          </button>
        </form>

        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {loading ? (
            <div className="py-8 flex justify-center text-[#00D1FF]">
              <Loader2 size={20} className="animate-spin" />
            </div>
          ) : banks.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#8E99AE]">No transfer banks configured yet in Firestore.</p>
          ) : (
            banks.map(b => (
              <div key={b.id} className="p-3 rounded-xl bg-[#0D121D] border border-[#1E2635] flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <Building2 size={15} className="text-[#00D1FF]" />
                  <span className="font-bold text-white">{b.name}</span>
                </div>
                <button
                  onClick={() => handleRemove(b)}
                  className="text-[#8E99AE] hover:text-[#FF4D4D] p-1.5"
                  title="Delete bank"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-[#1E2635]">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#1E2635] text-white text-xs font-bold hover:bg-[#2D3748]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
