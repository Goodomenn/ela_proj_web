import { initializeApp, getApps } from 'firebase/app';
import { 
  getFirestore, 
  collection, 
  doc, 
  getDoc,
  getDocs, 
  setDoc, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  orderBy,
  startAfter,
  limit, 
  onSnapshot, 
  serverTimestamp,
  Timestamp,
  runTransaction,
  writeBatch,
  increment,
  collectionGroup
} from 'firebase/firestore';
import { getAuth, signInAnonymously } from 'firebase/auth';

export const firebaseConfig = {
  apiKey: "AIzaSyA71YJKRUr6j4PIoQHpCn72fEG_BXT_OA0",
  authDomain: "elaprojects-3212e.firebaseapp.com",
  projectId: "elaprojects-3212e",
  storageBucket: "elaprojects-3212e.firebasestorage.app",
  messagingSenderId: "237407843333",
  appId: "1:237407843333:web:ela_web_app"
};

let app = null;
let db = null;
let auth = null;

try {
  app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
  db = getFirestore(app);
  auth = getAuth(app);

  // Authenticate anonymously so request.auth != null satisfies firestore.rules
  signInAnonymously(auth).catch((err) => {
    console.warn('[Firebase Auth] Anonymous sign-in notice:', err.message);
  });
} catch (error) {
  console.warn('[Firebase] Initialization notice:', error.message);
}

export { 
  app, 
  db, 
  auth, 
  collection, 
  doc, 
  getDoc,
  getDocs, 
  setDoc, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  orderBy,
  startAfter,
  limit, 
  onSnapshot, 
  serverTimestamp,
  Timestamp,
  runTransaction,
  writeBatch,
  increment,
  collectionGroup
};

/**
 * Currency formatter for Ethiopian Birr (ETB)
 */
