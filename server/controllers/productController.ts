import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Product } from '../models/Product';

/**
 * Ensures all products have contiguous 1, 2, 3... serial numbers without gaps.
 */
const resequenceProductSlNos = async (): Promise<void> => {
  const allProducts = await Product.find({}, '_id slNo')
    .sort({ slNo: 1, createdAt: 1, _id: 1 })
    .lean();

  const ops: any[] = [];
  allProducts.forEach((prod: any, idx: number) => {
    const expected = idx + 1;
    if (prod.slNo !== expected) {
      ops.push({
        updateOne: {
          filter: { _id: prod._id },
          update: { $set: { slNo: expected } },
        },
      });
    }
  });

  if (ops.length > 0) {
    await Product.bulkWrite(ops);
  }
};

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
    let products = await Product.find(query).sort({ slNo: 1, createdAt: 1, _id: 1 });
    if (!hasCompanyFilter && products.some((p, idx) => p.slNo !== idx + 1)) {
      await resequenceProductSlNos();
      products = await Product.find(query).sort({ slNo: 1, createdAt: 1, _id: 1 });
    }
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

export const createProduct = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await resequenceProductSlNos();
    const count = await Product.countDocuments();
    const product = await Product.create({
      ...req.body,
      slNo: count + 1,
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
    await resequenceProductSlNos();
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

    await resequenceProductSlNos();
    let currentSlNo = await Product.countDocuments();

    const toInsert = validItems.map((item: any) => {
      currentSlNo++;
      return {
        slNo: currentSlNo,
        name: String(item.name || '').trim(),
        code: item.code ? String(item.code).trim() : '',
        category: item.category ? String(item.category).trim() : '',
        rate: Number(item.rate) || 0,
        pktUnit: item.pktUnit !== undefined && item.pktUnit !== null ? String(item.pktUnit).trim() : '1',
        ratePer: item.ratePer ? String(item.ratePer).trim() : '',
        caseContents: item.caseContents ? String(item.caseContents).trim() : '',
        caseCount: Number(item.caseCount ?? item.case ?? item.cases) || 0,
        company: (item.company || company || '').trim(),
      };
    });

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
    await resequenceProductSlNos();
    res.status(200).json({ success: true, deletedCount: result.deletedCount || 0 });
  } catch (error) {
    next(error);
  }
};
