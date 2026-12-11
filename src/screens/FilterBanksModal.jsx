import React, { useState, useEffect, useMemo } from 'react';
import { X, Filter, Check, CheckSquare, Square, Building2, Loader2 } from 'lucide-react';
import { 
  subscribeToTransferBanks,
  subscribeToReconciliationSettings,
  updateSelectedUserBanks,
  normalizeBankName
} from '../services/firebaseClient';
import { subscribeToUsers } from '../services/rbacService';

export const ALL_BANKS = [
  'Awash Bank',
  'Bank of Abyssinia',
  'CBE',
  'CBE Birr',
  'Telebirr'
];

export default function FilterBanksModal({ isOpen, onClose }) {
  const [users, setUsers] = useState([]);
  const [transferBanks, setTransferBanks] = useState([]);
  const [savedSelectedKeys, setSavedSelectedKeys] = useState([]);
  const [localSelected, setLocalSelected] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setLocalSelected(null);
    const unsubU = subscribeToUsers(setUsers);
    const unsubB = subscribeToTransferBanks(setTransferBanks);
    const unsubR = subscribeToReconciliationSettings((cfg) => {
      setSavedSelectedKeys(cfg.selectedUserBanks || []);
    });
    return () => {
      unsubU();
      unsubB();
      unsubR();
    };
  }, [isOpen]);

  // Build available USER::BANK items matching AnalyticsService.watchAllAvailableUserBanks
  const availableItems = useMemo(() => {
    const map = new Map();
    const addEntry = (username, bankRaw) => {
      const bankName = normalizeBankName(bankRaw);
      if (!bankName || bankName === 'Unknown') return;
      const uClean = (username || 'General').trim();
      const key = `${uClean.toUpperCase()}::${bankName.toUpperCase()}`;
      if (!map.has(key)) {
        map.set(key, { key, username: uClean, bankName });
      }
    };

    users.forEach(u => {
      const uname = u.username || u.name;
      if (uname && Array.isArray(u.banks)) {
        u.banks.forEach(b => addEntry(uname, b));
      }
    });

    if (map.size === 0) {
      const fallbackBanks = transferBanks.length > 0 ? transferBanks.map(b => b.name) : ALL_BANKS;
      fallbackBanks.forEach(b => addEntry('General', b));
    }

    return Array.from(map.values()).sort((a, b) => {
      const c = a.bankName.localeCompare(b.bankName);
      return c !== 0 ? c : a.username.localeCompare(b.username);
    });
  }, [users, transferBanks]);

  // Initialize local checkbox state once items & saved keys are loaded
  useEffect(() => {
    if (!isOpen || availableItems.length === 0 || localSelected !== null) return;
    if (savedSelectedKeys.length > 0) {
      const resolved = new Set();
      savedSelectedKeys.forEach(k => {
        if (k.includes('::')) {
          const [u, b] = k.split('::');
          resolved.add(`${u.trim().toUpperCase()}::${normalizeBankName(b).toUpperCase()}`);
        } else {
          const normB = normalizeBankName(k).toUpperCase();
          availableItems.forEach(it => {
            if (it.bankName.toUpperCase() === normB) resolved.add(it.key);
          });
        }
      });
      setLocalSelected(resolved.size > 0 ? resolved : new Set(availableItems.map(i => i.key)));
    } else {
      setLocalSelected(new Set(availableItems.map(i => i.key)));
    }
  }, [isOpen, availableItems, savedSelectedKeys, localSelected]);

  if (!isOpen) return null;

  const activeSet = localSelected || new Set();
  const isAllSelected = availableItems.length > 0 && availableItems.every(i => activeSet.has(i.key));

  // Group by bankName
  const groupedByBank = availableItems.reduce((acc, item) => {
    if (!acc[item.bankName]) acc[item.bankName] = [];
    acc[item.bankName].push(item);
    return acc;
  }, {});

  const handleToggleItem = (key) => {
    setLocalSelected(prev => {
      const next = new Set(prev || []);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleToggleAll = () => {
    if (isAllSelected) {
      setLocalSelected(new Set());
    } else {
      setLocalSelected(new Set(availableItems.map(i => i.key)));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateSelectedUserBanks(Array.from(activeSet));
      onClose();
    } catch (err) {
      alert('Failed to update filter: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#161C28] border border-[#1E2635] rounded-2xl p-5 space-y-4 max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
          <div className="flex items-center gap-2 text-[#00D1FF]">
            <Filter size={18} />
            <div>
              <h3 className="text-sm font-bold text-white">Filter Banks by User</h3>
              <p className="text-[10px] text-[#8E99AE]">Synced with Firestore `settings/reconciliation`</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#00D1FF]/15 text-[#00D1FF] text-[10px] font-bold">
              {activeSet.size} / {availableItems.length}
            </span>
            <button onClick={onClose} className="text-[#8E99AE] hover:text-white">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <p className="text-[11px] text-[#8E99AE]">
            Select which users' bank accounts are included in reconciliation totals.
          </p>
          <button
            type="button"
            onClick={handleToggleAll}
            className="text-[11px] font-bold text-[#00D1FF] hover:underline shrink-0 ml-2"
          >
            {isAllSelected ? 'CLEAR ALL' : 'SELECT ALL'}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-3 pr-1">
          {availableItems.length === 0 ? (
            <div className="py-8 flex justify-center text-[#00D1FF]">
              <Loader2 size={20} className="animate-spin" />
            </div>
          ) : (
            Object.entries(groupedByBank).map(([bankName, items]) => (
              <div key={bankName} className="rounded-xl bg-[#0D121D] border border-[#1E2635] p-3 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white pb-1.5 border-b border-[#1E2635]">
                  <Building2 size={14} className="text-[#00D1FF]" />
                  <span>{bankName}</span>
                </div>
                <div className="space-y-1">
                  {items.map(item => {
                    const checked = activeSet.has(item.key);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handleToggleItem(item.key)}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors ${
                          checked ? 'bg-[#00D1FF]/10 text-white' : 'text-[#8E99AE] hover:bg-[#161C28]'
                        }`}
                      >
                        <span className="font-medium">@{item.username}</span>
                        {checked ? (
                          <CheckSquare size={15} className="text-[#00D1FF]" />
                        ) : (
                          <Square size={15} className="text-[#8E99AE]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#1E2635]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-[#8E99AE] hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-5 py-2 rounded-xl bg-[#00D1FF] text-[#0D121D] text-xs font-bold hover:bg-[#00D1FF]/90 flex items-center gap-1.5"
          >
            <Check size={14} />
            <span>{saving ? 'Saving...' : 'Save Filter'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