export function formatETB(amount, decimals = 2) {
  const num = Number(amount) || 0;
  return `ETB ${num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;
}

/**
 * Normalizes bank name matching Flutter app logic
 */
export function normalizeBankName(name) {
  if (!name) return 'Unknown';
  const n = name.toString().trim().toUpperCase();
  if (n === 'CASH') return 'Cash';
  if (n === '127' || n === 'TELEBIRR') return 'Telebirr';
  if (n === 'CBE' || n.includes('COMMERCIAL BANK')) return 'CBE';
  if (n.includes('CBEBIRR') || n.includes('CBE BIRR')) return 'CBE Birr';
  if (n.includes('AWASH')) return 'Awash Bank';
  if (n.includes('ABYSSINIA') || n === 'BOA') return 'Bank of Abyssinia';
  return name.toString().trim();
}

/**
 * Extracts numeric balance from raw bank SMS text as fallback
 */
export function extractBalanceFromRawText(text) {
  if (!text || typeof text !== 'string') return 0;
  const m = text.match(/(?:current(?:\s+E-Money\s+Account)?\s+balance|balance\s+now|available\s+balance\s+is\s+now|account\s+balance)\s*(?:is|:)?\s*(?:ETB|Br\.?)?\s*([\d,]+\.?\d*)/i);
  if (m && m[1]) {
    const clean = m[1].replace(/,/g, '');
    const num = parseFloat(clean);
    if (!isNaN(num)) return num;
  }
  return 0;
}

/**
 * Normalizes raw Firestore transaction documents to match the Flutter app's schema
 */
export function normalizeTransaction(d, fallbackId) {
  const data = typeof d.data === 'function' ? d.data() : d;
  const docId = fallbackId || d.id || data.id || '';
  const rawMessage = data.rawText || data.rawBody || data.rawMessage || '';

  // 1. Amount in ETB: Flutter app stores totalAmountCents (integer)
  let amount = 0;
  if (data.totalAmountCents != null && Number(data.totalAmountCents) > 0) {
    amount = Number(data.totalAmountCents) / 100.0;
  } else if (data.totalAmount != null && Number(data.totalAmount) > 0) {
    amount = Number(data.totalAmount);
  } else if (data.amount != null && Number(data.amount) > 0) {
    amount = Number(data.amount);
  } else if (rawMessage) {
    const m = rawMessage.match(/(?:transferred|credited|debited|deposited|received|with)\s*(?:for\s+[^]+?\s+with)?\s*(?:ETB|Br\.?)?\s*([\d,]+\.?\d*)/i);
    if (m && m[1]) {
      const num = parseFloat(m[1].replace(/,/g, ''));
      if (!isNaN(num)) amount = num;
    }
  }

  // 2. Current Balance
  let currentBalance = 0;
  if (data.currentBalanceCents != null && Number(data.currentBalanceCents) > 0) {
    currentBalance = Number(data.currentBalanceCents) / 100.0;
  } else if (data.currentBalance != null && Number(data.currentBalance) > 0) {
    currentBalance = Number(data.currentBalance);
  } else {
    currentBalance = extractBalanceFromRawText(rawMessage);
  }

  // 3. Date & Time parsing
  let dateObj = null;
  if (data.transactionDateTime?.toDate) {
    dateObj = data.transactionDateTime.toDate();
  } else if (data.transactionDateTime?.seconds) {
    dateObj = new Date(data.transactionDateTime.seconds * 1000);
  } else if (data.timestamp?.toDate) {
    dateObj = data.timestamp.toDate();
  } else if (data.timestamp) {
    dateObj = new Date(data.timestamp);
  } else if (data.createdAt?.toDate) {
    dateObj = data.createdAt.toDate();
  } else if (data.createdAt?.seconds) {
    dateObj = new Date(data.createdAt.seconds * 1000);
  } else {
    dateObj = new Date();
  }

  // Validate date
  if (!dateObj || isNaN(dateObj.getTime())) {
    dateObj = new Date();
  }

  // 4. Direction & Type: CREDITED/DEPOSITED are income (+), DEBITED/WITHDRAWN/TRANSFER are expense (-)
  const txType = (data.transactionType || '').toUpperCase();
  const isDebit = txType === 'DEBITED' || txType === 'WITHDRAWN' || txType === 'TRANSFER' || txType === 'FEE';
  const isCredit = txType === 'CREDITED' || txType === 'DEPOSITED';
  const isIncome = data.isIncome != null ? data.isIncome : (isCredit || !isDebit);

  // 5. Bank name normalization
  const bankName = normalizeBankName(data.bankName || data.senderNumber || 'Bank Transfer');

  const sender = data.sender || 'Unknown';
  const forwardedBy = data.forwardedBy || data.forwardedName || data.forwarderUsername || 'system';
  
  let referenceCode = data.referenceCode || '';
  if (!referenceCode || referenceCode === 'N/A') {
    if (rawMessage) {
      const m = rawMessage.match(/(?:transaction\s+number\s+is|Txn\s+ID:?|Ref:?|BranchReceipt\/)\s*([A-Z0-9]+)/i);
      if (m && m[1]) referenceCode = m[1];
      else referenceCode = 'N/A';
    } else {
      referenceCode = 'N/A';
    }
  }

  const isReconciled = !!data.isReconciled;
  const status = data.status || 'VERIFIED';

  return {
    id: docId,
    bankName,
    sender,
    forwardedBy,
    referenceCode,
    amount,
    currentBalance,
    isIncome,
    transactionType: txType || (isIncome ? 'CREDITED' : 'DEBITED'),
    dateObj,
    timestamp: dateObj.toISOString(),
    rawMessage,
    isReconciled,
    status,
    _rawDoc: typeof d.data === 'function' ? d : null
  };
}

/**
 * Fetch Initial Transactions (Today's Transactions, or latest 20 if today has none)
 */
export async function fetchInitialTransactions() {
  if (!db) return { transactions: [], lastDoc: null, hasMore: false, isTodayOnly: false };
  try {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

    // 1. Try to fetch transactions starting from the beginning of today
    const todayQ = query(
      collection(db, 'transactions'),
      where('transactionDateTime', '>=', Timestamp.fromDate(startOfToday)),
      orderBy('transactionDateTime', 'desc')
    );
    const todaySnap = await getDocs(todayQ);

    if (todaySnap.docs.length > 0) {
      const transactions = todaySnap.docs.map(d => normalizeTransaction(d));
      const lastDoc = todaySnap.docs[todaySnap.docs.length - 1];
      return { 
        transactions, 
        lastDoc, 
        hasMore: true, 
        isTodayOnly: true 
      };
    }

    // 2. Fallback: If today has 0 records yet, load the latest 20 transactions
    const fallbackQ = query(
      collection(db, 'transactions'),
      orderBy('transactionDateTime', 'desc'),
      limit(20)
    );
    const fallbackSnap = await getDocs(fallbackQ);
    const transactions = fallbackSnap.docs.map(d => normalizeTransaction(d));
    const lastDoc = fallbackSnap.docs.length > 0 ? fallbackSnap.docs[fallbackSnap.docs.length - 1] : null;

    return { 
      transactions, 
      lastDoc, 
      hasMore: fallbackSnap.docs.length === 20, 
      isTodayOnly: false 
    };
  } catch (err) {
    console.warn('[Fetch Initial Transactions Error]:', err.message);
    return { transactions: [], lastDoc: null, hasMore: false, isTodayOnly: false };
  }
}

/**
 * Fetch Next Page of Transactions (Loads next 20 items using cursor pagination)
 */
export async function fetchMoreTransactions(lastDoc, pageSize = 20) {
  if (!db || !lastDoc) return { transactions: [], lastDoc: null, hasMore: false };
  try {
    const nextQ = query(
      collection(db, 'transactions'),
      orderBy('transactionDateTime', 'desc'),
      startAfter(lastDoc),
      limit(pageSize)
    );
    const snap = await getDocs(nextQ);
    const transactions = snap.docs.map(d => normalizeTransaction(d));
    const newLastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;

    return { 
      transactions, 
      lastDoc: newLastDoc, 
      hasMore: snap.docs.length === pageSize 
    };
  } catch (err) {
    console.warn('[Fetch More Transactions Error]:', err.message);
    return { transactions: [], lastDoc: null, hasMore: false };
  }
}

/**
 * Real-time listener for bank transactions (Limits to recent 100 to avoid loading all 3640 at once)
 */
export function subscribeToTransactions(callback) {
  if (!db) return () => {};
  try {
    const colRef = collection(db, 'transactions');
    const q = query(colRef, orderBy('transactionDateTime', 'desc'), limit(150));
    return onSnapshot(q, (snapshot) => {
      const list = snapshot.docs.map(d => normalizeTransaction(d));
      callback(list);
    }, (err) => {
      console.warn('[Transactions Subscription Error]:', err.message);
    });
  } catch (err) {
    console.warn('[Transactions Subscription Init Error]:', err.message);
    return () => {};
  }
}

/**
 * Real-time listener for sales entries
 */
export function subscribeToSalesEntries(systemType, callback) {
  if (!db) return () => {};
  try {
    const colRef = collection(db, 'sales_entries');
    return onSnapshot(colRef, (snapshot) => {
      let list = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      if (systemType && systemType !== 'ALL') {
        list = list.filter(item => item.systemType === systemType);
      }
      list.sort((a, b) => {
        const da = new Date(a.recordDate || a.date || a.createdAt || 0).getTime();
        const dbTime = new Date(b.recordDate || b.date || b.createdAt || 0).getTime();
        return dbTime - da;
      });
      callback(list);
    }, (err) => {
      console.warn('[Sales Subscription Error]:', err.message);
    });
  } catch (err) {
    console.warn('[Sales Subscription Init Error]:', err.message);
    return () => {};
  }
}

/**
 * Real-time listener for over & shortage resolutions
 */
export function subscribeToOverShortageResolutions(callback) {
  if (!db) return () => {};
  try {
    const colRef = collection(db, 'over_shortage_resolutions');
    return onSnapshot(colRef, (snapshot) => {
      const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      callback(list);
    }, (err) => {
      console.warn('[OverShortage Subscription Error]:', err.message);
    });
  } catch (err) {
    console.warn('[OverShortage Subscription Init Error]:', err.message);
    return () => {};
  }
}

/**
 * Real-time listener for cashier daily reports (reads subcollection `sales` matching phone app, with legacy array fallback)
 */
export function subscribeToCashierReports(callback, userIdFilter = null) {
  if (!db) return () => {};
  try {
    const colRef = collection(db, 'cashier_daily_reports');
    const q = userIdFilter ? query(colRef, where('cashierId', '==', userIdFilter)) : colRef;
    return onSnapshot(q, async (snapshot) => {
      const reports = await Promise.all(
        snapshot.docs.map(async (d) => {
          const data = d.data() || {};
          let sales = Array.isArray(data.sales) ? data.sales : [];
          try {
            const salesSnap = await getDocs(collection(db, 'cashier_daily_reports', d.id, 'sales'));
            if (!salesSnap.empty) {
              sales = salesSnap.docs.map(s => ({ id: s.id, ...s.data() }));
              sales.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            }
          } catch (_) {}
          return { id: d.id, ...data, sales };
        })
      );
      reports.sort((a, b) => {
        const da = new Date(a.reportDate || a.submittedAt || a.createdAt || 0).getTime();
        const dbT = new Date(b.reportDate || b.submittedAt || b.createdAt || 0).getTime();
        return dbT - da;
      });
      callback(reports);
    }, (err) => {
      console.warn('[Cashier Subscription Error]:', err.message);
    });
  } catch (err) {
    console.warn('[Cashier Subscription Init Error]:', err.message);
    return () => {};
  }
}

/**
 * Real-time listener for expenses (reads `daily_reports` + `expenses` subcollection matching phone app, plus legacy `expense_entries`)
 */
export function subscribeToExpenses(callback, userIdFilter = null) {
  if (!db) return () => {};
  try {
    const reportsRef = collection(db, 'daily_reports');
    const q = userIdFilter ? query(reportsRef, where('userId', '==', userIdFilter)) : reportsRef;
    return onSnapshot(q, async (snapshot) => {
      const flattened = [];
      await Promise.all(
        snapshot.docs.map(async (d) => {
          const repData = d.data() || {};
          try {
            const expSnap = await getDocs(collection(db, 'daily_reports', d.id, 'expenses'));
            expSnap.docs.forEach((ed) => {
              const e = ed.data() || {};
              flattened.push({
                id: ed.id,
                dailyReportId: d.id,
                userId: repData.userId,
                reportStatus: repData.status || 'DRAFT',
                description: e.purpose || e.description || 'Expense',
                purpose: e.purpose || e.description || 'Expense',
                quantity: Number(e.quantity || 1),
                amount: Number(e.amount || 0),
                hasReceipt: e.hasReceipt !== false,
                category: e.hasReceipt === false ? 'No Receipt' : 'Daily Report',
                date: repData.reportDate || e.createdAt,
                createdAt: e.createdAt,
              });
            });
          } catch (_) {}
        })
      );
      // Merge any legacy flat expense_entries so older web entries remain visible
      try {
        const legacySnap = await getDocs(collection(db, 'expense_entries'));
        legacySnap.docs.forEach((ld) => {
          const l = ld.data() || {};
          if (!userIdFilter || l.userId === userIdFilter) {
            flattened.push({ id: ld.id, ...l, isLegacy: true });
          }
        });
      } catch (_) {}
      flattened.sort((a, b) => new Date(b.createdAt || b.date || 0) - new Date(a.createdAt || a.date || 0));
      callback(flattened);
    }, (err) => {
      console.warn('[Expense Subscription Error]:', err.message);
    });
  } catch (err) {
    console.warn('[Expense Subscription Init Error]:', err.message);
    return () => {};
  }
}

/**
 * Real-time listener for purchases (reads `purchases/{id}/items` subcollection matching phone app, with legacy array fallback)
 */
export function subscribeToPurchases(callback, userIdFilter = null) {
  if (!db) return () => {};
  try {
    const colRef = collection(db, 'purchases');
    const q = userIdFilter ? query(colRef, where('purchaseUserId', '==', userIdFilter)) : colRef;
    return onSnapshot(q, async (snapshot) => {
      const list = await Promise.all(
        snapshot.docs.map(async (d) => {
          const data = d.data() || {};
          let items = Array.isArray(data.items) ? data.items : [];
          try {
            const itemsSnap = await getDocs(collection(db, 'purchases', d.id, 'items'));
            if (!itemsSnap.empty) {
              items = itemsSnap.docs.map(it => ({ id: it.id, purchaseId: d.id, ...it.data() }));
            }
          } catch (_) {}
          return { id: d.id, ...data, items };
        })
      );
      list.sort((a, b) => new Date(b.createdAt || b.purchaseDate || 0) - new Date(a.createdAt || a.purchaseDate || 0));
      callback(list);
    }, (err) => {
      console.warn('[Purchase Subscription Error]:', err.message);
    });
  } catch (err) {
    console.warn('[Purchase Subscription Init Error]:', err.message);
    return () => {};
  }
}

/**
 * Default POS devices (2 for CENET, 2 for LOOP) matching phone app
 */
export const DEFAULT_POS_DEVICES = [
  { id: 'CENET_device_1', name: 'Main Dining Counter', type: 'CENET', location: 'Hall A', status: 'ONLINE', isSyncing: true },
  { id: 'CENET_device_2', name: 'VIP Lounge Counter', type: 'CENET', location: 'Lounge Area', status: 'ONLINE', isSyncing: true },
  { id: 'LOOP_device_1', name: 'Butchery Counter', type: 'LOOP', location: 'Counter 1', status: 'ONLINE', isSyncing: true },
  { id: 'LOOP_device_2', name: 'Liquor Counter', type: 'LOOP', location: 'Counter 2', status: 'ONLINE', isSyncing: true },
];

/**
 * Real-time listener for POS hardware devices (stored in pos_devices)
 */
export function subscribeToPosDevices(callback) {
  if (!db) {
    callback(DEFAULT_POS_DEVICES);
    return () => {};
  }
  try {
    const colRef = collection(db, 'pos_devices');
    return onSnapshot(colRef, async (snapshot) => {
      if (snapshot.empty) {
        // Seed initial default devices so CENET and LOOP both have their 2 devices
        try {
          for (const dev of DEFAULT_POS_DEVICES) {
            await setDoc(doc(db, 'pos_devices', dev.id), dev);
          }
        } catch (e) {
          console.warn('[POS Device Seed Error]:', e.message);
        }
        callback(DEFAULT_POS_DEVICES);
        return;
      }
      const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      callback(list);
    }, (err) => {
      console.warn('[POS Device Subscription Error]:', err.message);
      callback(DEFAULT_POS_DEVICES);
    });
  } catch (err) {
    console.warn('[POS Device Subscription Init Error]:', err.message);
    callback(DEFAULT_POS_DEVICES);
    return () => {};
  }
}

/**
 * Save / Update a POS Device in Firestore
 */
export async function savePosDevice(device) {
  if (!db) return;
  const id = device.id || `${device.type}_${Date.now()}`;
  await setDoc(doc(db, 'pos_devices', id), {
    ...device,
    id,
    updatedAt: new Date().toISOString()
  }, { merge: true });
}

/**
 * Delete a POS Device from Firestore
 */
export async function deletePosDevice(deviceId) {
  if (!db) return;
  await deleteDoc(doc(db, 'pos_devices', deviceId));
}

/**
 * Fetch all transactions for a specific user and bank from Firestore
 */
export async function fetchTransactionsByUserAndBank(username, bankName) {
  if (!db || !username) return [];
  try {
    const q = query(
      collection(db, 'transactions'),
      where('forwardedBy', '==', username)
    );
    const snap = await getDocs(q);
    const all = snap.docs.map(d => normalizeTransaction(d));
    all.sort((a, b) => b.dateObj - a.dateObj);

    const normTarget = normalizeBankName(bankName).toUpperCase();

    const filtered = all.filter(tx => {
      const normTx = normalizeBankName(tx.bankName).toUpperCase();
      if (normTarget === 'TELEBIRR') {
        return normTx === 'TELEBIRR' || normTx === '127';
      }
      if (normTarget === 'CBE') {
        return (normTx === 'CBE' || normTx.includes('COMMERCIAL')) && !normTx.includes('BIRR');
      }
      if (normTarget === 'CBE BIRR' || normTarget === 'CBEBIRR') {
        return normTx.includes('BIRR');
      }
      if (normTarget === 'AWASH BANK') {
        return normTx.includes('AWASH');
      }
      if (normTarget === 'BANK OF ABYSSINIA') {
        return normTx.includes('ABYSSINIA') || normTx === 'BOA';
      }
      if (normTarget === 'CASH') {
        return normTx === 'CASH';
      }
      return normTx === normTarget;
    });

    return filtered;
  } catch (err) {
    console.warn('[Fetch Transactions by User and Bank Error]:', err.message);
    return [];
  }
}

/**
 * Calculates the opening/closing balance before a given date string (YYYY-MM-DD)
 * Returns the currentBalance of the most recent transaction prior to that date.
 */
export function getClosingBalanceBefore(transactions, targetDateStr) {
  if (!transactions || transactions.length === 0 || !targetDateStr) return 0;
  
  // Transactions are sorted descending by dateObj
  for (const tx of transactions) {
    if (!tx.dateObj) continue;
    const y = tx.dateObj.getFullYear();
    const m = String(tx.dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(tx.dateObj.getDate()).padStart(2, '0');
    const txDateStr = `${y}-${m}-${d}`;
    
    if (txDateStr < targetDateStr && tx.currentBalance > 0) {
      return tx.currentBalance;
    }
  }
  return 0;
}

/**
 * Parses Date inputs safely (treats YYYY-MM-DD strings as local calendar noon to avoid UTC day-shift)
 */
export function parseLocalDate(dateInput = new Date()) {
  if (dateInput instanceof Date && !isNaN(dateInput.getTime())) {
    return new Date(dateInput);
  }
  const s = String(dateInput || '').trim();
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    return new Date(parseInt(ymd[1], 10), parseInt(ymd[2], 10) - 1, parseInt(ymd[3], 10), 12, 0, 0);
  }
  const d = new Date(dateInput || Date.now());
  return isNaN(d.getTime()) ? new Date() : d;
}

/**
 * Helper: format Date object to YYYYMMDD
 */
function formatYyyyMmDd(dateInput) {
  const d = parseLocalDate(dateInput);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

/**
 * Record Cash Income matching Flutter TransactionService.recordCashIncome schema
 */
export async function recordCashIncome({ username, amount, dateTime, remark = '', receivedFrom = 'Customer' }) {
  if (!db) throw new Error('Firestore unavailable');
  const amt = Number(amount) || 0;
  if (amt <= 0) throw new Error('Amount must be greater than 0');
  const cents = Math.round(amt * 100);
  const uname = (username || 'dani').trim();
  const senderName = (receivedFrom || '').trim() || 'Customer';
  const txDate = dateTime instanceof Date ? dateTime : new Date(dateTime || Date.now());

  // Determine latest balance for Cash channel under this user
  let latestBalanceCents = 0;
  try {
    const q = query(collection(db, 'transactions'), where('forwardedBy', '==', uname));
    const snap = await getDocs(q);
    const cashTxs = snap.docs
      .map(d => normalizeTransaction(d))
      .filter(tx => (tx.bankName || '').toLowerCase() === 'cash');
    cashTxs.sort((a, b) => b.dateObj - a.dateObj);
    if (cashTxs.length > 0) {
      latestBalanceCents = Math.round((cashTxs[0].currentBalance || 0) * 100);
    }
  } catch (_) {}

  const newBalanceCents = latestBalanceCents + cents;
  const now = new Date();
  const payload = {
    bankName: 'Cash',
    sender: senderName,
    senderAccount: 'Cash Drawer',
    recipient: uname,
    recipientAccount: 'Cash Vault',
    forwardedBy: uname,
    totalAmountCents: cents,
    currentBalanceCents: newBalanceCents,
    expectedBalanceCents: newBalanceCents,
    differenceCents: 0,
    transactionType: 'DEPOSITED',
    status: 'VERIFIED',
    reason: remark ? remark : 'Daily cash income accepted',
    transactionDateTime: Timestamp.fromDate(txDate),
    platformSource: 'Manual Cash Input',
    rawText: `Daily Cash Income: ${amt.toFixed(2)} ETB from ${senderName}. Note: ${remark}`,
    createdAt: Timestamp.fromDate(now),
    referenceCode: `CASH-${Date.now()}`,
    reconciliationRemark: remark,
    isReconciled: true
  };

  await addDoc(collection(db, 'transactions'), payload);
  return payload;
}

/**
 * Transfer Banks Management (Firestore `transfer_banks` collection matching BankManagementService)
 */
export function subscribeToTransferBanks(callback) {
  if (!db) return () => {};
  try {
    return onSnapshot(collection(db, 'transfer_banks'), (snapshot) => {
      const list = snapshot.docs
        .map(d => ({ id: d.id, name: (d.data()?.name || '').toString().trim(), ...d.data() }))
        .filter(b => b.name.length > 0)
        .sort((a, b) => a.name.localeCompare(b.name));
      callback(list);
    }, (err) => console.warn('[Transfer Banks Subscription Error]:', err.message));
  } catch (err) {
    return () => {};
  }
}

export async function addTransferBank(name) {
  if (!db) return;
  const normalized = (name || '').trim();
  if (!normalized) return;
  const q = query(collection(db, 'transfer_banks'), where('name', '==', normalized));
  const snap = await getDocs(q);
  if (snap.empty) {
    await addDoc(collection(db, 'transfer_banks'), { name: normalized });
  }
}

export async function deleteTransferBank(nameOrId) {
  if (!db) return;
  const q = query(collection(db, 'transfer_banks'), where('name', '==', nameOrId));
  const snap = await getDocs(q);
  if (!snap.empty) {
    await Promise.all(snap.docs.map(d => deleteDoc(d.ref)));
  } else {
    await deleteDoc(doc(db, 'transfer_banks', nameOrId));
  }
}

/**
 * Reconciliation Settings (`settings/reconciliation` matching AnalyticsService)
 */
export function subscribeToReconciliationSettings(callback) {
  if (!db) return () => {};
  try {
    return onSnapshot(doc(db, 'settings', 'reconciliation'), (snap) => {
      if (!snap.exists()) {
        callback({ selectedUserBanks: [], raw: {} });
        return;
      }
      const data = snap.data() || {};
      let keys = [];
      if (Array.isArray(data.selectedUserBanks)) {
        keys = data.selectedUserBanks.map(k => String(k).trim().toUpperCase()).filter(Boolean);
      } else if (Array.isArray(data.selectedBanks)) {
        keys = data.selectedBanks.map(k => String(k).trim().toUpperCase()).filter(Boolean);
      } else {
        Object.entries(data).forEach(([k, v]) => {
          if (k !== 'selectedUserBanks' && k !== 'selectedBanks' && Array.isArray(v)) {
            v.forEach(b => keys.push(`${k.trim().toUpperCase()}::${normalizeBankName(b).toUpperCase()}`));
          }
        });
      }
      callback({ selectedUserBanks: [...new Set(keys)], raw: data });
    }, (err) => console.warn('[Reconciliation Settings Error]:', err.message));
  } catch (err) {
    return () => {};
  }
}

export async function updateSelectedUserBanks(keys) {
  if (!db) return;
  const clean = [...new Set((keys || []).map(k => String(k).trim().toUpperCase()).filter(Boolean))];
  await setDoc(doc(db, 'settings', 'reconciliation'), { selectedUserBanks: clean }, { merge: true });
}

/**
 * Raw Bank Messages Listener (`bank_messages` collection matching BankMessagesScreen)
 */
export function subscribeToBankMessages(callback) {
  if (!db) return () => {};
  try {
    const q = query(collection(db, 'bank_messages'), limit(200));
    return onSnapshot(q, (snapshot) => {
      const list = snapshot.docs.map(d => {
        const data = d.data() || {};
        let dateObj = new Date();
        if (data.timestamp?.toDate) dateObj = data.timestamp.toDate();
        else if (data.receivedAt?.toDate) dateObj = data.receivedAt.toDate();
        else if (data.createdAt?.toDate) dateObj = data.createdAt.toDate();
        else if (data.timestamp) dateObj = new Date(data.timestamp);
        return {
          id: d.id,
          sender: data.sender || data.senderNumber || 'Bank',
          bankName: normalizeBankName(data.bankName || data.sender || data.senderNumber || 'Bank'),
          rawBody: data.rawBody || data.rawText || data.message || '',
          forwardedBy: data.forwardedName || data.forwardedBy || 'device',
          dateObj,
          timestamp: dateObj.toISOString(),
          ...data
        };
      });
      list.sort((a, b) => b.dateObj - a.dateObj);
      callback(list);
    }, (err) => console.warn('[Bank Messages Subscription Error]:', err.message));
  } catch (err) {
    return () => {};
  }
}

/**
 * Fund Allocations & Daily Expense Reports (matching ExpenseService)
 */
export function subscribeToActiveFundAllocation(userId, callback) {
  if (!db || !userId) {
    callback(null);
    return () => {};
  }
  try {
    const q = query(
      collection(db, 'fund_allocations'),
      where('userId', '==', userId),
      where('status', '==', 'ACTIVE'),
      limit(1)
    );
    return onSnapshot(q, (snap) => {
      if (snap.empty) callback(null);
      else callback({ id: snap.docs[0].id, ...snap.docs[0].data() });
    }, () => callback(null));
  } catch (_) {
    return () => {};
  }
}

export async function updateFundAllocation({ userId, adminId, amount }) {
  if (!db || !userId) throw new Error('User required');
  const amt = Number(amount) || 0;
  const q = query(
    collection(db, 'fund_allocations'),
    where('userId', '==', userId),
    where('status', '==', 'ACTIVE'),
    limit(1)
  );
  const snap = await getDocs(q);
  const nowIso = new Date().toISOString();
  const existing = !snap.empty ? snap.docs[0] : null;
  const fundRef = existing ? existing.ref : doc(collection(db, 'fund_allocations'));
  await setDoc(fundRef, {
    id: fundRef.id,
    userId,
    adminId: adminId || 'admin',
    allocatedAmount: amt,
    remainingAmount: amt,
    status: 'ACTIVE',
    createdAt: existing?.data()?.createdAt || nowIso,
    updatedAt: nowIso
  }, { merge: true });
}

export function watchDailyExpenseReport(userId, date, callback) {
  if (!db || !userId) {
    callback(null);
    return () => {};
  }
  const reportId = `${userId}_${formatYyyyMmDd(date)}`;
  const reportRef = doc(db, 'daily_reports', reportId);
  return onSnapshot(reportRef, async (snap) => {
    if (!snap.exists()) {
      callback(null);
      return;
    }
    try {
      const expSnap = await getDocs(collection(db, 'daily_reports', reportId, 'expenses'));
      const expenses = expSnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      callback({ id: snap.id, ...snap.data(), expenses });
    } catch (_) {
      callback({ id: snap.id, ...snap.data(), expenses: [] });
    }
  });
}

export function subscribeToDailyReportLogs(userId, callback) {
  if (!db) return () => {};
  const colRef = collection(db, 'daily_reports');
  const q = userId ? query(colRef, where('userId', '==', userId)) : colRef;
  return onSnapshot(q, async (snap) => {
    const list = await Promise.all(
      snap.docs.map(async (d) => {
        let expenses = [];
        try {
          const expSnap = await getDocs(collection(db, 'daily_reports', d.id, 'expenses'));
          expenses = expSnap.docs
            .map(e => ({ id: e.id, ...e.data() }))
            .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        } catch (_) {}
        return { id: d.id, ...d.data(), expenses };
      })
    );
    list.sort((a, b) => new Date(b.reportDate || b.createdAt || 0) - new Date(a.reportDate || a.createdAt || 0));
    callback(list);
  });
}

export async function addExpenseToDailyReport({ userId, date, purpose, quantity, amount, hasReceipt = true }) {
  if (!db || !userId) throw new Error('User required');
  const q = query(
    collection(db, 'fund_allocations'),
    where('userId', '==', userId),
    where('status', '==', 'ACTIVE'),
    limit(1)
  );
  const fundSnap = await getDocs(q);
  if (fundSnap.empty) throw new Error('No active fund allocation found for this user. Allocate funds first.');
  const fundRef = fundSnap.docs[0].ref;
  const d = date instanceof Date ? date : new Date(date || Date.now());
  const reportId = `${userId}_${formatYyyyMmDd(d)}`;
  const reportRef = doc(db, 'daily_reports', reportId);
  const amt = Number(amount) || 0;
  const qty = parseInt(quantity, 10) || 1;
  const nowIso = new Date().toISOString();

  await runTransaction(db, async (tx) => {
    const repSnap = await tx.get(reportRef);
    const fSnap = await tx.get(fundRef);
    const allocatedAmount = Number(fSnap.data()?.allocatedAmount || 0);
    const globalRemaining = Number(fSnap.data()?.remainingAmount || 0);
    const newRemaining = globalRemaining - amt;

    tx.update(fundRef, { remainingAmount: newRemaining, updatedAt: nowIso });

    if (!repSnap.exists()) {
      const dayMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString();
      tx.set(reportRef, {
        id: reportId,
        userId,
        reportDate: dayMidnight,
        allocatedAmount,
        totalSpent: amt,
        remainingAmount: newRemaining,
        status: 'DRAFT',
        createdAt: nowIso,
        updatedAt: nowIso
      });
    } else {
      const prevTotal = Number(repSnap.data()?.totalSpent || 0);
      tx.update(reportRef, {
        totalSpent: prevTotal + amt,
        remainingAmount: newRemaining,
        updatedAt: nowIso
      });
    }

    const expRef = doc(collection(db, 'daily_reports', reportId, 'expenses'));
    tx.set(expRef, {
      id: expRef.id,
      dailyReportId: reportId,
      purpose: purpose.trim(),
      quantity: qty,
      amount: amt,
      hasReceipt: !!hasReceipt,
      createdAt: nowIso,
      updatedAt: nowIso
    });
  });
}

export async function deleteExpenseFromDailyReport({ userId, date, expenseId }) {
  if (!db || !userId || !expenseId) return;
  const q = query(
    collection(db, 'fund_allocations'),
    where('userId', '==', userId),
    where('status', '==', 'ACTIVE'),
    limit(1)
  );
  const fundSnap = await getDocs(q);
  if (fundSnap.empty) throw new Error('No active fund allocation found');
  const fundRef = fundSnap.docs[0].ref;
  const reportId = `${userId}_${formatYyyyMmDd(date)}`;
  const reportRef = doc(db, 'daily_reports', reportId);
  const expRef = doc(db, 'daily_reports', reportId, 'expenses', expenseId);
  const nowIso = new Date().toISOString();

  await runTransaction(db, async (tx) => {
    const repSnap = await tx.get(reportRef);
    const expSnap = await tx.get(expRef);
    const fSnap = await tx.get(fundRef);
    if (!repSnap.exists() || !expSnap.exists()) return;

    const expAmt = Number(expSnap.data()?.amount || 0);
    const newTotal = Number(repSnap.data()?.totalSpent || 0) - expAmt;
    const newRemaining = Number(fSnap.data()?.remainingAmount || 0) + expAmt;

    tx.update(fundRef, { remainingAmount: newRemaining, updatedAt: nowIso });
    tx.delete(expRef);

    if (newTotal <= 0) {
      tx.delete(reportRef);
    } else {
      tx.update(reportRef, { totalSpent: newTotal, remainingAmount: newRemaining, updatedAt: nowIso });
    }
  });
}

export async function submitDailyExpenseReport(userId, date) {
  if (!db || !userId) return;
  const reportId = `${userId}_${formatYyyyMmDd(date)}`;
  const reportRef = doc(db, 'daily_reports', reportId);
  const expSnap = await getDocs(collection(db, 'daily_reports', reportId, 'expenses'));
  if (expSnap.empty) throw new Error('Cannot submit an empty report');
  const nowIso = new Date().toISOString();
  await updateDoc(reportRef, {
    status: 'SUBMITTED',
    submittedAt: nowIso,
    updatedAt: nowIso
  });
}

/**
 * Cashier Daily Reports & Sales Subcollection (matching CashierService)
 */
export function watchCashierDailyReport(userId, date, callback) {
  if (!db || !userId) {
    callback(null);
    return () => {};
  }
  const reportId = `cashier_${userId}_${formatYyyyMmDd(date)}`;
  const reportRef = doc(db, 'cashier_daily_reports', reportId);
  const salesRef = collection(db, 'cashier_daily_reports', reportId, 'sales');

  let latestReport = null;
  let latestSales = [];

  const emit = () => {
    if (!latestReport && latestSales.length === 0) {
      callback(null);
      return;
    }
    const totalMoney = latestSales.reduce((s, item) => s + Number(item.moneyReceived || 0), 0);
    callback({
      id: reportId,
      cashierId: userId,
      totalItemsSold: latestSales.length,
      totalMoneyReceived: totalMoney,
      dailyShortage: 0,
      status: 'DRAFT',
      ...(latestReport || {}),
      sales: latestSales
    });
  };

  const unsubRep = onSnapshot(reportRef, (snap) => {
    latestReport = snap.exists() ? { id: snap.id, ...snap.data() } : null;
    emit();
  });

  const unsubSales = onSnapshot(salesRef, (snap) => {
    latestSales = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    emit();
  });

  return () => {
    unsubRep();
    unsubSales();
  };
}

export async function addCashierSale({ userId, userName, date, itemName, quantity = 1, moneyReceived }) {
  if (!db || !userId) throw new Error('User required');
  const d = date instanceof Date ? date : new Date(date || Date.now());
  const reportId = `cashier_${userId}_${formatYyyyMmDd(d)}`;
  const reportRef = doc(db, 'cashier_daily_reports', reportId);
  const saleRef = doc(collection(db, 'cashier_daily_reports', reportId, 'sales'));
  const nowIso = new Date().toISOString();
  const amt = Number(moneyReceived) || 0;
  const qty = parseInt(quantity, 10) || 1;

  const batch = writeBatch(db);
  batch.set(saleRef, {
    id: saleRef.id,
    dailyReportId: reportId,
    itemId: null,
    itemName: itemName.trim(),
    quantity: qty,
    moneyReceived: amt,
    isSubmitted: false,
    createdAt: nowIso,
    updatedAt: nowIso
  });
  batch.set(reportRef, {
    id: reportId,
    cashierId: userId,
    cashierName: userName || 'Staff',
    reportDate: new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString(),
    totalItemsSold: increment(qty),
    totalMoneyReceived: increment(amt),
    status: 'DRAFT',
    updatedAt: nowIso
  }, { merge: true });
  await batch.commit();
}

export async function deleteCashierSale({ userId, date, saleId }) {
  if (!db || !userId || !saleId) return;
  const reportId = `cashier_${userId}_${formatYyyyMmDd(date)}`;
  const reportRef = doc(db, 'cashier_daily_reports', reportId);
  const saleRef = doc(db, 'cashier_daily_reports', reportId, 'sales', saleId);
  const saleSnap = await getDoc(saleRef);
  if (!saleSnap.exists()) return;
  const sData = saleSnap.data() || {};
  const batch = writeBatch(db);
  batch.delete(saleRef);
  batch.set(reportRef, {
    totalItemsSold: increment(-(Number(sData.quantity) || 1)),
    totalMoneyReceived: increment(-(Number(sData.moneyReceived) || 0)),
    updatedAt: new Date().toISOString()
  }, { merge: true });
  await batch.commit();
}

export async function updateCashierReportMetadata({
  userId,
  date,
  shortage,
  bankName,
  discrepancyType,
  discrepancyAmount,
  xzReportTotal,
  loopReportTotal,
  remark
}) {
  if (!db || !userId) return;
  const reportId = `cashier_${userId}_${formatYyyyMmDd(date)}`;
  const reportRef = doc(db, 'cashier_daily_reports', reportId);
  const updates = { updatedAt: new Date().toISOString() };
  if (shortage !== undefined) updates.dailyShortage = Number(shortage) || 0;
  if (bankName !== undefined) updates.transferBank = bankName;
  if (discrepancyType !== undefined) updates.discrepancyType = discrepancyType;
  if (discrepancyAmount !== undefined) updates.discrepancyAmount = Number(discrepancyAmount) || 0;
  if (xzReportTotal !== undefined && xzReportTotal !== '') updates.xzReportTotal = Number(xzReportTotal) || 0;
  if (loopReportTotal !== undefined && loopReportTotal !== '') updates.loopReportTotal = Number(loopReportTotal) || 0;
  if (remark !== undefined) updates.remark = remark;
  await setDoc(reportRef, updates, { merge: true });
}

export async function submitCashierReport(userId, date) {
  if (!db || !userId) return;
  const reportId = `cashier_${userId}_${formatYyyyMmDd(date)}`;
  const reportRef = doc(db, 'cashier_daily_reports', reportId);
  const salesSnap = await getDocs(collection(db, 'cashier_daily_reports', reportId, 'sales'));
  if (salesSnap.empty) throw new Error('Cannot submit an empty cashier report');

  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);
  salesSnap.docs.forEach(d => {
    batch.update(d.ref, { isSubmitted: true, updatedAt: nowIso });
  });
  batch.update(reportRef, {
    status: 'SUBMITTED',
    submittedAt: nowIso,
    updatedAt: nowIso
  });
  await batch.commit();
}

export async function confirmCashierReport(reportId, username, isFinanceApproval = false) {
  if (!db || !reportId) return;
  const nowIso = new Date().toISOString();
  const updates = {
    isConfirmed: true,
    confirmedBy: username,
    confirmedAt: nowIso,
    updatedAt: nowIso
  };
  if (isFinanceApproval) {
    updates.isFinanceApproved = true;
    updates.financeApprovedBy = username;
    updates.financeApprovedAt = nowIso;
  }
  await setDoc(doc(db, 'cashier_daily_reports', reportId), updates, { merge: true });
}

export async function unlockCashierReport(reportId) {
  if (!db || !reportId) return;
  await updateDoc(doc(db, 'cashier_daily_reports', reportId), {
    isConfirmed: false,
    confirmedBy: null,
    confirmedAt: null,
    isFinanceApproved: false,
    financeApprovedBy: null,
    financeApprovedAt: null,
    updatedAt: new Date().toISOString()
  });
}

/**
 * Purchase & Goods Receiving Subcollection Helpers (matching PurchaseReceivingService)
 */
export async function submitPurchaseOrder({ userId, userName, date, items }) {
  if (!db) throw new Error('Firestore unavailable');
  const d = date instanceof Date ? date : new Date(date || Date.now());
  const reportId = `daily_purchase_${formatYyyyMmDd(d)}`;
  const purchaseRef = doc(db, 'purchases', reportId);
  const nowIso = new Date().toISOString();

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(purchaseRef);
    if (snap.exists() && snap.data()?.status === 'LOGGED') {
      throw new Error('Cannot add items to a LOGGED purchase report. It is immutable.');
    }

    let addedCost = 0;
    let addedCount = 0;

    items.forEach((item) => {
      const itemRef = doc(collection(db, 'purchases', reportId, 'items'));
      const qty = parseInt(item.quantity, 10) || 1;
      const cost = Number(item.costPerItem) || 0;
      const total = qty * cost;
      addedCost += total;
      addedCount += qty;

      tx.set(itemRef, {
        id: itemRef.id,
        purchaseId: reportId,
        productId: item.productId || `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        productName: (item.productName || '').trim(),
        quantity: qty,
        costPerItem: cost,
        totalCost: total,
        receivingStatus: 'PENDING',
        hasReceipt: item.hasReceipt !== false,
        createdAt: nowIso,
        updatedAt: nowIso
      });
    });

    if (!snap.exists()) {
      tx.set(purchaseRef, {
        id: reportId,
        purchaseUserId: userId || 'admin',
        purchaseUserName: userName || 'Staff',
        purchaseDate: d.toISOString(),
        totalItems: addedCount,
        totalCost: addedCost,
        status: 'PENDING',
        createdAt: nowIso,
        updatedAt: nowIso
      });
    } else {
      const prevItems = Number(snap.data()?.totalItems || 0);
      const prevCost = Number(snap.data()?.totalCost || 0);
      tx.update(purchaseRef, {
        totalItems: prevItems + addedCount,
        totalCost: prevCost + addedCost,
        updatedAt: nowIso
      });
    }
  });
}

