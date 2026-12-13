import {
  findExistingSalesEntry,
  generateSalesId,
  savePosApiConfig,
  saveSalesEntryWithDeduplication,
  splitFoodVsBeverageTotals
} from './firebaseClient.js';
import { checkIsLate, parseCsvText } from './fileParserClient.js';

export const POS_API_SYNC_INTERVAL_MS = 50 * 60 * 1000; // 50 minutes

let isScheduledSyncRunning = false;

/**
 * Parses YYYY-MM-DD strings at local noon to prevent UTC timezone day-shift bugs.
 */
export function parseLocalDate(dateInput = new Date()) {
  if (dateInput instanceof Date && !isNaN(dateInput.getTime())) {
    return new Date(dateInput);
  }
  const s = String(dateInput || '').trim();
  const ymdMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) {
    return new Date(
      parseInt(ymdMatch[1], 10),
      parseInt(ymdMatch[2], 10) - 1,
      parseInt(ymdMatch[3], 10),
      12,
      0,
      0
    );
  }
  const d = new Date(dateInput || Date.now());
  return isNaN(d.getTime()) ? new Date() : d;
}

export function getLocalDateKey(dateInput = new Date()) {
  const d = parseLocalDate(dateInput);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getYesterdayDate(now = new Date()) {
  const d = parseLocalDate(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12, 0, 0);
}

/**
 * Formats a date into the requested API query/path date format.
 */
export function formatApiDate(dateInput = new Date(), format = 'YYYY-MM-DD') {
  const d = parseLocalDate(dateInput);
  const y = String(d.getFullYear());
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');

  switch (format) {
    case 'YYYYMMDD':
      return `${y}${m}${day}`;
    case 'DD-MM-YYYY':
      return `${day}-${m}-${y}`;
    case 'DD/MM/YYYY':
      return `${day}/${m}/${y}`;
    case 'MM-DD-YYYY':
      return `${m}-${day}-${y}`;
    case 'YYYY-MM-DD':
    default:
      return `${y}-${m}-${day}`;
  }
}

/**
 * Builds the website API request URL dynamically substituting the daily date parameter.
 * Supports `{date}`/`{{date}}` placeholders, updating existing date params, or appending `dateParamName`.
 */
export function buildApiUrlForDate(
  rawUrl,
  targetDate = new Date(),
  dateParamName = 'date',
  dateFormat = 'YYYY-MM-DD'
) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('API endpoint URL is required');
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('API endpoint URL must start with http:// or https://');
  }

  const formattedDate = formatApiDate(targetDate, dateFormat);
  const placeholderRegex = /\{\{\s*date\s*\}\}|\{\s*date\s*\}|\{\s*yyyy-mm-dd\s*\}|\{\s*today\s*\}/gi;

  if (placeholderRegex.test(trimmed)) {
    const replaced = trimmed.replace(placeholderRegex, formattedDate);
    return new URL(replaced).toString();
  }

  const url = new URL(trimmed);
  const paramKey = String(dateParamName || 'date').trim() || 'date';
  const knownDateParams = ['date', 'reportDate', 'recordDate', 'from', 'to', 'start_date', 'end_date', 'day'];

  let replacedExisting = false;
  for (const existingKey of [...url.searchParams.keys()]) {
    if (
      existingKey.toLowerCase() === paramKey.toLowerCase() ||
      knownDateParams.some(k => k.toLowerCase() === existingKey.toLowerCase())
    ) {
      url.searchParams.set(existingKey, formattedDate);
      replacedExisting = true;
    }
  }

  if (!replacedExisting) {
    url.searchParams.set(paramKey, formattedDate);
  }

  return url.toString();
}

function toNumber(val, fallback = 0) {
  if (typeof val === 'number' && !isNaN(val)) return val;
  if (val == null) return fallback;
  const cleaned = String(val).replace(/,/g, '').replace(/[^0-9.-]/g, '');
  const n = parseFloat(cleaned);
  return isNaN(n) ? fallback : n;
}

