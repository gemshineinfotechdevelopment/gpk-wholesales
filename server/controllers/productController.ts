import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Product } from '../models/Product';

export const getProducts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { company } = req.query;
    const query: any = {};
    const hasCompanyFilter = Boolean(
      company && typeof company === 'string' && company.trim() && company.trim().toUpperCase() !== 'ALL'
    );
    if (hasCompanyFilter) {
      const escaped = String(company).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.company = { $regex: new RegExp(`^${escaped}$`, 'i') };
    }
    const products = await Product.find(query).sort({ slNo: 1, createdAt: 1, _id: 1 });
    res.status(200).json({ success: true, count: products.length, data: products });
  } catch (error) {
    next(error);
  }
};

export const getProductById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      res.status(404).json({ success: false, error: 'Product not found' });
      return;
    }
    res.status(200).json({ success: true, data: product });
  } catch (error) {
    next(error);
  }
};

/**
 * Returns the next available serial number scoped to a company (or general products if empty).
 */
const getNextSlNoForCompany = async (companyName: string): Promise<number> => {
  const trimmed = (companyName || '').trim();
  const filter: any = trimmed
    ? { company: { $regex: new RegExp(`^${trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } }
    : { $or: [{ company: '' }, { company: { $exists: false } }] };

  const lastProduct = await Product.findOne(filter).sort({ slNo: -1 }).select('slNo').lean();
  const maxSlNo = lastProduct && typeof lastProduct.slNo === 'number' ? lastProduct.slNo : 0;
  return maxSlNo + 1;
};

export const createProduct = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const providedSlNo = Number(req.body.slNo);
    const slNo =
      Number.isFinite(providedSlNo) && providedSlNo > 0
        ? providedSlNo
        : await getNextSlNoForCompany(req.body.company || '');

    const product = await Product.create({
      ...req.body,
      slNo,
    });
    res.status(201).json({ success: true, data: product });
  } catch (error) {
    next(error);
  }
};

export const updateProduct = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const product = await Product.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!product) {
      res.status(404).json({ success: false, error: 'Product not found' });
      return;
    }
    res.status(200).json({ success: true, data: product });
  } catch (error) {
    next(error);
  }
};

export const deleteProduct = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) {
      res.status(404).json({ success: false, error: 'Product not found' });
      return;
    }
    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    next(error);
  }
};

export const bulkCreateProducts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { company, products } = req.body;
    const items = Array.isArray(products) ? products : (Array.isArray(req.body) ? req.body : []);

    if (!items || items.length === 0) {
      res.status(400).json({ success: false, error: 'No products provided for bulk upload' });
      return;
    }

    const validItems = items.filter((item: any) => String(item.name || '').trim().length > 0);
    if (validItems.length === 0) {
      res.status(400).json({ success: false, error: 'No valid products with names found' });
      return;
    }

    const fallbackNextByCompany = new Map<string, number>();

    const toInsert = [];
    for (const item of validItems) {
      const targetCompany = (item.company || company || '').trim();
      const companyKey = targetCompany.toLowerCase();

      const cleanSlMatch = String(item.slNo ?? '').trim().match(/\d+/);
      const parsedSlNo = cleanSlMatch ? parseInt(cleanSlMatch[0], 10) : NaN;
      let finalSlNo: number;
      if (Number.isFinite(parsedSlNo) && parsedSlNo > 0) {
        finalSlNo = parsedSlNo;
      } else {
        if (!fallbackNextByCompany.has(companyKey)) {
          fallbackNextByCompany.set(companyKey, await getNextSlNoForCompany(targetCompany));
        }
        finalSlNo = fallbackNextByCompany.get(companyKey)!;
        fallbackNextByCompany.set(companyKey, finalSlNo + 1);
      }

      toInsert.push({
        slNo: finalSlNo,
        name: String(item.name || '').trim(),
        code: item.code ? String(item.code).trim() : '',
        category: item.category ? String(item.category).trim() : '',
        rate: Number(item.rate) || 0,
        pktUnit: item.pktUnit !== undefined && item.pktUnit !== null ? String(item.pktUnit).trim() : '1',
        ratePer: item.ratePer ? String(item.ratePer).trim() : '',
        caseContents: item.caseContents ? String(item.caseContents).trim() : '',
        caseCount: Number(item.caseCount ?? item.case ?? item.cases) || 0,
        company: targetCompany,
      });
    }

    const created = await Product.insertMany(toInsert);
    res.status(201).json({ success: true, count: created.length, data: created });
  } catch (error) {
    next(error);
  }
};

export const bulkDeleteProducts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const rawIds = req.body?.ids;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      res.status(400).json({ success: false, error: 'No product IDs provided for deletion' });
      return;
    }

    const validIds = Array.from(
      new Set(
        rawIds
          .map((id: any) => String(id || '').trim())
          .filter((id: string) => mongoose.Types.ObjectId.isValid(id))
      )
    );

    if (validIds.length === 0) {
      res.status(400).json({ success: false, error: 'No valid product IDs provided for deletion' });
      return;
    }

    const result = await Product.deleteMany({ _id: { $in: validIds } });
    res.status(200).json({ success: true, deletedCount: result.deletedCount || 0 });
  } catch (error) {
    next(error);
  }
};