async function recalculatePurchaseStatus(purchaseRef) {
  const itemsSnap = await getDocs(collection(db, 'purchases', purchaseRef.id, 'items'));
  if (itemsSnap.empty) return;
  const items = itemsSnap.docs.map(d => d.data());
  const hasPending = items.some(i => i.receivingStatus === 'PENDING');
  const hasDenied = items.some(i => i.receivingStatus === 'DENIED');
  const allConfirmed = items.every(i => i.receivingStatus === 'CONFIRMED');
  const someConfirmed = items.some(i => i.receivingStatus === 'CONFIRMED');

  let newStatus = 'PENDING';
  if (hasDenied) newStatus = 'HAS_DENIED_ITEMS';
  else if (allConfirmed) newStatus = 'RECEIVED';
  else if (hasPending && someConfirmed) newStatus = 'PARTIALLY_RECEIVED';

  await updateDoc(purchaseRef, {
    status: newStatus,
    updatedAt: new Date().toISOString()
  });
}

export async function confirmPurchaseItem({ purchaseId, itemId, userName, isLegacyArray = false }) {
  if (!db || !purchaseId || !itemId) return;
  const purchaseRef = doc(db, 'purchases', purchaseId);
  const nowIso = new Date().toISOString();

  if (isLegacyArray) {
    const snap = await getDoc(purchaseRef);
    if (!snap.exists()) return;
    const p = snap.data();
    const updatedItems = (p.items || []).map(it =>
      it.id === itemId ? { ...it, receivingStatus: 'CONFIRMED', receivedBy: userName, receivedAt: nowIso } : it
    );
    await updateDoc(purchaseRef, { items: updatedItems, updatedAt: nowIso });
    return;
  }

  const itemRef = doc(db, 'purchases', purchaseId, 'items', itemId);
  await runTransaction(db, async (tx) => {
    const itemSnap = await tx.get(itemRef);
    if (!itemSnap.exists()) return;
    const item = itemSnap.data();

    tx.update(itemRef, {
      receivingStatus: 'CONFIRMED',
      receivedBy: userName,
      receivedAt: nowIso,
      updatedAt: nowIso
    });

    if (item.productId) {
      const prodRef = doc(db, 'products', item.productId);
      const prodSnap = await tx.get(prodRef);
      if (prodSnap.exists()) {
        const currStock = Number(prodSnap.data()?.stock || 0);
        tx.update(prodRef, { stock: currStock + Number(item.quantity || 0) });
      } else {
        tx.set(prodRef, {
          name: item.productName,
          stock: Number(item.quantity || 0),
          price: Number(item.costPerItem || 0) * 1.2
        }, { merge: true });
      }
    }
  });
  await recalculatePurchaseStatus(purchaseRef);
}

