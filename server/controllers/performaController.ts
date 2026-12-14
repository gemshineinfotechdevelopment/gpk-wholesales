import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Performa, type IPerformaProductItem } from '../models/Performa';
import { PerformaAudit } from '../models/PerformaAudit';
import { Customer } from '../models/Customer';
import { Company } from '../models/Company';
import { Particular } from '../models/Particular';
import { CustomerOrder } from '../models/CustomerOrder';
import { Setting } from '../models/Setting';
import { escapeRegex } from '../utils/ledgerUtils';

const parseNumericToken = (raw?: string | number): number => {
  if (raw === undefined || raw === null) return 0;
  const match = String(raw).trim().match(/(\d+(?:\.\d+)?)/);
  return match ? parseFloat(match[1]) : 0;
};

const calculatePerformaLineAmount = (
  rate: number,
  ratePer: string | undefined,
  caseContents: string | undefined,
  reqCases: number,
  fallbackPktUnit: number
): number => {
  const ratePerQty = parseNumericToken(ratePer);
  const perPieceRate = ratePerQty > 0 ? rate / ratePerQty : rate;
  const caseContentsQty = parseNumericToken(caseContents);
  const piecesPerCase = caseContentsQty > 0 ? caseContentsQty : (fallbackPktUnit > 0 ? fallbackPktUnit : 1);
  return Number((perPieceRate * piecesPerCase * reqCases).toFixed(2));
};

const getConfiguredTaxBasePerCase = async (): Promise<number> => {
  const s = await Setting.findOne().select('taxBasePerCase').lean();
  return typeof s?.taxBasePerCase === 'number' && s.taxBasePerCase >= 0 ? s.taxBasePerCase : 2500;
};
import { getNextCustomerIdCode } from './customerController';
import { getCustomerPerformaSummary, calculatePendingCasesData } from '../services/performaConsumptionService';

