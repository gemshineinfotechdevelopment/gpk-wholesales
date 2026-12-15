import { useState, useEffect, type FC, useMemo } from 'react';
import {
  Box,
  Typography,
  Button,
  Paper,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  IconButton,
  Tooltip,
  CircularProgress,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Snackbar,
  Alert,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  InputAdornment,
  Card,
  CardContent,
  Autocomplete,
  Badge,
} from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import ModeEditOutlineRoundedIcon from '@mui/icons-material/ModeEditOutlineRounded';
import ShoppingBagRoundedIcon from '@mui/icons-material/ShoppingBagRounded';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import { PerformasApi, CustomersApi, CompaniesApi, ProductsApi, OrdersApi, getStoredTaxBasePerCase } from '../services/api';
import { exportRowsToExcel } from '../utils/excelUtils';
import { PerformaPrintModal } from './PerformaPrintModal';
import { SuperadminOrdersModal } from './SuperadminOrdersModal';
import type { PerformaPrintData } from './PerformaPrintTemplate';
import { sharePerformaOnWhatsApp, shareAllPerformasOnWhatsApp } from '../utils/whatsappUtils';
import { calculatePerformaLineAmount, focusProductInput, onEnterKey, parseNumericFromText } from '../utils/performaUtils';

// Helper to determine if a performa date is within the last 3 days compared to current system date
const isWithinLast3Days = (dateStr?: string, createdAt?: string | Date): boolean => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let targetDate: Date | null = null;

  if (dateStr && typeof dateStr === 'string' && dateStr.trim() !== '') {
    const trimmed = dateStr.trim();
    const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmy) {
      const day = parseInt(dmy[1], 10);
      const month = parseInt(dmy[2], 10) - 1;
      const year = parseInt(dmy[3], 10);
      targetDate = new Date(year, month, day);
    } else {
      const ymd = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
      if (ymd) {
        const year = parseInt(ymd[1], 10);
        const month = parseInt(ymd[2], 10) - 1;
        const day = parseInt(ymd[3], 10);
        targetDate = new Date(year, month, day);
      } else {
        const d = new Date(trimmed);
        if (!isNaN(d.getTime())) {
          targetDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        }
      }
    }
  }

  if (!targetDate && createdAt) {
    const d = new Date(createdAt);
    if (!isNaN(d.getTime())) {
      targetDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
  }

  if (!targetDate) return false;

  const diffMs = today.getTime() - targetDate.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  return diffDays >= 0 && diffDays <= 3;
};

interface EditProductItem {
  id: string;
  productId?: string;
  productCode: string;
  productName: string;
  companyName: string;
  category: string;
  ratePer?: string;
  caseContents?: string;
  requiredCases: number | string;
  usedCases?: number;
  remainingCases?: number;
  rate: number | string;
  pktPerUnit: number | string;
  allocatedAmount: number | string;
}

interface AllPerformaPageProps {
  onAddNewPerforma?: () => void;
  onEditPerforma?: (performa: any) => void;
  onSelectCustomerForBill?: (customerName: string, subTab?: any) => void;
  customerFilter?: string;
  userRole?: 'superadmin' | 'admin' | 'user';
}