export async function denyPurchaseItem({ purchaseId, itemId, userName, reason, isLegacyArray = false }) {
  if (!db || !purchaseId || !itemId) return;
  const purchaseRef = doc(db, 'purchases', purchaseId);
  const nowIso = new Date().toISOString();

  if (isLegacyArray) {
    const snap = await getDoc(purchaseRef);
    if (!snap.exists()) return;
    const p = snap.data();
    const updatedItems = (p.items || []).map(it =>
      it.id === itemId ? { ...it, receivingStatus: 'DENIED', receivedBy: userName, receivedAt: nowIso, denialReason: reason } : it
    );
    await updateDoc(purchaseRef, { items: updatedItems, updatedAt: nowIso });
    return;
  }

  const itemRef = doc(db, 'purchases', purchaseId, 'items', itemId);
  await updateDoc(itemRef, {
    receivingStatus: 'DENIED',
    receivedBy: userName,
    receivedAt: nowIso,
    denialReason: reason,
    updatedAt: nowIso
  });
  await recalculatePurchaseStatus(purchaseRef);
}

export async function finalizePurchaseLog({ reportId, userId, userName }) {
  if (!db || !reportId) return;
  const nowIso = new Date().toISOString();
  await updateDoc(doc(db, 'purchases', reportId), {
    status: 'LOGGED',
    loggedById: userId,
    loggedByName: userName,
    loggedAt: nowIso,
    updatedAt: nowIso
  });
}