export const getPerformas = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userRole = ((req.headers['x-user-role'] as string) || '').toLowerCase();
    const { customerName, customerId, companyName, status, search, startDate, endDate, sortBy, sortOrder, source } = req.query;
    const filter: any = {};

    if (customerId && mongoose.Types.ObjectId.isValid(String(customerId))) {
      filter.customerId = new mongoose.Types.ObjectId(String(customerId));
    } else if (customerName && typeof customerName === 'string' && customerName.trim() !== '' && customerName.toLowerCase() !== 'all') {
      const trimmed = customerName.trim();
      const cleanDigits = trimmed.replace(/[^0-9]/g, '');
      let targetName = trimmed;
      if (cleanDigits.length >= 7) {
        const matchedCust = await Customer.findOne({ mobile: { $regex: cleanDigits, $options: 'i' } });
        if (matchedCust) {
          targetName = matchedCust.name;
        }
      }
      filter['customerSnapshot.name'] = { $regex: new RegExp(`^${escapeRegex(targetName)}$`, 'i') };
    }

    if (companyName && typeof companyName === 'string' && companyName.trim() !== '' && companyName.toLowerCase() !== 'all') {
      const compRegex = new RegExp(escapeRegex(companyName.trim()), 'i');
      filter.$or = [
        { companyName: compRegex },
        { 'customerSnapshot.companyName': compRegex },
        { 'products.productSnapshot.companyName': compRegex },
      ];
    }

    const requestedStatus =
      status && typeof status === 'string' && status.trim() !== '' && status.toUpperCase() !== 'ALL'
        ? status.trim().toUpperCase()
        : '';
    const isOrderStatusFilter = ['PENDING', 'SEEN', 'VERIFIED', 'SENT', 'COMPLETED', 'REJECTED'].includes(requestedStatus);
    if (requestedStatus && !isOrderStatusFilter) {
      filter.status = requestedStatus;
    }

    if (source && typeof source === 'string' && source.trim() !== '' && source.toUpperCase() !== 'ALL') {
      const srcUpper = source.toUpperCase();
      if (srcUpper === 'CUSTOMER') {
        const customerCond = [
          { createdBy: 'Customer Order' },
          { notes: { $regex: 'Customer Online Order', $options: 'i' } },
        ];
        if (filter.$and) {
          filter.$and.push({ $or: customerCond });
        } else {
          filter.$or = filter.$or ? [{ $or: filter.$or }, { $or: customerCond }] : customerCond;
        }
      } else if (srcUpper === 'ADMIN') {
        const adminCond = [
          { createdBy: { $ne: 'Customer Order' } },
          { notes: { $not: /Customer Online Order/i } },
        ];
        if (filter.$and) {
          filter.$and.push(...adminCond);
        } else {
          filter.$and = adminCond;
        }
      }
    }

    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = String(startDate);
      if (endDate) filter.date.$lte = String(endDate);
    }

    if (search && typeof search === 'string' && search.trim() !== '') {
      const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
      const searchConditions = [
        { performaNumber: searchRegex },
        { companyName: searchRegex },
        { 'customerSnapshot.name': searchRegex },
        { 'customerSnapshot.phone': searchRegex },
        { 'customerSnapshot.companyName': searchRegex },
        { 'products.productSnapshot.productName': searchRegex },
        { 'products.productSnapshot.productCode': searchRegex },
        { 'products.productSnapshot.companyName': searchRegex },
        { 'products.productName': searchRegex },
        { 'products.productCode': searchRegex },
        { notes: searchRegex },
        { date: searchRegex },
      ];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchConditions }];
        delete filter.$or;
      } else {
        filter.$or = searchConditions;
      }
    }

    const sortObj: any = {};
    const order = sortOrder === 'asc' ? 1 : -1;
    if (sortBy === 'date') sortObj.date = order;
    else if (sortBy === 'company' || sortBy === 'companyName') sortObj.companyName = order;
    else if (sortBy === 'customer' || sortBy === 'customerName') sortObj['customerSnapshot.name'] = order;
    else if (sortBy === 'value' || sortBy === 'totalAllocatedAmount') sortObj.totalAllocatedAmount = order;
    else if (sortBy === 'advance' || sortBy === 'advanceAmount') sortObj.advanceAmount = order;
    else if (sortBy === 'remainingAdvance') sortObj.remainingAdvanceAmount = order;
    else if (sortBy === 'performaNumber') sortObj.performaNumber = order;
    else if (sortBy === 'cases' || sortBy === 'totalRequiredCases') sortObj.totalRequiredCases = order;
    else if (sortBy === 'source' || sortBy === 'createdBy') sortObj.createdBy = order;
    else {
      sortObj.date = -1;
      sortObj.createdAt = -1;
    }
    if (!sortObj.createdAt) sortObj.createdAt = -1;

    const performas = await Performa.find(filter).sort(sortObj).lean();

    // Map each unique customer to fetch their actual advance summary
    const uniqueCustomerKeys = Array.from(
      new Set(
        performas.map((p: any) => String(p.customerId || p.customerSnapshot?.name || '')).filter(Boolean)
      )
    );
    const customerSummaryMap = new Map<string, any>();
    await Promise.all(
      uniqueCustomerKeys.map(async (key) => {
        try {
          const sum = await getCustomerPerformaSummary(key);
          customerSummaryMap.set(key, sum);
          if (sum?.customerName) customerSummaryMap.set(sum.customerName.toLowerCase(), sum);
        } catch {
          // ignore error to allow performa list to load
        }
      })
    );

    let totalAdvance = 0;
    let totalRemainingAdvance = 0;
    let totalRequiredCases = 0;

    // Fetch linked customer orders to enrich orderStatus, orderId, and approvedForAdmin
    const performaIds = performas.map((p: any) => String(p._id));
    const performaNumbers = performas.map((p: any) => p.performaNumber).filter(Boolean);
    const linkedOrders = await CustomerOrder.find({
      $or: [
        { performaId: { $in: performaIds } },
        { performaNumber: { $in: performaNumbers } },
      ],
    }).select('status performaId performaNumber approvedForAdmin').lean();

    const orderStatusMap = new Map<string, string>();
    const orderIdMap = new Map<string, string>();
    const orderApprovalMap = new Map<string, boolean>();
    linkedOrders.forEach((o: any) => {
      if (o.performaId) {
        orderStatusMap.set(String(o.performaId), o.status);
        orderIdMap.set(String(o.performaId), String(o._id));
        orderApprovalMap.set(String(o.performaId), Boolean(o.approvedForAdmin));
      }
      if (o.performaNumber) {
        orderStatusMap.set(o.performaNumber, o.status);
        orderIdMap.set(o.performaNumber, String(o._id));
        orderApprovalMap.set(o.performaNumber, Boolean(o.approvedForAdmin));
      }
    });

    const enrichedPerformas = performas.map((p: any) => {
      const custKey = String(p.customerId || p.customerSnapshot?.name || '');
      const custSummary =
        customerSummaryMap.get(custKey) ||
        (p.customerSnapshot?.name ? customerSummaryMap.get(p.customerSnapshot.name.toLowerCase()) : null);

      const isCustomerOrder =
        p.createdBy === 'Customer Order' ||
        (p.notes && /Customer Online Order/i.test(p.notes));
      const resolvedOrderStatus =
        p.orderStatus ||
        orderStatusMap.get(String(p._id)) ||
        (p.performaNumber ? orderStatusMap.get(p.performaNumber) : undefined) ||
        (isCustomerOrder ? 'PENDING' : undefined);
      const resolvedOrderId =
        (p.orderId ? String(p.orderId) : undefined) ||
        orderIdMap.get(String(p._id)) ||
        (p.performaNumber ? orderIdMap.get(p.performaNumber) : undefined);
      const resolvedApprovedForAdmin =
        orderApprovalMap.has(String(p._id))
          ? orderApprovalMap.get(String(p._id))
          : p.performaNumber && orderApprovalMap.has(p.performaNumber)
          ? orderApprovalMap.get(p.performaNumber)
          : p.approvedForAdmin;

      const adv =
        Number(p.advanceAmount) > 0
          ? Number(Number(p.advanceAmount).toFixed(2))
          : Number(p.totalAdvanceReceived) > 0
            ? Number(Number(p.totalAdvanceReceived).toFixed(2))
            : (custSummary?.totalAdvanceReceived ?? custSummary?.initialAdvance ?? 0);

      const performaTotalValue = Number((p.totalAllocatedAmount || 0).toFixed(2));
      const balanceAmount = Math.max(0, Number((performaTotalValue - adv).toFixed(2)));

      totalAdvance += adv;
      totalRemainingAdvance += (custSummary?.availableAmount ?? adv);
      totalRequiredCases += p.totalRequiredCases || 0;

      return {
        ...p,
        advanceAmount: adv,
        initialAdvance: custSummary?.initialAdvance ?? adv,
        additionalCredits: custSummary?.additionalCredits ?? (p.additionalCredits || 0),
        totalAdvanceReceived: custSummary?.totalAdvanceReceived ?? (p.totalAdvanceReceived || adv),
        totalAvailableAmount: custSummary?.availableAmount ?? adv,
        performaTotalValue,
        usedAmount: custSummary?.totalAdvanceUsed ?? (p.advanceUsedAmount || 0),
        remainingAmount: custSummary?.availableAmount ?? (p.remainingAdvanceAmount || adv),
        advanceUsedAmount: custSummary?.totalAdvanceUsed ?? (p.advanceUsedAmount || 0),
        remainingAdvanceAmount: custSummary?.availableAmount ?? (p.remainingAdvanceAmount || adv),
        balanceAmount,
        orderStatus: resolvedOrderStatus,
        orderId: resolvedOrderId,
        approvedForAdmin: resolvedApprovedForAdmin,
        customerPendingAmount: balanceAmount,
        performaRemainingAmount: balanceAmount,
        customerBills: [],
      };
    });

    const finalPerformas = isOrderStatusFilter
      ? enrichedPerformas.filter((ep: any) => {
          const raw = (ep.orderStatus || '').toUpperCase();
          const effectiveSt = ['PENDING', 'SEEN', 'VERIFIED', 'SENT', 'COMPLETED', 'REJECTED'].includes(raw)
            ? raw
            : ep.status === 'CANCELLED'
            ? 'REJECTED'
            : ep.status === 'COMPLETED'
            ? 'COMPLETED'
            : 'PENDING';
          return effectiveSt === requestedStatus;
        })
      : enrichedPerformas;

    const finalTotalAdvance = isOrderStatusFilter
      ? finalPerformas.reduce((acc: number, ep: any) => acc + (Number(ep.advanceAmount) || 0), 0)
      : totalAdvance;
    const finalTotalRemainingAdvance = isOrderStatusFilter
      ? finalPerformas.reduce((acc: number, ep: any) => acc + (Number(ep.totalAvailableAmount) || 0), 0)
      : totalRemainingAdvance;
    const finalTotalRequiredCases = isOrderStatusFilter
      ? finalPerformas.reduce((acc: number, ep: any) => acc + (Number(ep.totalRequiredCases) || 0), 0)
      : totalRequiredCases;

    res.status(200).json({
      success: true,
      count: finalPerformas.length,
      data: finalPerformas,
      summary: {
        totalPerformas: finalPerformas.length,
        totalAdvance: Number(finalTotalAdvance.toFixed(2)),
        totalUsedAdvance: 0,
        totalRemainingAdvance: Number(finalTotalRemainingAdvance.toFixed(2)),
        totalRequiredCases: finalTotalRequiredCases,
        totalUsedCases: 0,
        totalRemainingCases: finalTotalRequiredCases,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getNextPerformaNumber = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const allPerformas = await Performa.find({}, 'performaNumber');
    let maxNum = 0;
    for (const p of allPerformas) {
      if (p.performaNumber) {
        const match = p.performaNumber.match(/\d+/);
        if (match) {
          const num = parseInt(match[0], 10);
          if (num > maxNum) maxNum = num;
        }
      }
    }
    const nextPerformaNumber = `PF-${(maxNum + 1).toString().padStart(6, '0')}`;
    res.status(200).json({ success: true, data: { nextPerformaNumber } });
  } catch (error) {
    next(error);
  }
};

export const getPerformaById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const performa = await Performa.findById(req.params.id);
    if (!performa) {
      res.status(404).json({ success: false, error: 'Performa record not found' });
      return;
    }

    const summary = await getCustomerPerformaSummary(String(performa.customerId || performa.customerSnapshot?.name));

    const isCustomerOrder =
      performa.createdBy === 'Customer Order' ||
      (performa.notes && /Customer Online Order/i.test(performa.notes));
    let resolvedOrderStatus = performa.orderStatus;
    let resolvedOrderId = performa.orderId ? String(performa.orderId) : undefined;
    let resolvedApprovedForAdmin = performa.approvedForAdmin;
    if (isCustomerOrder) {
      const linkedOrder = await CustomerOrder.findOne({
        $or: [
          { performaId: String(performa._id) },
          ...(performa.performaNumber ? [{ performaNumber: performa.performaNumber }] : []),
        ],
      }).select('status approvedForAdmin').lean();
      if (linkedOrder) {
        resolvedOrderStatus = resolvedOrderStatus || linkedOrder.status;
        resolvedOrderId = resolvedOrderId || String(linkedOrder._id);
        resolvedApprovedForAdmin = Boolean(linkedOrder.approvedForAdmin);
      } else {
        resolvedOrderStatus = resolvedOrderStatus || 'PENDING';
      }
    }

    const adv = Number((performa.advanceAmount || 0).toFixed(2));
    const performaTotalValue = Number((performa.totalAllocatedAmount || 0).toFixed(2));
    const balanceAmount = summary?.balanceAmount !== undefined ? summary.balanceAmount : Math.max(0, Number((performaTotalValue - adv).toFixed(2)));

    res.status(200).json({
      success: true,
      data: {
        ...performa.toObject(),
        orderStatus: resolvedOrderStatus,
        orderId: resolvedOrderId,
        approvedForAdmin: resolvedApprovedForAdmin,
        initialAdvance: summary?.initialAdvance ?? adv,
        additionalCredits: summary?.additionalCredits ?? 0,
        totalAdvanceReceived: summary?.totalAdvanceReceived ?? adv,
        totalAvailableAmount: summary?.availableAmount ?? adv,
        usedAmount: summary?.totalAdvanceUsed ?? 0,
        remainingAmount: summary?.availableAmount ?? adv,
        advanceUsedAmount: summary?.totalAdvanceUsed ?? 0,
        remainingAdvanceAmount: summary?.availableAmount ?? adv,
        balanceAmount,
        customerPendingAmount: summary?.customerPendingAmount ?? 0,
        performaRemainingAmount: summary?.performaRemainingAmount ?? 0,
        customerBills: summary?.customerBills ?? [],
        auditHistory: summary?.transactionHistory ?? [],
        transactionHistory: summary?.transactionHistory ?? [],
      },
    });
  } catch (error) {
    next(error);
  }
};

