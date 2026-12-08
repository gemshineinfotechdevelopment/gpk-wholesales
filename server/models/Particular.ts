import mongoose, { Schema, Document } from 'mongoose';

export interface IParticularProductItem {
  slNo?: number | string;
  category?: string;
  particular: string;
  quantity: string;
  rate: string;
  pktUnit: string;
  ratePer?: string;
  caseContents?: string;
  amount: string;
  isAdditional?: boolean;
  companyName?: string;
}

export interface IParticular extends Document {
  customerName: string;
  phone?: string;
  preparedBy?: string;
  caseCount: string;
  companyName?: string;
  discount: string;
  transport: string;
  packing: string;
  billNo: string;
  tax: string;
  taxBasePerCase?: number;
  amount: string;
  total: string;
  date: string;
  pdfData?: string;
  pdfName?: string;
  pdfPublicId?: string;
  products: IParticularProductItem[];
  performaId?: mongoose.Types.ObjectId | string;
  performaNumber?: string;
  totalCustomerCases?: number;
  deliveredCaseCount?: number;
  pendingCaseCount?: number;
  createdAt: Date;
  updatedAt: Date;
}

const ParticularProductItemSchema: Schema = new Schema({
  slNo: { type: Schema.Types.Mixed, default: '' },
  category: { type: String, default: '', trim: true },
  particular: { type: String, required: true },
  quantity: { type: String, default: '' },
  rate: { type: String, default: '' },
  pktUnit: { type: String, default: '' },
  ratePer: { type: String, default: '', trim: true },
  caseContents: { type: String, default: '', trim: true },
  amount: { type: String, default: '' },
  isAdditional: { type: Boolean, default: false },
  companyName: { type: String, default: '', trim: true },
});

const ParticularSchema: Schema = new Schema(
  {
    customerName: { type: String, required: true, trim: true },
    phone: { type: String, default: '', trim: true },
    preparedBy: { type: String, default: '', trim: true },
    caseCount: { type: String, default: '0' },
    companyName: { type: String, default: '', trim: true },
    discount: { type: String, default: '' },
    transport: { type: String, default: '' },
    packing: { type: String, default: '' },
    billNo: { type: String, required: true, trim: true },
    tax: { type: String, default: '' },
    taxBasePerCase: { type: Number, default: 2500 },
    amount: { type: String, default: '0.00' },
    total: { type: String, default: '0.00' },
    date: { type: String, required: true },
    pdfData: { type: String, default: '' },
    pdfName: { type: String, default: '' },
    pdfPublicId: { type: String, default: '' },
    performaId: { type: Schema.Types.ObjectId, ref: 'Performa', default: null },
    performaNumber: { type: String, default: '', trim: true },
    totalCustomerCases: { type: Number, default: 0 },
    deliveredCaseCount: { type: Number, default: 0 },
    pendingCaseCount: { type: Number, default: 0 },
    products: [ParticularProductItemSchema],
  },
  { timestamps: true }
);

export const Particular = mongoose.model<IParticular>('Particular', ParticularSchema);