/**
 * Transaction Verification & Reprocessing Helpers
 */
export async function updateTransactionStatus(txId, status) {
  if (!db || !txId) return;
  await updateDoc(doc(db, 'transactions', txId), {
    status,
    isReconciled: status === 'VERIFIED'
  });
}

export async function reprocessTransactionsAudit(mode = 'ALL', isDryRun = true) {
  if (!db) return { scanned: 0, updated: 0, duplicatesMerged: 0, verified: 0, flagged: 0, needsRec: 0, logs: [] };
  const txSnap = await getDocs(collection(db, 'transactions'));
  const all = txSnap.docs.map(d => ({ ...normalizeTransaction(d), _raw: d.data(), _ref: d.ref }));

  let scanned = 0;
  let updated = 0;
  let duplicatesMerged = 0;
  let verified = 0;
  let flagged = 0;
  let needsRec = 0;
  const logs = [];
  const batch = writeBatch(db);

  // Deduplicate Telebirr/bank refs if mode includes TELEBIRR or ALL
  if (mode === 'TELEBIRR' || mode === 'ALL') {
    const byRef = {};
    all.forEach(tx => {
      const ref = (tx.referenceCode || '').trim();
      const isTarget = mode === 'ALL' || tx.bankName === 'Telebirr';
      if (isTarget && ref && ref !== 'N/A') {
        if (!byRef[ref]) byRef[ref] = [];
        byRef[ref].push(tx);
      }
    });

    Object.entries(byRef).forEach(([ref, group]) => {
      if (group.length > 1) {
        group.sort((a, b) => a.dateObj - b.dateObj);
        const primary = group[0];
        for (let i = 1; i < group.length; i++) {
          duplicatesMerged++;
          logs.push(`Duplicate Ref ${ref} (${primary.bankName}): merged & queued doc ${group[i].id} for removal.`);
          if (!isDryRun) {
            batch.delete(group[i]._ref);
          }
        }
      }
    });
  }

  // Re-normalize amounts, balances & reference codes from rawText
  all.forEach(tx => {
    if (mode === 'CBE' && tx.bankName !== 'CBE') return;
    if (mode === 'TELEBIRR' && tx.bankName !== 'Telebirr') return;
    scanned++;

    const rawAmt = Number(tx._raw.totalAmountCents || 0);
    const parsedAmtCents = Math.round((tx.amount || 0) * 100);
    const parsedBalCents = Math.round((tx.currentBalance || 0) * 100);
    const needsAmtFix = rawAmt === 0 && parsedAmtCents > 0;
    const needsRefFix = (!tx._raw.referenceCode || tx._raw.referenceCode === 'N/A') && tx.referenceCode !== 'N/A';
    const needsBalFix = Number(tx._raw.currentBalanceCents || 0) === 0 && parsedBalCents > 0;

    if (tx.status === 'VERIFIED') verified++;
    else if (tx.status === 'FLAGGED') flagged++;
    else needsRec++;

    if (needsAmtFix || needsRefFix || needsBalFix) {
      updated++;
      logs.push(`Reparsed ${tx.bankName} (${tx.id.slice(0, 8)}): Amt=${tx.amount}, Bal=${tx.currentBalance}, Ref=${tx.referenceCode}`);
      if (!isDryRun) {
        const patch = {};
        if (needsAmtFix) patch.totalAmountCents = parsedAmtCents;
        if (needsRefFix) patch.referenceCode = tx.referenceCode;
        if (needsBalFix) patch.currentBalanceCents = parsedBalCents;
        batch.update(tx._ref, patch);
      }
    }
  });

  if (!isDryRun && (updated > 0 || duplicatesMerged > 0)) {
    await batch.commit();
  }

  return { scanned, updated, duplicatesMerged, verified, flagged, needsRec, logs: logs.slice(0, 50) };
}