export const createPerforma = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (req.headers['x-user-role'] === 'user') {
      res.status(403).json({ success: false, error: 'Access denied. Customers are not allowed to create performas.' });
      return;
    }
    const {
      customerId,
      customerSnapshot,
      advanceAmount = 0,
      paymentMode = 'Bank',
      products = [],
      date,
      notes = '',
      createdBy = 'Admin',
      performaNumber,
      discount = '0',
      packing = '0',
      tax = '0',
    } = req.body;

    if (!customerSnapshot || !customerSnapshot.name) {
      res.status(400).json({ success: false, error: 'Customer information is required' });
      return;
    }

    // Resolve or verify customer
    let validCustomerId = customerId;
    if (!validCustomerId || !mongoose.Types.ObjectId.isValid(validCustomerId)) {
      const existingCust = await Customer.findOne({
        name: { $regex: new RegExp(`^${escapeRegex(customerSnapshot.name.trim())}$`, 'i') },
      });
      if (existingCust) {
        validCustomerId = existingCust._id;
      } else {
        const idCode = await getNextCustomerIdCode();
        const newCust = await Customer.create({
          idCode,
          name: customerSnapshot.name.trim(),
          mobile: customerSnapshot.phone || '-',
          address: customerSnapshot.address || '-',
          gst: customerSnapshot.gst || '-',
        });
        validCustomerId = newCust._id;
      }
    }


    // Generate unique Performa Number if not provided
    let finalPerformaNumber = performaNumber ? String(performaNumber).trim().toUpperCase() : '';
    if (!finalPerformaNumber) {
      const allPerformas = await Performa.find({}, 'performaNumber');
      let maxNum = 0;
      for (const p of allPerformas) {
        if (p.performaNumber) {
          const match = p.performaNumber.match(/\d+/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num > maxNum) maxNum = num;
          }
        }
      }
      finalPerformaNumber = `PF-${(maxNum + 1).toString().padStart(6, '0')}`;
    }

    // Process and validate product items
    let totalRequiredCases = 0;
    let subtotalAmount = 0;

    const sanitizedProducts: IPerformaProductItem[] = products.map((item: any) => {
      const reqCases = parseFloat(item.requiredCases) || 0;
      const rate = parseFloat(item.rate) || 0;
      const pktPerUnit = parseFloat(item.pktPerUnit) || 1;
      const ratePer = item.ratePer ? String(item.ratePer).trim() : '';
      const caseContents = item.caseContents ? String(item.caseContents).trim() : '';
      const allocated = Number(
        (item.allocatedAmount !== undefined
          ? parseFloat(item.allocatedAmount)
          : calculatePerformaLineAmount(rate, ratePer, caseContents, reqCases, pktPerUnit)
        ).toFixed(2)
      );

      totalRequiredCases += reqCases;
      subtotalAmount += allocated;

      return {
        productId: item.productId && mongoose.Types.ObjectId.isValid(item.productId) ? item.productId : undefined,
        productSnapshot: {
          productCode: item.productSnapshot?.productCode || item.productCode || '',
          productName: item.productSnapshot?.productName || item.productName || item.particular || 'Product',
          companyName: item.productSnapshot?.companyName || item.companyName || '',
          category: item.productSnapshot?.category || item.category || '',
        },
        requiredCases: reqCases,
        usedCases: 0,
        remainingCases: reqCases,
        caseOut: 0,
        rate: rate,
        pktPerUnit: pktPerUnit,
        ratePer,
        caseContents,
        allocatedAmount: allocated,
        usedAmount: 0,
        remainingAmount: allocated,
      };
    });

    // Calculate Discount, Packing Charge (% on discounted amount), Tax (Amount)
    const cleanDisc = String(discount || '0').trim();
    const discNum = parseFloat(cleanDisc) || 0;
    let discountAmt = 0;
    if (discNum > 0) {
      if (cleanDisc.endsWith('%') || discNum <= 100) {
        discountAmt = (subtotalAmount * discNum) / 100;
      } else {
        discountAmt = discNum;
      }
    }
    discountAmt = Number(discountAmt.toFixed(2));

    const baseAfterDiscount = Math.max(0, subtotalAmount - discountAmt);

    const cleanPack = String(packing || '0').trim();
    const packNum = parseFloat(cleanPack) || 0;
    let packingAmt = 0;
    if (packNum > 0) {
      if (cleanPack.endsWith('%') || packNum <= 100) {
        packingAmt = (baseAfterDiscount * packNum) / 100;
      } else {
        packingAmt = packNum;
      }
    }
    packingAmt = Number(packingAmt.toFixed(2));

    const cleanTax = String(tax || '0').trim();
    const taxNum = parseFloat(cleanTax.replace(/[^0-9.]/g, '')) || 0;
    const taxBasePerCase = await getConfiguredTaxBasePerCase();
    let taxAmt = 0;
    if (taxNum > 0) {
      if (cleanTax.includes('%') || taxNum <= 100) {
        const totalCases = sanitizedProducts.reduce((sum, p) => sum + (parseFloat(String(p.requiredCases)) || 0), 0);
        taxAmt = (taxBasePerCase * totalCases * taxNum) / 100;
      } else {
        taxAmt = taxNum;
      }
    }
    taxAmt = Number(taxAmt.toFixed(2));

    const finalAllocatedTotal = Math.max(0, Number((subtotalAmount - discountAmt + packingAmt + taxAmt).toFixed(2)));

    const parsedAdvance = parseFloat(String(advanceAmount).replace(/,/g, '')) || 0;
    const performaDate = date || new Date().toISOString().split('T')[0];

    // Derive unique companies from product items (excluding 'General')
    const uniqueCompanies = Array.from(
      new Set(
        sanitizedProducts
          .map((p) => p.productSnapshot?.companyName?.trim())
          .filter((c): c is string => typeof c === 'string' && c.length > 0 && c.toLowerCase() !== 'general')
      )
    );
    const combinedCompanyName =
      uniqueCompanies.length > 0
        ? uniqueCompanies.join(', ')
        : (req.body.companyName && req.body.companyName.toLowerCase() !== 'general'
          ? req.body.companyName
          : customerSnapshot.companyName && customerSnapshot.companyName.toLowerCase() !== 'general'
            ? customerSnapshot.companyName
            : req.body.companyName || customerSnapshot.companyName || '');

    const performa = await Performa.create({
      performaNumber: finalPerformaNumber,
      customerId: validCustomerId,
      companyName: combinedCompanyName,
      customerSnapshot: {
        name: customerSnapshot.name.trim(),
        phone: customerSnapshot.phone || '',
        companyName: combinedCompanyName || customerSnapshot.companyName || '',
        address: customerSnapshot.address || '',
        gst: customerSnapshot.gst || '',
      },
      advanceAmount: parsedAdvance,
      advanceUsedAmount: 0,
      remainingAdvanceAmount: parsedAdvance,
      products: sanitizedProducts,
      totalRequiredCases,
      totalUsedCases: 0,
      totalRemainingCases: totalRequiredCases,
      subtotal: Number(subtotalAmount.toFixed(2)),
      discount: cleanDisc,
      discountAmount: discountAmt,
      packing: cleanPack,
      packingAmount: packingAmt,
      tax: cleanTax,
      taxAmount: taxAmt,
      taxBasePerCase,
      totalAllocatedAmount: finalAllocatedTotal,
      totalUsedAmount: 0,
      totalRemainingAmount: finalAllocatedTotal,
      status: 'ACTIVE',
      date: performaDate,
      notes,
      createdBy,
    });

    res.status(201).json({ success: true, data: performa });
  } catch (error) {
    next(error);
  }
};

