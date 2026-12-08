import * as XLSX from 'xlsx';

export interface ParsedProductRow {
  slNo?: string;
  category?: string;
  name: string;
  caseCount: number;
  rate: number;
  pktUnit: string;
  ratePer?: string;
  caseContents?: string;
  company?: string;
  isValid: boolean;
  error?: string;
}

/**
 * Normalizes header string by lowercasing and stripping non-alphanumeric chars
 */
const normalizeHeader = (header: string): string => {
  return String(header || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
};

const PRODUCT_NAME_HEADERS = new Set([
  'nameoftheproducts',
  'nameoftheproduct',
  'productname',
  'product',
  'itemname',
  'name',
  'particulars',
  'particular',
]);

const KNOWN_PRODUCT_HEADERS = new Set([
  'sno',
  'slno',
  'serialno',
  'srno',
  'category',
  'cat',
  'rate',
  'price',
  'mrp',
  'amount',
  'rateper',
  'casecontentsapprox',
  'casecontents',
  'casecontent',
  'case',
  'cases',
  'casecount',
  'pktsunit',
  'pktunit',
  ...PRODUCT_NAME_HEADERS,
]);

const SNO_HEADERS = new Set([
  'sno',
  'slno',
  'serialno',
  'srno',
  'sn',
  'no',
  'sl',
  'sr',
  'itemno',
]);

/**
 * Finds the header row index within the parsed matrix rows so title/banner rows are skipped.
 */
const detectHeaderRowIndexFromMatrix = (matrix: any[][]): number => {
  const scanLimit = Math.min(matrix.length, 50);
  for (let i = 0; i < scanLimit; i++) {
    const cells = (matrix[i] || []).map((c) => normalizeHeader(String(c ?? '')));
    const hasProductNameHeader = cells.some((c) => PRODUCT_NAME_HEADERS.has(c));
    const knownMatchCount = cells.filter((c) => KNOWN_PRODUCT_HEADERS.has(c)).length;
    if (hasProductNameHeader || knownMatchCount >= 3) {
      return i;
    }
  }
  return 0;
};

/**
 * Propagates values from the top-left cell of merged ranges to all cells in each merge
 * so merged Category/group cells are preserved on every parsed row.
 */
const expandMergedCells = (worksheet: XLSX.WorkSheet): void => {
  const merges = worksheet['!merges'];
  if (!merges || merges.length === 0) return;

  for (const merge of merges) {
    const topLeftAddr = XLSX.utils.encode_cell({ r: merge.s.r, c: merge.s.c });
    const topLeftCell = worksheet[topLeftAddr];
    if (!topLeftCell) continue;

    for (let r = merge.s.r; r <= merge.e.r; r++) {
      for (let c = merge.s.c; c <= merge.e.c; c++) {
        if (r === merge.s.r && c === merge.s.c) continue;
        const addr = XLSX.utils.encode_cell({ r, c });
        if (!worksheet[addr]) {
          worksheet[addr] = { ...topLeftCell };
        }
      }
    }
  }
};

/**
 * Parses an Excel (.xlsx, .xls) or CSV file into product rows.
 * Expected columns:
 * - S.No
 * - Category
 * - Name of the Products (or Product Name, Name, Product, Item)
 * - Rate (₹) (or Rate, Price, Amount)
 * - Rate Per
 * - Case Contents (Approx.)
 */
export const parseProductsExcel = async (file: File): Promise<ParsedProductRow[]> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });

        const firstSheetName = workbook.SheetNames[0];
        if (!firstSheetName) {
          throw new Error('Excel sheet is empty');
        }

        const worksheet = workbook.Sheets[firstSheetName];
        expandMergedCells(worksheet);

        // Read entire worksheet as 2D array to avoid !ref starting-row offset mismatches
        const matrix: any[][] = XLSX.utils.sheet_to_json(worksheet, {
          header: 1,
          defval: '',
          raw: false,
        });

        if (!matrix || matrix.length === 0) {
          resolve([]);
          return;
        }

        const headerRowIndex = detectHeaderRowIndexFromMatrix(matrix);
        const headerCells = (matrix[headerRowIndex] || []).map((h) => String(h ?? '').trim());
        const dataRows = matrix.slice(headerRowIndex + 1);

        if (dataRows.length === 0) {
          resolve([]);
          return;
        }

        // Map each row to ParsedProductRow
        const parsedRows: ParsedProductRow[] = dataRows.map((cells) => {
          let slNo = '';
          let category = '';
          let name = '';
          let caseCount = 0;
          let hasExplicitCase = false;
          let rate = 0;
          let pktUnit = '1';
          let hasExplicitPktUnit = false;
          let ratePer = '';
          let caseContents = '';
          let company = '';

          for (let colIdx = 0; colIdx < headerCells.length; colIdx++) {
            const key = headerCells[colIdx];
            if (!key) continue;
            const normKey = normalizeHeader(key);
            const strVal = String(cells[colIdx] ?? '').trim();

            if (SNO_HEADERS.has(normKey)) {
              slNo = strVal;
            } else if (normKey === 'category' || normKey === 'cat' || normKey === 'group') {
              category = strVal;
            } else if (PRODUCT_NAME_HEADERS.has(normKey)) {
              name = strVal;
            } else if (
              normKey === 'rate' ||
              normKey === 'price' ||
              normKey === 'mrp' ||
              normKey === 'amount' ||
              normKey === 'rateinr' ||
              normKey === 'raters'
            ) {
              const num = parseFloat(strVal.replace(/[^0-9.]/g, ''));
              rate = isNaN(num) ? 0 : num;
            } else if (normKey === 'rateper' || normKey === 'per') {
              ratePer = strVal;
            } else if (
              normKey === 'casecontentsapprox' ||
              normKey === 'casecontents' ||
              normKey === 'casecontent' ||
              normKey === 'casecontentapprox' ||
              normKey === 'approxcasecontents'
            ) {
              caseContents = strVal;
            } else if (normKey === 'case' || normKey === 'cases' || normKey === 'casecount' || normKey === 'boxes') {
              const num = parseFloat(strVal);
              caseCount = isNaN(num) ? 0 : num;
              hasExplicitCase = true;
            } else if (
              normKey === 'pktsunit' ||
              normKey === 'pktunit' ||
              normKey === 'unit' ||
              normKey === 'packets' ||
              normKey === 'pkts'
            ) {
              pktUnit = strVal || '1';
              hasExplicitPktUnit = true;
            } else if (normKey === 'company' || normKey === 'companyname') {
              company = strVal;
            }
          }

          if (!hasExplicitCase && caseContents) {
            const leadingNumMatch = caseContents.match(/^\s*(\d+(?:\.\d+)?)/);
            if (leadingNumMatch) {
              const num = parseFloat(leadingNumMatch[1]);
              if (!isNaN(num)) {
                caseCount = num;
              }
            }
          }

          if (!hasExplicitPktUnit && ratePer && /^\d+(?:\.\d+)?$/.test(ratePer)) {
            pktUnit = ratePer;
          }

          const isValid = name.trim().length > 0;
          return {
            slNo,
            category: category.trim(),
            name: name.trim(),
            caseCount,
            rate,
            pktUnit: pktUnit || '1',
            ratePer: ratePer.trim(),
            caseContents: caseContents.trim(),
            company: company.trim(),
            isValid,
            error: isValid ? undefined : 'Product name missing',
          };
        });

        resolve(parsedRows.filter((r) => r.name.length > 0));
      } catch (err) {
        reject(err);
      }
    };

    reader.onerror = () => {
      reject(new Error('Failed to read file'));
    };

    reader.readAsArrayBuffer(file);
  });
};