/**
 * Clear all sales_entries & daily_summary collections matching SalesService.clearAllData
 */
export async function clearAllSalesAndSummaryData() {
  if (!db) return;
  for (const colName of ['sales_entries', 'daily_summary']) {
    const snap = await getDocs(collection(db, colName));
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
  }
}

/**
 * Generate POS Sales document ID matching Flutter SalesService.generateSalesId
 */
export function generateSalesId(dateInput, systemType, deviceName) {
  const ymd = formatYyyyMmDd(dateInput);
  const cleanDevice = (deviceName || 'Device').replace(/[^a-zA-Z0-9]/g, '_');
  return `${systemType}_${ymd}_${cleanDevice}`;
}

/**
 * Check Firestore for existing POS sales entry matching Flutter SalesService.findExistingEntry
 */
export async function findExistingSalesEntry(dateInput, systemType, deviceName) {
  if (!db) return null;
  const docId = generateSalesId(dateInput, systemType, deviceName);
  try {
    const snap = await getDoc(doc(db, 'sales_entries', docId));
    if (snap.exists()) return { id: snap.id, ...snap.data() };
  } catch (err) {
    console.warn('[Find Existing Sales Error]:', err.message);
  }
  return null;
}

/**
 * Dart String.hashCode equivalent for deterministic daily_summary doc IDs
 */