export const updatePerforma = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userRole = ((req.headers['x-user-role'] as string) || '').toLowerCase();
    if (userRole === 'user') {
      res.status(403).json({ success: false, error: 'Access denied. Customers are not allowed to edit performas.' });
      return;
    }
    const { id } = req.params;
    const existing = await Performa.findById(id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Performa record not found' });
      return;
    }

    // Customer online orders can only be edited by Superadmin (regular admin cannot edit them)
    const isCustomerOrder =
      existing.createdBy === 'Customer Order' ||
      (existing.notes && /Customer Online Order/i.test(existing.notes));

    if (userRole === 'admin' && isCustomerOrder) {
      res.status(403).json({
        success: false,
        error: 'Customer online order performas can only be edited by Superadmin.',
      });
      return;
    }

    const { customerSnapshot, companyName, advanceAmount, products, date, notes, status, orderStatus, discount, packing, tax } = req.body;

    if (orderStatus !== undefined) {
      existing.orderStatus = String(orderStatus).trim().toUpperCase();
    }

    if (companyName !== undefined) {
      existing.companyName = companyName;
    }

    if (discount !== undefined) existing.discount = String(discount);
    if (packing !== undefined) existing.packing = String(packing);
    if (tax !== undefined) existing.tax = String(tax);

    if (customerSnapshot) {
      existing.customerSnapshot = {
        name: customerSnapshot.name || existing.customerSnapshot.name,
        phone: customerSnapshot.phone !== undefined ? customerSnapshot.phone : existing.customerSnapshot.phone,
        companyName:
          companyName || customerSnapshot.companyName !== undefined
            ? companyName || customerSnapshot.companyName
            : existing.customerSnapshot.companyName,
        address: customerSnapshot.address !== undefined ? customerSnapshot.address : existing.customerSnapshot.address,
        gst: customerSnapshot.gst !== undefined ? customerSnapshot.gst : existing.customerSnapshot.gst,
      };
    }

    if (advanceAmount !== undefined) {
      const newAdv = parseFloat(String(advanceAmount).replace(/,/g, '')) || 0;
      existing.advanceAmount = newAdv;
      existing.totalAdvanceReceived = newAdv;
      existing.remainingAdvanceAmount = newAdv;
    }

    if (date) existing.date = date;
    if (notes !== undefined) existing.notes = notes;
    if (status) existing.status = status;

    if (products && Array.isArray(products)) {
      let totalReq = 0;
      let totalSub = 0;

      existing.products = products.map((item: any) => {
        const reqCases = parseFloat(item.requiredCases) || 0;
        const usedCases = parseFloat(item.usedCases) || 0;
        const rate = parseFloat(item.rate) || 0;
        const pktPerUnit = parseFloat(item.pktPerUnit) || 1;
        const ratePer = item.ratePer ? String(item.ratePer).trim() : '';
        const caseContents = item.caseContents ? String(item.caseContents).trim() : '';
        const allocated =
          item.allocatedAmount !== undefined
            ? parseFloat(item.allocatedAmount) || 0
            : calculatePerformaLineAmount(rate, ratePer, caseContents, reqCases, pktPerUnit);
        const usedAmt = parseFloat(item.usedAmount) || 0;

        totalReq += reqCases;
        totalSub += allocated;

        return {
          productId: item.productId,
          productSnapshot: {
            productCode: item.productSnapshot?.productCode || item.productCode || '',
            productName: item.productSnapshot?.productName || item.productName || 'Product',
            companyName: item.productSnapshot?.companyName || item.companyName || '',
            category: item.productSnapshot?.category || item.category || '',
          },
          requiredCases: reqCases,
          usedCases: usedCases,
          remainingCases: Math.max(0, reqCases - usedCases),
          caseOut: parseFloat(item.caseOut) || usedCases,
          rate: rate,
          pktPerUnit: pktPerUnit,
          ratePer,
          caseContents,
          allocatedAmount: allocated,
          usedAmount: usedAmt,
          remainingAmount: Math.max(0, allocated - usedAmt),
        };
      });

      const totalUsed = existing.products.reduce((acc: number, p: any) => acc + (p.usedCases || 0), 0);
      existing.totalRequiredCases = totalReq;
      existing.totalUsedCases = totalUsed;
      existing.totalRemainingCases = Math.max(0, totalReq - totalUsed);
      existing.subtotal = Number(totalSub.toFixed(2));

      if (existing.totalRemainingCases > 0 && existing.status === 'COMPLETED') {
        existing.status = totalUsed > 0 ? 'PARTIALLY_USED' : 'ACTIVE';
      }
    }

    // Recalculate discount, packing, tax, totalAllocatedAmount
    const subtotalAmt = existing.subtotal !== undefined ? existing.subtotal : (existing.products || []).reduce((s, p) => s + (p.allocatedAmount || 0), 0);
    const cleanDisc = String(existing.discount || '0').trim();
    const discNum = parseFloat(cleanDisc) || 0;
    let discountAmt = 0;
    if (discNum > 0) {
      if (cleanDisc.endsWith('%') || discNum <= 100) {
        discountAmt = (subtotalAmt * discNum) / 100;
      } else {
        discountAmt = discNum;
      }
    }
    discountAmt = Number(discountAmt.toFixed(2));
    const baseAfterDiscount = Math.max(0, subtotalAmt - discountAmt);

    const cleanPack = String(existing.packing || '0').trim();
    const packNum = parseFloat(cleanPack) || 0;
    let packingAmt = 0;
    if (packNum > 0) {
      if (cleanPack.endsWith('%') || packNum <= 100) {
        packingAmt = (baseAfterDiscount * packNum) / 100;
      } else {
        packingAmt = packNum;
      }
    }
    packingAmt = Number(packingAmt.toFixed(2));

    const cleanTax = String(existing.tax || '0').trim();
    const taxNum = parseFloat(cleanTax.replace(/[^0-9.]/g, '')) || 0;
    const taxBasePerCase = await getConfiguredTaxBasePerCase();
    let taxAmt = 0;
    if (taxNum > 0) {
      if (cleanTax.includes('%') || taxNum <= 100) {
        const totalCases = existing.products.reduce((sum, p) => sum + (parseFloat(String(p.requiredCases)) || 0), 0);
        taxAmt = (taxBasePerCase * totalCases * taxNum) / 100;
      } else {
        taxAmt = taxNum;
      }
    }
    taxAmt = Number(taxAmt.toFixed(2));

    const finalAlloc = Math.max(0, Number((subtotalAmt - discountAmt + packingAmt + taxAmt).toFixed(2)));

    existing.discountAmount = discountAmt;
    existing.packingAmount = packingAmt;
    existing.taxAmount = taxAmt;
    existing.taxBasePerCase = taxBasePerCase;
    existing.totalAllocatedAmount = finalAlloc;
    existing.totalRemainingAmount = Math.max(0, Number((finalAlloc - existing.totalUsedAmount).toFixed(2)));

    // Derive combined company names if products have companies
    if (existing.products && existing.products.length > 0) {
      const uniqueCompanies = Array.from(
        new Set(
          existing.products
            .map((p) => p.productSnapshot?.companyName?.trim())
            .filter((c): c is string => typeof c === 'string' && c.length > 0 && c.toLowerCase() !== 'general')
        )
      );
      if (uniqueCompanies.length > 0) {
        existing.companyName = uniqueCompanies.join(', ');
        if (existing.customerSnapshot) {
          existing.customerSnapshot.companyName = existing.companyName;
        }
      }
    }

    await existing.save();

    res.status(200).json({ success: true, data: existing });
  } catch (error) {
    next(error);
  }
};

