import React, { useState, useEffect } from 'react';
import { X, ShoppingCart, Plus, Trash2, UserCheck } from 'lucide-react';
import { submitPurchaseOrder, formatETB } from '../services/firebaseClient';
import { subscribeToUsers } from '../services/rbacService';
import { useAuth } from '../context/AuthContext';

export default function PurchaseEntryModal({ isOpen, onClose }) {
  const { user, isAdmin } = useAuth();
  const [users, setUsers] = useState([]);
  const [targetUserId, setTargetUserId] = useState(user?.uid || '');
  const [targetUsername, setTargetUsername] = useState(user?.username || 'dani');

  const [productName, setProductName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [costPerItem, setCostPerItem] = useState('');
  const [hasReceipt, setHasReceipt] = useState(true);
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [cartItems, setCartItems] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTargetUserId(user?.uid || '');
    setTargetUsername(user?.username || 'dani');
    if (isAdmin) return subscribeToUsers(setUsers);
  }, [isOpen, user?.uid, isAdmin]);

  if (!isOpen) return null;

  const handleAddToCart = (e) => {
    e.preventDefault();
    if (!productName.trim() || !costPerItem) return;
    const qty = parseInt(quantity, 10) || 1;
    const cost = parseFloat(costPerItem) || 0;
    setCartItems(prev => [
      ...prev,
      {
        id: `cart_${Date.now()}`,
        productName: productName.trim(),
        quantity: qty,
        costPerItem: cost,
        hasReceipt
      }
    ]);
    setProductName('');
    setQuantity('1');
    setCostPerItem('');
    setHasReceipt(true);
  };

  const handleRemoveFromCart = (id) => {
    setCartItems(prev => prev.filter(i => i.id !== id));
  };

  const handleSubmitOrder = async () => {
    let itemsToSubmit = [...cartItems];
    if (itemsToSubmit.length === 0 && productName.trim() && costPerItem) {
      itemsToSubmit = [{
        productName: productName.trim(),
        quantity: parseInt(quantity, 10) || 1,
        costPerItem: parseFloat(costPerItem) || 0,
        hasReceipt
      }];
    }
    if (itemsToSubmit.length === 0) return;

    setSaving(true);
    try {
      const [y, m, d] = date.split('-').map(Number);
      await submitPurchaseOrder({
        userId: targetUserId,
        userName: targetUsername,
        date: new Date(y, m - 1, d),
        items: itemsToSubmit
      });
      setCartItems([]);
      setProductName('');
      setQuantity('1');
      setCostPerItem('');
      onClose();
    } catch (err) {
      alert('Error creating purchase order: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const cartTotal = cartItems.reduce((s, it) => s + (it.quantity * it.costPerItem), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-[#161C28] border border-[#1E2635] rounded-2xl p-5 space-y-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-[#1E2635]">
          <div className="flex items-center gap-2 text-[#448AFF]">
            <ShoppingCart size={18} />
            <div>
              <h3 className="text-sm font-bold text-white">Purchase Entry</h3>
              <p className="text-[10px] text-[#8E99AE]">Writes to Firestore `purchases/items` subcollection</p>
            </div>
          </div>
          <button onClick={onClose} className="text-[#8E99AE] hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-3 pr-1 text-xs">
          {isAdmin && users.length > 0 && (
            <div className="p-3 rounded-xl bg-[#0D121D] border border-[#1E2635] flex items-center justify-between gap-2">
              <span className="text-[#00D1FF] font-bold flex items-center gap-1.5">
                <UserCheck size={14} /> Purchaser:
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

          <form onSubmit={handleAddToCart} className="p-4 rounded-xl bg-[#0D121D] border border-[#1E2635] space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white uppercase text-[11px]">Add Item to Order</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-2.5 py-1 rounded-lg bg-[#161C28] border border-[#1E2635] text-white text-[11px]"
                required
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Product / Item Name</label>
              <input
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. Tomatoes, Cooking Oil, Napkins"
                className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#448AFF]"
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Quantity</label>
                <input
                  type="number"
                  min="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white focus:outline-none focus:border-[#448AFF]"
                  required
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-[#8E99AE] uppercase block mb-1">Unit Cost (ETB)</label>
                <input
                  type="number"
                  step="any"
                  value={costPerItem}
                  onChange={(e) => setCostPerItem(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl bg-[#161C28] border border-[#1E2635] text-white font-bold focus:outline-none focus:border-[#448AFF]"
                  required
                />
              </div>
              <div className="flex flex-col justify-end">
                <label className="flex items-center gap-2 p-2 rounded-xl bg-[#161C28] border border-[#1E2635] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasReceipt}
                    onChange={(e) => setHasReceipt(e.target.checked)}
                    className="accent-[#448AFF]"
                  />
                  <span className="text-[11px] text-white font-semibold">Receipt</span>
                </label>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-[#448AFF]/15 border border-[#448AFF]/40 text-[#448AFF] font-bold flex items-center justify-center gap-1.5 hover:bg-[#448AFF]/25"
            >
              <Plus size={14} />
              <span>Add to Purchase Cart</span>
            </button>
          </form>

          {cartItems.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#8E99AE] uppercase">
                <span>Queued Items ({cartItems.length})</span>
                <span className="text-[#00FF94]">Total: {formatETB(cartTotal)}</span>
              </div>
              <div className="space-y-1.5">
                {cartItems.map(it => (
                  <div key={it.id} className="p-2.5 rounded-xl bg-[#0D121D] border border-[#1E2635] flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white block">{it.productName}</span>
                      <span className="text-[10px] text-[#8E99AE]">
                        {it.quantity}x @ {formatETB(it.costPerItem)}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-white">{formatETB(it.quantity * it.costPerItem)}</span>
                      <button type="button" onClick={() => handleRemoveFromCart(it.id)} className="text-[#8E99AE] hover:text-[#FF4D4D]">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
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
            type="button"
            disabled={saving || (cartItems.length === 0 && (!productName.trim() || !costPerItem))}
            onClick={handleSubmitOrder}
            className="px-5 py-2 rounded-xl bg-[#448AFF] text-white text-xs font-bold hover:bg-[#448AFF]/90 disabled:opacity-40"
          >
            {saving ? 'Submitting...' : `Submit Purchase (${cartItems.length || 1} Item${cartItems.length > 1 ? 's' : ''})`}
          </button>
        </div>
      </div>
    </div>
  );
}