function simpleHashCode(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

/**
 * Splits parsed item records into Main Dining/Restaurant (field1Amount) vs VIP Lounge/Beverage (field2Amount)
 */
export function splitFoodVsBeverageTotals(items = []) {
  let field1Total = 0;
  let field2Total = 0;

  for (const item of items) {
    const qty = Number(item.qty ?? item.quantity ?? 0);
    const price = Number(item.price ?? item.unitPrice ?? 0);
    const lineTotal = qty * price;
    const combined = `${item.category || ''}${item.subCategory || ''}${item.name || ''}`.toLowerCase();
    if (
      combined.includes('lounge') ||
      combined.includes('drink') ||
      combined.includes('wine') ||
      combined.includes('beer') ||
      combined.includes('spirit') ||
      combined.includes('beverage') ||
      combined.includes('liquor') ||
      combined.includes('bar')
    ) {
      field2Total += lineTotal;
    } else {
      field1Total += lineTotal;
    }
  }

  return {
    field1Amount: parseFloat(field1Total.toFixed(2)),
    field2Amount: parseFloat(field2Total.toFixed(2)),
    totalSales: parseFloat((field1Total + field2Total).toFixed(2))
  };
}

/**
 * Builds deterministic Firestore document ID for `daily_summary` items
 */
export function buildDailySummaryItemId(systemType, deviceName, fallbackDate, item) {
  const cleanDevice = (deviceName || 'Device').replace(/[^a-zA-Z0-9]/g, '_');
  const ymd = formatYyyyMmDd(item?.date || fallbackDate || new Date());
  const code = String(item?.code || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const name = String(item?.name || '').trim();
  return `${systemType}_${cleanDevice}_${ymd}_${code}_${simpleHashCode(name)}`;
}

async function writeDailySummaryItemsBatch(entry, items) {
  if (!db || !items || items.length === 0) return;
  for (let i = 0; i < items.length; i += 450) {
    const chunk = items.slice(i, i + 450);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const itemDate = parseLocalDate(item.date || entry.recordDate || new Date());
      const itemId = buildDailySummaryItemId(entry.systemType, entry.deviceName, entry.recordDate, item);
      batch.set(doc(db, 'daily_summary', itemId), {
        category: item.category || 'General',
        subCategory: item.subCategory || 'General',
        code: item.code || '',
        name: item.name || '',
        qty: Number(item.qty ?? item.quantity ?? 0),
        price: Number(item.price ?? item.unitPrice ?? 0),
        date: item.date || itemDate.toISOString(),
        systemType: entry.systemType,
        deviceName: entry.deviceName
      });
    }
    await batch.commit();
  }
}

/**
 * Save POS sales entry & batch-upload detailed items to `daily_summary` matching Flutter SalesService.saveEntry
 */
export async function saveSalesEntry(entry) {
  if (!db) throw new Error('Firestore unavailable');
  const docId = entry.id || generateSalesId(entry.recordDate, entry.systemType, entry.deviceName);
  const payload = {
    ...entry,
    id: docId
  };

  await setDoc(doc(db, 'sales_entries', docId), payload);
  await writeDailySummaryItemsBatch(payload, Array.isArray(entry.items) ? entry.items : []);
}

/**
 * Deduplicate items against Firestore (`sales_entries` + `daily_summary`) BEFORE recording.
 * Avoids inserting duplicate items on repeated 50-minute API sync polls.
 * Accepts an optional storage adapter for isolated testing.
 */
export async function saveSalesEntryWithDeduplication(entry, storage = null) {
  const store = storage || {
    findEntry: (date, sys, dev) => findExistingSalesEntry(date, sys, dev),
    getDailySummaryItem: async (itemId) => {
      const snap = await getDoc(doc(db, 'daily_summary', itemId)).catch(() => null);
      return snap && snap.exists() ? snap.data() : null;
    },
    saveSummaryOnly: async (payload) => saveSalesEntry(payload),
    writeReconciled: async (finalPayload, itemsToWriteSummary) => {
      await setDoc(doc(db, 'sales_entries', finalPayload.id), finalPayload);
      await writeDailySummaryItemsBatch(finalPayload, itemsToWriteSummary);
    }
  };

  if (!storage && !db) throw new Error('Firestore unavailable');
  const docId = entry.id || generateSalesId(entry.recordDate, entry.systemType, entry.deviceName);
  const existing = await store.findEntry(entry.recordDate, entry.systemType, entry.deviceName);
  const incomingItems = Array.isArray(entry.items) ? entry.items : [];

  // Summary-only API payload (no line-item breakdown)
  if (incomingItems.length === 0) {
    if (existing) {
      const sameTotal = Math.abs(Number(existing.totalSales || 0) - Number(entry.totalSales || 0)) < 0.01;
      const sameF1 = Math.abs(Number(existing.field1Amount || 0) - Number(entry.field1Amount || 0)) < 0.01;
      const sameF2 = Math.abs(Number(existing.field2Amount || 0) - Number(entry.field2Amount || 0)) < 0.01;
      const sameOrders = Number(existing.totalOrders || 0) === Number(entry.totalOrders || 0);
      if (sameTotal && sameF1 && sameF2 && sameOrders) {
        return {
          status: 'SKIPPED_DUPLICATE',
          addedCount: 0,
          updatedCount: 0,
          skippedCount: 1,
          entry: existing
        };
      }
    }
    await store.saveSummaryOnly({ ...entry, id: docId });
    return {
      status: existing ? 'UPDATED' : 'CREATED',
      addedCount: existing ? 0 : 1,
      updatedCount: existing ? 1 : 0,
      skippedCount: 0,
      entry: { ...entry, id: docId }
    };
  }

  // Collapse duplicate items within the incoming payload itself using deterministic itemId
  const incomingById = new Map();
  for (const rawItem of incomingItems) {
    const itemId = buildDailySummaryItemId(entry.systemType, entry.deviceName, entry.recordDate, rawItem);
    const normItem = {
      category: rawItem.category || 'General',
      subCategory: rawItem.subCategory || 'General',
      code: String(rawItem.code || '').trim(),
      name: String(rawItem.name || '').trim(),
      qty: Number(rawItem.qty ?? rawItem.quantity ?? 0),
      price: Number(rawItem.price ?? rawItem.unitPrice ?? 0),
      date: rawItem.date || entry.recordDate || new Date().toISOString()
    };
    const prev = incomingById.get(itemId);
    if (prev) {
      prev.qty = parseFloat((prev.qty + normItem.qty).toFixed(4));
      if (normItem.price > 0) prev.price = normItem.price;
    } else {
      incomingById.set(itemId, normItem);
    }
  }

  // Map existing items from `sales_entries/{docId}`
  const mergedById = new Map();
  const existingItems = Array.isArray(existing?.items) ? existing.items : [];
  for (const exItem of existingItems) {
    const itemId = buildDailySummaryItemId(entry.systemType, entry.deviceName, entry.recordDate, exItem);
    mergedById.set(itemId, { ...exItem });
  }

  // For incoming items not present in `existing.items`, also check `daily_summary/{itemId}` in Firestore directly
  const missingIds = [...incomingById.keys()].filter(id => !mergedById.has(id));
  const dailySummaryById = new Map();
  for (let i = 0; i < missingIds.length; i += 25) {
    const slice = missingIds.slice(i, i + 25);
    const docs = await Promise.all(slice.map(id => store.getDailySummaryItem(id).catch(() => null)));
    docs.forEach((docData, idx) => {
      if (docData) {
        dailySummaryById.set(slice[idx], docData);
      }
    });
  }

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const itemsToWriteSummary = [];

  for (const [itemId, incItem] of incomingById.entries()) {
    const existingItem = mergedById.get(itemId) || dailySummaryById.get(itemId);
    if (existingItem) {
      const exQty = Number(existingItem.qty ?? existingItem.quantity ?? 0);
      const exPrice = Number(existingItem.price ?? existingItem.unitPrice ?? 0);
      const sameQty = Math.abs(exQty - incItem.qty) < 0.001;
      const samePrice = Math.abs(exPrice - incItem.price) < 0.01;
      const sameName = String(existingItem.name || '').trim() === incItem.name;

      if (sameQty && samePrice && sameName) {
        skippedCount++;
        if (!mergedById.has(itemId)) {
          mergedById.set(itemId, existingItem);
        }
      } else {
        updatedCount++;
        mergedById.set(itemId, incItem);
        itemsToWriteSummary.push(incItem);
      }
    } else {
      addedCount++;
      mergedById.set(itemId, incItem);
      itemsToWriteSummary.push(incItem);
    }
  }

  if (addedCount === 0 && updatedCount === 0) {
    return {
      status: 'SKIPPED_DUPLICATE',
      addedCount: 0,
      updatedCount: 0,
      skippedCount,
      entry: existing
    };
  }

  const mergedItems = [...mergedById.values()];
  const totals = splitFoodVsBeverageTotals(mergedItems);
  const finalPayload = {
    ...existing,
    ...entry,
    id: docId,
    field1Amount: totals.field1Amount,
    field2Amount: totals.field2Amount,
    totalSales: totals.totalSales,
    totalOrders: mergedItems.length,
    items: mergedItems
  };

  await store.writeReconciled(finalPayload, itemsToWriteSummary);

  return {
    status: existing ? 'UPDATED' : 'CREATED',
    addedCount,
    updatedCount,
    skippedCount,
    entry: finalPayload
  };
}

/**
 * Subscribe to POS API endpoint configurations (`pos_api_configs` collection)
 */
export function subscribeToPosApiConfigs(callback) {
  if (!db) {
    callback([]);
    return () => {};
  }
  try {
    return onSnapshot(collection(db, 'pos_api_configs'), (snapshot) => {
      const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      callback(list);
    }, (err) => {
      console.warn('[POS API Config Subscription Error]:', err.message);
      callback([]);
    });
  } catch (err) {
    console.warn('[POS API Config Init Error]:', err.message);
    callback([]);
    return () => {};
  }
}

/**
 * Save or update a POS API endpoint configuration in `pos_api_configs`
 */
export async function savePosApiConfig(config) {
  if (!db) throw new Error('Firestore unavailable');
  const cleanDev = (config.deviceId || config.deviceName || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  const id = config.id || `${config.systemType || 'CENET'}_${cleanDev}`;
  const payload = {
    ...config,
    id,
    updatedAt: new Date().toISOString()
  };
  await setDoc(doc(db, 'pos_api_configs', id), payload, { merge: true });
  return payload;
}

/**
 * Delete a POS API endpoint configuration
 */
export async function deletePosApiConfig(configId) {
  if (!db || !configId) return;
  await deleteDoc(doc(db, 'pos_api_configs', configId));
}

/**
 * Matches AnalyticsService selectedUserBanks filter logic (`USER::BANK` or `BANK`)
 */
export function doesTxMatchSelectedUserBanks(tx, selectedKeys = []) {
  if (!selectedKeys || selectedKeys.length === 0) return true;
  const normBank = normalizeBankName(tx.bankName).toUpperCase();
  const txUser = (tx.forwardedBy || 'GENERAL').toString().trim().toUpperCase() || 'GENERAL';
  const userBankKey = `${txUser}::${normBank}`;

  const activeKeys = new Set(
    selectedKeys.map(k => {
      if (k.includes('::')) {
        const [u, b] = k.split('::');
        return `${u.trim().toUpperCase()}::${normalizeBankName(b).toUpperCase()}`;
      }
      return normalizeBankName(k).toUpperCase();
    })
  );

  if (activeKeys.has(userBankKey) || activeKeys.has(normBank)) return true;

  for (const key of activeKeys) {
    if (!key.includes('::')) continue;
    const [keyUser, keyBank] = key.split('::');
    if (keyBank !== normBank) continue;
    if (txUser === 'GENERAL' || keyUser === 'GENERAL') return true;
    if (txUser.includes(keyUser) || keyUser.includes(txUser)) return true;
  }
  return false;
}