export const cancelPerforma = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (req.headers['x-user-role'] === 'user') {
      res.status(403).json({ success: false, error: 'Access denied. Customers are not allowed to cancel performas.' });
      return;
    }
    const { id } = req.params;
    const performa = await Performa.findById(id);
    if (!performa) {
      res.status(404).json({ success: false, error: 'Performa record not found' });
      return;
    }

    performa.status = 'CANCELLED';
    await performa.save();

    await PerformaAudit.create({
      customerId: performa.customerId,
      customerName: performa.customerSnapshot.name,
      performaId: performa._id,
      performaNumber: performa.performaNumber,
      amount: performa.remainingAdvanceAmount,
      type: 'PERFORMA_CANCELLED',
      date: new Date().toISOString().split('T')[0],
      reference: `Cancellation of Performa ${performa.performaNumber}`,
      notes: 'Performa cancelled by user',
      createdBy: 'Admin',
    });

    res.status(200).json({ success: true, message: 'Performa cancelled successfully', data: performa });
  } catch (error) {
    next(error);
  }
};

export const deletePerforma = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userRole = ((req.headers['x-user-role'] as string) || '').toLowerCase();
    if (userRole === 'user') {
      res.status(403).json({ success: false, error: 'Access denied. Customers are not allowed to delete performas.' });
      return;
    }
    const { id } = req.params;
    const performa = await Performa.findById(id);
    if (!performa) {
      res.status(404).json({ success: false, error: 'Performa record not found' });
      return;
    }

    // Customer online orders can only be deleted by Superadmin
    const isCustomerOrder =
      performa.createdBy === 'Customer Order' ||
      (performa.notes && /Customer Online Order/i.test(performa.notes));

    if (userRole === 'admin' && isCustomerOrder) {
      res.status(403).json({
        success: false,
        error: 'Customer online order performas can only be deleted by Superadmin.',
      });
      return;
    }

    await PerformaAudit.deleteMany({ performaId: performa._id });
    await Performa.findByIdAndDelete(id);

    res.status(200).json({ success: true, message: 'Performa deleted successfully', data: {} });
  } catch (error) {
    next(error);
  }
};

