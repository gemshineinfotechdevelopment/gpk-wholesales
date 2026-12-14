import { AccountLedger } from '../models/AccountLedger';

export const escapeRegex = (text: string): string => {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
};

export const cleanNumber = (val: any): number => {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const cleaned = String(val).replace(/[^0-9.-]/g, '');
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
};

export const getParticularNetTotal = (p: any, defaultTaxBase = 2500): number => {
  if (!p) return 0;
  const storedTotal = cleanNumber(p.total);

  const prodSubtotal = (p.products || []).reduce((acc: number, item: any) => {
    const a = cleanNumber(item.amount);
    if (a > 0) return acc + a;
    // Commented out previous fallback formula:
    // const q = cleanNumber(item.quantity);
    // const r = cleanNumber(item.rate);
    // const u = cleanNumber(item.pktUnit || item.pktPerUnit) || 1;
    // return acc + q * r * u;
    const rawRate = cleanNumber(item.rate);
    const ratePerMatch = String(item.ratePer || '').trim().match(/(\d+(?:\.\d+)?)/);
    const ratePerQty = ratePerMatch ? parseFloat(ratePerMatch[1]) : 0;
    const perPieceRate = ratePerQty > 0 ? rawRate / ratePerQty : rawRate;
    const caseContentsMatch = String(item.caseContents || '').trim().match(/(\d+(?:\.\d+)?)/);
    const caseContentsQty = caseContentsMatch ? parseFloat(caseContentsMatch[1]) : 0;
    const piecesPerCase = caseContentsQty > 0 ? caseContentsQty : (cleanNumber(item.pktUnit || item.pktPerUnit) || 1);
    const numberOfCases = cleanNumber(item.quantity);
    return acc + perPieceRate * piecesPerCase * numberOfCases;
  }, 0);

  const subtotal = prodSubtotal > 0 ? prodSubtotal : cleanNumber(p.amount);

  let discountAmt = 0;
  const discStr = String(p.discount || '0').trim();
  const discNum = cleanNumber(discStr);
  const isDiscFlat = discStr.startsWith('₹') || discStr.toLowerCase().includes('rs');
  if (discStr.includes('%') || (!isDiscFlat && discNum > 0 && discNum <= 100)) {
    discountAmt = (subtotal * discNum) / 100;
  } else {
    discountAmt = discNum;
  }

  const baseAfterDisc = Math.max(0, subtotal - discountAmt);

  let packingAmt = 0;
  const packStr = String(p.packing || '0').trim();
  const packNum = cleanNumber(packStr);
  const isPackFlat = packStr.startsWith('₹') || packStr.toLowerCase().includes('rs');
  if (packStr.includes('%') || (!isPackFlat && packNum > 0 && packNum <= 100)) {
    packingAmt = (baseAfterDisc * packNum) / 100;
  } else {
    packingAmt = packNum;
  }

  let taxAmt = 0;
  const taxStr = String(p.tax || '0').trim();
  const taxNum = cleanNumber(taxStr);
  const isTaxFlat = taxStr.startsWith('₹') || taxStr.toLowerCase().includes('rs');
  if (taxStr.includes('%') || (!isTaxFlat && taxNum > 0 && taxNum <= 100)) {
    const totalCases = cleanNumber(p.caseCount) || (Array.isArray(p.products) ? p.products.reduce((acc: number, item: any) => acc + cleanNumber(item.quantity), 0) : 0);
    const taxBase = typeof p.taxBasePerCase === 'number' && p.taxBasePerCase >= 0 ? p.taxBasePerCase : defaultTaxBase;
    taxAmt = (taxBase * totalCases * taxNum) / 100;
  } else {
    taxAmt = taxNum;
  }
  const calculatedNet = Math.max(0, subtotal - discountAmt + packingAmt + taxAmt);

  if (storedTotal > 0) {
    return Number(storedTotal.toFixed(2));
  }

  return Number(calculatedNet.toFixed(2));
};

export const recalculateCustomerBalance = async (customerName: string): Promise<void> => {
  if (!customerName || customerName.trim() === '' || customerName.toLowerCase() === 'all') return;
  try {
    const escapedName = escapeRegex(customerName.trim());
    const entries = await AccountLedger.find({
      customerName: { $regex: new RegExp(`^${escapedName}$`, 'i') },
    }).sort({ createdAt: 1, _id: 1 });

    let currentBalance = 0;
    for (const entry of entries) {
      const deb = parseFloat(String(entry.debit || '0').replace(/,/g, '')) || 0;
      const cred = parseFloat(String(entry.credit || '0').replace(/,/g, '')) || 0;
      currentBalance = currentBalance + cred - deb;
      entry.balance = currentBalance.toFixed(2);
      await entry.save();
    }
  } catch (err) {
    console.error(`Failed to recalculate balance for customer ${customerName}:`, err);
  }
};

export const syncMissingBillLedgers = async (targetCustomerName?: string): Promise<void> => {
  try {
    const { Particular } = await import('../models/Particular');
    const filter: any = {};
    if (targetCustomerName && targetCustomerName.trim() !== '' && targetCustomerName.toLowerCase() !== 'all') {
      filter.customerName = { $regex: new RegExp(`^${escapeRegex(targetCustomerName.trim())}$`, 'i') };
    }

    const particulars = await Particular.find(filter);
    const affectedCustomers = new Set<string>();

    for (const p of particulars) {
      const total = getParticularNetTotal(p);
      if (total <= 0) continue;

      const existing = await AccountLedger.findOne({
        $or: [
          { particularId: String(p._id) },
          {
            billNo: String(p.billNo).trim(),
            customerName: { $regex: new RegExp(`^${escapeRegex(p.customerName.trim())}$`, 'i') },
            type: 'BILL',
          },
        ],
      });

      if (!existing) {
        await AccountLedger.create({
          particularId: String(p._id),
          billNo: p.billNo || '',
          customerName: p.customerName,
          companyName: p.companyName || 'General',
          date: p.date,
          debit: total.toFixed(2),
          credit: '0.00',
          balance: '0.00',
          type: 'BILL',
          createdAt: (p as any).createdAt || new Date(),
        });
        affectedCustomers.add(p.customerName);
      } else if (!existing.particularId) {
        existing.particularId = String(p._id);
        await existing.save();
      }
    }

    for (const cName of affectedCustomers) {
      await recalculateCustomerBalance(cName);
    }
  } catch (err) {
    console.error('[syncMissingBillLedgers error]:', err);
  }
};

