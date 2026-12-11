import React, { useState, useEffect } from 'react';
import { X, Radio, Plus, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, doc, getDoc, setDoc } from '../services/firebaseClient';

export default function SmsForwardingModal({ isOpen, onClose }) {
  const { user, setUser } = useAuth();
  const [forwarderName, setForwarderName] = useState(user?.username || 'dani');
  const [enabled, setEnabled] = useState(true);
  const [banks, setBanks] = useState([]);
  const [newBank, setNewBank] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !user?.uid || !db) return;
    setForwarderName(user.username || 'dani');
    getDoc(doc(db, 'users', user.uid)).then(snap => {
      if (snap.exists()) {
        const d = snap.data() || {};
        if (Array.isArray(d.banks)) setBanks(d.banks);
        if (d.smsForwardingEnabled !== undefined) setEnabled(!!d.smsForwardingEnabled);
      }
    }).catch(() => {});
  }, [isOpen, user?.uid]);

  if (!isOpen) return null;

  const handleAddBank = () => {
    const clean = newBank.trim().toUpperCase();
    if (!clean || banks.includes(clean)) return;
    setBanks([...banks, clean]);
    setNewBank('');
  };

  const handleRemoveBank = (b) => {
    setBanks(banks.filter(x => x !== b));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (db && user?.uid) {
        await setDoc(doc(db, 'users', user.uid), {
          banks,
          smsForwardingEnabled: enabled
        }, { merge: true });
        setUser(prev => prev ? ({ ...prev, banks }) : prev);
      }
      onClose();
    } catch (err) {
      alert('Error saving forwarding settings: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-sm bg-[#161C28] border border-[#1E2635] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
          <div className="flex items-center gap-2 text-[#00D1FF]">
            <Radio size={18} />
            <h3 className="text-sm font-bold text-white">SMS Forwarding Gateway</h3>
          </div>
          <button onClick={onClose} className="text-[#8E99AE] hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between p-3 rounded-xl bg-[#0D121D] border border-[#1E2635]">
            <div>
              <span className="font-bold text-white block">Forwarding Listener</span>
              <span className="text-[10px] text-[#8E99AE]">Relay bank incoming transactions</span>
            </div>
            <button
              type="button"
              onClick={() => setEnabled(!enabled)}
              className={`w-11 h-6 rounded-full transition-colors relative flex items-center px-0.5 ${
                enabled ? 'bg-[#00D1FF]' : 'bg-[#1E2635]'
              }`}
            >
              <div className={`w-5 h-5 rounded-full bg-white transition-transform ${enabled ? 'translate-x-5' : 'translate-x-0'}`} />
            </button>
          </div>

          <div>
            <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Forwarder Username Tag</label>
            <input
              type="text"
              value={forwarderName}
              readOnly
              className="w-full px-3 py-2 rounded-xl bg-[#0D121D] border border-[#1E2635] text-[#8E99AE] focus:outline-none"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Monitored Sender IDs (Firestore Synced)</label>
            <div className="flex gap-1.5 mb-2">
              <input
                type="text"
                value={newBank}
                onChange={(e) => setNewBank(e.target.value)}
                placeholder="e.g. CBE, 127, AWASH"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0D121D] border border-[#1E2635] text-white uppercase focus:outline-none focus:border-[#00D1FF]"
              />
              <button
                type="button"
                onClick={handleAddBank}
                className="px-3 py-1.5 rounded-lg bg-[#00D1FF]/15 text-[#00D1FF] border border-[#00D1FF]/40 font-bold flex items-center gap-1"
              >
                <Plus size={12} />
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {banks.map(b => (
                <span key={b} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0D121D] border border-[#1E2635] text-[11px] font-semibold text-white">
                  {b}
                  <button type="button" onClick={() => handleRemoveBank(b)} className="text-[#8E99AE] hover:text-[#FF4D4D]">×</button>
                </span>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#00D1FF]/10 border border-[#00D1FF]/20 text-[#8E99AE] space-y-1">
            <span className="font-bold text-white text-[11px] block">Phone & Web Synchronized</span>
            <p className="text-[10px] leading-relaxed">
              Changes to monitored bank IDs sync immediately to Firestore <code className="text-white">users/{user?.uid}</code> so the Android device uses the updated list.
            </p>
          </div>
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
            className="px-5 py-2 rounded-xl bg-[#00D1FF] text-[#0D121D] text-xs font-bold hover:bg-[#00D1FF]/90 flex items-center gap-1"
          >
            <Check size={13} />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