export const addCustomerAdvance = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    if (req.headers['x-user-role'] === 'user') {
      res.status(403).json({ success: false, error: 'Access denied. Customers are not allowed to add advances.' });
      return;
    }
    const { customerId, customerName, amount, date, paymentMode, reference, notes, createdBy = 'Admin' } = req.body;
    const parsedAmount = parseFloat(String(amount).replace(/,/g, '')) || 0;
    if (parsedAmount <= 0) {
      res.status(400).json({ success: false, error: 'Valid advance amount greater than 0 is required' });
      return;
    }

    const query: any = {};
    if (customerId && mongoose.Types.ObjectId.isValid(customerId)) {
      query.customerId = customerId;
    } else if (customerName) {
      query['customerSnapshot.name'] = { $regex: new RegExp(`^${escapeRegex(customerName.trim())}$`, 'i') };
    }

    const performa = await Performa.findOne(query).sort({ createdAt: -1 });
    if (performa) {
      performa.advanceAmount = Number(((performa.advanceAmount || 0) + parsedAmount).toFixed(2));
      performa.remainingAdvanceAmount = Number(((performa.remainingAdvanceAmount || 0) + parsedAmount).toFixed(2));
      await performa.save();
    }

    const auditEntry = await PerformaAudit.create({
      customerId: performa?.customerId,
      customerName: customerName || performa?.customerSnapshot?.name || 'General',
      performaId: performa?._id,
      performaNumber: performa?.performaNumber || '',
      amount: parsedAmount,
      type: 'ADVANCE_RECEIVED',
      date: date || new Date().toISOString().split('T')[0],
      paymentMode: paymentMode || 'Bank',
      reference: reference || 'Performa Advance',
      notes: notes || 'Performa Advance',
      createdBy,
    });

    res.status(201).json({
      success: true,
      message: 'Advance credit added successfully',
      data: auditEntry,
      masterPerforma: performa,
    });
  } catch (error: any) {
    next(error);
  }
};