function extractRawItems(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (typeof payload !== 'object') return [];

  const candidateKeys = ['items', 'sales', 'orders', 'records', 'transactions', 'results', 'rows', 'data'];
  for (const key of candidateKeys) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  if (payload.data && typeof payload.data === 'object') {
    for (const key of candidateKeys) {
      if (Array.isArray(payload.data[key])) return payload.data[key];
    }
  }
  return [];
}

/**
 * Normalizes website POS JSON or CSV payload into the shared sales_entries + ItemRecord schema.
 */
export function normalizeApiResponse(payload, rawText, { systemType = 'CENET', targetDate = new Date() } = {}) {
  const dateObj = parseLocalDate(targetDate);

  if (payload == null && rawText && rawText.trim().length > 0) {
    const csvParsed = parseCsvText(rawText, dateObj, 'API');
    if (csvParsed.items.length > 0) {
      return {
        ...csvParsed,
        formatType: 'API',
        shiftName: 'API Automated Sync',
        statusNote: `Synced ${csvParsed.items.length} CSV items via REST API`
      };
    }
    throw new Error('API returned text/empty response with no recognizable CSV or JSON sales rows');
  }

  const root = payload && typeof payload === 'object' && !Array.isArray(payload) && payload.data && !Array.isArray(payload.data)
    ? { ...payload, ...payload.data }
    : payload;

  const rawItems = extractRawItems(payload);
  const recordDateRaw = root?.recordDate || root?.date || root?.reportDate || root?.businessDate;
  const parsedRecordDate = recordDateRaw ? parseLocalDate(recordDateRaw) : dateObj;

  const normalizedItems = rawItems
    .filter(it => it && typeof it === 'object')
    .map((it) => {
      const name = String(
        it.name || it.itemName || it.item_name || it.productName || it.product_name || it.title || it.description || it.item || ''
      ).trim();
      const code = String(
        it.code ?? it.itemCode ?? it.item_code ?? it.sku ?? it.productCode ?? it.product_id ?? it.orderId ?? it.order_id ?? it.ticketId ?? it.receiptNo ?? it.id ?? ''
      ).trim();
      const category = String(
        it.category || it.cat || it.department || it.group || it.section || 'General'
      ).trim() || 'General';
      const subCategory = String(
        it.subCategory || it.sub_category || it.subcategory || it.type || 'General'
      ).trim() || 'General';

      const qty = toNumber(it.qty ?? it.quantity ?? it.count ?? it.units ?? it.soldQty ?? it.sold_qty, 1);
      let price = toNumber(it.price ?? it.unitPrice ?? it.unit_price ?? it.rate ?? it.sellingPrice ?? it.selling_price, 0);
      const lineTotal = toNumber(it.totalAmount ?? it.total_amount ?? it.total ?? it.amount ?? it.lineTotal ?? it.revenue, 0);
      if (price === 0 && lineTotal !== 0 && qty !== 0) {
        price = parseFloat((lineTotal / qty).toFixed(4));
      }

      const itemDate = it.date || it.recordDate || it.createdAt || parsedRecordDate.toISOString();
      return {
        category,
        subCategory,
        code,
        name: name || code || 'POS Item',
        qty,
        price,
        date: parseLocalDate(itemDate).toISOString()
      };
    })
    .filter(it => it.qty !== 0 || it.price !== 0);

  if (normalizedItems.length > 0) {
    const totals = splitFoodVsBeverageTotals(normalizedItems);
    return {
      recordDate: parsedRecordDate.toISOString(),
      field1Amount: totals.field1Amount,
      field2Amount: totals.field2Amount,
      totalSales: totals.totalSales,
      totalOrders: Number(root?.totalOrders || root?.ordersCount || normalizedItems.length),
      formatType: 'API',
      shiftName: root?.shiftName || `${systemType} API Auto Sync`,
      statusNote: root?.statusNote || `Synced ${normalizedItems.length} items via API`,
      items: normalizedItems
    };
  }

  // Fallback for summary-only API payloads without item array
  if (root && typeof root === 'object' && !Array.isArray(root)) {
    const f1 = toNumber(root.field1Amount ?? root.restaurantSales ?? root.diningSales ?? root.foodSales ?? root.butcherySales, 0);
    const f2 = toNumber(root.field2Amount ?? root.loungeSales ?? root.barSales ?? root.beverageSales ?? root.liquorSales, 0);
    const total = toNumber(root.totalSales ?? root.total ?? root.total_sales ?? root.amount, f1 + f2);

    if (total > 0 || f1 > 0 || f2 > 0 || root.totalOrders > 0) {
      return {
        recordDate: parsedRecordDate.toISOString(),
        field1Amount: f1 > 0 || f2 > 0 ? f1 : total,
        field2Amount: f2,
        totalSales: total > 0 ? total : parseFloat((f1 + f2).toFixed(2)),
        totalOrders: Number(root.totalOrders ?? root.count ?? root.ordersCount ?? 0),
        formatType: 'API',
        shiftName: root.shiftName || `${systemType} API Auto Sync`,
        statusNote: root.statusNote || 'Summary synced via API',
        items: []
      };
    }
  }

  return {
    recordDate: parsedRecordDate.toISOString(),
    field1Amount: 0,
    field2Amount: 0,
    totalSales: 0,
    totalOrders: 0,
    formatType: 'API',
    shiftName: `${systemType} API Auto Sync`,
    statusNote: 'API returned 0 sales items for date',
    items: []
  };
}

