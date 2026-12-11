import React, { useState, useEffect } from 'react';
import { X, PackageCheck, Check, Ban } from 'lucide-react';
import { 
  subscribeToPurchases, 
  confirmPurchaseItem, 
  denyPurchaseItem, 
  formatETB 
} from '../services/firebaseClient';
import { useAuth } from '../context/AuthContext';

export default function GoodsReceivingModal({ isOpen, onClose }) {
  const { user } = useAuth();
  const [purchases, setPurchases] = useState([]);
  const [savingId, setSavingId] = useState(null);
  const [denyingItem, setDenyingItem] = useState(null);
  const [denialReason, setDenialReason] = useState('Damaged on delivery');

  useEffect(() => {
    if (!isOpen) return;
    const unsub = subscribeToPurchases(setPurchases);
    return () => unsub();
  }, [isOpen]);

  if (!isOpen) return null;

  // Flatten pending items from both subcollections & legacy array fallback
  const pendingItems = [];
  purchases.forEach(p => {
    if (Array.isArray(p.items)) {
      p.items.forEach(it => {
        if (!it.receivingStatus || it.receivingStatus === 'PENDING') {
          pendingItems.push({
            ...it,
            purchaseId: p.id,
            purchaseUserName: p.purchaseUserName,
            isLegacyArray: !it.purchaseId && Array.isArray(p.items) && !it.dailyReportId && p.items.length > 0 && !p.status?.includes('PENDING')
          });
        }
      });
    }
  });

  const handleConfirm = async (item) => {
    setSavingId(item.id);
    try {
      await confirmPurchaseItem({
        purchaseId: item.purchaseId,
        itemId: item.id,
        userName: user?.username || 'dani'
      });
    } catch (err) {
      alert('Error confirming item: ' + err.message);
    } finally {
      setSavingId(null);
    }
  };

  const handleSubmitDeny = async (e) => {
    e.preventDefault();
    if (!denyingItem || !denialReason.trim()) return;
    setSavingId(denyingItem.id);
    try {
      await denyPurchaseItem({
        purchaseId: denyingItem.purchaseId,
        itemId: denyingItem.id,
        userName: user?.username || 'dani',
        reason: denialReason.trim()
      });
      setDenyingItem(null);
      setDenialReason('Damaged on delivery');
    } catch (err) {
      alert('Error denying item: ' + err.message);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-[#161C28] border border-[#1E2635] rounded-2xl p-5 space-y-4 max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
          <div className="flex items-center gap-2 text-[#00E5FF]">
            <PackageCheck size={18} />
            <div>
              <h3 className="text-sm font-bold text-white">Goods Receiving Verification</h3>
              <p className="text-[10px] text-[#8E99AE]">Confirming adds stock to Firestore `products` collection</p>
            </div>
          </div>
          <button onClick={onClose} className="text-[#8E99AE] hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          {pendingItems.length === 0 ? (
            <div className="p-8 text-center bg-[#0D121D] border border-[#1E2635] rounded-2xl">
              <p className="text-xs text-[#8E99AE]">No pending goods awaiting intake verification.</p>
            </div>
          ) : (
            pendingItems.map((item) => (
              <div key={`${item.purchaseId}_${item.id}`} className="p-3 rounded-xl bg-[#0D121D] border border-[#1E2635] space-y-2 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-white text-xs">{item.productName}</h4>
                    <div className="text-[11px] text-[#8E99AE] mt-0.5 space-x-2">
                      <span>Qty: <strong className="text-white">{item.quantity}</strong></span>
                      <span>Cost: <strong className="text-white">{formatETB(item.costPerItem)}</strong></span>
                      {item.purchaseUserName && <span>By: <strong className="text-[#00D1FF]">@{item.purchaseUserName}</strong></span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      disabled={savingId === item.id}
                      onClick={() => handleConfirm(item)}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#00FF94]/15 border border-[#00FF94]/40 text-[#00FF94] hover:bg-[#00FF94]/25 text-xs font-bold transition-colors"
                    >
                      <Check size={13} />
                      <span>Confirm</span>
                    </button>

                    <button
                      disabled={savingId === item.id}
                      onClick={() => { setDenyingItem(item); setDenialReason('Damaged on delivery'); }}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FF4D4D]/15 border border-[#FF4D4D]/40 text-[#FF4D4D] hover:bg-[#FF4D4D]/25 text-xs font-bold transition-colors"
                    >
                      <Ban size={13} />
                      <span>Deny</span>
                    </button>
                  </div>
                </div>

                {denyingItem?.id === item.id && (
                  <form onSubmit={handleSubmitDeny} className="pt-2 border-t border-[#1E2635] flex gap-2">
                    <input
                      type="text"
                      value={denialReason}
                      onChange={(e) => setDenialReason(e.target.value)}
                      placeholder="Enter reason for denying..."
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#161C28] border border-[#FF4D4D]/40 text-white text-xs"
                      required
                    />
                    <button
                      type="submit"
                      disabled={savingId === item.id}
                      className="px-3 py-1.5 rounded-lg bg-[#FF4D4D] text-white font-bold text-xs"
                    >
                      Confirm Deny
                    </button>
                    <button
                      type="button"
                      onClick={() => setDenyingItem(null)}
                      className="px-2 py-1.5 text-[#8E99AE]"
                    >
                      Cancel
                    </button>
                  </form>
                )}
              </div>
            ))
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-[#1E2635]">
          <button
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