export const getCustomerSummaryEndpoint = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const customerId = String(req.params.customerId || '');
    const summary = await getCustomerPerformaSummary(customerId);
    res.status(200).json({
      success: true,
      data: summary,
    });
  } catch (error) {
    next(error);
  }
};

export const getCustomerAuditHistory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const customerId = String(req.params.customerId || '');
    let customer: any = null;
    if (mongoose.Types.ObjectId.isValid(customerId)) {
      customer = await Customer.findById(customerId);
    }
    if (!customer) {
      customer = await Customer.findOne({
        name: { $regex: new RegExp(`^${escapeRegex(customerId.trim())}$`, 'i') },
      });
    }

    const query: any = {};
    if (customer) {
      query.$or = [{ customerId: customer._id }, { customerName: customer.name }];
    } else {
      query.customerName = { $regex: new RegExp(`^${escapeRegex(customerId.trim())}$`, 'i') };
    }

    const audits = await PerformaAudit.find(query).sort({ date: -1, createdAt: -1 });
    res.status(200).json({ success: true, count: audits.length, data: audits });
  } catch (error) {
    next(error);
  }
};

export const getPendingCasesEndpoint = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { search, companyName, customerName } = req.query;

    const data = await calculatePendingCasesData({
      search: typeof search === 'string' ? search : undefined,
      companyName: typeof companyName === 'string' ? companyName : undefined,
      customerName: typeof customerName === 'string' ? customerName : undefined,
    });


    res.status(200).json({
      success: true,
      summary: {
        totalPendingCases: data.grandTotalPendingCases,
        totalPendingAmount: data.grandTotalPendingAmount,
        totalCustomersWithPending: data.customerCases.length,
        totalCompaniesWithPending: data.companyCases.length,
      },
      customerCases: data.customerCases,
      companyCases: data.companyCases,
    });
  } catch (error: any) {
    next(error);
  }
};
