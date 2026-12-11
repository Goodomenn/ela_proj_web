import * as XLSX from 'xlsx';

/**
 * File Parser Client Utility matching the Flutter phone app's FileParserService
 */

export function tryParseDateFromFilename(filename) {
  if (!filename) return null;
  // Match YYYY-MM-DD (same as Flutter FileParserService)
  const m1 = filename.match(/(\d{4})[-_](\d{2})[-_](\d{2})/);
  if (m1) {
    const y = parseInt(m1[1], 10);
    const m = parseInt(m1[2], 10);
    const d = parseInt(m1[3], 10);
    return new Date(y, m - 1, d);
  }
  // Match DD/MM/YYYY or DD-MM-YYYY
  const m2 = filename.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m2) {
    const d = parseInt(m2[1], 10);
    const m = parseInt(m2[2], 10);
    let y = parseInt(m2[3], 10);
    if (y < 100) y += 2000;
    return m > 12 ? new Date(y, d - 1, m) : new Date(y, m - 1, d);
  }
  return null;
}

/**
 * Checks if a document recordDate is late (> 1 calendar day difference from submitDate)
 */
export function checkIsLate(docDateInput, submitDateInput = new Date()) {
  const docDate = new Date(docDateInput);
  const submitDate = new Date(submitDateInput);

  const docDay = new Date(docDate.getFullYear(), docDate.getMonth(), docDate.getDate());
  const submitDay = new Date(submitDate.getFullYear(), submitDate.getMonth(), submitDate.getDate());

  const diffDays = Math.floor((submitDay.getTime() - docDay.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays > 1;
}

/**
 * Parses an Excel (.xlsx/.xls) File matching Flutter FileParserService.parseDetailedExcel (NO Fallbacks)
 */
export async function parseDetailedExcel(file, systemType = 'CENET') {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });

        let recordDate = tryParseDateFromFilename(file.name);
        const extractedItems = [];

        let currentCategory = 'General';
        let currentSubCategory = 'General';

        const firstSheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[firstSheetName];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false });

        for (const row of rows) {
          if (!row || !Array.isArray(row) || row.length === 0) continue;

          // Fail-safe: if filename didn't have a date, scan row cells for a date pattern
          if (!recordDate) {
            for (const cell of row) {
              const s = String(cell || '').trim();
              const dMatch = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
              if (dMatch) {
                const d = parseInt(dMatch[1], 10);
                const m = parseInt(dMatch[2], 10);
                let y = parseInt(dMatch[3], 10);
                if (y < 100) y += 2000;
                recordDate = m > 12 ? new Date(y, d - 1, m) : new Date(y, m - 1, d);
                break;
              }
            }
          }

          // 1. Update Category if exists (Index 0)
          const catVal = String(row[0] || '').trim();
          if (catVal && !catVal.toLowerCase().includes('total') && !catVal.toLowerCase().includes('categorized')) {
            currentCategory = catVal;
          }

          // 2. Update Sub Category if exists (Index 1)
          const subCatVal = row.length > 1 ? String(row[1] || '').trim() : '';
          if (subCatVal && !subCatVal.toLowerCase().includes('total')) {
            currentSubCategory = subCatVal;
          }

          // 3. Process Item Data (Index 2: Code, Index 3: Name)
          const code = row.length > 2 ? String(row[2] || '').trim() : '';
          const name = row.length > 3 ? String(row[3] || '').trim() : '';

          const lowerName = name.toLowerCase();
          if (
            (code || name) &&
            !lowerName.includes('total') &&
            !lowerName.includes('summary') &&
            !lowerName.includes('categorized') &&
            !lowerName.includes('item name')
          ) {
            const qtyStr = row.length > 4 ? String(row[4] || '').replace(/,/g, '') : '0';
            const priceStr = row.length > 5 ? String(row[5] || '').replace(/,/g, '').replace(/\$/g, '') : '0';

            const qty = parseFloat(qtyStr) || 0.0;
            const price = parseFloat(priceStr) || 0.0;

            if (qty !== 0 || price !== 0) {
              const itemDate = recordDate || new Date();
              extractedItems.push({
                category: currentCategory,
                subCategory: currentSubCategory,
                code,
                name,
                qty,
                price,
                date: itemDate.toISOString()
              });
            }
          }
        }

        if (!recordDate) {
          recordDate = new Date();
        }

        // Splitting into Restaurant/Main Dining (field1) vs Lounge/Beverage (field2)
        let field1Total = 0;
        let field2Total = 0;

        for (const item of extractedItems) {
          const combined = `${item.category}${item.subCategory}${item.name}`.toLowerCase();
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
            field2Total += item.qty * item.price;
          } else {
            field1Total += item.qty * item.price;
          }
        }

        resolve({
          recordDate: recordDate.toISOString(),
          field1Amount: parseFloat(field1Total.toFixed(2)),
          field2Amount: parseFloat(field2Total.toFixed(2)),
          totalSales: parseFloat((field1Total + field2Total).toFixed(2)),
          totalOrders: extractedItems.length,
          formatType: 'Excel',
          shiftName: file.name.includes('Terrace') ? 'Terrace Closing' : 'Shift Closing',
          items: extractedItems
        });
      } catch (err) {
        reject(new Error(`Failed to parse Excel file: ${err.message}`));
      }
    };

    reader.onerror = () => reject(new Error('Failed to read file from disk'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Parses a CSV File matching Flutter FileParserService.parseCsvBytes
 */
export async function parseCsvFile(file, systemType = 'CENET') {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const text = e.target.result;
        const lines = text.split(/\r?\n/).filter(line => line.trim().length > 0);
        const recordDate = tryParseDateFromFilename(file.name) || new Date();
        const extractedItems = [];

        for (const line of lines) {
          const cells = line.split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
          if (cells.length < 4) continue;
          const code = cells[2] || '';
          const name = cells[3] || '';
          if (name.toLowerCase().includes('item name') || name.toLowerCase().includes('total')) continue;
          const qty = cells.length > 4 ? (parseFloat(cells[4].replace(/,/g, '')) || 1) : 1;
          const price = cells.length > 5 ? (parseFloat(cells[5].replace(/,/g, '').replace(/\$/g, '')) || 0) : 0;
          if (qty !== 0 || price !== 0) {
            extractedItems.push({
              category: cells[0] || 'General',
              subCategory: cells[1] || 'General',
              code,
              name,
              qty,
              price,
              date: recordDate.toISOString()
            });
          }
        }

        let field1Total = 0;
        let field2Total = 0;
        for (const item of extractedItems) {
          const combined = `${item.category}${item.subCategory}${item.name}`.toLowerCase();
          if (
            combined.includes('lounge') || combined.includes('drink') || combined.includes('wine') ||
            combined.includes('beer') || combined.includes('spirit') || combined.includes('beverage') ||
            combined.includes('liquor') || combined.includes('bar')
          ) {
            field2Total += item.qty * item.price;
          } else {
            field1Total += item.qty * item.price;
          }
        }

        resolve({
          recordDate: recordDate.toISOString(),
          field1Amount: parseFloat(field1Total.toFixed(2)),
          field2Amount: parseFloat(field2Total.toFixed(2)),
          totalSales: parseFloat((field1Total + field2Total).toFixed(2)),
          totalOrders: extractedItems.length,
          formatType: 'CSV',
          shiftName: 'Shift Closing',
          items: extractedItems
        });
      } catch (err) {
        reject(new Error(`Failed to parse CSV file: ${err.message}`));
      }
    };

    reader.onerror = () => reject(new Error('Failed to read CSV file'));
    reader.readAsText(file);
  });
}

/**
 * Simulated automated POS API Fetch matching Flutter FileParserService.simulateApiFetch
 */
export function simulateApiFetch(systemType = 'CENET') {
  const date = new Date();
  return {
    recordDate: date.toISOString(),
    field1Amount: 142850,
    field2Amount: 98420,
    totalSales: 241270,
    totalOrders: 388,
    formatType: 'API',
    shiftName: 'Express Takeaway',
    statusNote: 'Dual cash & CBE Birr terminal instant settlement confirmed',
    items: []
  };
}