export const AllPerformaPage: FC<AllPerformaPageProps> = ({
  onAddNewPerforma,
  onEditPerforma,
  onSelectCustomerForBill,
  customerFilter,
  userRole = 'superadmin',
}) => {
  const [performas, setPerformas] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [customers, setCustomers] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [availableProducts, setAvailableProducts] = useState<any[]>([]);

  // Filters State
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCustomerFilter, setSelectedCustomerFilter] = useState<string>(() => customerFilter || 'ALL');
  const [selectedCompanyFilter, setSelectedCompanyFilter] = useState<string>('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('ALL');
  const [selectedSourceFilter, setSelectedSourceFilter] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // Sorting State
  const [sortBy, setSortBy] = useState<string>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Modals State
  const [selectedPerformaForView, setSelectedPerformaForView] = useState<any | null>(null);
  const [viewModalOpen, setViewModalOpen] = useState<boolean>(false);
  const [viewLoading, setViewLoading] = useState<boolean>(false);

  const [selectedPerformaForPrint, setSelectedPerformaForPrint] = useState<PerformaPrintData | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState<boolean>(false);

  // Customer Orders Modal & Counter State
  const [customerOrdersOpen, setCustomerOrdersOpen] = useState<boolean>(false);
  const [pendingOrdersCount, setPendingOrdersCount] = useState<number>(0);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  const fetchPendingOrdersCount = () => {
    if (userRole !== 'user') {
      OrdersApi.getAll()
        .then((orders) => {
          const pending = (orders || []).filter((o: any) => o.status === 'PENDING').length;
          setPendingOrdersCount(pending);
        })
        .catch(() => { });
    }
  };

  useEffect(() => {
    fetchPendingOrdersCount();
  }, [userRole]);

  // Edit Performa Modal State
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [editLoading, setEditLoading] = useState<boolean>(false);
  const [editPerformaId, setEditPerformaId] = useState<string>('');
  const [editPerformaNumber, setEditPerformaNumber] = useState<string>('');
  const [editCompanyName, setEditCompanyName] = useState<string>('');
  const [editCustomerName, setEditCustomerName] = useState<string>('');
  const [editCustomerPhone, setEditCustomerPhone] = useState<string>('');
  const [editCustomerAddress, setEditCustomerAddress] = useState<string>('');
  const [editCustomerGst, setEditCustomerGst] = useState<string>('');
  const [editDate, setEditDate] = useState<string>('');
  const [editAdvanceAmount, setEditAdvanceAmount] = useState<string>('0');
  const [editStatus, setEditStatus] = useState<string>('ACTIVE');
  const [editNotes, setEditNotes] = useState<string>('');
  const [editDiscount, setEditDiscount] = useState<string>('');
  const [editPacking, setEditPacking] = useState<string>('');
  const [editTax, setEditTax] = useState<string>('');
  const [editProducts, setEditProducts] = useState<EditProductItem[]>([]);

  // Edit Modal - Add Row sub-form
  const [newRowProductObj, setNewRowProductObj] = useState<any | null>(null);
  const [newRowCategory, setNewRowCategory] = useState<string>('');
  const [newRowProductName, setNewRowProductName] = useState<string>('');
  const [newRowProductCode, setNewRowProductCode] = useState<string>('');
  const [newRowProductCompany, setNewRowProductCompany] = useState<string>('');
  const [newRowCases, setNewRowCases] = useState<string>('');
  const [newRowRate, setNewRowRate] = useState<string>('');
  const [newRowRatePer, setNewRowRatePer] = useState<string>('');
  const [newRowCaseContents, setNewRowCaseContents] = useState<string>('');
  const [newRowPktUnit, setNewRowPktUnit] = useState<string>('1');

  // Extra Quantity Dialog State
  const [extraQtyDialog, setExtraQtyDialog] = useState<{
    open: boolean;
    targetId: string;
    productName: string;
    companyName: string;
    existingCases: number;
    extraCases: number | string;
    rate: number;
    ratePer?: string;
    caseContents?: string;
    pktUnit: number;
    mode: 'button' | 'duplicate_detected';
    pendingNewRow?: EditProductItem;
  }>({
    open: false,
    targetId: '',
    productName: '',
    companyName: '',
    existingCases: 0,
    extraCases: '',
    rate: 0,
    ratePer: '',
    caseContents: '',
    pktUnit: 1,
    mode: 'button',
  });

  // Toast State
  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' | 'info' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  // Load Performas, Customers, Companies, and Products
  const fetchPerformas = async (queryOverride?: string) => {
    try {
      setLoading(true);
      const effectiveCustomer = userRole === 'user' ? (customerFilter || selectedCustomerFilter) : selectedCustomerFilter;
      if (userRole === 'user' && (!effectiveCustomer || effectiveCustomer === 'ALL')) {
        setPerformas([]);
        setLoading(false);
        return;
      }
      const currentSearch = queryOverride !== undefined ? queryOverride : searchQuery;
      const res = await PerformasApi.getAll({
        customerName: effectiveCustomer,
        companyName: selectedCompanyFilter,
        status: selectedStatusFilter,
        source: selectedSourceFilter !== 'ALL' ? selectedSourceFilter : undefined,
        search: currentSearch.trim() || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        sortBy,
        sortOrder,
      });

      if (Array.isArray(res)) {
        setPerformas(res);
      } else if (res && res.data) {
        setPerformas(res.data);
        if (res.summary) setSummary(res.summary);
      }
    } catch (err: any) {
      console.error('Failed to load Performas:', err);
      setToast({ open: true, message: err?.message || 'Failed to load Performas', severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([
      CustomersApi.getAll().catch(() => []),
      CompaniesApi.getAll().catch(() => []),
      ProductsApi.getAll().catch(() => []),
    ]).then(([custList, compList, prodList]) => {
      setCustomers(custList || []);
      setCompanies(compList || []);
      setAvailableProducts(prodList || []);
    });
  }, []);

  useEffect(() => {
    if (customerFilter) {
      setSelectedCustomerFilter(customerFilter);
    }
  }, [customerFilter]);

  // Debounced search on typing or immediate fetch on filter changes
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPerformas();
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery, selectedCustomerFilter, selectedCompanyFilter, selectedStatusFilter, selectedSourceFilter, startDate, endDate, sortBy, sortOrder]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchPerformas();
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedCustomerFilter(customerFilter || 'ALL');
    setSelectedCompanyFilter('ALL');
    setSelectedStatusFilter('ALL');
    setSelectedSourceFilter('ALL');
    setStartDate('');
    setEndDate('');
    setSortBy('date');
    setSortOrder('desc');
    fetchPerformas('');
  };

  const handleSortRequest = (column: string) => {
    if (sortBy === column) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortOrder(column === 'date' || column === 'advance' || column === 'cases' ? 'desc' : 'asc');
    }
  };

  // View Performa Details Dialog
  const handleOpenViewModal = async (id: string) => {
    try {
      setViewLoading(true);
      setViewModalOpen(true);
      const res = await PerformasApi.getById(id);
      setSelectedPerformaForView(res);
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to load details', severity: 'error' });
    } finally {
      setViewLoading(false);
    }
  };

  // Open Print Modal
  const handleOpenPrintModal = async (performa: any) => {
    let fullPerforma = performa;
    if (performa._id && (!performa.customerBills || performa.customerBills.length === 0 || performa.totalAdvanceReceived === undefined)) {
      try {
        const res = await PerformasApi.getById(performa._id);
        if (res) fullPerforma = { ...performa, ...res };
      } catch (err) {
        console.warn('Failed to load full performa for print:', err);
      }
    }

    const advAmt = Number(fullPerforma.advanceAmount) || 0;
    const totalAvail = advAmt;
    const usedAmt = 0;
    const remAmt = advAmt;
    const balAmt = Math.max(0, (fullPerforma.totalAllocatedAmount || 0) - advAmt);
    const initAdv = advAmt;
    const addlCred = 0;
    const bills = fullPerforma.customerBills || [];

    const printData: PerformaPrintData = {
      ...fullPerforma,
      performaNumber: fullPerforma.performaNumber,
      companyName: fullPerforma.companyName || fullPerforma.customerSnapshot?.companyName,
      date: fullPerforma.date,
      customerSnapshot: fullPerforma.customerSnapshot,
      advanceAmount: totalAvail,
      initialAdvance: initAdv,
      additionalCredits: addlCred,
      totalAdvanceReceived: totalAvail,
      totalAvailableAmount: totalAvail,
      advanceUsedAmount: usedAmt,
      usedAmount: usedAmt,
      remainingAdvanceAmount: remAmt,
      balanceAmount: balAmt,
      performaRemainingAmount: fullPerforma.performaRemainingAmount !== undefined
        ? fullPerforma.performaRemainingAmount
        : Math.max(0, (fullPerforma.totalAllocatedAmount || 0) - totalAvail),
      customerPendingAmount: fullPerforma.customerPendingAmount !== undefined
        ? fullPerforma.customerPendingAmount
        : (balAmt < 0 ? Math.abs(balAmt) : 0),
      customerBills: bills,
      products: (fullPerforma.products || []).map((p: any) => ({
        productCode: p.productSnapshot?.productCode || p.productCode,
        productName: p.productSnapshot?.productName || p.productName,
        companyName: p.productSnapshot?.companyName || p.companyName,
        category: p.productSnapshot?.category || p.category,
        ratePer: p.ratePer || p.productSnapshot?.ratePer || '',
        caseContents: p.caseContents || p.productSnapshot?.caseContents || '',
        requiredCases: p.requiredCases,
        usedCases: p.usedCases,
        remainingCases: p.remainingCases,
        rate: p.rate,
        pktPerUnit: p.pktPerUnit || 1,
        allocatedAmount: p.allocatedAmount,
      })),
      totalRequiredCases: fullPerforma.totalRequiredCases,
      totalUsedCases: fullPerforma.totalUsedCases,
      totalRemainingCases: fullPerforma.totalRemainingCases,
      subtotal: fullPerforma.subtotal,
      discount: fullPerforma.discount,
      discountAmount: fullPerforma.discountAmount,
      packing: fullPerforma.packing,
      packingAmount: fullPerforma.packingAmount,
      tax: fullPerforma.tax,
      taxAmount: fullPerforma.taxAmount,
      totalAllocatedAmount: fullPerforma.totalAllocatedAmount,
      totalUsedAmount: fullPerforma.totalUsedAmount || usedAmt,
      totalRemainingAmount: fullPerforma.totalRemainingAmount,
      status: fullPerforma.status,
      notes: fullPerforma.notes,
    };
    setSelectedPerformaForPrint(printData);
    setPrintModalOpen(true);
  };

  // Open Edit Performa Modal
  const handleOpenEditModal = async (performa: any) => {
    if (userRole === 'user') return;
    const isCustomerOrder =
      performa.createdBy === 'Customer Order' ||
      (performa.notes && /Customer Online Order/i.test(performa.notes));
    if (userRole === 'admin' && isCustomerOrder) {
      setToast({
        open: true,
        message: 'Customer Online Order performas can only be edited by Superadmin.',
        severity: 'info',
      });
      return;
    }
    try {
      setEditLoading(true);
      setEditModalOpen(true);
      const res = await PerformasApi.getById(performa._id);
      const data = res || performa;

      setEditPerformaId(data._id);
      setEditPerformaNumber(data.performaNumber || '');
      setEditCompanyName(data.companyName || data.customerSnapshot?.companyName || '');
      setEditCustomerName(data.customerSnapshot?.name || '');
      setEditCustomerPhone((data.customerSnapshot?.phone || '').replace(/\D/g, '').slice(0, 10));
      setEditCustomerAddress(data.customerSnapshot?.address || '');
      setEditCustomerGst((data.customerSnapshot?.gst || '').toUpperCase());
      setEditDate(data.date || '');
      setEditAdvanceAmount(String(data.advanceAmount || 0));
      setEditStatus(data.status || 'ACTIVE');
      setEditNotes(data.notes || '');
      setEditDiscount(data.discount !== undefined ? String(data.discount) : '');
      setEditPacking(data.packing !== undefined ? String(data.packing) : '');
      setEditTax(data.tax !== undefined ? String(data.tax) : '');

      const loadedProducts: EditProductItem[] = (data.products || []).map((p: any, idx: number) => {
        const rp = p.ratePer || p.productSnapshot?.ratePer || '';
        const cc = p.caseContents || p.productSnapshot?.caseContents || '';
        return {
          id: p._id || String(idx) + '-' + Date.now(),
          productId: p.productId,
          productCode: p.productSnapshot?.productCode || p.productCode || '',
          productName: p.productSnapshot?.productName || p.productName || 'Product',
          companyName: p.productSnapshot?.companyName || p.companyName || data.companyName || '',
          category: p.productSnapshot?.category || p.category || '',
          ratePer: rp,
          caseContents: cc,
          requiredCases: p.requiredCases || 0,
          usedCases: p.usedCases || 0,
          remainingCases: p.remainingCases || p.requiredCases || 0,
          rate: p.rate || 0,
          pktPerUnit: p.pktPerUnit || 1,
          allocatedAmount:
            p.allocatedAmount ?? calculatePerformaLineAmount(p.rate, rp, cc, p.requiredCases, p.pktPerUnit || 1),
        };
      });

      setEditProducts(loadedProducts);
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to load Performa for edit', severity: 'error' });
      setEditModalOpen(false);
    } finally {
      setEditLoading(false);
    }
  };

  // Edit Modal Product Row actions
  const handleEditProductChange = (
    id: string,
    field: 'requiredCases' | 'rate' | 'pktPerUnit' | 'companyName' | 'productName' | 'category' | 'ratePer' | 'caseContents',
    val: string
  ) => {
    setEditProducts((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: val };
        if (field === 'caseContents') {
          const parsedQty = parseNumericFromText(val);
          if (parsedQty > 0) updated.pktPerUnit = parsedQty;
        }
        updated.allocatedAmount = calculatePerformaLineAmount(
          updated.rate,
          updated.ratePer,
          updated.caseContents,
          updated.requiredCases,
          updated.pktPerUnit
        );
        return updated;
      })
    );
  };

  const handleRemoveEditProductRow = (id: string) => {
    setEditProducts((prev) => prev.filter((p) => p.id !== id));
  };

  // Open Extra Quantity Dialog
  const handleOpenExtraQtyDialog = (item: EditProductItem) => {
    const existingCasesNum = parseFloat(String(item.requiredCases)) || 0;
    const rateNum = parseFloat(String(item.rate)) || 0;
    const pktNum = parseFloat(String(item.pktPerUnit)) || 1;

    setExtraQtyDialog({
      open: true,
      targetId: item.id,
      productName: item.productName,
      companyName: item.companyName || '',
      existingCases: existingCasesNum,
      extraCases: '',
      rate: rateNum,
      ratePer: item.ratePer || '',
      caseContents: item.caseContents || '',
      pktUnit: pktNum,
      mode: 'button',
    });
  };

  // Confirm Extra Quantity Update
  const handleConfirmExtraQty = () => {
    const extraVal = parseFloat(String(extraQtyDialog.extraCases)) || 0;
    if (extraVal <= 0) {
      setToast({ open: true, message: 'Please enter a valid extra quantity > 0', severity: 'error' });
      return;
    }

    const newTotalCases = extraQtyDialog.existingCases + extraVal;

    setEditProducts((prev) =>
      prev.map((p) => {
        if (p.id !== extraQtyDialog.targetId) return p;
        const newAllocated = calculatePerformaLineAmount(
          p.rate,
          p.ratePer,
          p.caseContents,
          newTotalCases,
          p.pktPerUnit
        );
        const used = p.usedCases || 0;
        return {
          ...p,
          requiredCases: newTotalCases,
          remainingCases: Math.max(0, newTotalCases - used),
          allocatedAmount: newAllocated,
        };
      })
    );

    if (extraQtyDialog.mode === 'duplicate_detected') {
      setNewRowProductObj(null);
      setNewRowCategory('');
      setNewRowProductName('');
      setNewRowProductCode('');
      setNewRowCases('');
      setNewRowRate('');
      setNewRowRatePer('');
      setNewRowCaseContents('');
      setNewRowPktUnit('1');
      focusProductInput('all-performa-edit-product-input');
    }

    setToast({
      open: true,
      message: `Added +${extraVal} extra cases to ${extraQtyDialog.productName}. Total Cases: ${newTotalCases} Cases!`,
      severity: 'success',
    });

    setExtraQtyDialog((prev) => ({ ...prev, open: false }));
  };

  const handleAddProductToEditList = () => {
    const trimmed = newRowProductName.trim();
    if (!trimmed) {
      setToast({ open: true, message: 'Please select or type a product name', severity: 'error' });
      return;
    }
    const casesVal = parseFloat(newRowCases) || 0;
    if (casesVal <= 0) {
      setToast({ open: true, message: 'Enter a valid case quantity > 0', severity: 'error' });
      return;
    }
    const rateVal = parseFloat(newRowRate) || 0;
    if (rateVal <= 0) {
      setToast({ open: true, message: 'Enter a valid rate > 0', severity: 'error' });
      return;
    }
    const parsedCaseQty = parseNumericFromText(newRowCaseContents);
    const unitsVal = parsedCaseQty > 0 ? parsedCaseQty : (parseFloat(newRowPktUnit) || 1);
    const allocatedAmt = calculatePerformaLineAmount(
      rateVal,
      newRowRatePer,
      newRowCaseContents,
      casesVal,
      unitsVal
    );
    const rowCompany = newRowProductCompany.trim() || (editCompanyName && editCompanyName.toLowerCase() !== 'general' ? editCompanyName.trim() : '') || '';

    // Check if product already exists in editProducts
    const existingItem = editProducts.find(
      (p) =>
        p.productName.trim().toLowerCase() === trimmed.toLowerCase() &&
        (!rowCompany || !p.companyName || p.companyName.trim().toLowerCase() === rowCompany.toLowerCase())
    );

    const newItem: EditProductItem = {
      id: Date.now().toString(),
      productId: newRowProductObj?._id,
      productCode: newRowProductCode.trim() || `SKU-${Date.now().toString().slice(-4)}`,
      productName: trimmed,
      companyName: rowCompany,
      category: newRowCategory.trim() || newRowProductObj?.category || 'Trading',
      ratePer: newRowRatePer.trim(),
      caseContents: newRowCaseContents.trim(),
      requiredCases: casesVal,
      usedCases: 0,
      remainingCases: casesVal,
      rate: rateVal,
      pktPerUnit: unitsVal,
      allocatedAmount: allocatedAmt,
    };

    if (existingItem) {
      const existingCasesNum = parseFloat(String(existingItem.requiredCases)) || 0;
      setExtraQtyDialog({
        open: true,
        targetId: existingItem.id,
        productName: existingItem.productName,
        companyName: existingItem.companyName || rowCompany,
        existingCases: existingCasesNum,
        extraCases: casesVal,
        rate: rateVal || parseFloat(String(existingItem.rate)) || 0,
        ratePer: existingItem.ratePer || newRowRatePer.trim(),
        caseContents: existingItem.caseContents || newRowCaseContents.trim(),
        pktUnit: unitsVal,
        mode: 'duplicate_detected',
        pendingNewRow: newItem,
      });
      return;
    }

    setEditProducts((prev) => [...prev, newItem]);

    // Reset row inputs
    setNewRowProductObj(null);
    setNewRowCategory('');
    setNewRowProductName('');
    setNewRowProductCode('');
    setNewRowCases('');
    setNewRowRate('');
    setNewRowRatePer('');
    setNewRowCaseContents('');
    setNewRowPktUnit('1');
    focusProductInput('all-performa-edit-product-input');
  };

  // Edit Aggregates
  const editTotalCases = useMemo(() => {
    return editProducts.reduce((sum, p) => sum + (parseFloat(String(p.requiredCases)) || 0), 0);
  }, [editProducts]);

  const editSubtotalAllocated = useMemo(() => {
    return editProducts.reduce((sum, p) => sum + (parseFloat(String(p.allocatedAmount)) || 0), 0);
  }, [editProducts]);

  const editDiscountVal = useMemo(() => {
    if (!editDiscount) return 0;
    const cleanDisc = String(editDiscount).trim();
    const num = parseFloat(cleanDisc) || 0;
    if (num <= 0) return 0;
    if (cleanDisc.endsWith('%') || num <= 100) {
      return (editSubtotalAllocated * num) / 100;
    }
    return num;
  }, [editDiscount, editSubtotalAllocated]);

  const editBaseAfterDiscount = useMemo(() => {
    return Math.max(0, editSubtotalAllocated - editDiscountVal);
  }, [editSubtotalAllocated, editDiscountVal]);

  const editPackingVal = useMemo(() => {
    if (!editPacking) return 0;
    const cleanPack = String(editPacking).trim();
    const num = parseFloat(cleanPack) || 0;
    if (num <= 0) return 0;
    if (cleanPack.endsWith('%') || num <= 100) {
      return (editBaseAfterDiscount * num) / 100;
    }
    return num;
  }, [editPacking, editBaseAfterDiscount]);

  const editTaxVal = useMemo(() => {
    if (!editTax) return 0;
    const cleanTax = String(editTax).trim();
    if (cleanTax === '0') return 0;
    const num = parseFloat(cleanTax.replace(/[^0-9.]/g, '')) || 0;
    if (num <= 0) return 0;
    if (cleanTax.endsWith('%') || num <= 100) {
      return Number(((getStoredTaxBasePerCase() * editTotalCases * num) / 100).toFixed(2));
    }
    return num;
  }, [editTax, editTotalCases]);

  const editFinalTotalAllocated = useMemo(() => {
    const net = Math.max(0, editSubtotalAllocated - editDiscountVal + editPackingVal + editTaxVal);
    return Number(net.toFixed(2));
  }, [editSubtotalAllocated, editDiscountVal, editPackingVal, editTaxVal]);

  // Filter available products in Edit Modal by chosen brand
  const filteredEditModalProducts = useMemo(() => {
    if (!newRowProductCompany || !newRowProductCompany.trim() || newRowProductCompany.trim().toLowerCase() === 'general') {
      return availableProducts;
    }
    const comp = newRowProductCompany.trim().toLowerCase();
    const exactMatches = availableProducts.filter(
      (p: any) => (p.company || p.companyName || '').trim().toLowerCase() === comp
    );
    if (exactMatches.length > 0) return exactMatches;
    return availableProducts.filter((p: any) => {
      const pComp = (p.company || p.companyName || '').trim().toLowerCase();
      return pComp && (pComp.includes(comp) || comp.includes(pComp));
    });
  }, [availableProducts, newRowProductCompany]);

  // Save Performa Changes
  const handleSaveEditPerforma = async () => {
    if (userRole === 'user' || !editPerformaId) return;
    if (editProducts.length === 0) {
      setToast({ open: true, message: 'At least one product item is required', severity: 'error' });
      return;
    }

    try {
      setEditLoading(true);
      const uniqueCompanies = Array.from(
        new Set(
          editProducts
            .map((p) => p.companyName?.trim())
            .filter((c): c is string => Boolean(c) && c.toLowerCase() !== 'general')
        )
      );
      const combinedCompanyName =
        uniqueCompanies.length > 0
          ? uniqueCompanies.join(', ')
          : (editCompanyName && editCompanyName.toLowerCase() !== 'general' ? editCompanyName.trim() : '');

      const cleanPhone = editCustomerPhone.replace(/\D/g, '');
      if (cleanPhone && cleanPhone.length !== 10) {
        setToast({ open: true, message: 'Mobile / Phone number must be exactly 10 digits', severity: 'error' });
        setEditLoading(false);
        return;
      }

      const payload = {
        companyName: combinedCompanyName,
        customerSnapshot: {
          name: editCustomerName.trim(),
          phone: cleanPhone,
          companyName: combinedCompanyName || editCustomerName.trim(),
          address: editCustomerAddress.trim(),
          gst: editCustomerGst.trim().toUpperCase(),
        },
        advanceAmount: parseFloat(String(editAdvanceAmount).replace(/,/g, '')) || 0,
        date: editDate,
        status: editStatus,
        notes: editNotes.trim(),
        discount: editDiscount || '0',
        packing: editPacking || '0',
        tax: editTax || '0',
        products: editProducts.map((p) => ({
          productId: p.productId,
          productSnapshot: {
            productCode: p.productCode,
            productName: p.productName,
            companyName: p.companyName || editCompanyName || 'General',
            category: p.category,
          },
          requiredCases: parseFloat(String(p.requiredCases)) || 0,
          usedCases: p.usedCases || 0,
          rate: parseFloat(String(p.rate)) || 0,
          ratePer: p.ratePer || '',
          caseContents: p.caseContents || '',
          pktPerUnit: parseNumericFromText(p.caseContents) || parseFloat(String(p.pktPerUnit)) || 1,
          allocatedAmount: parseFloat(String(p.allocatedAmount)) || 0,
        })),
      };

      await PerformasApi.update(editPerformaId, payload);
      setToast({ open: true, message: `Performa ${editPerformaNumber} updated successfully!`, severity: 'success' });
      setEditModalOpen(false);
      fetchPerformas();
    } catch (err: any) {
      console.error('Failed to update performa:', err);
      setToast({ open: true, message: err?.message || 'Failed to save changes', severity: 'error' });
    } finally {
      setEditLoading(false);
    }
  };

  // Delete Performa
  const handleDeletePerforma = async (id: string, num: string) => {
    if (userRole === 'user') return;
    if (
      !window.confirm(
        `Are you sure you want to permanently delete Performa ${num}?\n\nThis will also remove all linked audit and ledger entries.`
      )
    )
      return;
    try {
      await PerformasApi.delete(id);
      setToast({ open: true, message: `Performa ${num} deleted successfully`, severity: 'success' });
      fetchPerformas();
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to delete performa', severity: 'error' });
    }
  };

  const isCustomerOrderPerforma = (p: any) =>
    p?.createdBy === 'Customer Order' ||
    (p?.notes && /Customer Online Order/i.test(p.notes));

  const getOrderStatusChip = (orderStatus?: string) => {
    const s = (orderStatus || 'PENDING').toUpperCase();
    switch (s) {
      case 'PENDING':
        return <Chip label="ORDER PLACED" size="small" sx={{ backgroundColor: '#DCFCE7', color: '#15803D', fontWeight: 800, fontSize: '11px', border: '1.5px solid #16A34A' }} />;
      case 'SEEN':
        return <Chip label="SEEN" size="small" sx={{ backgroundColor: '#E0F2FE', color: '#0369A1', fontWeight: 800, fontSize: '11px', border: '1px solid #BAE6FD' }} />;
      case 'VERIFIED':
        return <Chip label="VERIFIED" size="small" sx={{ backgroundColor: '#F3E8FF', color: '#6B21A8', fontWeight: 800, fontSize: '11px', border: '1px solid #E9D5FF' }} />;
      case 'SENT':
        return <Chip label="SENT / DISPATCHED" size="small" sx={{ backgroundColor: '#DBEAFE', color: '#1D4ED8', fontWeight: 800, fontSize: '11px', border: '1px solid #BFDBFE' }} />;
      case 'COMPLETED':
        return <Chip label="COMPLETED" size="small" sx={{ backgroundColor: '#DCFCE7', color: '#166534', fontWeight: 800, fontSize: '11px', border: '1px solid #BBF7D0' }} />;
      case 'REJECTED':
        return <Chip label="REJECTED" size="small" sx={{ backgroundColor: '#FEE2E2', color: '#991B1B', fontWeight: 800, fontSize: '11px', border: '1px solid #FECACA' }} />;
      default:
        return <Chip label={s} size="small" sx={{ fontWeight: 800, fontSize: '11px' }} />;
    }
  };

  const getStatusDropdownValue = (p: any) => {
    const raw = (p?.orderStatus || '').toUpperCase();
    if (['PENDING', 'SEEN', 'VERIFIED', 'SENT', 'COMPLETED', 'REJECTED'].includes(raw)) {
      return raw;
    }
    if (p?.status === 'CANCELLED') return 'REJECTED';
    if (p?.status === 'COMPLETED') return 'COMPLETED';
    return 'PENDING';
  };

  const handleInlineStatusUpdate = async (p: any, newStatus: string) => {
    if (userRole === 'user' || !p?._id) return;
    const isCustOrder = isCustomerOrderPerforma(p);
    try {
      setUpdatingStatusId(p._id);
      if (isCustOrder) {
        const targetOrderId = p.orderId || p._id;
        await OrdersApi.updateStatus(targetOrderId, newStatus as any);
        const nextPfStatus =
          newStatus === 'REJECTED'
            ? 'CANCELLED'
            : p.status === 'CANCELLED'
              ? 'ACTIVE'
              : p.status;
        setPerformas((prev) =>
          prev.map((row) =>
            row._id === p._id
              ? {
                ...row,
                orderStatus: newStatus,
                status: nextPfStatus,
              }
              : row
          )
        );
        if (selectedPerformaForView && selectedPerformaForView._id === p._id) {
          setSelectedPerformaForView((prev: any) =>
            prev ? { ...prev, orderStatus: newStatus, status: nextPfStatus } : null
          );
        }
        fetchPendingOrdersCount();
        setToast({ open: true, message: `Order status updated to ${newStatus}`, severity: 'success' });
      } else {
        const nextPfStatus =
          newStatus === 'REJECTED'
            ? 'CANCELLED'
            : p.status === 'CANCELLED'
              ? 'ACTIVE'
              : p.status;
        await PerformasApi.update(p._id, {
          orderStatus: newStatus,
          ...(nextPfStatus !== p.status ? { status: nextPfStatus } : {}),
        });
        setPerformas((prev) =>
          prev.map((row) =>
            row._id === p._id ? { ...row, orderStatus: newStatus, status: nextPfStatus } : row
          )
        );
        if (selectedPerformaForView && selectedPerformaForView._id === p._id) {
          setSelectedPerformaForView((prev: any) =>
            prev ? { ...prev, orderStatus: newStatus, status: nextPfStatus } : null
          );
        }
        setToast({ open: true, message: `Status updated to ${newStatus}`, severity: 'success' });
      }
    } catch (err: any) {
      console.error('Failed to update status:', err);
      setToast({ open: true, message: err?.message || 'Failed to update status', severity: 'error' });
    } finally {
      setUpdatingStatusId(null);
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3.5 }, maxWidth: '1440px', margin: '0 auto' }}>
      {/* Top Header Card */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          mb: 3,
          borderRadius: '12px',
          border: '1px solid #E2E8F0',
          backgroundColor: '#FFFFFF',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', width: { xs: '100%', sm: 'auto' } }}>
          <Box
            sx={{
              width: 44,
              height: 44,
              borderRadius: '10px',
              backgroundColor: '#F0F9FF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AccountBalanceWalletRoundedIcon sx={{ fontSize: 26, color: '#1D4ED8' }} />
          </Box>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 800, color: '#0F172A', fontSize: '20px' }}>
              All Performas {userRole === 'user' && customerFilter ? `- ${customerFilter}` : ''}
            </Typography>
            <Typography variant="body2" sx={{ color: '#64748B', fontSize: '13px' }}>
              {userRole === 'user'
                ? `Directory of your advance performas and product allocations (${customerFilter || 'My Account'})`
                : 'Directory of customer advance performas, brand allocations, editing, and fulfillment'}
            </Typography>
          </Box>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', width: { xs: '100%', sm: 'auto' } }}>
          {userRole !== 'user' && (
            <Button
              variant="outlined"
              onClick={() => {
                const statusLabels: Record<string, string> = {
                  PENDING: 'ORDER PLACED',
                  SEEN: 'SEEN',
                  VERIFIED: 'VERIFIED',
                  SENT: 'SENT / DISPATCHED',
                  COMPLETED: 'COMPLETED',
                  REJECTED: 'REJECTED',
                };
                const rows = performas.map((p, idx) => {
                  const performaVal = p.totalAllocatedAmount !== undefined ? p.totalAllocatedAmount : (p.performaTotalValue || 0);
                  const advAmt = Number(p.advanceAmount) > 0 ? Number(p.advanceAmount) : (Number(p.totalAdvanceReceived) > 0 ? Number(p.totalAdvanceReceived) : (Number(p.initialAdvance) || 0));
                  const balanceToPay = Math.max(0, performaVal - advAmt);
                  const stCode = getStatusDropdownValue(p);
                  return {
                    'S.No': idx + 1,
                    'Performa No': p.performaNumber || '',
                    'Order Source': isCustomerOrderPerforma(p) ? 'Online Order' : 'Admin',
                    'Date': p.date || '',
                    'Customer Name': p.customerSnapshot?.name || '-',
                    'Company / Brand': p.companyName || p.customerSnapshot?.companyName || '-',
                    'Total Cases': Number(p.totalRequiredCases || p.totalCases || 0),
                    'Performa Value (INR)': Number(performaVal),
                    'Advance Amount (INR)': advAmt,
                    'Balance to Pay (INR)': balanceToPay,
                    'Status': statusLabels[stCode] || stCode,
                  };
                });
                exportRowsToExcel(rows, 'All Performas', 'All_Performas');
              }}
              startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 18 }} />}
              sx={{
                backgroundColor: '#FFFFFF',
                color: '#0F766E',
                borderColor: '#99F6E4',
                fontWeight: 700,
                fontSize: '13px',
                textTransform: 'none',
                borderRadius: '8px',
                px: 1.8,
                '&:hover': {
                  backgroundColor: '#F0FDFA',
                  borderColor: '#0F766E',
                },
              }}
            >
              Export as Excel
            </Button>
          )}
          <Button
            variant="contained"
            disableElevation
            onClick={() => shareAllPerformasOnWhatsApp(performas, 'All Performas Summary', startDate, endDate)}
            startIcon={<WhatsAppIcon sx={{ fontSize: '18px !important', color: '#FFFFFF' }} />}
            sx={{
              backgroundColor: '#25D366',
              color: '#FFFFFF',
              fontWeight: 700,
              fontSize: '13px',
              textTransform: 'none',
              borderRadius: '8px',
              px: 2,
              '&:hover': {
                backgroundColor: '#1EBE5D',
              },
            }}
          >
            Share on WhatsApp
          </Button>
          {/* Customer Orders View Button for Admin & Superadmin */}
          {userRole !== 'user' && (
            <Badge badgeContent={pendingOrdersCount} color="error">
              <Button
                variant="contained"
                disableElevation
                onClick={() => setCustomerOrdersOpen(true)}
                startIcon={<ShoppingBagRoundedIcon sx={{ fontSize: 18 }} />}
                sx={{
                  backgroundColor: '#FEF08A',
                  color: '#854D0E !important',
                  fontSize: '13px',
                  fontWeight: 800,
                  textTransform: 'none',
                  borderRadius: '8px',
                  px: 2,
                  height: '38px',
                  border: '1px solid #FDE047',
                  whiteSpace: 'nowrap',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.06)',
                  '&:hover': { backgroundColor: '#FDE047' },
                }}
              >
                Customer Orders
              </Button>
            </Badge>
          )}

          <IconButton onClick={() => fetchPerformas()} sx={{ border: '1px solid #E2E8F0', borderRadius: '8px' }}>
            <RefreshRoundedIcon sx={{ color: '#475569', fontSize: 20 }} />
          </IconButton>
          {onAddNewPerforma && userRole !== 'user' && (
            <Button
              variant="contained"
              disableElevation
              onClick={onAddNewPerforma}
              startIcon={<AddRoundedIcon />}
              sx={{
                backgroundColor: '#1D4ED8',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '13.5px',
                textTransform: 'none',
                borderRadius: '8px',
                px: 2.5,
                '&:hover': {
                  backgroundColor: '#1E40AF',
                },
              }}
            >
              New Performa
            </Button>
          )}
        </Box>
      </Paper>

      {/* Aggregate Stats Cards */}
      {summary && (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 2, mb: 3 }}>
          <Card elevation={0} sx={{ border: '1px solid #E2E8F0', borderRadius: '10px', backgroundColor: '#FFFFFF' }}>
            <CardContent sx={{ p: '16px !important' }}>
              <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                Total Performas
              </Typography>
              <Typography sx={{ fontSize: '22px', fontWeight: 800, color: '#0F172A', mt: 0.5 }}>
                {summary.totalPerformas || 0}
              </Typography>
            </CardContent>
          </Card>

          <Card elevation={0} sx={{ border: '1px solid #BBF7D0', borderRadius: '10px', backgroundColor: '#F0FDF4' }}>
            <CardContent sx={{ p: '16px !important' }}>
              <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>
                Available Advance (₹)
              </Typography>
              <Typography sx={{ fontSize: '22px', fontWeight: 800, color: '#15803D', mt: 0.5 }}>
                ₹{(summary.totalRemainingAdvance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Typography>
            </CardContent>
          </Card>

          <Card elevation={0} sx={{ border: '1px solid #BFDBFE', borderRadius: '10px', backgroundColor: '#F0F9FF' }}>
            <CardContent sx={{ p: '16px !important' }}>
              <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1D4ED8', textTransform: 'uppercase' }}>
                Total Advance Received
              </Typography>
              <Typography sx={{ fontSize: '22px', fontWeight: 800, color: '#1D4ED8', mt: 0.5 }}>
                ₹{(summary.totalAdvance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Typography>
            </CardContent>
          </Card>

          <Card elevation={0} sx={{ border: '1px solid #E2E8F0', borderRadius: '10px', backgroundColor: '#FFFFFF' }}>
            <CardContent sx={{ p: '16px !important' }}>
              <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                Total Cases
              </Typography>
              <Typography sx={{ fontSize: '22px', fontWeight: 800, color: '#1D4ED8', mt: 0.5 }}>
                {summary.totalRequiredCases || 0}
              </Typography>
            </CardContent>
          </Card>
        </Box>
      )}

      {/* Advanced Filter & Sorting Toolbar */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          mb: 3,
          borderRadius: '12px',
          border: '1px solid #E2E8F0',
          backgroundColor: '#FFFFFF',
        }}
      >
        <Box
          component="form"
          onSubmit={handleSearchSubmit}
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: '1fr',
              sm: '1fr 1fr',
              md: '1.3fr 1fr 1fr 1fr 1fr 1.1fr 0.9fr 0.9fr auto auto',
            },
            gap: 1.5,
            alignItems: 'center',
          }}
        >
          {/* Search Box */}
          <TextField
            label="Search"
            size="small"
            placeholder="Search code, customer, SKU..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <IconButton
                      size="small"
                      type="submit"
                      sx={{ p: 0.3, color: '#1D4ED8' }}
                      title="Search"
                    >
                      <SearchRoundedIcon sx={{ fontSize: 19 }} />
                    </IconButton>
                  </InputAdornment>
                ),
                endAdornment: searchQuery ? (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      onClick={() => {
                        setSearchQuery('');
                        fetchPerformas('');
                      }}
                      sx={{ p: 0.3, color: '#94A3B8' }}
                      title="Clear search"
                    >
                      <CloseRoundedIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </InputAdornment>
                ) : null,
              },
            }}
          />

          {/* Company / Brand Filter Dropdown - Searchable with 7 visible options */}
          <Autocomplete
            size="small"
            fullWidth
            options={['ALL', ...Array.from(new Set(companies.map((c) => c.name).filter(Boolean)))]}
            getOptionLabel={(option) => (option === 'ALL' ? 'All Companies' : option)}
            value={selectedCompanyFilter || 'ALL'}
            onChange={(_, val) => setSelectedCompanyFilter(val || 'ALL')}
            isOptionEqualToValue={(option, val) => option === val}
            slotProps={{
              listbox: {
                sx: {
                  maxHeight: '252px', // 7 items * 36px
                  '& .MuiAutocomplete-option': {
                    minHeight: '36px',
                    fontSize: '13px',
                  },
                },
              },
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Company / Brand"
                placeholder="Type to search company..."
                sx={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: '6px',
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '6px',
                    fontSize: '13px',
                  },
                }}
              />
            )}
          />

          {/* Customer Dropdown - Searchable with 7 visible options (Hidden for Customer login) */}
          {userRole !== 'user' && (
            <Autocomplete
              size="small"
              fullWidth
              options={['ALL', ...Array.from(new Set(customers.map((c) => c.name).filter(Boolean)))]}
              getOptionLabel={(option) => (option === 'ALL' ? 'All Customers' : option)}
              value={selectedCustomerFilter || 'ALL'}
              onChange={(_, val) => setSelectedCustomerFilter(val || 'ALL')}
              isOptionEqualToValue={(option, val) => option === val}
              slotProps={{
                listbox: {
                  sx: {
                    maxHeight: '252px', // 7 items * 36px
                    '& .MuiAutocomplete-option': {
                      minHeight: '36px',
                      fontSize: '13px',
                    },
                  },
                },
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Customer"
                  placeholder="Type to search customer..."
                  sx={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '6px',
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '6px',
                      fontSize: '13px',
                    },
                  }}
                />
              )}
            />
          )}

          {/* Status Dropdown */}
          <FormControl size="small" fullWidth>
            <InputLabel>Status</InputLabel>
            <Select
              value={selectedStatusFilter}
              label="Status"
              onChange={(e) => setSelectedStatusFilter(e.target.value)}
            >
              <MenuItem value="ALL">All Statuses</MenuItem>
              <MenuItem value="PENDING">ORDER PLACED</MenuItem>
              <MenuItem value="SEEN">SEEN</MenuItem>
              <MenuItem value="VERIFIED">VERIFIED</MenuItem>
              <MenuItem value="SENT">SENT / DISPATCHED</MenuItem>
              <MenuItem value="COMPLETED">COMPLETED</MenuItem>
              <MenuItem value="REJECTED">REJECTED</MenuItem>
            </Select>
          </FormControl>

          {/* Order Source Filter Dropdown */}
          <FormControl size="small" fullWidth>
            <InputLabel>Order Source</InputLabel>
            <Select
              value={selectedSourceFilter}
              label="Order Source"
              onChange={(e) => setSelectedSourceFilter(e.target.value)}
            >
              <MenuItem value="ALL">All Sources</MenuItem>
              <MenuItem value="ADMIN">Admin Created</MenuItem>
              <MenuItem value="CUSTOMER">Customer Online Orders</MenuItem>
            </Select>
          </FormControl>

          {/* Sort By Dropdown */}
          <FormControl size="small" fullWidth>
            <InputLabel>Sort By</InputLabel>
            <Select
              value={`${sortBy}-${sortOrder}`}
              label="Sort By"
              onChange={(e) => {
                const [sb, so] = e.target.value.split('-');
                setSortBy(sb);
                setSortOrder(so as 'asc' | 'desc');
              }}
            >
              <MenuItem value="date-desc">Date (Newest First)</MenuItem>
              <MenuItem value="date-asc">Date (Oldest First)</MenuItem>
              <MenuItem value="company-asc">Company (A to Z)</MenuItem>
              <MenuItem value="company-desc">Company (Z to A)</MenuItem>
              <MenuItem value="value-desc">Performa Value (High to Low)</MenuItem>
              <MenuItem value="value-asc">Performa Value (Low to High)</MenuItem>
              <MenuItem value="advance-desc">Advance (High to Low)</MenuItem>
              <MenuItem value="advance-asc">Advance (Low to High)</MenuItem>
              <MenuItem value="cases-desc">Total Cases (High to Low)</MenuItem>
              <MenuItem value="cases-asc">Total Cases (Low to High)</MenuItem>
              <MenuItem value="performaNumber-desc">Performa No (Desc)</MenuItem>
              <MenuItem value="performaNumber-asc">Performa No (Asc)</MenuItem>
            </Select>
          </FormControl>

          {/* Start Date */}
          <TextField
            label="From Date"
            type="date"
            size="small"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />

          {/* End Date */}
          <TextField
            label="To Date"
            type="date"
            size="small"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />

          {/* Search Button */}
          <Button
            type="submit"
            variant="contained"
            disableElevation
            startIcon={<SearchRoundedIcon sx={{ fontSize: 18 }} />}
            sx={{
              backgroundColor: '#1D4ED8',
              color: '#FFFFFF',
              fontWeight: 700,
              textTransform: 'none',
              height: '40px',
              borderRadius: '8px',
              px: 2.2,
              whiteSpace: 'nowrap',
              boxShadow: '0 2px 6px rgba(37, 99, 235, 0.25)',
              '&:hover': {
                background: 'linear-gradient(135deg, #172554 0%, #1D4ED8 55%, #0284C7 100%)',
              },
            }}
          >
            Search
          </Button>

          {/* Reset Filters */}
          <Button
            variant="outlined"
            onClick={handleResetFilters}
            sx={{
              borderColor: '#CBD5E1',
              color: '#475569',
              fontWeight: 600,
              textTransform: 'none',
              height: '40px',
              borderRadius: '8px',
              px: 2,
              whiteSpace: 'nowrap',
              '&:hover': {
                borderColor: '#94A3B8',
                backgroundColor: '#F1F5F9',
              },
            }}
          >
            Clear
          </Button>
        </Box>
      </Paper>

      {/* Performas Table */}
      <Paper
        elevation={0}
        sx={{
          borderRadius: '12px',
          border: '1px solid #E2E8F0',
          backgroundColor: '#FFFFFF',
          overflow: 'hidden',
        }}
      >
        <TableContainer>
          <Table size="small">
            <TableHead sx={{ backgroundColor: '#F8FAFC' }}>
              <TableRow>
                <TableCell sx={{ fontWeight: 800, color: '#475569', py: 1.5 }}>
                  <TableSortLabel
                    active={sortBy === 'performaNumber'}
                    direction={sortBy === 'performaNumber' ? sortOrder : 'asc'}
                    onClick={() => handleSortRequest('performaNumber')}
                  >
                    Performa No
                  </TableSortLabel>
                </TableCell>
                <TableCell sx={{ fontWeight: 800, color: '#475569' }}>
                  <TableSortLabel
                    active={sortBy === 'date'}
                    direction={sortBy === 'date' ? sortOrder : 'desc'}
                    onClick={() => handleSortRequest('date')}
                  >
                    Date
                  </TableSortLabel>
                </TableCell>
                <TableCell sx={{ fontWeight: 800, color: '#475569' }}>
                  {userRole === 'user' ? 'Brand / Company' : 'Customer'}
                </TableCell>
                <TableCell sx={{ fontWeight: 800, textAlign: 'right', color: '#475569' }}>
                  <TableSortLabel
                    active={sortBy === 'value'}
                    direction={sortBy === 'value' ? sortOrder : 'desc'}
                    onClick={() => handleSortRequest('value')}
                  >
                    Performa Value
                  </TableSortLabel>
                </TableCell>
                <TableCell sx={{ fontWeight: 800, textAlign: 'right', color: '#475569' }}>
                  <TableSortLabel
                    active={sortBy === 'advance'}
                    direction={sortBy === 'advance' ? sortOrder : 'desc'}
                    onClick={() => handleSortRequest('advance')}
                  >
                    Advance Amount
                  </TableSortLabel>
                </TableCell>
                <TableCell sx={{ fontWeight: 800, textAlign: 'right', color: '#475569' }}>Balance to Pay</TableCell>
                <TableCell sx={{ fontWeight: 800, textAlign: 'center', color: '#475569' }}>
                  <TableSortLabel
                    active={sortBy === 'cases'}
                    direction={sortBy === 'cases' ? sortOrder : 'desc'}
                    onClick={() => handleSortRequest('cases')}
                  >
                    Total Cases
                  </TableSortLabel>
                </TableCell>
                <TableCell sx={{ fontWeight: 800, textAlign: 'center', color: '#475569' }}>Status</TableCell>
                <TableCell sx={{ fontWeight: 800, textAlign: 'center', color: '#475569' }}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={9} sx={{ textAlign: 'center', py: 6 }}>
                    <CircularProgress size={30} sx={{ color: '#1D4ED8' }} />
                  </TableCell>
                </TableRow>
              ) : performas.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} sx={{ textAlign: 'center', py: 6, color: '#94A3B8' }}>
                    No Performa records found matching the current filters.
                  </TableCell>
                </TableRow>
              ) : (
                performas.map((p) => {
                  const performaVal = p.totalAllocatedAmount !== undefined ? p.totalAllocatedAmount : (p.performaTotalValue || 0);
                  const advAmt = Number(p.advanceAmount) > 0 ? Number(p.advanceAmount) : (Number(p.totalAdvanceReceived) > 0 ? Number(p.totalAdvanceReceived) : (Number(p.initialAdvance) || 0));
                  const balanceToPay = Math.max(0, performaVal - advAmt);

                  return (
                    <TableRow key={p._id} hover sx={{ '&:last-child td, &:last-child th': { border: 0 } }}>
                      <TableCell>
                        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.4 }}>
                          <Typography sx={{ fontWeight: 800, color: '#1D4ED8', fontSize: '13.5px' }}>
                            {p.performaNumber}
                          </Typography>
                          {p.createdBy === 'Customer Order' || (p.notes && /Customer Online Order/i.test(p.notes)) ? (
                            <Chip
                              label="ONLINE ORDER"
                              size="small"
                              sx={{
                                height: '18px',
                                fontSize: '9px',
                                fontWeight: 800,
                                backgroundColor: '#EFF6FF',
                                color: '#1D4ED8',
                                border: '1px solid #BFDBFE',
                                px: 0.2,
                              }}
                            />
                          ) : (
                            <Chip
                              label="ADMIN"
                              size="small"
                              sx={{
                                height: '18px',
                                fontSize: '9px',
                                fontWeight: 700,
                                backgroundColor: '#F1F5F9',
                                color: '#475569',
                                border: '1px solid #E2E8F0',
                                px: 0.2,
                              }}
                            />
                          )}
                        </Box>
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {(() => {
                          const isCustomerOrder =
                            p.createdBy === 'Customer Order' ||
                            (p.notes && /Customer Online Order/i.test(p.notes));
                          const orderStatus = (p.orderStatus || '').toUpperCase();
                          const isSeen =
                            orderStatus === 'SEEN' ||
                            orderStatus === 'VERIFIED' ||
                            orderStatus === 'SENT' ||
                            orderStatus === 'APPROVED' ||
                            orderStatus === 'COMPLETED' ||
                            orderStatus === 'REJECTED';
                          const isRecent = isWithinLast3Days(p.date, p.createdAt);

                          const shouldHighlight = isCustomerOrder && !isSeen && isRecent;

                          if (shouldHighlight) {
                            return (
                              <Tooltip title="New Unseen Customer Order (Within last 3 days)" arrow>
                                <Box
                                  sx={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 0.6,
                                    backgroundColor: '#ECFDF5',
                                    border: '1.5px solid #10B981',
                                    color: '#065F46',
                                    px: 1,
                                    py: 0.35,
                                    borderRadius: '6px',
                                    fontWeight: 700,
                                    fontSize: '12.5px',
                                    boxShadow: '0 1px 2px rgba(16, 185, 129, 0.15)',
                                  }}
                                >
                                  <span>{p.date}</span>
                                  <Chip
                                    label="NEW"
                                    size="small"
                                    sx={{
                                      height: '16px',
                                      fontSize: '9px',
                                      fontWeight: 900,
                                      backgroundColor: '#10B981',
                                      color: '#FFFFFF',
                                      px: 0.2,
                                      borderRadius: '4px',
                                    }}
                                  />
                                </Box>
                              </Tooltip>
                            );
                          }
                          return (
                            <Typography sx={{ color: '#475569', fontSize: '13px', fontWeight: 500 }}>
                              {p.date}
                            </Typography>
                          );
                        })()}
                      </TableCell>
                      <TableCell>
                        {userRole === 'user' ? (
                          <Typography sx={{ fontWeight: 700, fontSize: '13.5px', color: '#0F172A' }}>
                            {p.companyName || p.customerSnapshot?.companyName || '-'}
                          </Typography>
                        ) : (
                          <>
                            <Typography sx={{ fontWeight: 700, fontSize: '13.5px', color: '#0F172A' }}>
                              {p.customerSnapshot?.name}
                            </Typography>
                            {p.companyName && (
                              <Typography sx={{ fontSize: '11px', color: '#64748B' }}>
                                {p.companyName}
                              </Typography>
                            )}
                          </>
                        )}
                      </TableCell>
                      <TableCell sx={{ textAlign: 'right', fontWeight: 800, color: '#1D4ED8' }}>
                        ₹{performaVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell sx={{ textAlign: 'right', fontWeight: 800, color: advAmt > 0 ? '#166534' : '#64748B' }}>
                        ₹{advAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell sx={{ textAlign: 'right', fontWeight: 800, color: balanceToPay > 0 ? '#DC2626' : '#15803D' }}>
                        ₹{balanceToPay.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell sx={{ textAlign: 'center' }}>
                        <Typography sx={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                          {p.totalRequiredCases || p.totalCases || 0}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ textAlign: 'center' }}>
                        {userRole === 'user' ? (
                          getOrderStatusChip(getStatusDropdownValue(p))
                        ) : (
                          (() => {
                            const currentSt = getStatusDropdownValue(p);
                            return (
                              <Tooltip title="Update Status">
                                <Select
                                  size="small"
                                  value={currentSt}
                                  disabled={updatingStatusId === p._id}
                                  onChange={(e) => handleInlineStatusUpdate(p, String(e.target.value))}
                                  sx={{
                                    fontSize: '11.5px',
                                    fontWeight: 800,
                                    height: '30px',
                                    minWidth: '140px',
                                    borderRadius: '6px',
                                    backgroundColor:
                                      currentSt === 'SEEN'
                                        ? '#E0F2FE'
                                        : currentSt === 'VERIFIED'
                                          ? '#F3E8FF'
                                          : currentSt === 'SENT'
                                            ? '#DBEAFE'
                                            : currentSt === 'COMPLETED'
                                              ? '#DCFCE7'
                                              : currentSt === 'REJECTED'
                                                ? '#FEE2E2'
                                                : '#DCFCE7',
                                    color:
                                      currentSt === 'SEEN'
                                        ? '#0369A1'
                                        : currentSt === 'VERIFIED'
                                          ? '#6B21A8'
                                          : currentSt === 'SENT'
                                            ? '#1D4ED8'
                                            : currentSt === 'COMPLETED'
                                              ? '#166534'
                                              : currentSt === 'REJECTED'
                                                ? '#991B1B'
                                                : '#15803D',
                                    border:
                                      currentSt === 'PENDING'
                                        ? '1.5px solid #16A34A'
                                        : '1px solid #CBD5E1',
                                    '& .MuiSelect-select': { py: 0.4, px: 1 },
                                  }}
                                >
                                  <MenuItem value="PENDING">ORDER PLACED</MenuItem>
                                  <MenuItem value="SEEN">SEEN</MenuItem>
                                  <MenuItem value="VERIFIED">VERIFIED</MenuItem>
                                  <MenuItem value="SENT">SENT / DISPATCHED</MenuItem>
                                  <MenuItem value="COMPLETED">COMPLETED</MenuItem>
                                  <MenuItem value="REJECTED">REJECTED</MenuItem>
                                </Select>
                              </Tooltip>
                            );
                          })()
                        )}
                      </TableCell>
                      <TableCell sx={{ textAlign: 'center' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                          {userRole === 'user' ? (
                            <Tooltip title="View Details">
                              <IconButton
                                size="small"
                                onClick={() => handleOpenViewModal(p._id)}
                                sx={{
                                  color: '#1D4ED8',
                                  backgroundColor: '#F0F9FF',
                                  '&:hover': { backgroundColor: '#BAE6FD' },
                                  width: '32px',
                                  height: '28px',
                                  borderRadius: '6px',
                                }}
                              >
                                <VisibilityRoundedIcon sx={{ fontSize: 18 }} />
                              </IconButton>
                            </Tooltip>
                          ) : (
                            <>
                              <Tooltip title="View Details">
                                <IconButton size="small" onClick={() => handleOpenViewModal(p._id)} sx={{ color: '#1D4ED8' }}>
                                  <VisibilityRoundedIcon sx={{ fontSize: 18 }} />
                                </IconButton>
                              </Tooltip>

                              {(() => {
                                const isCustomerOrder = isCustomerOrderPerforma(p);
                                const canEdit = userRole === 'superadmin' || !isCustomerOrder;
                                if (!canEdit) {
                                  return (
                                    <Tooltip title="Customer Online Orders can only be edited by Superadmin">
                                      <span>
                                        <IconButton
                                          size="small"
                                          disabled
                                          sx={{
                                            color: '#94A3B8 !important',
                                            backgroundColor: '#F1F5F9',
                                            cursor: 'not-allowed',
                                          }}
                                        >
                                          <ModeEditOutlineRoundedIcon sx={{ fontSize: 18 }} />
                                        </IconButton>
                                      </span>
                                    </Tooltip>
                                  );
                                }
                                return (
                                  <Tooltip title="Edit Performa">
                                    <IconButton
                                      size="small"
                                      onClick={() => {
                                        if (onEditPerforma) {
                                          onEditPerforma(p);
                                        } else {
                                          handleOpenEditModal(p);
                                        }
                                      }}
                                      sx={{
                                        color: '#2563EB',
                                        backgroundColor: '#F0F9FF',
                                        '&:hover': { backgroundColor: '#BAE6FD' },
                                      }}
                                    >
                                      <ModeEditOutlineRoundedIcon sx={{ fontSize: 18 }} />
                                    </IconButton>
                                  </Tooltip>
                                );
                              })()}

                              <Tooltip title="Share on WhatsApp">
                                <IconButton
                                  size="small"
                                  onClick={() => sharePerformaOnWhatsApp(p)}
                                  sx={{
                                    color: '#FFFFFF',
                                    backgroundColor: '#25D366',
                                    '&:hover': { backgroundColor: '#1EBE5D' },
                                  }}
                                >
                                  <WhatsAppIcon sx={{ fontSize: 18 }} />
                                </IconButton>
                              </Tooltip>

                              <Tooltip title="Print Performa">
                                <IconButton size="small" onClick={() => handleOpenPrintModal(p)} sx={{ color: '#475569' }}>
                                  <PrintOutlinedIcon sx={{ fontSize: 18 }} />
                                </IconButton>
                              </Tooltip>

                              <Tooltip title="Delete Performa">
                                <IconButton size="small" onClick={() => handleDeletePerforma(p._id, p.performaNumber)} sx={{ color: '#DC2626', '&:hover': { backgroundColor: '#FEE2E2' } }}>
                                  <DeleteOutlineRoundedIcon sx={{ fontSize: 18 }} />
                                </IconButton>
                              </Tooltip>
                            </>
                          )}
                        </Box>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* View Performa Details Dialog */}
      <Dialog
        open={viewModalOpen}
        onClose={() => setViewModalOpen(false)}
        maxWidth="md"
        fullWidth
        sx={{ '& .MuiDialog-paper': { borderRadius: '12px' } }}
      >
        <DialogTitle
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 55%, #38BDF8 100%)',
            color: '#FFFFFF',
            py: 1.8,
            px: 2.5,
          }}
        >
          <Box>
            <Typography sx={{ fontWeight: 800, fontSize: '17px', color: '#FFFFFF' }}>
              Performa Details - {selectedPerformaForView?.performaNumber}
            </Typography>
            <Typography sx={{ fontSize: '12px', color: '#FFFFFF', opacity: 0.95 }}>
              {selectedPerformaForView?.companyName || selectedPerformaForView?.customerSnapshot?.companyName || 'General'} | {selectedPerformaForView?.customerSnapshot?.name} | {selectedPerformaForView?.date}
            </Typography>
          </Box>
          <IconButton onClick={() => setViewModalOpen(false)} sx={{ color: '#FFFFFF', '&:hover': { backgroundColor: 'rgba(255,255,255,0.15)' } }}>
            <CloseRoundedIcon sx={{ fontSize: 20 }} />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ p: 3, backgroundColor: '#F8FAFC' }}>
          {viewLoading || !selectedPerformaForView ? (
            <Box sx={{ py: 6, textAlign: 'center' }}>
              <CircularProgress size={30} sx={{ color: '#1D4ED8' }} />
            </Box>
          ) : (
            <Box>
              {/* Customer and Status Overview */}
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, mb: 3 }}>
                <Paper elevation={0} sx={{ p: 2, border: '1px solid #E2E8F0', borderRadius: '8px' }}>
                  <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', mb: 0.5 }}>
                    Customer & Company Snapshot
                  </Typography>
                  <Typography sx={{ fontWeight: 800, fontSize: '15px', color: '#0F172A' }}>
                    {selectedPerformaForView.customerSnapshot?.name}
                  </Typography>
                  <Typography sx={{ fontSize: '12.5px', color: '#475569' }}>
                    <strong>Company / Brand:</strong> {selectedPerformaForView.companyName || selectedPerformaForView.customerSnapshot?.companyName || 'General'}
                  </Typography>
                  <Typography sx={{ fontSize: '12.5px', color: '#475569' }}>
                    <strong>Phone:</strong> {selectedPerformaForView.customerSnapshot?.phone || '-'}
                  </Typography>
                  <Typography sx={{ fontSize: '12.5px', color: '#475569' }}>
                    <strong>Address:</strong> {selectedPerformaForView.customerSnapshot?.address || '-'}
                  </Typography>
                </Paper>

                <Paper elevation={0} sx={{ p: 2, border: '1px solid #E2E8F0', borderRadius: '8px' }}>
                  <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', mb: 0.5 }}>
                    Performa Financial Breakdown
                  </Typography>
                  <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.8, fontSize: '12px', mb: 1 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748B' }}>Subtotal:</span>
                      <strong>₹{(selectedPerformaForView.subtotal ?? (selectedPerformaForView.products || []).reduce((s: number, p: any) => s + (p.allocatedAmount || 0), 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                    </Box>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748B' }}>Discount:</span>
                      <strong style={{ color: selectedPerformaForView.discountAmount ? '#DC2626' : undefined }}>
                        {selectedPerformaForView.discountAmount ? `- ₹${selectedPerformaForView.discountAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : (selectedPerformaForView.discount || '-')}
                      </strong>
                    </Box>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748B' }}>Packing Charge:</span>
                      <strong style={{ color: selectedPerformaForView.packingAmount ? '#1D4ED8' : undefined }}>
                        {selectedPerformaForView.packingAmount ? `+ ₹${selectedPerformaForView.packingAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : (selectedPerformaForView.packing ? `${selectedPerformaForView.packing}%` : '-')}
                      </strong>
                    </Box>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748B' }}>Tax Amount:</span>
                      <strong style={{ color: selectedPerformaForView.taxAmount ? '#166534' : undefined }}>
                        {selectedPerformaForView.taxAmount ? `+ ₹${selectedPerformaForView.taxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : (selectedPerformaForView.tax ? `₹${selectedPerformaForView.tax}` : '-')}
                      </strong>
                    </Box>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', pt: 0.5, borderTop: '1px solid #EEF2F6', mb: 0.5 }}>
                    <span style={{ fontSize: '12.5px', color: '#1D4ED8', fontWeight: 800 }}>Performa Total Value:</span>
                    <strong style={{ color: '#1D4ED8', fontSize: '14px', fontWeight: 900 }}>₹{(selectedPerformaForView.totalAllocatedAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 0.5, pt: 0.5, borderTop: '1px solid #EEF2F6' }}>
                    <span style={{ fontSize: '12.5px', color: '#475569' }}>Current Status:</span>
                    {getOrderStatusChip(getStatusDropdownValue(selectedPerformaForView))}
                  </Box>
                </Paper>
              </Box>

              {/* Product Allocation Breakdown */}
              <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#0F172A', mb: 1.5 }}>
                Allocated Products
              </Typography>
              <TableContainer sx={{ border: '1px solid #E2E8F0', borderRadius: '8px', mb: 3, backgroundColor: '#FFFFFF' }}>
                <Table size="small">
                  <TableHead sx={{ backgroundColor: '#F1F5F9' }}>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 800 }}>Product</TableCell>
                      <TableCell sx={{ fontWeight: 800, textAlign: 'center' }}>Total Cases</TableCell>
                      <TableCell sx={{ fontWeight: 800, textAlign: 'right' }}>Rate (₹)</TableCell>
                      <TableCell sx={{ fontWeight: 800, textAlign: 'right' }}>Allocated Value</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(selectedPerformaForView.products || []).map((prod: any, idx: number) => (
                      <TableRow key={idx}>
                        <TableCell>
                          <strong>{prod.productSnapshot?.productName || prod.productName}</strong>
                          {prod.productSnapshot?.productCode && (
                            <div style={{ fontSize: '11px', color: '#64748B' }}>Code: {prod.productSnapshot.productCode}</div>
                          )}
                        </TableCell>
                        <TableCell sx={{ textAlign: 'center', fontWeight: 800, color: '#0F172A' }}>{prod.requiredCases}</TableCell>
                        <TableCell sx={{ textAlign: 'right' }}>₹{prod.rate?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</TableCell>
                        <TableCell sx={{ textAlign: 'right', fontWeight: 700 }}>₹{prod.allocatedAmount?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}
        </DialogContent>

        <DialogActions sx={{ p: 2, backgroundColor: '#FFFFFF', borderTop: '1px solid #E2E8F0' }}>
          <Button onClick={() => setViewModalOpen(false)} sx={{ textTransform: 'none', color: '#64748B', fontWeight: 600 }}>
            Close
          </Button>
          {selectedPerformaForView && (
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button
                variant="contained"
                disableElevation
                onClick={() => {
                  sharePerformaOnWhatsApp(selectedPerformaForView);
                }}
                startIcon={<WhatsAppIcon sx={{ fontSize: 18 }} />}
                sx={{
                  backgroundColor: '#25D366',
                  color: '#FFFFFF',
                  textTransform: 'none',
                  fontWeight: 700,
                  '&:hover': { backgroundColor: '#1EBE5D' },
                }}
              >
                Share on WhatsApp
              </Button>
              <Button
                variant="contained"
                disableElevation
                onClick={() => {
                  setViewModalOpen(false);
                  handleOpenPrintModal(selectedPerformaForView);
                }}
                startIcon={<PrintOutlinedIcon sx={{ fontSize: 18 }} />}
                sx={{ backgroundColor: '#1D4ED8', '&:hover': { backgroundColor: '#1E40AF' }, textTransform: 'none', fontWeight: 700 }}
              >
                Print Performa
              </Button>
              {userRole !== 'user' && onSelectCustomerForBill && selectedPerformaForView.status !== 'CANCELLED' && (
                <Button
                  variant="contained"
                  disableElevation
                  onClick={() => {
                    setViewModalOpen(false);
                    const custName = selectedPerformaForView.customerSnapshot?.name || '';
                    onSelectCustomerForBill(custName, 'Create Particular');
                  }}
                  startIcon={<ReceiptLongRoundedIcon sx={{ fontSize: 18 }} />}
                  sx={{
                    backgroundColor: '#059669',
                    color: '#FFFFFF',
                    textTransform: 'none',
                    fontWeight: 700,
                    '&:hover': { backgroundColor: '#1D4ED8' },
                  }}
                >
                  Create Bill / Particular
                </Button>
              )}
            </Box>
          )}
        </DialogActions>
      </Dialog>

      {/* Edit Performa Dialog */}
      <Dialog
        open={editModalOpen && userRole !== 'user'}
        onClose={() => !editLoading && setEditModalOpen(false)}
        maxWidth="lg"
        fullWidth
        sx={{ '& .MuiDialog-paper': { borderRadius: '12px' } }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#0F172A', color: '#FFFFFF', py: 1.8 }}>
          <Box>
            <Typography sx={{ fontWeight: 800, fontSize: '17px' }}>
              Edit Performa - {editPerformaNumber}
            </Typography>
            <Typography sx={{ fontSize: '12px', color: '#94A3B8' }}>
              Modify brand/company, customer information, status, and product quantities
            </Typography>
          </Box>
          <IconButton onClick={() => !editLoading && setEditModalOpen(false)} sx={{ color: '#FFFFFF' }}>
            <CloseRoundedIcon sx={{ fontSize: 20 }} />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ p: 3, backgroundColor: '#F8FAFC' }}>
          {editLoading ? (
            <Box sx={{ py: 6, textAlign: 'center' }}>
              <CircularProgress size={30} sx={{ color: '#1D4ED8' }} />
            </Box>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
              {/* Top Row: Company, Customer, Date, Status */}
              <Paper elevation={0} sx={{ p: 2.5, borderRadius: '8px', border: '1px solid #E2E8F0', backgroundColor: '#FFFFFF' }}>
                <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#0F172A', mb: 2 }}>
                  Performa Information
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1.2fr 1.2fr 1fr 1fr' }, gap: 2 }}>
                  <Autocomplete
                    freeSolo
                    options={companies.map((c) => c.name).filter(Boolean)}
                    value={editCompanyName}
                    onChange={(_e, val) => setEditCompanyName(val || '')}
                    onInputChange={(_e, val) => setEditCompanyName(val || '')}
                    renderOption={(props, option) => {
                      const compObj = companies.find((c: any) => c.name === option);
                      return (
                        <Box component="li" {...props} key={props.key || option} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', py: 0.8 }}>
                          <Typography sx={{ fontWeight: 700, fontSize: '13.5px', color: '#0F172A' }}>
                            {option}
                          </Typography>
                          {compObj && (compObj.gstin || compObj.address) && (
                            <Typography sx={{ fontSize: '11px', color: '#64748B' }}>
                              {compObj.gstin && compObj.gstin !== 'N/A' ? `GST: ${compObj.gstin}` : ''}
                              {compObj.gstin && compObj.address ? ' • ' : ''}
                              {compObj.address || ''}
                            </Typography>
                          )}
                        </Box>
                      );
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label="Company / Brand"
                        placeholder="Select or enter brand..."
                        size="small"
                        fullWidth
                      />
                    )}
                  />

                  <TextField
                    label="Customer Name"
                    size="small"
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    fullWidth
                  />

                  <TextField
                    label="Performa Date"
                    type="date"
                    size="small"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    slotProps={{ inputLabel: { shrink: true } }}
                    fullWidth
                  />

                  <FormControl size="small" fullWidth>
                    <InputLabel>Status</InputLabel>
                    <Select
                      value={editStatus}
                      label="Status"
                      onChange={(e) => setEditStatus(e.target.value)}
                    >
                      <MenuItem value="ACTIVE">ACTIVE</MenuItem>
                      <MenuItem value="PARTIALLY_USED">PARTIALLY USED</MenuItem>
                      <MenuItem value="COMPLETED">COMPLETED</MenuItem>
                      <MenuItem value="CANCELLED">CANCELLED</MenuItem>
                    </Select>
                  </FormControl>
                </Box>

                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 2fr' }, gap: 2, mt: 2 }}>
                  <TextField
                    label="Phone"
                    size="small"
                    value={editCustomerPhone}
                    onChange={(e) => setEditCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    slotProps={{ htmlInput: { maxLength: 10, inputMode: 'numeric' } }}
                  />
                  <TextField
                    label="GST Number"
                    size="small"
                    value={editCustomerGst}
                    onChange={(e) => setEditCustomerGst(e.target.value.toUpperCase())}
                    slotProps={{ htmlInput: { style: { textTransform: 'uppercase' } } }}
                  />
                  <TextField
                    label="Address & Notes"
                    size="small"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Optional notes..."
                  />
                </Box>

                {/* Financial Adjustments in Edit Modal */}
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' }, gap: 2, mt: 2, pt: 2, borderTop: '1px solid #EEF2F6' }}>
                  <TextField
                    label="Discount (% or ₹)"
                    size="small"
                    value={editDiscount}
                    onChange={(e) => setEditDiscount(e.target.value)}
                    placeholder="e.g. 5% or 500"
                    helperText={editDiscountVal > 0 ? `- ₹${editDiscountVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : undefined}
                    slotProps={{
                      formHelperText: { sx: { color: '#DC2626', fontWeight: 700 } },
                    }}
                  />
                  <TextField
                    label="Packing Charge (%)"
                    size="small"
                    value={editPacking}
                    onChange={(e) => setEditPacking(e.target.value)}
                    placeholder="e.g. 2.5% or 3"
                    helperText={editPackingVal > 0 ? `+ ₹${editPackingVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : 'Supports decimal (%)'}
                    slotProps={{
                      formHelperText: { sx: { color: '#1D4ED8', fontWeight: 600 } },
                    }}
                  />
                  <TextField
                    label="Tax"
                    size="small"
                    value={editTax}
                    onChange={(e) => setEditTax(e.target.value)}
                    placeholder="e.g. 18%"
                    helperText={editTaxVal > 0 ? `+ ₹${editTaxVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : undefined}
                    slotProps={{
                      formHelperText: { sx: { color: editTaxVal > 0 ? '#166534' : undefined, fontWeight: 600 } },
                    }}
                  />
                </Box>
              </Paper>

              {/* Product Requirements Table */}
              <Paper elevation={0} sx={{ p: 2.5, borderRadius: '8px', border: '1px solid #E2E8F0', backgroundColor: '#FFFFFF' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2, flexWrap: 'wrap', gap: 1 }}>
                  <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                    Allocated Products & Quantities
                  </Typography>
                  <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                    <Chip label={`Cases: ${editTotalCases}`} sx={{ fontWeight: 800, backgroundColor: '#F0F9FF', color: '#1D4ED8' }} />
                    <Chip label={`Subtotal: ₹${editSubtotalAllocated.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`} sx={{ fontWeight: 700, backgroundColor: '#F1F5F9', color: '#475569' }} />
                    {editDiscountVal > 0 && (
                      <Chip label={`Discount: -₹${editDiscountVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`} sx={{ fontWeight: 700, backgroundColor: '#FEF2F2', color: '#DC2626' }} />
                    )}
                    {editPackingVal > 0 && (
                      <Chip label={`Packing: +₹${editPackingVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`} sx={{ fontWeight: 700, backgroundColor: '#F0F9FF', color: '#1D4ED8' }} />
                    )}
                    {editTaxVal > 0 && (
                      <Chip label={`Tax: +₹${editTaxVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`} sx={{ fontWeight: 700, backgroundColor: '#F0FDF4', color: '#166534' }} />
                    )}
                    <Chip label={`Net Total: ₹${editFinalTotalAllocated.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`} sx={{ fontWeight: 900, backgroundColor: '#BAE6FD', color: '#1D4ED8' }} />
                  </Box>
                </Box>

                {/* Add new product line row */}
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: '1fr 1.6fr 1fr 0.8fr 0.8fr 1.1fr 0.7fr auto' },
                    gap: 1.2,
                    alignItems: 'center',
                    backgroundColor: '#F8FAFC',
                    p: 1.5,
                    borderRadius: '8px',
                    border: '1px solid #EEF2F6',
                    mb: 2,
                  }}
                >
                  <TextField
                    label="Category"
                    size="small"
                    value={newRowCategory}
                    onChange={(e) => setNewRowCategory(e.target.value)}
                    onKeyDown={onEnterKey(handleAddProductToEditList)}
                    placeholder="Category"
                  />

                  <Autocomplete
                    id="all-performa-edit-product-input"
                    options={filteredEditModalProducts}
                    getOptionLabel={(o) => {
                      if (typeof o === 'string') return o;
                      const cName = o.company || o.companyName || '';
                      return `${o.name || ''} ${o.code ? `(${o.code})` : ''} ${cName ? `• ${cName}` : ''}`.trim();
                    }}
                    value={newRowProductObj}
                    onChange={(_e, val) => {
                      setNewRowProductObj(val);
                      if (val) {
                        setNewRowProductName(val.name || '');
                        setNewRowProductCode(val.code || val.idCode || '');
                        setNewRowCategory(val.category || '');
                        setNewRowProductCompany(val.company || val.companyName || editCompanyName || '');
                        setNewRowRate(val.rate ? String(val.rate) : '');
                        setNewRowRatePer(val.ratePer || '');
                        setNewRowCaseContents(val.caseContents || '');
                        const parsed = parseNumericFromText(val.caseContents);
                        setNewRowPktUnit(val.pktUnit ? String(val.pktUnit) : (parsed > 0 ? String(parsed) : '1'));
                      }
                    }}
                    freeSolo
                    onInputChange={(_e, val) => setNewRowProductName(val || '')}
                    slotProps={{ paper: { sx: { minWidth: { xs: '100%', sm: 380 } } } }}
                    renderInput={(params) => (
                      <TextField {...params} label="Name of the Products" placeholder="Select product..." size="small" />
                    )}
                  />

                  <Autocomplete
                    freeSolo
                    options={companies.map((c) => c.name).filter(Boolean)}
                    value={newRowProductCompany}
                    onChange={(_e, val) => setNewRowProductCompany(val || '')}
                    onInputChange={(_e, val) => setNewRowProductCompany(val || '')}
                    renderInput={(params) => (
                      <TextField {...params} label="Company / Brand" size="small" placeholder="Brand name" />
                    )}
                  />

                  <TextField
                    label="Rate (₹)"
                    type="number"
                    size="small"
                    value={newRowRate}
                    onChange={(e) => setNewRowRate(e.target.value)}
                    onKeyDown={onEnterKey(handleAddProductToEditList)}
                    placeholder="e.g. 120"
                  />

                  <TextField
                    label="Rate Per"
                    size="small"
                    value={newRowRatePer}
                    onChange={(e) => setNewRowRatePer(e.target.value)}
                    onKeyDown={onEnterKey(handleAddProductToEditList)}
                    placeholder="e.g. 10 Pkts"
                  />

                  <TextField
                    label="Case Contents (Approx.)"
                    size="small"
                    value={newRowCaseContents}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewRowCaseContents(val);
                      const parsed = parseNumericFromText(val);
                      if (parsed > 0) setNewRowPktUnit(String(parsed));
                    }}
                    onKeyDown={onEnterKey(handleAddProductToEditList)}
                    placeholder="e.g. 100 Pkts"
                  />

                  <TextField
                    label="Cases"
                    type="number"
                    size="small"
                    value={newRowCases}
                    onChange={(e) => setNewRowCases(e.target.value)}
                    onKeyDown={onEnterKey(handleAddProductToEditList)}
                    placeholder="e.g. 50"
                  />

                  <Button
                    variant="contained"
                    disableElevation
                    onClick={handleAddProductToEditList}
                    startIcon={<AddRoundedIcon />}
                    sx={{ backgroundColor: '#1D4ED8', '&:hover': { backgroundColor: '#1E40AF' }, textTransform: 'none', fontWeight: 700, height: '40px' }}
                  >
                    Add
                  </Button>
                </Box>

                {/* Products Table */}
                <TableContainer sx={{ border: '1px solid #E2E8F0', borderRadius: '8px' }}>
                  <Table size="small">
                    <TableHead sx={{ backgroundColor: '#F8FAFC' }}>
                      <TableRow>
                        <TableCell sx={{ fontWeight: 800 }}>Category</TableCell>
                        <TableCell sx={{ fontWeight: 800 }}>Name of the Products</TableCell>
                        <TableCell sx={{ fontWeight: 800 }}>Company / Brand</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '100px' }}>Rate (₹)</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '100px' }}>Rate Per</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '125px' }}>Case Contents (Approx.)</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '165px' }}>Cases</TableCell>
                        <TableCell sx={{ fontWeight: 800, textAlign: 'right' }}>Amount (₹)</TableCell>
                        <TableCell sx={{ fontWeight: 800, width: '50px', textAlign: 'center' }}>Remove</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {editProducts.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={9} sx={{ textAlign: 'center', py: 3, color: '#94A3B8' }}>
                            No products added to this performa.
                          </TableCell>
                        </TableRow>
                      ) : (
                        editProducts.map((p) => (
                          <TableRow key={p.id}>
                            <TableCell>
                              <TextField
                                size="small"
                                value={p.category || ''}
                                onChange={(e) => handleEditProductChange(p.id, 'category', e.target.value)}
                                sx={{ maxWidth: '120px' }}
                              />
                            </TableCell>
                            <TableCell>
                              <Typography sx={{ fontWeight: 700, fontSize: '13px' }}>{p.productName}</Typography>
                              <Typography sx={{ fontSize: '11px', color: '#64748B' }}>{p.productCode}</Typography>
                            </TableCell>
                            <TableCell>
                              <TextField
                                size="small"
                                value={p.companyName}
                                onChange={(e) => handleEditProductChange(p.id, 'companyName', e.target.value)}
                                sx={{ maxWidth: '130px' }}
                              />
                            </TableCell>
                            <TableCell>
                              <TextField
                                type="number"
                                size="small"
                                value={p.rate}
                                onChange={(e) => handleEditProductChange(p.id, 'rate', e.target.value)}
                                sx={{ width: '90px' }}
                              />
                            </TableCell>
                            <TableCell>
                              <TextField
                                size="small"
                                value={p.ratePer || ''}
                                onChange={(e) => handleEditProductChange(p.id, 'ratePer', e.target.value)}
                                sx={{ width: '95px' }}
                              />
                            </TableCell>
                            <TableCell>
                              <TextField
                                size="small"
                                value={p.caseContents || ''}
                                onChange={(e) => handleEditProductChange(p.id, 'caseContents', e.target.value)}
                                sx={{ width: '115px' }}
                              />
                            </TableCell>
                            <TableCell>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <TextField
                                  type="number"
                                  size="small"
                                  value={p.requiredCases}
                                  onChange={(e) => handleEditProductChange(p.id, 'requiredCases', e.target.value)}
                                  sx={{ width: '80px' }}
                                />
                                <Tooltip title="Add Extra Quantity (Live Total Cases Preview)">
                                  <Button
                                    size="small"
                                    variant="outlined"
                                    onClick={() => handleOpenExtraQtyDialog(p)}
                                    startIcon={<AddCircleOutlineRoundedIcon sx={{ fontSize: 13 }} />}
                                    sx={{
                                      fontSize: '11px',
                                      fontWeight: 700,
                                      py: 0.3,
                                      px: 0.8,
                                      borderRadius: '6px',
                                      textTransform: 'none',
                                      whiteSpace: 'nowrap',
                                      borderColor: '#93C5FD',
                                      color: '#1D4ED8',
                                      backgroundColor: '#F0F9FF',
                                      '&:hover': {
                                        borderColor: '#3B82F6',
                                        backgroundColor: '#BAE6FD',
                                      },
                                    }}
                                  >
                                    + Extra
                                  </Button>
                                </Tooltip>
                              </Box>
                            </TableCell>
                            <TableCell sx={{ textAlign: 'right', fontWeight: 700 }}>
                              ₹{(parseFloat(String(p.allocatedAmount)) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell sx={{ textAlign: 'center' }}>
                              <IconButton size="small" onClick={() => handleRemoveEditProductRow(p.id)} sx={{ color: '#DC2626' }}>
                                <DeleteOutlineRoundedIcon sx={{ fontSize: 18 }} />
                              </IconButton>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Paper>
            </Box>
          )}
        </DialogContent>

        <DialogActions sx={{ p: 2.5, backgroundColor: '#FFFFFF', borderTop: '1px solid #E2E8F0' }}>
          <Button onClick={() => setEditModalOpen(false)} sx={{ textTransform: 'none', color: '#64748B', fontWeight: 600 }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disableElevation
            onClick={handleSaveEditPerforma}
            disabled={editLoading}
            sx={{ backgroundColor: '#1D4ED8', '&:hover': { backgroundColor: '#1E40AF' }, textTransform: 'none', fontWeight: 700, px: 3 }}
          >
            {editLoading ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Extra Quantity Dialog */}
      <Dialog
        open={extraQtyDialog.open}
        onClose={() => setExtraQtyDialog((prev) => ({ ...prev, open: false }))}
        maxWidth="sm"
        fullWidth
        sx={{ '& .MuiDialog-paper': { borderRadius: '14px', overflow: 'hidden' } }}
      >
        <DialogTitle
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: '#0F172A',
            color: '#FFFFFF',
            py: 1.8,
            px: 2.5,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
            <AddCircleOutlineRoundedIcon sx={{ color: '#38BDF8', fontSize: 24 }} />
            <Box>
              <Typography sx={{ fontWeight: 800, fontSize: '16px', lineHeight: 1.2 }}>
                {extraQtyDialog.mode === 'duplicate_detected'
                  ? 'Product Already Exists - Add Extra Quantity'
                  : 'Add Extra Quantity to Product'}
              </Typography>
              <Typography sx={{ fontSize: '11.5px', color: '#94A3B8', mt: 0.2 }}>
                {extraQtyDialog.productName} {extraQtyDialog.companyName ? `• ${extraQtyDialog.companyName}` : ''}
              </Typography>
            </Box>
          </Box>
          <IconButton
            size="small"
            onClick={() => setExtraQtyDialog((prev) => ({ ...prev, open: false }))}
            sx={{ color: '#94A3B8', '&:hover': { color: '#FFFFFF' } }}
          >
            <CloseRoundedIcon sx={{ fontSize: 20 }} />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ p: 2.5, backgroundColor: '#F8FAFC' }}>
          {extraQtyDialog.mode === 'duplicate_detected' && (
            <Alert severity="info" sx={{ mb: 2, borderRadius: '8px', fontSize: '12.5px', fontWeight: 600 }}>
              <strong>{extraQtyDialog.productName}</strong> is already in this performa! You can add extra quantity to update the total cases seamlessly.
            </Alert>
          )}

          {/* Product & Current Status Card */}
          <Paper
            elevation={0}
            sx={{
              p: 2,
              mb: 2,
              borderRadius: '10px',
              border: '1px solid #E2E8F0',
              backgroundColor: '#FFFFFF',
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                  Product & Brand
                </Typography>
                <Typography sx={{ fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  {extraQtyDialog.productName}
                </Typography>
                {extraQtyDialog.companyName && (
                  <Chip
                    label={extraQtyDialog.companyName}
                    size="small"
                    sx={{ height: '20px', fontSize: '10.5px', fontWeight: 700, mt: 0.5, backgroundColor: '#F0F9FF', color: '#1D4ED8' }}
                  />
                )}
              </Box>
              <Box sx={{ textAlign: 'right' }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                  Current Requirement
                </Typography>
                <Typography sx={{ fontSize: '16px', fontWeight: 900, color: '#1D4ED8' }}>
                  {extraQtyDialog.existingCases} Cases
                </Typography>
                <Typography sx={{ fontSize: '11.5px', color: '#64748B', fontWeight: 600 }}>
                  @ ₹{extraQtyDialog.rate.toLocaleString('en-IN')}{extraQtyDialog.ratePer ? ` / ${extraQtyDialog.ratePer}` : ''} ({extraQtyDialog.caseContents || `Unit: ${extraQtyDialog.pktUnit}`})
                </Typography>
              </Box>
            </Box>
          </Paper>

          {/* Extra Quantity Input Section */}
          <Paper
            elevation={0}
            sx={{
              p: 2,
              mb: 2,
              borderRadius: '10px',
              border: '1px solid #BFDBFE',
              backgroundColor: '#F0F7FF',
            }}
          >
            <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#1D4ED8', mb: 1, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Extra Cases to Add
            </Typography>

            <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap', mb: 1.5 }}>
              <TextField
                autoFocus
                type="number"
                size="small"
                placeholder="Enter extra cases (e.g. 5)"
                value={extraQtyDialog.extraCases}
                onChange={(e) =>
                  setExtraQtyDialog((prev) => ({ ...prev, extraCases: e.target.value }))
                }
                sx={{ flex: 1, minWidth: '180px', backgroundColor: '#FFFFFF', borderRadius: '8px' }}
                slotProps={{
                  input: {
                    endAdornment: <InputAdornment position="end">Cases</InputAdornment>,
                  },
                }}
              />
            </Box>

            {/* Quick Add Chips */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#64748B' }}>
                Quick Add:
              </Typography>
              {[1, 2, 5, 10, 20, 50].map((inc) => (
                <Chip
                  key={inc}
                  label={`+${inc}`}
                  size="small"
                  clickable
                  onClick={() => {
                    const current = parseFloat(String(extraQtyDialog.extraCases)) || 0;
                    setExtraQtyDialog((prev) => ({
                      ...prev,
                      extraCases: String(current + inc),
                    }));
                  }}
                  sx={{
                    fontWeight: 800,
                    fontSize: '11px',
                    backgroundColor: '#FFFFFF',
                    color: '#1D4ED8',
                    border: '1px solid #93C5FD',
                    '&:hover': {
                      backgroundColor: '#BAE6FD',
                    },
                  }}
                />
              ))}
            </Box>
          </Paper>

          {/* TOTAL CASES CALCULATION PREVIEW BANNER */}
          {(() => {
            const extraNum = parseFloat(String(extraQtyDialog.extraCases)) || 0;
            const totalCasesNum = extraQtyDialog.existingCases + extraNum;
            const currentAmount = Number(calculatePerformaLineAmount(extraQtyDialog.rate, extraQtyDialog.ratePer, extraQtyDialog.caseContents, extraQtyDialog.existingCases, extraQtyDialog.pktUnit));
            const extraAmount = Number(calculatePerformaLineAmount(extraQtyDialog.rate, extraQtyDialog.ratePer, extraQtyDialog.caseContents, extraNum, extraQtyDialog.pktUnit));
            const newTotalAmount = Number(calculatePerformaLineAmount(extraQtyDialog.rate, extraQtyDialog.ratePer, extraQtyDialog.caseContents, totalCasesNum, extraQtyDialog.pktUnit));

            return (
              <Paper
                elevation={0}
                sx={{
                  p: 2.2,
                  borderRadius: '10px',
                  border: '2px solid #16A34A',
                  backgroundColor: '#F0FDF4',
                }}
              >
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                  <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    Total Cases Calculation
                  </Typography>
                  <Chip
                    label="Live Preview"
                    size="small"
                    sx={{ height: '20px', fontSize: '10px', fontWeight: 800, backgroundColor: '#DCFCE7', color: '#15803D' }}
                  />
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: { xs: 1, sm: 2 }, py: 1, backgroundColor: '#FFFFFF', borderRadius: '8px', border: '1px solid #BBF7D0', mb: 1.5 }}>
                  <Box sx={{ textAlign: 'center' }}>
                    <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 700 }}>Existing Cases</Typography>
                    <Typography sx={{ fontSize: '18px', fontWeight: 800, color: '#0F172A' }}>
                      {extraQtyDialog.existingCases}
                    </Typography>
                  </Box>

                  <Typography sx={{ fontSize: '20px', fontWeight: 900, color: '#1D4ED8' }}>+</Typography>

                  <Box sx={{ textAlign: 'center' }}>
                    <Typography sx={{ fontSize: '11px', color: '#1D4ED8', fontWeight: 700 }}>Extra Added</Typography>
                    <Typography sx={{ fontSize: '18px', fontWeight: 800, color: '#2563EB' }}>
                      {extraNum}
                    </Typography>
                  </Box>

                  <Typography sx={{ fontSize: '20px', fontWeight: 900, color: '#16A34A' }}>=</Typography>

                  <Box sx={{ textAlign: 'center', px: 1.5, py: 0.5, borderRadius: '6px', backgroundColor: '#DCFCE7' }}>
                    <Typography sx={{ fontSize: '11px', color: '#166534', fontWeight: 800, textTransform: 'uppercase' }}>Total Cases</Typography>
                    <Typography sx={{ fontSize: '22px', fontWeight: 900, color: '#15803D' }}>
                      {totalCasesNum} Cases
                    </Typography>
                  </Box>
                </Box>

                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', color: '#334155', fontWeight: 600, flexWrap: 'wrap', gap: 1 }}>
                  <span>Previous Amt: ₹{currentAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  <span>+ Extra: ₹{extraAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  <span style={{ color: '#15803D', fontWeight: 800 }}>
                    New Total: ₹{newTotalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </Box>
              </Paper>
            );
          })()}
        </DialogContent>

        <DialogActions sx={{ p: 2, backgroundColor: '#FFFFFF', borderTop: '1px solid #E2E8F0', justifyContent: 'space-between' }}>
          <Button
            onClick={() => setExtraQtyDialog((prev) => ({ ...prev, open: false }))}
            sx={{ textTransform: 'none', color: '#64748B', fontWeight: 600 }}
          >
            Cancel
          </Button>

          <Box sx={{ display: 'flex', gap: 1 }}>
            {extraQtyDialog.mode === 'duplicate_detected' && extraQtyDialog.pendingNewRow && (
              <Button
                variant="outlined"
                onClick={() => {
                  setEditProducts((prev) => [...prev, extraQtyDialog.pendingNewRow as EditProductItem]);
                  setNewRowProductObj(null);
                  setNewRowProductName('');
                  setNewRowProductCode('');
                  setNewRowCases('');
                  setNewRowRate('');
                  setNewRowPktUnit('1');
                  setExtraQtyDialog((prev) => ({ ...prev, open: false }));
                  setToast({ open: true, message: 'Added as separate row', severity: 'info' });
                }}
                sx={{ textTransform: 'none', fontWeight: 600, borderColor: '#CBD5E1', color: '#475569' }}
              >
                Add as Separate Row
              </Button>
            )}

            {(() => {
              const extraNum = parseFloat(String(extraQtyDialog.extraCases)) || 0;
              const totalCasesNum = extraQtyDialog.existingCases + extraNum;
              return (
                <Button
                  variant="contained"
                  disableElevation
                  disabled={extraNum <= 0}
                  onClick={handleConfirmExtraQty}
                  sx={{
                    backgroundColor: '#16A34A',
                    color: '#FFFFFF',
                    fontWeight: 800,
                    textTransform: 'none',
                    px: 2.5,
                    '&:hover': { backgroundColor: '#15803D' },
                  }}
                >
                  Confirm & Update Total ({totalCasesNum} Cases)
                </Button>
              );
            })()}
          </Box>
        </DialogActions>
      </Dialog>

      {/* Customer Orders Management Modal */}
      <SuperadminOrdersModal
        open={customerOrdersOpen}
        onClose={() => {
          setCustomerOrdersOpen(false);
          fetchPendingOrdersCount();
          fetchPerformas();
        }}
        userRole={userRole}
      />

      {/* Performa Print Modal */}
      <PerformaPrintModal
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        performa={selectedPerformaForPrint}
      />

      {/* Feedback Toast */}
      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={() => setToast({ ...toast, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity={toast.severity}
          onClose={() => setToast({ ...toast, open: false })}
          sx={{ width: '100%', fontWeight: 600 }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};