/**
 * Fetches sales from an external POS website endpoint for `targetDate` and persists with DB deduplication.
 */
export async function fetchAndSyncPosApi(
  config,
  { targetDate = new Date(), cashierOverride = null } = {}
) {
  const systemType = config.systemType || 'CENET';
  const deviceName = config.deviceName || 'POS Channel';
  const dateObj = parseLocalDate(targetDate);
  const dateKey = getLocalDateKey(dateObj);
  const requestUrl = buildApiUrlForDate(
    config.endpointUrl,
    dateObj,
    config.dateParamName || 'date',
    config.dateFormat || 'YYYY-MM-DD'
  );

  const nowIso = new Date().toISOString();
  const headers = {
    Accept: 'application/json, text/csv, text/plain, */*'
  };

  if (config.authHeader && config.authHeader.trim()) {
    const authVal = config.authHeader.trim();
    if (/^(bearer|basic|apikey)\s+/i.test(authVal)) {
      headers.Authorization = authVal;
    } else {
      headers.Authorization = `Bearer ${authVal}`;
      headers['X-API-Key'] = authVal;
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25000);

  try {
    const response = await fetch(requestUrl, {
      method: 'GET',
      headers,
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText || ''}`.trim());
    }

    const contentType = response.headers.get('content-type') || '';
    const rawText = await response.text();
    let payload = null;
    if (contentType.includes('json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
      try {
        payload = JSON.parse(rawText);
      } catch (parseErr) {
        throw new Error(`Invalid JSON from API: ${parseErr.message}`);
      }
    }

    const parsed = normalizeApiResponse(payload, rawText, { systemType, targetDate: dateObj });

    if (parsed.items.length === 0 && parsed.totalSales === 0) {
      await savePosApiConfig({
        ...config,
        lastAttemptAt: nowIso,
        lastSuccessAt: nowIso,
        lastStatus: 'OK',
        lastError: '',
        lastMessage: `Checked ${dateKey}: API returned 0 items`,
        lastRequestUrl: requestUrl,
        lastSyncedDate: dateKey,
        lastAddedCount: 0,
        lastUpdatedCount: 0,
        lastSkippedCount: 0
      });
      return {
        status: 'EMPTY',
        addedCount: 0,
        updatedCount: 0,
        skippedCount: 0,
        requestUrl,
        dateKey,
        parsed
      };
    }

    const docId = generateSalesId(parsed.recordDate, systemType, deviceName);
    const isLate = checkIsLate(new Date(parsed.recordDate), new Date());
    const entry = {
      id: docId,
      systemType,
      deviceName,
      cashierName: cashierOverride || config.cashierName || 'API Auto Sync',
      shiftName: parsed.shiftName || 'API Auto Sync',
      recordDate: parsed.recordDate,
      submissionDate: nowIso,
      field1Amount: parsed.field1Amount,
      field2Amount: parsed.field2Amount,
      totalSales: parsed.totalSales,
      totalOrders: parsed.totalOrders || parsed.items.length,
      importSource: 'API',
      apiEndpoint: requestUrl,
      isLate,
      delayReason: isLate ? 'Automated API backfill for prior day' : '',
      statusNote: parsed.statusNote || '',
      items: parsed.items
    };

    const dedupResult = await saveSalesEntryWithDeduplication(entry);

    const statusMsg =
      dedupResult.status === 'SKIPPED_DUPLICATE'
        ? `Checked ${dateKey}: All ${dedupResult.skippedCount} item(s) already in database (0 duplicates added)`
        : `Synced ${dateKey}: +${dedupResult.addedCount} new, ${dedupResult.updatedCount} updated, ${dedupResult.skippedCount} duplicate(s) skipped`;

    await savePosApiConfig({
      ...config,
      lastAttemptAt: nowIso,
      lastSuccessAt: nowIso,
      lastStatus: 'OK',
      lastError: '',
      lastMessage: statusMsg,
      lastRequestUrl: requestUrl,
      lastSyncedDate: dateKey,
      lastAddedCount: dedupResult.addedCount,
      lastUpdatedCount: dedupResult.updatedCount,
      lastSkippedCount: dedupResult.skippedCount
    });

    return {
      ...dedupResult,
      requestUrl,
      dateKey,
      parsed,
      message: statusMsg
    };
  } catch (err) {
    clearTimeout(timeoutId);
    const friendlyError =
      err.name === 'AbortError'
        ? 'Request timed out after 25s'
        : err.message === 'Failed to fetch'
        ? 'Network / CORS error reaching endpoint from browser'
        : err.message;

    try {
      await savePosApiConfig({
        ...config,
        lastAttemptAt: nowIso,
        lastStatus: 'ERROR',
        lastError: friendlyError,
        lastMessage: `Sync failed for ${dateKey}: ${friendlyError}`,
        lastRequestUrl: requestUrl
      });
    } catch (_) {}

    throw new Error(friendlyError);
  }
}

/**
 * Runs 50-minute scheduled API sync across all enabled POS API configurations.
 * Automatically updates the date parameter to today's date (and backfills yesterday if missing).
 */
export async function runScheduledPosApiSyncAll(configs = [], { force = false } = {}) {
  if (isScheduledSyncRunning || !Array.isArray(configs) || configs.length === 0) {
    return [];
  }

  isScheduledSyncRunning = true;
  const results = [];

  try {
    const now = new Date();
    const todayKey = getLocalDateKey(now);
    const yesterday = getYesterdayDate(now);

    for (const cfg of configs) {
      if (!cfg || !cfg.enabled || !cfg.endpointUrl) continue;

      const lastAttemptMs = cfg.lastAttemptAt ? new Date(cfg.lastAttemptAt).getTime() : 0;
      const elapsedMs = Date.now() - lastAttemptMs;
      const isNewDay = cfg.lastSyncedDate !== todayKey;
      const isDue = force || !lastAttemptMs || elapsedMs >= POS_API_SYNC_INTERVAL_MS || isNewDay;

      if (!isDue) continue;

      // 1. Check & backfill yesterday's date if no entry exists in Firestore yet
      try {
        const existingYesterday = await findExistingSalesEntry(
          yesterday,
          cfg.systemType || 'CENET',
          cfg.deviceName || 'POS Channel'
        );
        if (!existingYesterday) {
          await fetchAndSyncPosApi(cfg, { targetDate: yesterday });
        }
      } catch (_) {
        // Error recorded on config by fetchAndSyncPosApi; proceed to check today
      }

      // 2. Sync today's date with dynamic date parameter
      try {
        const res = await fetchAndSyncPosApi(cfg, { targetDate: now });
        results.push({ configId: cfg.id, ok: true, ...res });
      } catch (err) {
        results.push({ configId: cfg.id, ok: false, error: err.message });
      }
    }
  } finally {
    isScheduledSyncRunning = false;
  }

  return results;
}