/**
 * Downloads a sample Excel file with the expected columns:
 * S.No, Category, Name of the Products, Rate (₹), Rate Per, Case Contents (Approx.)
 */
export const downloadSampleProductsTemplate = (): void => {
  const sampleData = [
    {
      'S.No': 1,
      'Category': 'ONE SOUND CRACKERS',
      'Name of the Products': '2 1/2" KURUVI',
      'Rate (₹)': 120.00,
      'Rate Per': '1 Pkt',
      'Case Contents (Approx.)': '100 Pkts',
    },
    {
      'S.No': 2,
      'Category': 'ONE SOUND CRACKERS',
      'Name of the Products': '4" LAKSHMI',
      'Rate (₹)': 250.00,
      'Rate Per': '1 Pkt',
      'Case Contents (Approx.)': '50 Pkts',
    },
    {
      'S.No': 3,
      'Category': 'FLOWER POTS',
      'Name of the Products': 'FLOWER POTS SPECIAL',
      'Rate (₹)': 350.00,
      'Rate Per': '1 Box',
      'Case Contents (Approx.)': '20 Boxes',
    },
    {
      'S.No': 4,
      'Category': 'CHAKKARS',
      'Name of the Products': 'CHAKKAR SPECIAL',
      'Rate (₹)': 180.00,
      'Rate Per': '1 Box',
      'Case Contents (Approx.)': '25 Boxes',
    },
    {
      'S.No': 5,
      'Category': 'SPARKLERS',
      'Name of the Products': '10 CM ELECTRIC SPARKLERS',
      'Rate (₹)': 45.00,
      'Rate Per': '1 Box',
      'Case Contents (Approx.)': '100 Boxes',
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleData);

  // Set column widths and enable filter dropdowns on header row
  worksheet['!cols'] = [
    { wch: 8 },  // S.No
    { wch: 24 }, // Category
    { wch: 32 }, // Name of the Products
    { wch: 12 }, // Rate (₹)
    { wch: 14 }, // Rate Per
    { wch: 24 }, // Case Contents (Approx.)
  ];
  worksheet['!autofilter'] = { ref: `A1:F${sampleData.length + 1}` };

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Products Template');

  XLSX.writeFile(workbook, 'Product_Upload_Template.xlsx');
};

/**
 * Generic Excel export helper that auto-sizes columns and downloads a .xlsx workbook.
 */
export const exportRowsToExcel = (
  rows: Record<string, any>[],
  sheetName: string,
  fileNamePrefix: string
): void => {
  if (!rows || rows.length === 0) {
    alert('No data available to export.');
    return;
  }

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const keys = Object.keys(rows[0] || {});
  worksheet['!cols'] = keys.map((key) => {
    const maxLen = rows.reduce((max, r) => {
      const valStr = r[key] !== undefined && r[key] !== null ? String(r[key]) : '';
      return Math.max(max, valStr.length);
    }, key.length);
    return { wch: Math.min(Math.max(maxLen + 3, 10), 45) };
  });

  const workbook = XLSX.utils.book_new();
  const safeSheetName = String(sheetName || 'Data').replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Data';
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName);

  const dateTag = new Date().toISOString().split('T')[0];
  XLSX.writeFile(workbook, `${fileNamePrefix}_${dateTag}.xlsx`);
};
