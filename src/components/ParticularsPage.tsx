import { useState, useEffect, useMemo, useRef, type FC } from 'react';
import {
  Box,
  Typography,
  Button,
  Paper,
  TextField,
  Autocomplete,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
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
  FormControl,
  Select,
  MenuItem,
  Menu,
  InputAdornment,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import ModeEditOutlineRoundedIcon from '@mui/icons-material/ModeEditOutlineRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import { exportRowsToExcel } from '../utils/excelUtils';
import {
  CustomersApi,
  CompaniesApi,
  ProductsApi,
  ParticularsApi,
  AccountsApi,
  PerformasApi,
  SettingsApi,
  getStoredTaxBasePerCase,
} from '../services/api';
import { BillPrintModal } from './BillPrintModal';
import type { BillPrintData } from './BillPrintTemplate';
import { printBillDirectly, printLedgerStatementDirectly, printParticularsListDirectly } from '../utils/printUtils';
import {
  shareBillOnWhatsApp,
  shareLedgerOnWhatsApp,
  shareParticularsListOnWhatsApp,
} from '../utils/whatsappUtils';
import { DateRangePrintModal } from './DateRangePrintModal';
import { DatePickerField } from './DatePickerField';
import { focusProductInput, onEnterKey } from '../utils/performaUtils';

export type ParticularSubTab =
  | 'Select Customer'
  | 'Create Particular'
  | 'Account Details'
  | 'Particular Details'
  | 'Add Credit';

const SUB_TABS: ParticularSubTab[] = [
  'Select Customer',
  'Create Particular',
  'Account Details',
  'Particular Details',
  'Add Credit',
];

interface ProductRowItem {
  id: string;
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

const parseNumericFromText = (raw?: string | number): number => {
  if (raw === undefined || raw === null) return 0;
  const match = String(raw).trim().match(/(\d+(?:\.\d+)?)/);
  return match ? parseFloat(match[1]) : 0;
};

/**
 * Total Amount = Per Piece Rate * Pieces per Case * Number of Cases
 */
const calculateParticularLineAmount = (
  rateVal: string | number,
  ratePerVal: string | undefined,
  caseContentsVal: string | undefined,
  casesVal: string | number,
  fallbackPktUnit?: string | number
): string => {
  // Commented out previous formula:
  // const caseVal = parseFloat(String(casesVal)) || 0;
  // const piecesPerCase = parseFloat(String(fallbackPktUnit)) || 1;
  // const totalPieces = caseVal * (piecesPerCase > 0 ? piecesPerCase : 1);
  // return (totalPieces * (parseFloat(String(rateVal)) || 0)).toFixed(2);

  const rawRate = parseFloat(String(rateVal)) || 0;
  const ratePerQty = parseNumericFromText(ratePerVal);
  const perPieceRate = ratePerQty > 0 ? rawRate / ratePerQty : rawRate;

  const caseContentsQty = parseNumericFromText(caseContentsVal);
  const fallbackPieces = parseFloat(String(fallbackPktUnit)) || 1;
  const piecesPerCase = caseContentsQty > 0 ? caseContentsQty : (fallbackPieces > 0 ? fallbackPieces : 1);

  const numberOfCases = parseFloat(String(casesVal)) || 0;
  return (perPieceRate * piecesPerCase * numberOfCases).toFixed(2);
};

interface ParticularsPageProps {
  initialCustomerName?: string;
  initialSubTab?: ParticularSubTab;
  navigationKey?: number;
  isActive?: boolean;
  userRole?: 'superadmin' | 'admin' | 'user';
  onNavigateToPerforma?: (customerName?: string) => void;
}

export const ParticularsPage: FC<ParticularsPageProps> = ({
  initialCustomerName,
  initialSubTab,
  navigationKey = 0,
  isActive = true,
  userRole,
  onNavigateToPerforma,
}) => {
  const isCustomer = userRole === 'user';
  const isAdmin = userRole ? userRole === 'admin' : (() => {
    try {
      const u = localStorage.getItem('gpk_user') || localStorage.getItem('gpk_auth_user') || localStorage.getItem('dheeksha_auth_user');
      return u ? JSON.parse(u).role === 'admin' : false;
    } catch {
      return false;
    }
  })();
  const [activeSubTab, setActiveSubTab] = useState<ParticularSubTab>(() => {
    if (isCustomer) return 'Account Details';
    return initialSubTab || 'Select Customer';
  });

  // Live Dropdown options
  const [customerOptions, setCustomerOptions] = useState<{ id: string; name: string; mobile?: string }[]>([]);
  const [companyOptions, setCompanyOptions] = useState<{ id: string; name: string }[]>([]);
  const [productOptions, setProductOptions] = useState<{
    id: string;
    slNo?: number;
    category?: string;
    name: string;
    rate?: number;
    pktUnit?: string;
    ratePer?: string;
    caseContents?: string;
    caseCount?: number;
    company?: string;
  }[]>([]);

  // Persistent Selected Customer for Creation & Filter
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [currentCustomerName, setCurrentCustomerName] = useState<string>(() => {
    return initialCustomerName || '';
  });
  const [filterCustomer, setFilterCustomer] = useState<string>(() => {
    return initialCustomerName || '';
  });

  const activeSelectedCustomer = isCustomer
    ? (initialCustomerName || currentCustomerName || filterCustomer || 'Customer')
    : (filterCustomer && filterCustomer !== 'ALL' && filterCustomer !== 'All Customers'
      ? filterCustomer
      : '');

  const resolvedFilterName = activeSelectedCustomer;

  const isSingleCustomer = isCustomer || Boolean(activeSelectedCustomer);

  // Subtab 2: Create Particular Form State
  const [caseCount, setCaseCount] = useState<string>('0');
  const [company, setCompany] = useState<string>('');
  const [discount, setDiscount] = useState<string>('');
  const [transport, setTransport] = useState<string>('');
  const [packing, setPacking] = useState<string>('');
  const [billNo, setBillNo] = useState<string>('');
  const [tax, setTax] = useState<string>('');
  const [date, setDate] = useState<string>(() => {
    const today = new Date();
    return today.toLocaleDateString('en-GB').replace(/\//g, '-');
  });

  // Product Entry Form State
  const [selectedProduct, setSelectedProduct] = useState<string>('');
  const [prodSlNo, setProdSlNo] = useState<string>('');
  const [prodCategory, setProdCategory] = useState<string>('');
  const [quantity, setQuantity] = useState<string>('');
  const [rate, setRate] = useState<string>('');
  const [pkt, setPkt] = useState<string>('');
  const [prodRatePer, setProdRatePer] = useState<string>('');
  const [prodCaseContents, setProdCaseContents] = useState<string>('');
  const [productRows, setProductRows] = useState<ProductRowItem[]>([]);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editRowData, setEditRowData] = useState<{
    category: string;
    particular: string;
    quantity: string;
    rate: string;
    pktUnit: string;
    ratePer: string;
    caseContents: string;
  }>({ category: '', particular: '', quantity: '', rate: '', pktUnit: '', ratePer: '', caseContents: '' });
  const [createLoading, setCreateLoading] = useState(false);

  // Customer Active Performa Summary State
  const [performaSummary, setPerformaSummary] = useState<any | null>(null);
  const [_loadingPerforma, setLoadingPerforma] = useState<boolean>(false);
  const [quotationMenuAnchor, setQuotationMenuAnchor] = useState<null | HTMLElement>(null);
  const quotationMenuOpen = Boolean(quotationMenuAnchor);
  const [quotationSearch, setQuotationSearch] = useState<string>('');

  const filteredQuotationProducts = useMemo(() => {
    const products = performaSummary?.masterPerforma?.products;
    if (!products || !Array.isArray(products)) return [];
    if (!quotationSearch.trim()) return products;
    const q = quotationSearch.toLowerCase().trim();
    return products.filter((p: any) =>
      (p.productName || '').toLowerCase().includes(q)
    );
  }, [performaSummary, quotationSearch]);

  const filteredProductOptions = useMemo(() => {
    if (!company || !company.trim()) return productOptions;
    const c = company.trim().toLowerCase();
    return productOptions.filter((p) => (p.company || '').trim().toLowerCase() === c);
  }, [productOptions, company]);

  const handleCompanySelection = (nextCompany: string) => {
    setCompany(nextCompany);
    if (nextCompany.trim() && selectedProduct) {
      const c = nextCompany.trim().toLowerCase();
      const stillValid = productOptions.some(
        (p) => p.name === selectedProduct && (p.company || '').trim().toLowerCase() === c
      );
      if (!stillValid) {
        setSelectedProduct('');
        setRate('');
        setPkt('');
      }
    }
  };

  // Warning Dialog State for Additional Product / Exceeded Cases
  const [warningDialog, setWarningDialog] = useState<{
    open: boolean;
    type: 'NEW_PRODUCT' | 'EXCEEDED_CASES';
    productName: string;
    quantity: string;
    rate: string;
    pkt: string;
    performaNumber: string;
    remainingCases: number;
    extraCases: number;
    pendingRowData?: {
      particular: string;
      quantity: string;
      rate: string;
      pktUnit: string;
      isEdit?: boolean;
      editId?: string;
    };
  }>({
    open: false,
    type: 'NEW_PRODUCT',
    productName: '',
    quantity: '',
    rate: '',
    pkt: '',
    performaNumber: '',
    remainingCases: 0,
    extraCases: 0,
  });

  // Subtab 3: Account Details State
  const [accountDetails, setAccountDetails] = useState<any[]>([]);
  const [accountLoading, setAccountLoading] = useState(false);

  // Subtab 4: Particular Details State
  const [particularDetails, setParticularDetails] = useState<any[]>([]);
  const [particularLoading, setParticularLoading] = useState(false);
  const [filterParticularCompany, setFilterParticularCompany] = useState<string>('ALL');

  const filteredParticularRows = useMemo(() => {
    return particularDetails.filter((row) => {
      if (filterParticularCompany && filterParticularCompany !== 'ALL') {
        const rowComp = (row.companyName || '').trim().toLowerCase();
        if (rowComp !== filterParticularCompany.toLowerCase()) {
          return false;
        }
      }
      return true;
    });
  }, [particularDetails, filterParticularCompany]);

  const particularCasesSummary = useMemo(() => {
    let totalBooked = 0;
    let totalOut = 0;
    let totalPending = 0;

    const uniqueCusts = new Map<string, { booked: number; out: number; pending: number }>();
    for (const r of filteredParticularRows) {
      const cKey = (r.customerName || '').toLowerCase().trim();
      const bCases = Number(r.totalCustomerCases) || 0;
      const oCases = Number(r.deliveredCaseCount) || (Number(r.caseCount) || 0);
      const pCases = Number(r.pendingCaseCount) || 0;

      if (!uniqueCusts.has(cKey)) {
        uniqueCusts.set(cKey, { booked: bCases, out: oCases, pending: pCases });
      } else {
        const existing = uniqueCusts.get(cKey)!;
        if (bCases > existing.booked) existing.booked = bCases;
        if (oCases > existing.out) {
          existing.out = oCases;
          existing.pending = pCases;
        }
      }
    }

    for (const val of uniqueCusts.values()) {
      totalBooked += val.booked;
      totalOut += val.out;
      totalPending += (val.booked > 0 ? Math.max(0, val.booked - val.out) : val.pending);
    }

    if (totalOut === 0) {
      totalOut = filteredParticularRows.reduce((acc, r) => acc + (parseFloat(r.caseCount) || 0), 0);
    }

    return { totalBooked, totalOut, totalPending, totalBills: filteredParticularRows.length };
  }, [filteredParticularRows]);

  // Subtab 5: Add Credit Form State
  const DEFAULT_TRANSFER_ACCOUNTS = [
    'GPK Main Current A/C',
    'GPK Cash Counter',
    'S. Nagaraj (GPay)',
    'Axis Bank A/C',
    'HDFC Bank A/C',
  ];

  const DEFAULT_BANK_NAMES = [
    'State Bank of India',
    'HDFC Bank',
    'ICICI Bank',
    'Axis Bank',
    'Canara Bank',
    'Indian Bank',
    'Kotak Mahindra Bank',
    'Punjab National Bank',
    'Bank of Baroda',
    'Union Bank of India',
  ];

  const [transferAccountOptions, setTransferAccountOptions] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('gpk_transfer_account_names');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed to load transfer accounts:', e);
    }
    return DEFAULT_TRANSFER_ACCOUNTS;
  });

  const [bankNameOptions, setBankNameOptions] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('gpk_bank_names');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed to load bank names:', e);
    }
    return DEFAULT_BANK_NAMES;
  });

  const [addCreditCustomerName, setAddCreditCustomerName] = useState<string>('');
  const [creditPaymentMode, setCreditPaymentMode] = useState<string>('Bank Transfer');
  const [creditDepositAccount, setCreditDepositAccount] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('gpk_transfer_account_names');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed[0];
        }
      }
    } catch (e) {}
    return 'GPK Main Current A/C';
  });
  const [creditBankName, setCreditBankName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('gpk_bank_names');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed[0];
        }
      }
    } catch (e) {}
    return 'State Bank of India';
  });
  const [creditAmount, setCreditAmount] = useState<string>('');
  const [creditDate, setCreditDate] = useState<string>(() => {
    const today = new Date();
    return today.toLocaleDateString('en-GB').replace(/\//g, '-');
  });
  const [creditLoading, setCreditLoading] = useState(false);
  const [openAddAccountDialog, setOpenAddAccountDialog] = useState(false);
  const [newAccountNameInput, setNewAccountNameInput] = useState('');
  const [openAddBankDialog, setOpenAddBankDialog] = useState(false);
  const [newBankNameInput, setNewBankNameInput] = useState('');

  const handleSaveNewAccount = () => {
    const trimmed = newAccountNameInput.trim();
    if (!trimmed) return;
    setTransferAccountOptions((prev) => {
      const updated = prev.includes(trimmed) ? prev : [...prev, trimmed];
      try {
        localStorage.setItem('gpk_transfer_account_names', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
    setCreditDepositAccount(trimmed);
    setNewAccountNameInput('');
  };

  const handleDeleteAccountOption = (nameToDelete: string) => {
    setTransferAccountOptions((prev) => {
      const updated = prev.filter((name) => name !== nameToDelete);
      try {
        localStorage.setItem('gpk_transfer_account_names', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
    setCreditDepositAccount((prev) => {
      if (prev === nameToDelete) {
        const remaining = transferAccountOptions.filter((name) => name !== nameToDelete);
        return remaining[0] || '';
      }
      return prev;
    });
  };

  const handleSaveNewBank = () => {
    const trimmed = newBankNameInput.trim();
    if (!trimmed) return;
    setBankNameOptions((prev) => {
      const updated = prev.includes(trimmed) ? prev : [...prev, trimmed];
      try {
        localStorage.setItem('gpk_bank_names', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
    setCreditBankName(trimmed);
    setNewBankNameInput('');
  };

  const handleDeleteBankOption = (nameToDelete: string) => {
    setBankNameOptions((prev) => {
      const updated = prev.filter((name) => name !== nameToDelete);
      try {
        localStorage.setItem('gpk_bank_names', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
    setCreditBankName((prev) => {
      if (prev === nameToDelete) {
        const remaining = bankNameOptions.filter((name) => name !== nameToDelete);
        return remaining[0] || '';
      }
      return prev;
    });
  };

  // Bill Print Modal State
  const [selectedBillForPrint, setSelectedBillForPrint] = useState<BillPrintData | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [openAccountDateModal, setOpenAccountDateModal] = useState(false);
  const [openParticularDateModal, setOpenParticularDateModal] = useState(false);

  // Edit Particular Modal State & Direct Tab Edit State
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [editingBillNumber, setEditingBillNumber] = useState<string>('');
  const [openEditParticularModal, setOpenEditParticularModal] = useState(false);
  const [editBillForm, setEditBillForm] = useState<{
    billNo: string;
    date: string;
    customerName: string;
    companyName: string;
    transport: string;
    caseCount: string;
    discount: string;
    packing: string;
    tax: string;
    products: Array<{
      id?: string;
      slNo?: number | string;
      category?: string;
      particular: string;
      quantity: string;
      rate: string;
      pktUnit: string;
      ratePer?: string;
      caseContents?: string;
      amount: string;
    }>;
  }>({
    billNo: '',
    date: '',
    customerName: '',
    companyName: '',
    transport: '',
    caseCount: '0',
    discount: '0',
    packing: '0',
    tax: '0',
    products: [],
  });
  const [editBillLoading, setEditBillLoading] = useState(false);
  const [taxBasePerCase, setTaxBasePerCase] = useState<number>(() => getStoredTaxBasePerCase());

  useEffect(() => {
    const syncSetting = () => {
      SettingsApi.get()
        .then((res: any) => {
          const s = res?.data ?? res;
          if (typeof s?.taxBasePerCase === 'number' && s.taxBasePerCase >= 0) {
            setTaxBasePerCase(s.taxBasePerCase);
            localStorage.setItem('gpk_tax_base_per_case', String(s.taxBasePerCase));
          }
        })
        .catch(() => {});
    };
    syncSetting();
    const onUpdated = (e: any) => {
      const nextVal = e?.detail?.taxBasePerCase;
      if (typeof nextVal === 'number' && nextVal >= 0) {
        setTaxBasePerCase(nextVal);
      } else {
        setTaxBasePerCase(getStoredTaxBasePerCase());
      }
    };
    window.addEventListener('gpk-settings-updated', onUpdated);
    return () => window.removeEventListener('gpk-settings-updated', onUpdated);
  }, []);
  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' | 'info' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  // Automatically calculate total case count from added product rows
  useEffect(() => {
    if (productRows.length > 0) {
      const totalCases = productRows.reduce((acc, row) => acc + (parseFloat(row.quantity) || 0), 0);
      setCaseCount(String(totalCases));
    } else {
      setCaseCount('0');
    }
  }, [productRows]);

  // Update customer and subtab only on explicit cross-page navigation or customer login
  useEffect(() => {
    if (navigationKey === 0 && !isCustomer) return;
    if (initialCustomerName) {
      setCurrentCustomerName(initialCustomerName);
      setFilterCustomer(initialCustomerName);
      setAddCreditCustomerName(initialCustomerName);
      const match = customerOptions.find((c) => c.name === initialCustomerName);
      setSelectedCustomerId(match ? match.id : '');
    } else if (!isCustomer) {
      setCurrentCustomerName('');
      setFilterCustomer('');
      setAddCreditCustomerName('');
      setSelectedCustomerId('');
    }
    if (initialSubTab && !isCustomer) {
      setActiveSubTab(initialSubTab);
    }
  }, [navigationKey, isCustomer, initialCustomerName, initialSubTab]);

  // Keep selectedCustomerId synced once customerOptions loads without resetting user selections
  useEffect(() => {
    if (!currentCustomerName || selectedCustomerId || customerOptions.length === 0) return;
    const match = customerOptions.find((c) => c.name === currentCustomerName);
    if (match) {
      setSelectedCustomerId(match.id);
    }
  }, [customerOptions, currentCustomerName, selectedCustomerId]);

  // Fetch Customer Performa Summary whenever customer changes
  useEffect(() => {
    if (!currentCustomerName || currentCustomerName === 'ALL' || currentCustomerName === 'All Customers') {
      setPerformaSummary(null);
      return;
    }
    let isMounted = true;
    const loadPerforma = async () => {
      try {
        setLoadingPerforma(true);
        const res = await PerformasApi.getCustomerSummary(currentCustomerName);
        if (isMounted) {
          setPerformaSummary(res);
        }
      } catch (err) {
        console.warn('Failed to fetch customer performa summary:', err);
        if (isMounted) setPerformaSummary(null);
      } finally {
        if (isMounted) setLoadingPerforma(false);
      }
    };
    loadPerforma();
    return () => {
      isMounted = false;
    };
  }, [currentCustomerName]);

  // Load Dropdown Options (and silently refresh when returning to this tab without wiping form state)
  const loadOptions = async (isInitial = false) => {
    try {
      const [custRes, compRes, prodRes] = await Promise.all([
        CustomersApi.getAll(),
        CompaniesApi.getAll(),
        ProductsApi.getAll(),
      ]);

      if (custRes && custRes.length > 0) {
        const mapped = custRes.map((c: any) => ({ id: c._id || c.id, name: c.name, mobile: c.mobile || '' }));
        setCustomerOptions(mapped);

        if (isInitial && currentCustomerName) {
          const existing = mapped.find((c: any) => c.name === currentCustomerName);
          if (existing) {
            setSelectedCustomerId(existing.id);
            setAddCreditCustomerName(existing.name);
            setFilterCustomer(existing.name);
          }
        }
      }

      if (compRes && compRes.length > 0) {
        const mapped = compRes.map((c: any) => ({ id: c._id || c.id, name: c.name }));
        setCompanyOptions(mapped);
      }

      if (prodRes && prodRes.length > 0) {
        const mapped = prodRes.map((p: any) => ({
          id: p._id || p.id,
          slNo: p.slNo,
          category: (p.category || '').trim(),
          name: p.name,
          rate: p.rate || 0,
          pktUnit: p.pktUnit || '1',
          ratePer: (p.ratePer || '').trim(),
          caseContents: (p.caseContents || '').trim(),
          caseCount: p.caseCount || 0,
          company: (p.company || p.companyName || '').trim(),
        }));
        setProductOptions(mapped);
      }
    } catch (err) {
      console.error('Error loading dropdown options:', err);
    }
  };

  useEffect(() => {
    loadOptions(true);
  }, []);

  const wasActiveRef = useRef(isActive);
  useEffect(() => {
    if (isActive && !wasActiveRef.current) {
      loadOptions(false);
    }
    wasActiveRef.current = isActive;
  }, [isActive]);

  // Fetch Accounts
  const fetchAccounts = async (targetCustomer?: string) => {
    try {
      setAccountLoading(true);
      const cust = isCustomer
        ? (initialCustomerName || currentCustomerName || filterCustomer)
        : (targetCustomer !== undefined ? targetCustomer : filterCustomer);

      if (isCustomer && (!cust || cust === 'ALL' || cust === 'All Customers')) {
        setAccountDetails([]);
        return;
      }

      const data = await AccountsApi.getAll(cust && cust !== 'ALL' && cust !== 'All Customers' ? cust : undefined);
      setAccountDetails(data || []);
    } catch (err) {
      console.error('Failed to load accounts:', err);
    } finally {
      setAccountLoading(false);
    }
  };

  // Fetch Particulars (Loads bills filtered by customer, or all)
  const fetchParticulars = async (targetCustomer?: string) => {
    try {
      setParticularLoading(true);
      const cust = isCustomer
        ? (initialCustomerName || currentCustomerName || filterCustomer)
        : (targetCustomer !== undefined ? targetCustomer : filterCustomer);

      if (isCustomer && (!cust || cust === 'ALL' || cust === 'All Customers')) {
        setParticularDetails([]);
        return;
      }

      const data = await ParticularsApi.getAll(cust && cust !== 'ALL' && cust !== 'All Customers' ? cust : undefined);
      setParticularDetails(data || []);
    } catch (err) {
      console.error('Failed to load particulars:', err);
    } finally {
      setParticularLoading(false);
    }
  };

  useEffect(() => {
    if (isCustomer && activeSubTab !== 'Account Details' && activeSubTab !== 'Particular Details') {
      setActiveSubTab('Account Details');
    }
  }, [isCustomer, activeSubTab]);

  useEffect(() => {
    const custToFetch = isCustomer
      ? (initialCustomerName || currentCustomerName || filterCustomer)
      : filterCustomer;
    if (activeSubTab === 'Account Details') {
      fetchAccounts(custToFetch);
    } else if (activeSubTab === 'Particular Details') {
      fetchParticulars(custToFetch);
    }
  }, [activeSubTab, filterCustomer, initialCustomerName, isCustomer]);

  // Overall totals
  const overallTotals = useMemo(() => {
    let totalDebit = 0;
    let totalCredit = 0;
    accountDetails.forEach((row) => {
      totalDebit += parseFloat(String(row.debit || '0').replace(/,/g, '')) || 0;
      totalCredit += parseFloat(String(row.credit || '0').replace(/,/g, '')) || 0;
    });
    return {
      totalDebit,
      totalCredit,
      netBalance: totalCredit - totalDebit,
    };
  }, [accountDetails]);

  const handleSelectCustomerClick = () => {
    if (!selectedCustomerId && !currentCustomerName) {
      alert('Please select a customer first');
      return;
    }
    setActiveSubTab('Create Particular');
  };

  const findProductCatalogMeta = (prodName: string, compName?: string) => {
    const norm = (prodName || '').trim().toLowerCase();
    const normComp = (compName || '').trim().toLowerCase();
    if (!norm) return undefined;
    if (normComp) {
      const exactCompMatch = productOptions.find(
        (p) => p.name.trim().toLowerCase() === norm && (p.company || '').trim().toLowerCase() === normComp
      );
      if (exactCompMatch) return exactCompMatch;
    }
    return productOptions.find((p) => p.name.trim().toLowerCase() === norm);
  };

  // Helper to add product row to state
  const executeAddProductRow = (
    prodName: string,
    qty: string,
    rt: string,
    pktUnitVal: string,
    isAdditional: boolean
  ) => {
    const matchedProd = (company ? filteredProductOptions : productOptions).find(
      (p) => p.name.toLowerCase() === prodName.trim().toLowerCase()
    );
    const rowCompany = (company || matchedProd?.company || '').trim();
    const resolvedRatePer = prodRatePer.trim() || matchedProd?.ratePer || '';
    const resolvedCaseContents =
      prodCaseContents.trim() || matchedProd?.caseContents || (matchedProd?.caseCount ? String(matchedProd.caseCount) : '');

    // Commented out previous formula:
    // const caseVal = parseFloat(qty) || 0;
    // const piecesPerCase = parseFloat(pktUnitVal) || 1;
    // const totalPieces = caseVal * (piecesPerCase > 0 ? piecesPerCase : 1);
    // const lineAmt = (totalPieces * (parseFloat(rt) || 0)).toFixed(2);
    const lineAmt = calculateParticularLineAmount(rt, resolvedRatePer, resolvedCaseContents, qty, pktUnitVal);

    const newRow: ProductRowItem = {
      id: Date.now().toString(),
      slNo: prodSlNo || matchedProd?.slNo || '',
      category: prodCategory.trim() || matchedProd?.category || '',
      particular: prodName,
      quantity: qty,
      rate: rt,
      pktUnit: pktUnitVal && pktUnitVal !== '' ? pktUnitVal : '-',
      ratePer: resolvedRatePer,
      caseContents: resolvedCaseContents,
      amount: lineAmt,
      isAdditional,
      companyName: rowCompany,
    };
    if (!company && rowCompany) {
      setCompany(rowCompany);
    }
    setProductRows((prev) => [...prev, newRow]);
    setSelectedProduct('');
    setProdSlNo('');
    setProdCategory('');
    setQuantity('');
    setRate('');
    setPkt('');
    setProdRatePer('');
    setProdCaseContents('');
    focusProductInput('particular-product-input');
  };

  // Helper to save edited row to state
  const executeSaveEditRow = (
    id: string,
    prodName: string,
    qty: string,
    rt: string,
    pktUnitVal: string,
    isAdditional: boolean,
    categoryVal?: string,
    ratePerVal?: string,
    caseContentsVal?: string
  ) => {
    // Commented out previous formula:
    // const caseVal = parseFloat(qty) || 0;
    // const piecesPerCase = parseFloat(pktUnitVal) || 1;
    // const totalPieces = caseVal * (piecesPerCase > 0 ? piecesPerCase : 1);
    // const lineAmt = (totalPieces * (parseFloat(rt) || 0)).toFixed(2);

    setProductRows((prev) =>
      prev.map((row) =>
        row.id === id
          ? (() => {
            const nextRatePer = ratePerVal !== undefined ? ratePerVal.trim() : row.ratePer;
            const nextCaseContents = caseContentsVal !== undefined ? caseContentsVal.trim() : row.caseContents;
            const lineAmt = calculateParticularLineAmount(rt, nextRatePer, nextCaseContents, qty, pktUnitVal);
            return {
              ...row,
              category: categoryVal !== undefined ? categoryVal.trim() : row.category,
              particular: prodName.trim(),
              quantity: qty.trim(),
              rate: rt.trim(),
              pktUnit: pktUnitVal.trim() !== '' ? pktUnitVal.trim() : '-',
              ratePer: nextRatePer,
              caseContents: nextCaseContents,
              amount: lineAmt,
              isAdditional,
            };
          })()
          : row
      )
    );
    setEditingRowId(null);
  };

  // Navigate to Performa Page for customer to add/update products
  const handleGoToCustomerPerforma = () => {
    const cust = currentCustomerName || filterCustomer || '';
    if (cust) {
      localStorage.setItem('gpk_active_customer', cust);
    }
    localStorage.setItem('gpk_active_tab', 'Performa');
    localStorage.setItem('gpk_performa_subtab', 'Customer Performa List');
    setWarningDialog((prev) => ({ ...prev, open: false }));
    if (onNavigateToPerforma) {
      onNavigateToPerforma(cust);
    } else {
      window.location.reload();
    }
  };

  // Quick-import all remaining performa items
  const handleImportAllPerformaProducts = () => {
    if (!performaSummary?.masterPerforma?.products) return;
    const activeProducts = performaSummary.masterPerforma.products.filter(
      (p: any) => (p.remainingCases || 0) > 0
    );
    if (activeProducts.length === 0) {
      alert('All products in customer performa quotation(s) have already been fulfilled/consumed!');
      return;
    }

    const importedRows: ProductRowItem[] = activeProducts.map((p: any, idx: number) => {
      const rowComp = p.companyName || performaSummary?.masterPerforma?.companyName || company || '';
      const meta = findProductCatalogMeta(p.productName, rowComp);
      const resolvedRatePer = meta?.ratePer || '';
      const resolvedCaseContents = meta?.caseContents || (meta?.caseCount ? String(meta.caseCount) : '');
      // Commented out previous formula:
      // const caseVal = p.remainingCases || 1;
      // const piecesPerCase = parseFloat(p.pktPerUnit) || 1;
      // const totalPieces = caseVal * piecesPerCase;
      // const lineAmt = (totalPieces * (parseFloat(p.rate) || 0)).toFixed(2);
      const lineAmt = calculateParticularLineAmount(
        p.rate,
        resolvedRatePer,
        resolvedCaseContents,
        p.remainingCases || 1,
        p.pktPerUnit
      );
      return {
        id: (Date.now() + idx).toString(),
        slNo: meta?.slNo || '',
        category: p.category || p.productSnapshot?.category || meta?.category || '',
        particular: p.productName,
        quantity: String(p.remainingCases),
        rate: String(p.rate),
        pktUnit: String(p.pktPerUnit || '-'),
        ratePer: resolvedRatePer,
        caseContents: resolvedCaseContents,
        amount: lineAmt,
        isAdditional: false,
        companyName: rowComp,
      };
    });

    setProductRows((prev) => [...prev, ...importedRows]);
    const firstCompany = activeProducts.find((p: any) => p.companyName)?.companyName || performaSummary.masterPerforma.companyName;
    if (firstCompany && !company) {
      setCompany(firstCompany);
    }
  };

  // Quick-select a performa product to fill the form inputs
  const handleQuickSelectPerformaProduct = (p: any) => {
    const comp = p.companyName || p.productSnapshot?.companyName;
    const meta = findProductCatalogMeta(p.productName, comp);
    setSelectedProduct(p.productName);
    setProdSlNo(meta?.slNo ? String(meta.slNo) : '');
    setProdCategory(p.category || p.productSnapshot?.category || meta?.category || '');
    setQuantity(String(p.remainingCases > 0 ? p.remainingCases : p.requiredCases || 1));
    setRate(String(p.rate || ''));
    setPkt(String(p.pktPerUnit || ''));
    setProdRatePer(meta?.ratePer || '');
    setProdCaseContents(meta?.caseContents || (meta?.caseCount ? String(meta.caseCount) : ''));
    if (comp && !company) {
      setCompany(comp);
    }
  };

  // Clear product entry input fields
  const handleClearProductEntry = () => {
    setSelectedProduct('');
    setProdSlNo('');
    setProdCategory('');
    setQuantity('');
    setRate('');
    setPkt('');
    setProdRatePer('');
    setProdCaseContents('');
  };

  // Subtab 2: Product Line Addition with Performa Validation
  const handleAddProductRow = () => {
    if (!selectedProduct || !quantity || !rate) {
      alert('Please select Product, enter Case and Rate');
      return;
    }
    const caseVal = parseFloat(quantity) || 0;
    if (caseVal <= 0) {
      alert('Please enter a valid Case quantity greater than 0');
      return;
    }

    const activeMasterPerforma = performaSummary?.hasMasterPerforma ? performaSummary.masterPerforma : null;
    const isPerformaActive =
      activeMasterPerforma &&
      activeMasterPerforma.products &&
      activeMasterPerforma.products.length > 0;

    if (isPerformaActive) {
      const normInput = selectedProduct.trim().toLowerCase();
      const matchingProducts = activeMasterPerforma.products.filter((p: any) => {
        const pName = (p.productName || '').trim().toLowerCase();
        const pCode = (p.productCode || '').trim().toLowerCase();
        return pName === normInput || (pCode && pCode === normInput);
      });

      if (matchingProducts.length === 0) {
        // Warning: Product not in performa quotation
        setWarningDialog({
          open: true,
          type: 'NEW_PRODUCT',
          productName: selectedProduct.trim(),
          quantity: quantity.trim(),
          rate: rate.trim(),
          pkt: pkt ? pkt.trim() : '-',
          performaNumber: activeMasterPerforma.performaNumber,
          remainingCases: 0,
          extraCases: caseVal,
          pendingRowData: {
            particular: selectedProduct.trim(),
            quantity: quantity.trim(),
            rate: rate.trim(),
            pktUnit: pkt ? pkt.trim() : '-',
            isEdit: false,
          },
        });
        return;
      }

      // Check cases against performa remaining quota across all matching performas
      const totalRemCases = matchingProducts.reduce(
        (sum: number, p: any) => sum + (parseFloat(p.remainingCases) || 0),
        0
      );

      const existingCasesInTable = productRows
        .filter((r) => {
          const rName = r.particular.trim().toLowerCase();
          return (
            rName === normInput ||
            matchingProducts.some((mp: any) => mp.productCode && rName === mp.productCode.trim().toLowerCase())
          );
        })
        .reduce((sum, r) => sum + (parseFloat(r.quantity) || 0), 0);

      const totalWillBe = existingCasesInTable + caseVal;

      if (totalWillBe > totalRemCases) {
        const extra = Number((totalWillBe - totalRemCases).toFixed(2));
        const perfNums = Array.from(new Set(matchingProducts.map((p: any) => p.performaNumber).filter(Boolean))).join(', ') || activeMasterPerforma.performaNumber;
        setWarningDialog({
          open: true,
          type: 'EXCEEDED_CASES',
          productName: selectedProduct.trim(),
          quantity: quantity.trim(),
          rate: rate.trim(),
          pkt: pkt ? pkt.trim() : '-',
          performaNumber: perfNums,
          remainingCases: totalRemCases,
          extraCases: extra,
          pendingRowData: {
            particular: selectedProduct.trim(),
            quantity: quantity.trim(),
            rate: rate.trim(),
            pktUnit: pkt ? pkt.trim() : '-',
            isEdit: false,
          },
        });
        return;
      }
    }

    // Direct add (within quota or no active performa)
    executeAddProductRow(selectedProduct.trim(), quantity.trim(), rate.trim(), pkt ? pkt.trim() : '-', false);
  };

  // Start editing a product row
  const handleStartEditRow = (row: ProductRowItem) => {
    setEditingRowId(row.id);
    setEditRowData({
      category: row.category || '',
      particular: row.particular,
      quantity: row.quantity,
      rate: row.rate,
      pktUnit: row.pktUnit === '-' ? '' : row.pktUnit,
      ratePer: row.ratePer || '',
      caseContents: row.caseContents || '',
    });
  };

  // Save edited product row with Performa Validation
  const handleSaveEditRow = (id: string) => {
    if (!editRowData.particular || !editRowData.quantity || !editRowData.rate) {
      alert('Please enter Product, Cases, and Rate');
      return;
    }
    const caseVal = parseFloat(editRowData.quantity) || 0;
    if (caseVal <= 0) {
      alert('Please enter a valid Case quantity greater than 0');
      return;
    }

    const activeMasterPerforma = performaSummary?.hasMasterPerforma ? performaSummary.masterPerforma : null;
    const isPerformaActive =
      activeMasterPerforma &&
      activeMasterPerforma.products &&
      activeMasterPerforma.products.length > 0;

    if (isPerformaActive) {
      const normInput = editRowData.particular.trim().toLowerCase();
      const matchingProducts = activeMasterPerforma.products.filter((p: any) => {
        const pName = (p.productName || '').trim().toLowerCase();
        const pCode = (p.productCode || '').trim().toLowerCase();
        return pName === normInput || (pCode && pCode === normInput);
      });

      if (matchingProducts.length === 0) {
        setWarningDialog({
          open: true,
          type: 'NEW_PRODUCT',
          productName: editRowData.particular.trim(),
          quantity: editRowData.quantity.trim(),
          rate: editRowData.rate.trim(),
          pkt: editRowData.pktUnit ? editRowData.pktUnit.trim() : '-',
          performaNumber: activeMasterPerforma.performaNumber,
          remainingCases: 0,
          extraCases: caseVal,
          pendingRowData: {
            particular: editRowData.particular.trim(),
            quantity: editRowData.quantity.trim(),
            rate: editRowData.rate.trim(),
            pktUnit: editRowData.pktUnit ? editRowData.pktUnit.trim() : '-',
            isEdit: true,
            editId: id,
          },
        });
        return;
      }

      // Check cases excluding current row being edited across all matching performas
      const totalRemCases = matchingProducts.reduce(
        (sum: number, p: any) => sum + (parseFloat(p.remainingCases) || 0),
        0
      );

      const otherCasesInTable = productRows
        .filter(
          (r) =>
            r.id !== id &&
            (r.particular.trim().toLowerCase() === normInput ||
              matchingProducts.some(
                (mp: any) => mp.productCode && r.particular.trim().toLowerCase() === mp.productCode.trim().toLowerCase()
              ))
        )
        .reduce((sum, r) => sum + (parseFloat(r.quantity) || 0), 0);

      const totalWillBe = otherCasesInTable + caseVal;

      if (totalWillBe > totalRemCases) {
        const extra = Number((totalWillBe - totalRemCases).toFixed(2));
        const perfNums = Array.from(new Set(matchingProducts.map((p: any) => p.performaNumber).filter(Boolean))).join(', ') || activeMasterPerforma.performaNumber;
        setWarningDialog({
          open: true,
          type: 'EXCEEDED_CASES',
          productName: editRowData.particular.trim(),
          quantity: editRowData.quantity.trim(),
          rate: editRowData.rate.trim(),
          pkt: editRowData.pktUnit ? editRowData.pktUnit.trim() : '-',
          performaNumber: perfNums,
          remainingCases: totalRemCases,
          extraCases: extra,
          pendingRowData: {
            particular: editRowData.particular.trim(),
            quantity: editRowData.quantity.trim(),
            rate: editRowData.rate.trim(),
            pktUnit: editRowData.pktUnit ? editRowData.pktUnit.trim() : '-',
            isEdit: true,
            editId: id,
          },
        });
        return;
      }
    }

    executeSaveEditRow(
      id,
      editRowData.particular.trim(),
      editRowData.quantity.trim(),
      editRowData.rate.trim(),
      editRowData.pktUnit ? editRowData.pktUnit.trim() : '-',
      false,
      editRowData.category,
      editRowData.ratePer,
      editRowData.caseContents
    );
  };

  // Cancel editing product row
  const handleCancelEditRow = () => {
    setEditingRowId(null);
  };

  // Subtotal (Sum of all products)
  const subtotalAmount = useMemo(() => {
    return productRows.reduce((acc, row) => acc + (parseFloat(row.amount) || 0), 0);
  }, [productRows]);

  // Discount Calculation (Supports % like 5% or flat rupees like 500)
  const discountVal = useMemo(() => {
    if (!discount) return 0;
    const cleanDisc = String(discount).trim();
    const num = parseFloat(cleanDisc) || 0;
    if (num <= 0) return 0;
    if (cleanDisc.endsWith('%') || num <= 100) {
      return (subtotalAmount * num) / 100;
    }
    return num;
  }, [discount, subtotalAmount]);

  // Packing Calculation (Calculated from reduced amount after discount)
  const packingVal = useMemo(() => {
    if (!packing) return 0;
    const cleanPack = String(packing).trim();
    const num = parseFloat(cleanPack) || 0;
    if (num <= 0) return 0;
    const baseAfterDiscount = Math.max(0, subtotalAmount - discountVal);
    if (cleanPack.endsWith('%') || num <= 100) {
      return (baseAfterDiscount * num) / 100;
    }
    return num;
  }, [packing, subtotalAmount, discountVal]);

  // Tax Calculation (Formula: taxBasePerCase * totalCases * 18% or specified %)
  const taxVal = useMemo(() => {
    if (!tax) return 0;
    const cleanTax = String(tax).trim();
    if (cleanTax === '0') return 0;
    const num = parseFloat(cleanTax.replace(/[^0-9.]/g, '')) || 0;
    if (num <= 0) return 0;
    const totalCases = productRows.reduce((acc, row) => acc + (parseFloat(row.quantity) || 0), 0);
    if (cleanTax.endsWith('%') || num <= 100) {
      return Number(((taxBasePerCase * totalCases * num) / 100).toFixed(2));
    }
    return num;
  }, [tax, productRows, taxBasePerCase]);

  // Final Net Total Amount
  const finalTotalAmount = useMemo(() => {
    const net = Math.max(0, subtotalAmount - discountVal + packingVal + taxVal);
    return net.toFixed(2);
  }, [subtotalAmount, discountVal, packingVal, taxVal]);

  // Subtab 2: Submit Particular Bill (Create or Update)
  const handleCreateParticular = async () => {
    if (createLoading) return;
    if (!billNo || !billNo.trim()) {
      alert('Please enter a Bill Number');
      return;
    }
    if (!currentCustomerName) {
      alert('Please select a Customer');
      return;
    }
    if (productRows.length === 0) {
      alert('Please add at least one Product Item');
      return;
    }

    // If editing existing bill from "Create Particular" tab:
    if (editingBillId) {
      try {
        setCreateLoading(true);
        const finalBillCompany = company ? company.trim() : (productRows.find((p) => p.companyName)?.companyName || '');
        await ParticularsApi.update(editingBillId, {
          customerName: currentCustomerName || 'General',
          caseCount: caseCount || '0',
          companyName: finalBillCompany,
          discount: discount || '0',
          transport: transport || '-',
          packing: packing || '0',
          billNo: billNo.trim(),
          tax: tax || '0',
          taxBasePerCase,
          amount: subtotalAmount.toFixed(2),
          total: finalTotalAmount,
          date: date,
          products: productRows.map((p) => ({
            ...p,
            companyName: p.companyName || finalBillCompany,
          })),
        });

        const assignedBillNo = billNo.trim();
        const targetCustName = currentCustomerName || 'Customer';
        const successMsg = `Bill #${assignedBillNo} for ${targetCustName} updated successfully!`;
        alert(successMsg);
        setToast({ open: true, message: successMsg, severity: 'success' });

        setEditingBillId(null);
        setEditingBillNumber('');
        setBillNo('');
        setCompany('');
        setSelectedProduct('');
        setProductRows([]);
        setCaseCount('0');
        setDiscount('');
        setTransport('');
        setPacking('');
        setTax('');

        const createdCustomer = currentCustomerName || 'General';
        setFilterCustomer(createdCustomer);
        setFilterParticularCompany('ALL');
        fetchAccounts(createdCustomer);
        fetchParticulars(createdCustomer);
        if (currentCustomerName) {
          PerformasApi.getCustomerSummary(currentCustomerName)
            .then((res) => setPerformaSummary(res))
            .catch(() => {});
        }

        setActiveSubTab('Particular Details');
      } catch (err) {
        console.error('Failed to update particular bill:', err);
        alert('Error updating particular bill');
      } finally {
        setCreateLoading(false);
      }
      return;
    }

    try {
      setCreateLoading(true);
      const finalBillCompany = company ? company.trim() : (productRows.find((p) => p.companyName)?.companyName || '');
      const created = await ParticularsApi.create({
        customerName: currentCustomerName || 'General',
        caseCount: caseCount || '0',
        companyName: finalBillCompany,
        discount: discount || '0',
        transport: transport || '-',
        packing: packing || '0',
        billNo: billNo.trim(),
        tax: tax || '0',
        taxBasePerCase,
        amount: subtotalAmount.toFixed(2),
        total: finalTotalAmount,
        date: date,
        products: productRows.map((p) => ({
          ...p,
          companyName: p.companyName || finalBillCompany,
        })),
        performaId: performaSummary?.masterPerforma?._id,
        performaNumber: performaSummary?.masterPerforma?.performaNumber,
      });

      const assignedBillNo = created?.billNo || billNo.trim();
      const matchedCustomer = customerOptions.find((c) => c.name.toLowerCase() === (currentCustomerName || '').toLowerCase());
      const customerMobile = matchedCustomer?.mobile || '';
      const createdBillData: BillPrintData = {
        billNo: assignedBillNo,
        customerName: currentCustomerName || 'General',
        companyName: finalBillCompany,
        preparedBy: '',
        phone: customerMobile,
        email: 'info@gpkcrackers.com',
        website: 'www.gpkcrackers.com',
        transport: transport && transport.trim() !== '' && transport !== '-' ? transport.trim() : '-',
        caseCount: caseCount || '0',
        date: date,
        products: productRows.map((p) => ({
          slNo: p.slNo,
          category: p.category || '',
          particular: p.particular,
          quantity: p.quantity,
          rate: p.rate,
          pktUnit: p.pktUnit,
          ratePer: p.ratePer || '',
          caseContents: p.caseContents || '',
          amount: p.amount,
          isAdditional: p.isAdditional,
          companyName: p.companyName || finalBillCompany,
        })),
        amount: subtotalAmount.toFixed(2),
        discount: discount || '0',
        packing: packing || '0',
        tax: tax || '0',
        taxBasePerCase,
        total: finalTotalAmount,
        performaNumber: performaSummary?.masterPerforma?.performaNumber || created?.performaNumber,
      };

      const targetCustName = currentCustomerName || 'Customer';
      const successMsg = `Bill No #${assignedBillNo} for ${targetCustName} has created successfully!`;
      alert(successMsg);
      setToast({ open: true, message: successMsg, severity: 'success' });

      setBillNo('');
      setCompany('');
      setSelectedProduct('');
      setProductRows([]);
      setCaseCount('0');
      setDiscount('');
      setTransport('');
      setPacking('');
      setTax('');

      const createdCustomer = currentCustomerName || 'General';
      setFilterCustomer(createdCustomer);
      setFilterParticularCompany('ALL');
      fetchAccounts(createdCustomer);
      fetchParticulars(createdCustomer);
      if (currentCustomerName) {
        PerformasApi.getCustomerSummary(currentCustomerName)
          .then((res) => setPerformaSummary(res))
          .catch(() => { });
      }

      setActiveSubTab('Particular Details');

      // Open the print invoice modal automatically
      setSelectedBillForPrint(createdBillData);
      setPrintModalOpen(true);
    } catch (err) {
      console.error('Failed to create particular:', err);
      alert('Error creating particular bill');
    } finally {
      setCreateLoading(false);
    }
  };

  // Subtab 5: Submit Credit
  const handleAddCreditSubmit = async () => {
    const targetCust = addCreditCustomerName || currentCustomerName || (customerOptions[0]?.name ?? 'General');
    if (!creditAmount || parseFloat(creditAmount) <= 0) {
      alert('Please enter a valid credit amount');
      return;
    }

    try {
      setCreditLoading(true);
      const res = await AccountsApi.addCredit({
        customerName: targetCust,
        creditAmount: creditAmount.trim(),
        date: creditDate,
        paymentMode: creditPaymentMode || 'Bank Transfer',
        depositAccount: creditDepositAccount ? creditDepositAccount.trim() : (transferAccountOptions[0] || 'GPK Main Current A/C'),
        bankName: creditBankName ? creditBankName.trim() : '',
        reference: '',
        notes: `Payment via ${creditPaymentMode || 'Bank Transfer'}${creditBankName ? ` (${creditBankName.trim()})` : ''}${creditDepositAccount ? ` to A/C: ${creditDepositAccount.trim()}` : ''}`,
      });

      alert(res?.message || 'Credit added successfully!');
      setCreditAmount('');

      // Refresh all financial states
      fetchAccounts(filterCustomer);
      fetchParticulars();
      setActiveSubTab('Account Details');
    } catch (err: any) {
      console.error('Failed to add credit:', err);
      alert(err?.message || 'Error adding credit');
    } finally {
      setCreditLoading(false);
    }
  };

  // Delete handlers
  const handleDeleteAccountEntry = async (id: string) => {
    if (isCustomer) return;
    if (!window.confirm('Delete this account ledger transaction?')) return;
    try {
      const entryToDelete = accountDetails.find((a) => (a._id || a.id) === id);
      await AccountsApi.delete(id);
      setAccountDetails((prev) => prev.filter((a) => (a._id || a.id) !== id));
      if (entryToDelete) {
        setParticularDetails((prev) =>
          prev.filter((p) => {
            const pId = p._id || p.id;
            if (entryToDelete.particularId && (pId === entryToDelete.particularId || p._id === entryToDelete.particularId)) return false;
            if (entryToDelete.billNo && p.billNo === entryToDelete.billNo) return false;
            return true;
          })
        );
      }
      fetchAccounts(filterCustomer);
      fetchParticulars();
    } catch (err) {
      console.error('Failed to delete account entry:', err);
    }
  };

  const handleDeleteParticular = async (id: string) => {
    if (isCustomer) return;
    if (!window.confirm('Delete this particular bill?')) return;
    try {
      const billToDelete = particularDetails.find((p) => (p._id || p.id) === id);
      await ParticularsApi.delete(id);
      setParticularDetails((prev) => prev.filter((p) => (p._id || p.id) !== id));
      setAccountDetails((prev) =>
        prev.filter((a) => {
          if (a.particularId && (a.particularId === id || (billToDelete && a.particularId === (billToDelete._id || billToDelete.id)))) {
            return false;
          }
          if (billToDelete?.billNo && a.billNo && a.billNo === billToDelete.billNo) {
            return false;
          }
          return true;
        })
      );
      fetchAccounts(filterCustomer);
      fetchParticulars();
    } catch (err) {
      console.error('Failed to delete particular bill:', err);
    }
  };

  const handleOpenBillPrint = (billData: any, autoTrigger = false) => {
    const custName = billData.customerName || currentCustomerName || '';
    const matchedCustomer = customerOptions.find((c) => c.name.toLowerCase() === custName.toLowerCase());
    const customerMobile = (billData.phone && billData.phone !== '+91 98765 43210' ? billData.phone : '') || matchedCustomer?.mobile || '';

    const formattedBill: BillPrintData = {
      billNo: billData.billNo || '',
      date: billData.date || '',
      customerName: custName,
      companyName: billData.companyName || company || '',
      preparedBy: (billData.preparedBy && billData.preparedBy !== 'S.Nagaraj' && billData.preparedBy !== 'Nagaraj') ? billData.preparedBy : '',
      phone: customerMobile,
      email: 'info@gpkcrackers.com',
      website: 'www.gpkcrackers.com',
      transport: billData.transport && billData.transport.trim() !== '' && billData.transport !== '-' ? billData.transport.trim() : '-',
      caseCount: billData.caseCount || billData.cases || (billData.products ? billData.products.reduce((acc: number, p: any) => acc + (parseFloat(p.quantity) || 0), 0) : 0),
      products: (billData.products || []).map((p: any, idx: number) => {
        const pName = p.particular || p.particularName || p.name || '';
        const meta = findProductCatalogMeta(pName, p.companyName || billData.companyName || company);
        return {
          slNo: p.slNo || meta?.slNo || idx + 1,
          category: p.category || meta?.category || '',
          particular: pName,
          quantity: p.quantity || '',
          rate: p.rate || '',
          pktUnit: p.pktUnit || p.pkt || '',
          ratePer: p.ratePer || meta?.ratePer || '',
          caseContents: p.caseContents || meta?.caseContents || (meta?.caseCount ? String(meta.caseCount) : ''),
          amount: p.amount || '',
          companyName: p.companyName || '',
        };
      }),
      amount: billData.amount || billData.total || '0.00',
      discount: billData.discount !== undefined && billData.discount !== null ? String(billData.discount) : '0',
      packing: billData.packing !== undefined && billData.packing !== null ? String(billData.packing) : '0',
      tax: billData.tax !== undefined && billData.tax !== null ? String(billData.tax) : '0',
      taxBasePerCase: billData.taxBasePerCase,
      total: billData.total || billData.amount || '0.00',
      pdfData: billData.pdfData || '',
      pdfUrl: billData.pdfUrl || '',
      pdfName: billData.pdfName || '',
    };

    setSelectedBillForPrint(formattedBill);

    if (autoTrigger) {
      printBillDirectly(formattedBill);
    } else {
      setPrintModalOpen(true);
    }
  };

  // WhatsApp Share Handlers
  const handleShareBillWhatsApp = async (billData: any) => {
    try {
      const custName = billData.customerName || 'General';
      const matchedCustomer = customerOptions.find((c) => c.name.toLowerCase() === custName.toLowerCase());
      const customerMobile = (billData.phone && billData.phone !== '+91 98765 43210' ? billData.phone : '') || matchedCustomer?.mobile || '';

      const formattedBill: BillPrintData = {
        billNo: billData.billNo || '',
        customerName: custName,
        companyName: billData.companyName || '',
        preparedBy: (billData.preparedBy && billData.preparedBy !== 'S.Nagaraj' && billData.preparedBy !== 'Nagaraj') ? billData.preparedBy : '',
        phone: customerMobile,
        email: 'info@gpkcrackers.com',
        website: 'www.gpkcrackers.com',
        transport: billData.transport && billData.transport !== '-' ? billData.transport : '-',
        caseCount: billData.caseCount || '0',
        date: billData.date || new Date().toISOString().split('T')[0],
        products: (billData.products || []).map((p: any, idx: number) => {
          const pName = p.particular || p.particularName || p.name || 'Product';
          const meta = findProductCatalogMeta(pName, p.companyName || billData.companyName);
          return {
            slNo: p.slNo || meta?.slNo || idx + 1,
            category: p.category || meta?.category || '',
            particular: pName,
            quantity: String(p.quantity || '0'),
            rate: String(p.rate || '0'),
            pktUnit: p.pktUnit || p.pkt || '-',
            ratePer: p.ratePer || meta?.ratePer || '',
            caseContents: p.caseContents || meta?.caseContents || '',
            amount: String(p.amount || '0'),
          };
        }),
        amount: billData.amount || '0.00',
        discount: billData.discount !== undefined && billData.discount !== null ? String(billData.discount) : '0',
        packing: billData.packing !== undefined && billData.packing !== null ? String(billData.packing) : '0',
        tax: billData.tax !== undefined && billData.tax !== null ? String(billData.tax) : '0',
        total: billData.total || billData.amount || '0.00',
      };
      await shareBillOnWhatsApp(formattedBill);
    } catch (err) {
      console.error('Failed to share bill on WhatsApp:', err);
    }
  };

  const handleShareParticularsListWhatsApp = async () => {
    try {
      const cust = resolvedFilterName || 'All Customers';
      await shareParticularsListOnWhatsApp(cust, particularDetails);
    } catch (err) {
      console.error('Failed to share particulars on WhatsApp:', err);
    }
  };

  const handleShareLedgerWhatsApp = async () => {
    try {
      const cust = resolvedFilterName || 'All Customers';
      await shareLedgerOnWhatsApp(cust, accountDetails);
    } catch (err) {
      console.error('Failed to share ledger on WhatsApp:', err);
    }
  };

  // Edit Particular Handlers - Direct In-Tab Editing in "Create Particular"
  const handleOpenEditParticular = (row: any) => {
    if (isCustomer) return;
    const rowId = row._id || row.id || '';
    const bNo = row.billNo || '';
    setEditingBillId(rowId);
    setEditingBillNumber(bNo);
    setBillNo(bNo);
    setDate(row.date || '');

    const custName = row.customerName || '';
    setCurrentCustomerName(custName);
    try {
      localStorage.setItem('gpk_active_customer', custName);
    } catch {}

    const matchedCustomer = customerOptions.find(
      (c) => c.name.toLowerCase() === custName.toLowerCase()
    );
    if (matchedCustomer) {
      setSelectedCustomerId(matchedCustomer.id);
      setFilterCustomer(matchedCustomer.name);
      setAddCreditCustomerName(matchedCustomer.name);
    }

    setCompany(row.companyName || '');
    setTransport(row.transport && row.transport !== '-' ? row.transport : '');
    setCaseCount(String(row.caseCount || '0'));
    setDiscount(String(row.discount || '0'));
    setPacking(String(row.packing || '0'));
    setTax(String(row.tax || '0'));

    const mappedProducts: ProductRowItem[] = (row.products || []).map((p: any, idx: number) => {
      const pName = p.particular || p.particularName || p.name || '';
      const rowComp = p.companyName || row.companyName || '';
      const meta = findProductCatalogMeta(pName, rowComp);
      return {
        id: p._id || p.id || `prod-${idx}-${Date.now()}`,
        slNo: p.slNo || meta?.slNo || '',
        category: p.category || meta?.category || '',
        particular: pName,
        quantity: String(p.quantity || '0'),
        rate: String(p.rate || '0'),
        pktUnit: p.pktUnit || p.pkt || '-',
        ratePer: p.ratePer || meta?.ratePer || '',
        caseContents: p.caseContents || meta?.caseContents || (meta?.caseCount ? String(meta.caseCount) : ''),
        amount: String(p.amount || '0'),
        isAdditional: p.isAdditional || false,
        companyName: rowComp,
      };
    });
    setProductRows(mappedProducts);

    if (custName) {
      PerformasApi.getCustomerSummary(custName)
        .then((res) => setPerformaSummary(res))
        .catch(() => {});
    }

    setActiveSubTab('Create Particular');
    setToast({
      open: true,
      message: `Bill #${bNo} loaded into Create Particular for editing.`,
      severity: 'info',
    });
  };

  const handleCancelEditParticular = () => {
    setEditingBillId(null);
    setEditingBillNumber('');
    setBillNo('');
    setCompany('');
    setSelectedProduct('');
    setProductRows([]);
    setCaseCount('0');
    setDiscount('');
    setTransport('');
    setPacking('');
    setTax('');
    setActiveSubTab('Particular Details');
  };

  const handleAddEditProductRow = () => {
    setEditBillForm((prev) => {
      const updated = [
        ...prev.products,
        {
          id: `edit-prod-${Date.now()}`,
          slNo: productOptions[0]?.slNo || '',
          category: productOptions[0]?.category || '',
          particular: productOptions[0]?.name || '',
          quantity: '1',
          rate: String(productOptions[0]?.rate || 0),
          pktUnit: productOptions[0]?.pktUnit || '1',
          ratePer: productOptions[0]?.ratePer || '',
          caseContents: productOptions[0]?.caseContents || '',
          amount: '0.00',
        },
      ];
      const totalCases = updated.reduce((sum, p) => sum + (parseFloat(p.quantity) || 0), 0);
      return { ...prev, products: updated, caseCount: String(totalCases) };
    });
  };

  const handleUpdateEditProductRow = (index: number, field: string, val: string) => {
    setEditBillForm((prev) => {
      const updated = [...prev.products];
      const row = { ...updated[index], [field]: val };
      if (field === 'quantity' || field === 'rate' || field === 'ratePer' || field === 'caseContents' || field === 'pktUnit') {
        // Commented out previous formula:
        // const q = parseFloat(field === 'quantity' ? val : row.quantity) || 0;
        // const r = parseFloat(field === 'rate' ? val : row.rate) || 0;
        // const pktStr = (field === 'pktUnit' ? val : row.pktUnit) || '';
        // const pNum = parseFloat(pktStr);
        // const pieces = !isNaN(pNum) && pNum > 0 ? pNum : 1;
        // row.amount = (q * pieces * r).toFixed(2);
        row.amount = calculateParticularLineAmount(
          row.rate,
          row.ratePer,
          row.caseContents,
          row.quantity,
          row.pktUnit
        );
      }
      updated[index] = row;
      const totalCases = updated.reduce((sum, p) => sum + (parseFloat(p.quantity) || 0), 0);
      return { ...prev, products: updated, caseCount: String(totalCases) };
    });
  };

  const handleDeleteEditProductRow = (index: number) => {
    setEditBillForm((prev) => {
      const updated = prev.products.filter((_, i) => i !== index);
      const totalCases = updated.reduce((sum, p) => sum + (parseFloat(p.quantity) || 0), 0);
      return { ...prev, products: updated, caseCount: String(totalCases) };
    });
  };

  // Edit Calculation Hooks
  const editSubtotal = useMemo(() => {
    return editBillForm.products.reduce((acc, p) => acc + (parseFloat(p.amount) || 0), 0);
  }, [editBillForm.products]);

  const editDiscountVal = useMemo(() => {
    const dStr = String(editBillForm.discount || '').trim();
    if (!dStr) return 0;
    const cleanDisc = dStr.replace(/[^0-9.]/g, '');
    const dNum = parseFloat(cleanDisc) || 0;
    if (dNum <= 0) return 0;
    return dStr.includes('%') || dNum <= 100 ? (editSubtotal * dNum) / 100 : dNum;
  }, [editSubtotal, editBillForm.discount]);

  const editPackingVal = useMemo(() => {
    const pStr = String(editBillForm.packing || '').trim();
    if (!pStr) return 0;
    const cleanPack = pStr.replace(/[^0-9.]/g, '');
    const pNum = parseFloat(cleanPack) || 0;
    if (pNum <= 0) return 0;
    const baseAfterDiscount = Math.max(0, editSubtotal - editDiscountVal);
    return pStr.includes('%') || pNum <= 100 ? (baseAfterDiscount * pNum) / 100 : pNum;
  }, [editSubtotal, editDiscountVal, editBillForm.packing]);

  const editTaxVal = useMemo(() => {
    const tStr = String(editBillForm.tax || '').trim();
    if (!tStr || tStr === '0') return 0;
    const cleanTax = tStr.replace(/[^0-9.]/g, '');
    const tNum = parseFloat(cleanTax) || 0;
    if (tNum <= 0) return 0;
    if (tStr.includes('%') || tNum <= 100) {
      const totalCases = (editBillForm.products || []).reduce((sum, p) => sum + (parseFloat(p.quantity) || 0), 0);
      return Number(((taxBasePerCase * totalCases * tNum) / 100).toFixed(2));
    }
    return tNum;
  }, [editBillForm.tax, editBillForm.products, taxBasePerCase]);

  const editFinalTotal = useMemo(() => {
    const net = Math.max(0, editSubtotal - editDiscountVal + editPackingVal + editTaxVal);
    return net.toFixed(2);
  }, [editSubtotal, editDiscountVal, editPackingVal, editTaxVal]);

  const handleSaveEditParticular = async () => {
    if (isCustomer || !editingBillId) return;
    try {
      setEditBillLoading(true);
      await ParticularsApi.update(editingBillId, {
        customerName: editBillForm.customerName,
        companyName: editBillForm.companyName,
        date: editBillForm.date,
        transport: editBillForm.transport || '-',
        caseCount: editBillForm.caseCount || '0',
        discount: editBillForm.discount || '0',
        packing: editBillForm.packing || '0',
        tax: editBillForm.tax || '0',
        billNo: editBillForm.billNo,
        amount: editSubtotal.toFixed(2),
        total: editFinalTotal,
        products: editBillForm.products,
      });

      await fetchParticulars();
      await fetchAccounts(filterCustomer);
      setOpenEditParticularModal(false);
      setToast({
        open: true,
        message: `Bill #${editBillForm.billNo} updated successfully!`,
        severity: 'success',
      });
    } catch (err) {
      console.error('Failed to update particular bill:', err);
      alert('Error updating bill details');
    } finally {
      setEditBillLoading(false);
    }
  };

  return (
    <Box
      sx={{
        width: '100%',
        p: { xs: 2, sm: 2.5, md: 3 },
        boxSizing: 'border-box',
      }}
    >
      {/* Subtabs Bar */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: { xs: 2.5, sm: 3, md: 4 },
          mb: 2.5,
          overflowX: 'auto',
          flexWrap: { xs: 'nowrap', md: 'wrap' },
          whiteSpace: 'nowrap',
          WebkitOverflowScrolling: 'touch',
          borderBottom: '1px solid #EEF2F6',
          pb: 0.8,
          '&::-webkit-scrollbar': { height: '3px' },
          '&::-webkit-scrollbar-thumb': { backgroundColor: '#CBD5E1', borderRadius: '3px' },
        }}
      >
        {(isCustomer
          ? (['Account Details', 'Particular Details'] as ParticularSubTab[])
          : SUB_TABS
        ).map((tab) => {
          const isActive = activeSubTab === tab;
          return (
            <Box
              key={tab}
              onClick={() => setActiveSubTab(tab)}
              sx={{
                position: 'relative',
                pb: 1.2,
                cursor: 'pointer',
              }}
            >
              <Typography
                sx={{
                  fontSize: '14px',
                  fontWeight: isActive ? 700 : 600,
                  color: isActive ? '#1D4ED8' : '#475569',
                  backgroundColor: isActive && tab === 'Add Credit' ? '#F0F9FF' : 'transparent',
                  px: isActive && tab === 'Add Credit' ? 1.5 : 0.5,
                  py: isActive && tab === 'Add Credit' ? 0.6 : 0,
                  borderRadius: '6px',
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    color: '#1D4ED8',
                  },
                }}
              >
                {tab === 'Create Particular' && editingBillId ? `Edit Bill #${editingBillNumber || billNo}` : tab}
              </Typography>

              {/* Active Tab Underline Bar */}
              {isActive && (
                <Box
                  sx={{
                    position: 'absolute',
                    bottom: 0,
                    left: 0,
                    right: 0,
                    height: '2.5px',
                    background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 55%, #38BDF8 100%)',
                    borderTopLeftRadius: '2px',
                    borderTopRightRadius: '2px',
                  }}
                />
              )}
            </Box>
          );
        })}
      </Box>

      {/* View 1: Select Customer View */}
      {activeSubTab === 'Select Customer' && (
        <Paper
          elevation={0}
          sx={{
            width: '100%',
            backgroundColor: '#FFFFFF',
            borderRadius: '8px',
            border: '1px solid #E2E8F0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            overflow: 'hidden',
          }}
        >
          <Box
            sx={{
              background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 55%, #38BDF8 100%)',
              px: { xs: 2, sm: 3 },
              py: 1.6,
              minHeight: '52px',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <Typography
              sx={{
                color: '#FFFFFF',
                fontSize: '16px',
                fontWeight: 700,
                letterSpacing: '-0.01em',
              }}
            >
              Select Customer
            </Typography>
          </Box>

          <Box
            sx={{
              p: { xs: 3, sm: 4, md: 5 },
              pt: { xs: 4, md: 5 },
              pb: { xs: 5, md: 6 },
            }}
          >
            <Box
              sx={{
                display: 'flex',
                flexDirection: { xs: 'column', sm: 'row' },
                alignItems: { xs: 'flex-start', sm: 'center' },
                gap: { xs: 1.5, sm: 4 },
                maxWidth: '800px',
              }}
            >
              <Typography
                sx={{
                  fontSize: '14px',
                  fontWeight: 600,
                  color: '#0F172A',
                  minWidth: '140px',
                }}
              >
                Select Customer
              </Typography>

              <Box sx={{ width: { xs: '100%', sm: '380px', md: '420px' } }}>
                <Autocomplete
                  fullWidth
                  size="small"
                  autoHighlight
                  options={customerOptions}
                  getOptionLabel={(option) => (typeof option === 'string' ? option : option.name || '')}
                  isOptionEqualToValue={(option, val) => option.id === val.id || option.name === val.name}
                  value={customerOptions.find((c) => c.id === selectedCustomerId || c.name.toLowerCase() === (currentCustomerName || '').toLowerCase()) || null}
                  onChange={(_, val) => {
                    if (val) {
                      setSelectedCustomerId(val.id);
                      setCurrentCustomerName(val.name);
                      setFilterCustomer(val.name);
                      setAddCreditCustomerName(val.name);
                      localStorage.setItem('gpk_active_customer', val.name);
                    } else {
                      setSelectedCustomerId('');
                      setCurrentCustomerName('');
                      setFilterCustomer('');
                      setAddCreditCustomerName('');
                      localStorage.removeItem('gpk_active_customer');
                    }
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Type or select customer..."
                      sx={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '6px',
                        '& .MuiOutlinedInput-root': {
                          height: '40px',
                          borderRadius: '6px',
                          fontSize: '13.5px',
                          fontWeight: 500,
                          '& fieldset': {
                            borderColor: '#CBD5E1',
                          },
                          '&:hover fieldset': {
                            borderColor: '#94A3B8',
                          },
                          '&.Mui-focused fieldset': {
                            borderColor: '#1D4ED8',
                            borderWidth: '1.5px',
                          },
                        },
                      }}
                    />
                  )}
                />

                <Box sx={{ mt: 3 }}>
                  <Button
                    variant="contained"
                    disableElevation
                    onClick={handleSelectCustomerClick}
                    sx={{
                      backgroundColor: '#1D4ED8',
                      color: '#FFFFFF',
                      fontSize: '13.5px',
                      fontWeight: 700,
                      textTransform: 'none',
                      px: 2.6,
                      py: 0.9,
                      borderRadius: '6px',
                      lineHeight: 1.3,
                      '&:hover': {
                        backgroundColor: '#1E40AF',
                      },
                    }}
                  >
                    Click to Select
                  </Button>
                </Box>
              </Box>


            </Box>
          </Box>
        </Paper>
      )}

      {/* View 2: Create Particular View */}
      {activeSubTab === 'Create Particular' && (
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', lg: 'row' },
            gap: 2.5,
            width: '100%',
            alignItems: 'flex-start',
          }}
        >
          {/* Left Card: Create Particular Form */}
          <Paper
            elevation={0}
            sx={{
              width: { xs: '100%', lg: '360px', xl: '380px' },
              flexShrink: 0,
              backgroundColor: '#FFFFFF',
              borderRadius: '8px',
              border: '1px solid #E2E8F0',
              overflow: 'hidden',
            }}
          >
            <Box
              sx={{
                background: editingBillId
                  ? 'linear-gradient(135deg, #0369A1 0%, #0284C7 55%, #38BDF8 100%)'
                  : 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 55%, #38BDF8 100%)',
                px: 2.2,
                py: 1.4,
                minHeight: '48px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Typography
                sx={{
                  color: '#FFFFFF',
                  fontSize: '14px',
                  fontWeight: 700,
                  letterSpacing: '-0.01em',
                }}
              >
                {editingBillId
                  ? `Edit Particular Bill #${editingBillNumber || billNo} - ${currentCustomerName || 'Customer'}`
                  : `Create Particular - ${currentCustomerName || 'Customer'}`}
              </Typography>
              {editingBillId && (
                <Chip
                  label="EDIT MODE"
                  size="small"
                  sx={{
                    backgroundColor: '#FEF08A',
                    color: '#854D0E',
                    fontWeight: 800,
                    fontSize: '10.5px',
                    height: '20px',
                  }}
                />
              )}
            </Box>

            <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1.8 }}>
              {editingBillId && (
                <Alert
                  severity="info"
                  sx={{
                    backgroundColor: '#F0F9FF',
                    border: '1px solid #BAE6FD',
                    color: '#0369A1',
                    fontSize: '12px',
                    fontWeight: 600,
                    borderRadius: '6px',
                    py: 0.5,
                  }}
                  action={
                    <Button
                      color="inherit"
                      size="small"
                      onClick={handleCancelEditParticular}
                      sx={{ fontWeight: 700, fontSize: '11px', textTransform: 'none' }}
                    >
                      Cancel
                    </Button>
                  }
                >
                  Editing Bill #{editingBillNumber || billNo}. Update details and click Save below.
                </Alert>
              )}
              {/* Date */}
              <Box>
                <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                  Date *
                </Typography>
                <DatePickerField
                  value={date}
                  onChange={setDate}
                  placeholder="dd-mm-yyyy"
                  iconSize={16}
                  inputSx={{ height: '36px' }}
                />
              </Box>

              {/* Customer (Locked to Selected Customer from 'Select Customer' tab) */}
              <Box>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                  <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>
                    Customer *
                  </Typography>
                  <Tooltip title="To change customer, please go to 'Select Customer' tab">
                    <Typography
                      onClick={() => setActiveSubTab('Select Customer')}
                      sx={{
                        fontSize: '11px',
                        color: '#1D4ED8',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.3,
                        '&:hover': { textDecoration: 'underline', color: '#1E40AF' },
                      }}
                    >
                      Change in 'Select Customer' ↗
                    </Typography>
                  </Tooltip>
                </Box>
                <TextField
                  fullWidth
                  size="small"
                  value={currentCustomerName || ''}
                  placeholder="No customer selected (Please select in 'Select Customer' tab)"
                  slotProps={{
                    input: {
                      readOnly: true,
                      sx: {
                        height: '36px',
                        borderRadius: '6px',
                        fontSize: '13px',
                        fontWeight: 700,
                        backgroundColor: '#F8FAFC',
                        color: currentCustomerName ? '#0F172A' : '#94A3B8',
                        cursor: 'not-allowed',
                        '& .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#CBD5E1',
                        },
                      },
                    },
                  }}
                />
                {!currentCustomerName && (
                  <Alert
                    severity="warning"
                    action={
                      <Button
                        size="small"
                        color="inherit"
                        onClick={() => setActiveSubTab('Select Customer')}
                        sx={{ fontWeight: 700, fontSize: '11px', textTransform: 'none' }}
                      >
                        Select Customer
                      </Button>
                    }
                    sx={{ mt: 1, py: 0.2, fontSize: '11.5px', fontWeight: 600 }}
                  >
                    Please select a customer first from the "Select Customer" tab.
                  </Alert>
                )}
              </Box>

              {/* Company Selection */}
              <Box>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                  <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>
                    Company / Brand
                  </Typography>
                  {company && (
                    <Chip
                      label={company}
                      size="small"
                      onDelete={() => handleCompanySelection('')}
                      sx={{
                        height: 20,
                        fontSize: '10.5px',
                        fontWeight: 700,
                        backgroundColor: '#EFF6FF',
                        color: '#1D4ED8',
                      }}
                    />
                  )}
                </Box>
                <Autocomplete
                  fullWidth
                  size="small"
                  autoHighlight
                  freeSolo
                  options={companyOptions.map((c) => c.name).filter(Boolean)}
                  value={company}
                  onChange={(_e, val) => handleCompanySelection(val || '')}
                  onInputChange={(_e, val, reason) => {
                    if (reason === 'input' || reason === 'clear') {
                      handleCompanySelection(val || '');
                    }
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Select or Type Company (e.g. AJANTA, SONY)..."
                      sx={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '6px',
                        '& .MuiOutlinedInput-root': {
                          height: '36px',
                          borderRadius: '6px',
                          fontSize: '13px',
                          fontWeight: 600,
                          color: '#0F172A',
                          '& fieldset': {
                            borderColor: '#CBD5E1',
                          },
                          '&:hover fieldset': {
                            borderColor: '#94A3B8',
                          },
                          '&.Mui-focused fieldset': {
                            borderColor: '#1D4ED8',
                            borderWidth: '1.5px',
                          },
                        },
                      }}
                    />
                  )}
                />

                {/* Quick Selection Chips from Active Linked Performas if available */}
                {performaSummary?.activePerformas && performaSummary.activePerformas.length > 0 && (
                  <Box sx={{ mt: 0.8, display: 'flex', alignItems: 'center', gap: 0.6, flexWrap: 'wrap' }}>
                    <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                      Performa Brands:
                    </Typography>
                    {Array.from(new Set(
                      performaSummary.activePerformas
                        .map((ap: any) => ap.companyName)
                        .filter((cn: any) => cn && typeof cn === 'string' && cn.trim().length > 0)
                    )).map((cn: any, i: number) => {
                      const isSelected = company.toLowerCase() === String(cn).toLowerCase();
                      return (
                        <Chip
                          key={i}
                          label={cn}
                          size="small"
                          onClick={() => handleCompanySelection(cn)}
                          sx={{
                            cursor: 'pointer',
                            height: 20,
                            fontSize: '10.5px',
                            fontWeight: 700,
                            backgroundColor: isSelected ? '#1D4ED8' : '#F1F5F9',
                            color: isSelected ? '#FFFFFF' : '#334155',
                            border: isSelected ? '1px solid #1D4ED8' : '1px solid #E2E8F0',
                            '&:hover': {
                              backgroundColor: isSelected ? '#1E40AF' : '#E2E8F0',
                            },
                          }}
                        />
                      );
                    })}
                  </Box>
                )}
              </Box>

              {/* Bill No */}
              <Box>
                <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                  Bill No *
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Enter Bill No (e.g. 101)"
                  value={billNo}
                  onChange={(e) => setBillNo(e.target.value)}
                  slotProps={{
                    input: {
                      sx: {
                        fontSize: '13px',
                        fontWeight: 600,
                        height: '36px',
                        backgroundColor: '#FFFFFF',
                        borderRadius: '6px',
                        '& .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#CBD5E1',
                        },
                      },
                    },
                  }}
                />
              </Box>

              {/* Linked Active Performa Card */}
              {performaSummary?.masterPerforma && (
                <Box
                  sx={{
                    backgroundColor: '#F0FDF4',
                    border: '1px solid #BBF7D0',
                    borderRadius: '8px',
                    p: 1.4,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1,
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 0.8 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
                      {(performaSummary.activePerformas && performaSummary.activePerformas.length > 0
                        ? performaSummary.activePerformas
                        : [{ performaNumber: performaSummary.masterPerforma.performaNumber, status: performaSummary.masterPerforma.status }]
                      ).map((ap: any, i: number) => (
                        <Chip
                          key={i}
                          size="small"
                          label={ap.performaNumber}
                          sx={{
                            fontWeight: 800,
                            backgroundColor: '#DCFCE7',
                            color: '#166534',
                            fontSize: '11.5px',
                          }}
                        />
                      ))}
                      <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#166534' }}>
                        Linked Performa Active
                      </Typography>
                    </Box>
                    <Chip
                      size="small"
                      label={performaSummary.masterPerforma.status}
                      sx={{
                        fontWeight: 700,
                        fontSize: '10.5px',
                        backgroundColor:
                          performaSummary.masterPerforma.status === 'ACTIVE' ? '#BAE6FD' : '#FEF3C7',
                        color:
                          performaSummary.masterPerforma.status === 'ACTIVE' ? '#1D4ED8' : '#92400E',
                      }}
                    />
                  </Box>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 1,
                      backgroundColor: '#FFFFFF',
                      p: 1,
                      borderRadius: '6px',
                      border: '1px solid #DCFCE7',
                    }}
                  >
                    <Box>
                      <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 600 }}>
                        Available Advance
                      </Typography>
                      <Typography sx={{ fontSize: '13px', fontWeight: 800, color: '#16A34A' }}>
                        ₹{(performaSummary.availableAmount || 0).toLocaleString('en-IN', {
                          minimumFractionDigits: 2,
                        })}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 600 }}>
                        Total Balance Cases
                      </Typography>
                      <Typography sx={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                        {performaSummary.masterPerforma.totalRemainingCases || 0} Cases
                      </Typography>
                    </Box>
                  </Box>
                </Box>
              )}

              {/* Transport Name */}
              <Box>
                <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                  Transport Name
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Enter Transport Name"
                  value={transport}
                  onChange={(e) => setTransport(e.target.value)}
                  slotProps={{
                    input: {
                      sx: {
                        fontSize: '13px',
                        fontWeight: 500,
                        height: '36px',
                        backgroundColor: '#FFFFFF',
                        borderRadius: '6px',
                        '& .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#CBD5E1',
                        },
                      },
                    },
                  }}
                />
              </Box>
            </Box>
          </Paper>

          {/* Right Card: Product Grid & Entry */}
          <Paper
            elevation={0}
            sx={{
              flex: 1,
              width: '100%',
              backgroundColor: '#FFFFFF',
              borderRadius: '8px',
              border: '1px solid #E2E8F0',
              overflow: 'hidden',
            }}
          >
            <Box
              sx={{
                background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 55%, #38BDF8 100%)',
                px: 2.2,
                py: 1.4,
                minHeight: '48px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Typography
                  sx={{
                    color: '#FFFFFF',
                    fontSize: '14px',
                    fontWeight: 700,
                    letterSpacing: '-0.01em',
                  }}
                >
                  Product Entry
                </Typography>
                {performaSummary?.masterPerforma && (
                  <Chip
                    label={`Performa ${performaSummary.masterPerforma.performaNumber ? `#${performaSummary.masterPerforma.performaNumber}` : ''}`}
                    size="small"
                    sx={{
                      backgroundColor: 'rgba(255, 255, 255, 0.2)',
                      color: '#FFFFFF',
                      fontSize: '11px',
                      fontWeight: 600,
                      height: 22,
                    }}
                  />
                )}
              </Box>

              {/* Quotation Items Dropdown Button */}
              {performaSummary?.masterPerforma?.products && performaSummary.masterPerforma.products.length > 0 && (
                <Button
                  size="small"
                  onClick={(e) => setQuotationMenuAnchor(e.currentTarget)}
                  startIcon={<Inventory2RoundedIcon sx={{ fontSize: 16 }} />}
                  endIcon={<KeyboardArrowDownRoundedIcon sx={{ fontSize: 18 }} />}
                  sx={{
                    backgroundColor: '#FFFFFF',
                    color: '#1D4ED8',
                    fontWeight: 700,
                    fontSize: '12px',
                    textTransform: 'none',
                    borderRadius: '6px',
                    px: 1.5,
                    py: 0.4,
                    boxShadow: '0 1px 3px rgba(0,0,0,0.12)',
                    '&:hover': {
                      backgroundColor: '#F8FAFC',
                    },
                  }}
                >
                  Quotation Items ({performaSummary.masterPerforma.products.filter((p: any) => (p.remainingCases || 0) > 0).length} Rem)
                </Button>
              )}
            </Box>

            {/* Quotation Items Dropdown Menu */}
            {performaSummary?.masterPerforma?.products && (
              <Menu
                anchorEl={quotationMenuAnchor}
                open={quotationMenuOpen}
                onClose={() => {
                  setQuotationMenuAnchor(null);
                  setQuotationSearch('');
                }}
                slotProps={{
                  list: {
                    sx: {
                      p: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      maxHeight: '100%',
                      overflow: 'hidden',
                    },
                  },
                  paper: {
                    sx: {
                      width: { xs: 330, sm: 460 },
                      maxHeight: { xs: '80vh', sm: 540 },
                      display: 'flex',
                      flexDirection: 'column',
                      borderRadius: '12px',
                      boxShadow: '0 12px 32px -4px rgba(0, 0, 0, 0.18), 0 6px 12px -4px rgba(0, 0, 0, 0.08)',
                      border: '1px solid #E2E8F0',
                      p: 0,
                      overflow: 'hidden',
                    },
                  },
                }}
                transformOrigin={{ horizontal: 'right', vertical: 'top' }}
                anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
              >
                {/* Header (Sticky / Fixed at top) */}
                <Box
                  sx={{
                    p: 1.5,
                    backgroundColor: '#F8FAFC',
                    borderBottom: '1px solid #E2E8F0',
                    flexShrink: 0,
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      mb: performaSummary.masterPerforma.products.length > 4 ? 1.2 : 0,
                    }}
                  >
                    <Box>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                        <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                          Quotation Items
                        </Typography>
                        <Chip
                          label={`${performaSummary.masterPerforma.products.length} Items`}
                          size="small"
                          sx={{
                            height: 18,
                            fontSize: '10px',
                            fontWeight: 700,
                            backgroundColor: '#E2E8F0',
                            color: '#334155',
                            borderRadius: '4px',
                          }}
                        />
                      </Box>
                      <Typography sx={{ fontSize: '11px', color: '#64748B' }}>
                        Click any item to load into entry form
                      </Typography>
                    </Box>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => {
                        handleImportAllPerformaProducts();
                        setQuotationMenuAnchor(null);
                        setQuotationSearch('');
                      }}
                      startIcon={<AddRoundedIcon sx={{ fontSize: 14 }} />}
                      sx={{
                        fontSize: '11px',
                        fontWeight: 700,
                        textTransform: 'none',
                        py: 0.3,
                        px: 1,
                        borderRadius: '5px',
                        borderColor: '#CBD5E1',
                        color: '#1E293B',
                        '&:hover': {
                          borderColor: '#94A3B8',
                          backgroundColor: '#F1F5F9',
                        },
                      }}
                    >
                      Import All
                    </Button>
                  </Box>

                  {/* Search Bar when items count > 4 */}
                  {performaSummary.masterPerforma.products.length > 4 && (
                    <TextField
                      size="small"
                      fullWidth
                      placeholder="Search quotation items..."
                      value={quotationSearch}
                      onChange={(e) => setQuotationSearch(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <SearchRoundedIcon sx={{ fontSize: 16, color: '#94A3B8' }} />
                            </InputAdornment>
                          ),
                          endAdornment: quotationSearch ? (
                            <InputAdornment position="end">
                              <IconButton
                                size="small"
                                onClick={() => setQuotationSearch('')}
                                sx={{ p: 0.3 }}
                              >
                                <CloseRoundedIcon sx={{ fontSize: 14, color: '#64748B' }} />
                              </IconButton>
                            </InputAdornment>
                          ) : null,
                          sx: {
                            fontSize: '12px',
                            height: '32px',
                            backgroundColor: '#FFFFFF',
                            borderRadius: '6px',
                            '& .MuiOutlinedInput-notchedOutline': {
                              borderColor: '#E2E8F0',
                            },
                            '&:hover .MuiOutlinedInput-notchedOutline': {
                              borderColor: '#94A3B8',
                            },
                          },
                        },
                      }}
                    />
                  )}
                </Box>

                {/* Scrollable Products List Container */}
                <Box
                  sx={{
                    py: 0.5,
                    flex: 1,
                    maxHeight: { xs: 340, sm: 400 },
                    overflowY: 'auto',
                    overflowX: 'hidden',
                    scrollbarWidth: 'thin',
                    scrollbarColor: '#94A3B8 #F1F5F9',
                    '&::-webkit-scrollbar': {
                      width: '6px',
                    },
                    '&::-webkit-scrollbar-track': {
                      backgroundColor: '#F8FAFC',
                    },
                    '&::-webkit-scrollbar-thumb': {
                      backgroundColor: '#94A3B8',
                      borderRadius: '4px',
                      '&:hover': {
                        backgroundColor: '#64748B',
                      },
                    },
                  }}
                >
                  {filteredQuotationProducts.length === 0 ? (
                    <Box sx={{ py: 3, textAlign: 'center' }}>
                      <Typography sx={{ fontSize: '12px', color: '#64748B' }}>
                        No quotation items match &quot;{quotationSearch}&quot;
                      </Typography>
                    </Box>
                  ) : (
                    filteredQuotationProducts.map((p: any, idx: number) => {
                      const remaining = p.remainingCases || 0;
                      const isFulfilled = remaining <= 0;
                      return (
                        <MenuItem
                          key={idx}
                          disabled={isFulfilled}
                          onClick={() => {
                            handleQuickSelectPerformaProduct(p);
                            setQuotationMenuAnchor(null);
                            setQuotationSearch('');
                          }}
                          sx={{
                            py: 1.1,
                            px: 1.8,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            borderBottom: '1px solid #F1F5F9',
                            transition: 'background-color 0.15s',
                            '&:hover': {
                              backgroundColor: '#EFF6FF',
                            },
                          }}
                        >
                          <Box sx={{ flex: 1, mr: 1.5, minWidth: 0 }}>
                            <Typography
                              sx={{
                                fontSize: '13px',
                                fontWeight: 600,
                                color: isFulfilled ? '#94A3B8' : '#0F172A',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                              title={p.productName}
                            >
                              {p.productName}
                            </Typography>
                            <Typography sx={{ fontSize: '11px', color: '#64748B' }}>
                              ₹{p.rate} / pkt • {p.pktPerUnit || 1} pkts/case {p.companyName ? `• ${p.companyName}` : ''} {p.performaNumber ? `• ${p.performaNumber}` : ''}
                            </Typography>
                          </Box>
                          <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                            {isFulfilled ? (
                              <Chip
                                label="Fulfilled"
                                size="small"
                                sx={{
                                  height: 20,
                                  fontSize: '10px',
                                  fontWeight: 700,
                                  backgroundColor: '#F1F5F9',
                                  color: '#64748B',
                                  borderRadius: '4px',
                                }}
                              />
                            ) : (
                              <Chip
                                label={`${remaining} Rem`}
                                size="small"
                                sx={{
                                  height: 20,
                                  fontSize: '10.5px',
                                  fontWeight: 700,
                                  backgroundColor: '#EFF6FF',
                                  color: '#1D4ED8',
                                  borderRadius: '4px',
                                }}
                              />
                            )}
                          </Box>
                        </MenuItem>
                      );
                    })
                  )}
                </Box>
              </Menu>
            )}

            <Box
              sx={{
                p: 2,
                display: 'grid',
                gridTemplateColumns: {
                  xs: '1fr 1fr',
                  md: '1.1fr 2fr 92px 96px 1.3fr 78px 104px auto',
                },
                alignItems: 'end',
                gap: 1.1,
                borderBottom: '1px solid #E2E8F0',
              }}
            >
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.4 }}>
                  Category
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Category"
                  value={prodCategory}
                  onChange={(e) => setProdCategory(e.target.value)}
                  onKeyDown={onEnterKey(handleAddProductRow)}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      height: '36px',
                      fontSize: '12.5px',
                      fontWeight: 500,
                      borderRadius: '6px',
                      backgroundColor: '#FFFFFF',
                      '& .MuiOutlinedInput-notchedOutline': { borderColor: '#CBD5E1' },
                    },
                  }}
                />
              </Box>

              <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.4 }}>
                  Name of the Products
                </Typography>
                <Autocomplete
                  id="particular-product-input"
                  size="small"
                  autoHighlight
                  fullWidth
                  options={filteredProductOptions}
                  noOptionsText={company ? `No products found for "${company}"` : 'No products found'}
                  getOptionLabel={(option) => (typeof option === 'string' ? option : option.name || '')}
                  filterOptions={(options, state) => {
                    const q = state.inputValue.trim().toLowerCase();
                    if (!q) return options;
                    return options.filter(
                      (o) =>
                        o.name.toLowerCase().includes(q) ||
                        (o.category && o.category.toLowerCase().includes(q))
                    );
                  }}
                  isOptionEqualToValue={(option, val) => option.id === val.id || option.name === val.name}
                  value={filteredProductOptions.find((p) => p.name === selectedProduct) || null}
                  slotProps={{
                    popper: {
                      placement: 'bottom-start',
                      sx: {
                        width: 'max-content !important',
                        minWidth: { xs: '300px', sm: '460px' },
                        maxWidth: 'min(580px, 92vw)',
                      },
                    },
                  }}
                  onChange={(_, val) => {
                    if (val) {
                      setSelectedProduct(val.name);
                      setProdSlNo(val.slNo ? String(val.slNo) : '');
                      setProdCategory(val.category || '');
                      if (val.rate) setRate(String(val.rate));
                      if (val.pktUnit) setPkt(String(val.pktUnit));
                      setProdRatePer(val.ratePer || '');
                      setProdCaseContents(val.caseContents || (val.caseCount ? String(val.caseCount) : ''));
                      if (!company && val.company) {
                        setCompany(val.company);
                      }
                    } else {
                      setSelectedProduct('');
                      setProdSlNo('');
                      setProdCategory('');
                      setProdRatePer('');
                      setProdCaseContents('');
                    }
                  }}
                  renderOption={(props, option) => {
                    const { key, ...optionProps } = props as any;
                    return (
                      <li
                        key={key || option.id}
                        {...optionProps}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'stretch',
                          padding: '8px 12px',
                          gap: '4px',
                          borderBottom: '1px solid #F1F5F9',
                        }}
                      >
                        <Box
                          sx={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 1.5,
                            width: '100%',
                          }}
                        >
                          <Typography
                            sx={{
                              fontSize: '13px',
                              fontWeight: 700,
                              color: '#0F172A',
                              lineHeight: 1.3,
                            }}
                          >
                            {option.name}
                          </Typography>
                          {option.company && (
                            <Chip
                              label={option.company}
                              size="small"
                              sx={{
                                height: 20,
                                fontSize: '10.5px',
                                fontWeight: 700,
                                backgroundColor: '#EFF6FF',
                                color: '#1D4ED8',
                                flexShrink: 0,
                              }}
                            />
                          )}
                        </Box>
                        {(option.category || (option.rate && option.rate > 0) || option.ratePer || option.caseContents) && (
                          <Box
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: 1,
                              fontSize: '11.5px',
                              color: '#64748B',
                            }}
                          >
                            {option.category && (
                              <Chip
                                label={option.category}
                                size="small"
                                sx={{
                                  height: 18,
                                  fontSize: '10px',
                                  fontWeight: 600,
                                  backgroundColor: '#F1F5F9',
                                  color: '#334155',
                                }}
                              />
                            )}
                            {option.rate && option.rate > 0 ? (
                              <span style={{ fontWeight: 700, color: '#1D4ED8' }}>
                                ₹{Number(option.rate).toLocaleString('en-IN')}
                              </span>
                            ) : null}
                            {option.ratePer ? <span>Per {option.ratePer}</span> : null}
                            {option.caseContents ? <span>• {option.caseContents}</span> : null}
                          </Box>
                        )}
                      </li>
                    );
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder={company ? `Search ${company} product...` : 'Name of the Products...'}
                      sx={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '6px',
                        '& .MuiOutlinedInput-root': {
                          height: '36px',
                          borderRadius: '6px',
                          fontSize: '13px',
                          fontWeight: 500,
                          color: '#0F172A',
                          '& fieldset': {
                            borderColor: '#CBD5E1',
                          },
                          '&:hover fieldset': {
                            borderColor: '#94A3B8',
                          },
                          '&.Mui-focused fieldset': {
                            borderColor: '#1D4ED8',
                            borderWidth: '1.5px',
                          },
                        },
                      }}
                    />
                  )}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.4 }}>
                  Rate (₹)
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Rate (₹)"
                  type="number"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  onKeyDown={onEnterKey(handleAddProductRow)}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      height: '36px',
                      fontSize: '13px',
                      fontWeight: 500,
                      borderRadius: '6px',
                      backgroundColor: '#FFFFFF',
                      '& .MuiOutlinedInput-notchedOutline': { borderColor: '#CBD5E1' },
                    },
                  }}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.4 }}>
                  Rate Per
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Rate Per"
                  value={prodRatePer}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setProdRatePer(nextVal);
                    if (/^\d+(?:\.\d+)?$/.test(nextVal.trim())) {
                      setPkt(nextVal.trim());
                    }
                  }}
                  onKeyDown={onEnterKey(handleAddProductRow)}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      height: '36px',
                      fontSize: '12.5px',
                      fontWeight: 500,
                      borderRadius: '6px',
                      backgroundColor: '#FFFFFF',
                      '& .MuiOutlinedInput-notchedOutline': { borderColor: '#CBD5E1' },
                    },
                  }}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.4, whiteSpace: 'nowrap' }}>
                  Case Contents (Approx.)
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Case Contents"
                  value={prodCaseContents}
                  onChange={(e) => setProdCaseContents(e.target.value)}
                  onKeyDown={onEnterKey(handleAddProductRow)}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      height: '36px',
                      fontSize: '12.5px',
                      fontWeight: 500,
                      borderRadius: '6px',
                      backgroundColor: '#FFFFFF',
                      '& .MuiOutlinedInput-notchedOutline': { borderColor: '#CBD5E1' },
                    },
                  }}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.4 }}>
                  Cases
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Cases"
                  type="number"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  onKeyDown={onEnterKey(handleAddProductRow)}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      height: '36px',
                      fontSize: '13px',
                      fontWeight: 500,
                      borderRadius: '6px',
                      backgroundColor: '#FFFFFF',
                      '& .MuiOutlinedInput-notchedOutline': { borderColor: '#CBD5E1' },
                    },
                  }}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.4 }}>
                  Amount (₹)
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Amount"
                  value={
                    quantity && rate
                      // Commented out previous formula:
                      // ? (((parseFloat(quantity) || 0) * (parseFloat(pkt) || 1)) * (parseFloat(rate) || 0)).toFixed(2)
                      ? calculateParticularLineAmount(rate, prodRatePer, prodCaseContents, quantity, pkt)
                      : ''
                  }
                  slotProps={{
                    input: {
                      readOnly: true,
                      sx: {
                        height: '36px',
                        fontSize: '13px',
                        fontWeight: 600,
                        backgroundColor: '#F1F5F9',
                        borderRadius: '6px',
                        '& .MuiOutlinedInput-notchedOutline': { borderColor: '#CBD5E1' },
                      },
                    },
                  }}
                />
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, gridColumn: { xs: '1 / -1', md: 'auto' }, justifyContent: { xs: 'flex-end', md: 'flex-start' } }}>
                <Tooltip title="Add Product" arrow>
                  <Button
                    variant="contained"
                    disableElevation
                    onClick={handleAddProductRow}
                    sx={{
                      backgroundColor: '#1D4ED8',
                      color: '#FFFFFF',
                      minWidth: '36px',
                      width: '36px',
                      height: '36px',
                      p: 0,
                      borderRadius: '6px',
                      '&:hover': {
                        backgroundColor: '#1E40AF',
                      },
                    }}
                  >
                    <AddRoundedIcon sx={{ fontSize: 20 }} />
                  </Button>
                </Tooltip>

                <Tooltip title="Clear Product Entry" arrow>
                  <Button
                    variant="contained"
                    disableElevation
                    onClick={handleClearProductEntry}
                    sx={{
                      backgroundColor: '#DC2626',
                      color: '#FFFFFF',
                      minWidth: '36px',
                      width: '36px',
                      height: '36px',
                      p: 0,
                      borderRadius: '6px',
                      '&:hover': {
                        backgroundColor: '#B91C1C',
                      },
                    }}
                  >
                    <RemoveRoundedIcon sx={{ fontSize: 20 }} />
                  </Button>
                </Tooltip>
              </Box>
            </Box>

            <TableContainer>
              <Table sx={{ width: '100%', borderCollapse: 'collapse' }} aria-label="particular product table">
                <TableHead>
                  <TableRow sx={{ backgroundColor: '#F8FAFC' }}>
                    <TableCell
                      sx={{
                        py: 1.4,
                        px: 1.5,
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#1E293B',
                        letterSpacing: '0.04em',
                        textAlign: 'left',
                        borderBottom: '1px solid #E2E8F0',
                        borderRight: '1px solid #E2E8F0',
                        width: '15%',
                      }}
                    >
                      Category
                    </TableCell>
                    <TableCell
                      sx={{
                        py: 1.4,
                        px: 1.5,
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#1E293B',
                        letterSpacing: '0.04em',
                        textAlign: 'left',
                        borderBottom: '1px solid #E2E8F0',
                        borderRight: '1px solid #E2E8F0',
                        width: '24%',
                      }}
                    >
                      Name of the Products
                    </TableCell>
                    <TableCell
                      sx={{
                        py: 1.4,
                        px: 1,
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#1E293B',
                        letterSpacing: '0.04em',
                        textAlign: 'center',
                        borderBottom: '1px solid #E2E8F0',
                        borderRight: '1px solid #E2E8F0',
                        width: '10%',
                      }}
                    >
                      Rate (₹)
                    </TableCell>
                    <TableCell
                      sx={{
                        py: 1.4,
                        px: 1,
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#1E293B',
                        letterSpacing: '0.04em',
                        textAlign: 'center',
                        borderBottom: '1px solid #E2E8F0',
                        borderRight: '1px solid #E2E8F0',
                        width: '10%',
                      }}
                    >
                      Rate Per
                    </TableCell>
                    <TableCell
                      sx={{
                        py: 1.4,
                        px: 1,
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#1E293B',
                        letterSpacing: '0.04em',
                        textAlign: 'center',
                        borderBottom: '1px solid #E2E8F0',
                        borderRight: '1px solid #E2E8F0',
                        width: '14%',
                      }}
                    >
                      Case Contents (Approx.)
                    </TableCell>
                    <TableCell
                      sx={{
                        py: 1.4,
                        px: 1,
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#1E293B',
                        letterSpacing: '0.04em',
                        textAlign: 'center',
                        borderBottom: '1px solid #E2E8F0',
                        borderRight: '1px solid #E2E8F0',
                        width: '8%',
                      }}
                    >
                      Cases
                    </TableCell>
                    <TableCell
                      sx={{
                        py: 1.4,
                        px: 1,
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#1E293B',
                        letterSpacing: '0.04em',
                        textAlign: 'center',
                        borderBottom: '1px solid #E2E8F0',
                        borderRight: '1px solid #E2E8F0',
                        width: '11%',
                      }}
                    >
                      Amount
                    </TableCell>
                    <TableCell
                      sx={{
                        py: 1.4,
                        px: 1,
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#1E293B',
                        letterSpacing: '0.04em',
                        textAlign: 'center',
                        borderBottom: '1px solid #E2E8F0',
                        width: '9%',
                      }}
                    >
                      Action
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {productRows.length > 0 ? (
                    productRows.map((row) => {
                      const isEditing = editingRowId === row.id;
                      const liveAmount = isEditing
                        // Commented out previous formula:
                        // ? (
                        //   (parseFloat(editRowData.quantity) || 0) *
                        //   (parseFloat(editRowData.pktUnit) || 1) *
                        //   (parseFloat(editRowData.rate) || 0)
                        // ).toFixed(2)
                        ? calculateParticularLineAmount(
                          editRowData.rate,
                          editRowData.ratePer,
                          editRowData.caseContents,
                          editRowData.quantity,
                          editRowData.pktUnit
                        )
                        : row.amount;

                      return (
                        <TableRow
                          key={row.id}
                          sx={{
                            backgroundColor: isEditing ? '#F8FAFC' : 'inherit',
                            '&:hover': {
                              backgroundColor: isEditing ? '#F1F5F9' : '#FAFAFA',
                            },
                          }}
                        >
                          <TableCell
                            sx={{
                              borderBottom: '1px solid #E2E8F0',
                              borderRight: '1px solid #E2E8F0',
                              fontWeight: 600,
                              fontSize: '12px',
                              color: '#475569',
                              py: isEditing ? 0.8 : 1.2,
                            }}
                          >
                            {isEditing ? (
                              <TextField
                                size="small"
                                placeholder="Category"
                                value={editRowData.category}
                                onChange={(e) =>
                                  setEditRowData((prev) => ({ ...prev, category: e.target.value }))
                                }
                                slotProps={{
                                  input: {
                                    sx: { fontSize: '12px', backgroundColor: '#FFFFFF', '& input': { py: 0.5, px: 0.8 } },
                                  },
                                }}
                                sx={{ width: '100%' }}
                              />
                            ) : row.category ? (
                              <Chip
                                label={row.category}
                                size="small"
                                sx={{
                                  fontSize: '10.5px',
                                  fontWeight: 600,
                                  backgroundColor: '#F1F5F9',
                                  color: '#334155',
                                  border: '1px solid #E2E8F0',
                                }}
                              />
                            ) : (
                              '-'
                            )}
                          </TableCell>

                          <TableCell
                            sx={{
                              borderBottom: '1px solid #E2E8F0',
                              borderRight: '1px solid #E2E8F0',
                              fontWeight: 600,
                              fontSize: '13px',
                              color: '#0F172A',
                              py: isEditing ? 0.8 : 1.2,
                            }}
                          >
                            {isEditing ? (
                              <Autocomplete
                                freeSolo
                                size="small"
                                options={filteredProductOptions.map((p) => p.name)}
                                value={editRowData.particular}
                                onInputChange={(_e, val) =>
                                  setEditRowData((prev) => ({ ...prev, particular: val || '' }))
                                }
                                onChange={(_e, val) =>
                                  setEditRowData((prev) => ({ ...prev, particular: val || '' }))
                                }
                                renderInput={(params) => (
                                  <TextField
                                    {...params}
                                    size="small"
                                    placeholder="Product Name"
                                    autoFocus
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleSaveEditRow(row.id);
                                      } else if (e.key === 'Escape') {
                                        handleCancelEditRow();
                                      }
                                    }}
                                    sx={{
                                      backgroundColor: '#FFFFFF',
                                      '& .MuiInputBase-input': {
                                        fontSize: '12.5px',
                                        fontWeight: 600,
                                        py: 0.5,
                                      },
                                    }}
                                  />
                                )}
                                sx={{ minWidth: '140px' }}
                              />
                            ) : (
                              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
                                <Box>
                                  <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#0F172A' }}>
                                    {row.particular}
                                  </Typography>
                                  {(row.companyName || company) && (
                                    <Typography sx={{ fontSize: '10.5px', color: '#2563EB', fontWeight: 600 }}>
                                      Brand: {row.companyName || company}
                                    </Typography>
                                  )}
                                </Box>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                  {row.isAdditional ? (
                                    <Chip
                                      label="Additional"
                                      size="small"
                                      sx={{
                                        fontSize: '10px',
                                        fontWeight: 700,
                                        backgroundColor: '#FEF3C7',
                                        color: '#92400E',
                                        border: '1px solid #FDE68A',
                                        height: '20px',
                                      }}
                                    />
                                  ) : performaSummary?.masterPerforma ? (
                                    <Chip
                                      label="Performa"
                                      size="small"
                                      sx={{
                                        fontSize: '10px',
                                        fontWeight: 700,
                                        backgroundColor: '#F0F9FF',
                                        color: '#1D4ED8',
                                        border: '1px solid #BFDBFE',
                                        height: '20px',
                                      }}
                                    />
                                  ) : null}
                                </Box>
                              </Box>
                            )}
                          </TableCell>

                          <TableCell
                            align="center"
                            sx={{
                              borderBottom: '1px solid #E2E8F0',
                              borderRight: '1px solid #E2E8F0',
                              fontWeight: 600,
                              fontSize: '13px',
                              py: isEditing ? 0.8 : 1.2,
                            }}
                          >
                            {isEditing ? (
                              <TextField
                                size="small"
                                type="number"
                                value={editRowData.rate}
                                onChange={(e) =>
                                  setEditRowData((prev) => ({ ...prev, rate: e.target.value }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveEditRow(row.id);
                                  } else if (e.key === 'Escape') {
                                    handleCancelEditRow();
                                  }
                                }}
                                slotProps={{
                                  input: {
                                    sx: {
                                      fontSize: '13px',
                                      fontWeight: 700,
                                      textAlign: 'center',
                                      backgroundColor: '#FFFFFF',
                                      '& input': { textAlign: 'center', py: 0.5, px: 0.5 },
                                    },
                                  },
                                }}
                                sx={{ width: '80px' }}
                              />
                            ) : (
                              row.rate
                            )}
                          </TableCell>

                          <TableCell
                            align="center"
                            sx={{
                              borderBottom: '1px solid #E2E8F0',
                              borderRight: '1px solid #E2E8F0',
                              fontWeight: 500,
                              fontSize: '12.5px',
                              color: '#475569',
                              py: isEditing ? 0.8 : 1.2,
                            }}
                          >
                            {isEditing ? (
                              <TextField
                                size="small"
                                placeholder="Rate Per"
                                value={editRowData.ratePer}
                                onChange={(e) =>
                                  setEditRowData((prev) => ({ ...prev, ratePer: e.target.value }))
                                }
                                slotProps={{
                                  input: {
                                    sx: { fontSize: '12px', backgroundColor: '#FFFFFF', '& input': { textAlign: 'center', py: 0.5, px: 0.5 } },
                                  },
                                }}
                                sx={{ width: '80px' }}
                              />
                            ) : (
                              row.ratePer || '-'
                            )}
                          </TableCell>

                          <TableCell
                            align="center"
                            sx={{
                              borderBottom: '1px solid #E2E8F0',
                              borderRight: '1px solid #E2E8F0',
                              fontWeight: 500,
                              fontSize: '12.5px',
                              color: '#475569',
                              py: isEditing ? 0.8 : 1.2,
                            }}
                          >
                            {isEditing ? (
                              <TextField
                                size="small"
                                placeholder="Case Contents"
                                value={editRowData.caseContents}
                                onChange={(e) =>
                                  setEditRowData((prev) => ({ ...prev, caseContents: e.target.value }))
                                }
                                slotProps={{
                                  input: {
                                    sx: { fontSize: '12px', backgroundColor: '#FFFFFF', '& input': { textAlign: 'center', py: 0.5, px: 0.5 } },
                                  },
                                }}
                                sx={{ width: '100px' }}
                              />
                            ) : (
                              row.caseContents || '-'
                            )}
                          </TableCell>

                          <TableCell
                            align="center"
                            sx={{
                              borderBottom: '1px solid #E2E8F0',
                              borderRight: '1px solid #E2E8F0',
                              fontWeight: 600,
                              fontSize: '13px',
                              py: isEditing ? 0.8 : 1.2,
                            }}
                          >
                            {isEditing ? (
                              <TextField
                                size="small"
                                type="number"
                                value={editRowData.quantity}
                                onChange={(e) =>
                                  setEditRowData((prev) => ({ ...prev, quantity: e.target.value }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveEditRow(row.id);
                                  } else if (e.key === 'Escape') {
                                    handleCancelEditRow();
                                  }
                                }}
                                slotProps={{
                                  input: {
                                    sx: {
                                      fontSize: '13px',
                                      fontWeight: 700,
                                      textAlign: 'center',
                                      backgroundColor: '#FFFFFF',
                                      '& input': { textAlign: 'center', py: 0.5, px: 0.5 },
                                    },
                                  },
                                }}
                                sx={{ width: '70px' }}
                              />
                            ) : (
                              row.quantity
                            )}
                          </TableCell>

                          <TableCell
                            align="center"
                            sx={{
                              borderBottom: '1px solid #E2E8F0',
                              borderRight: '1px solid #E2E8F0',
                              fontWeight: 700,
                              fontSize: '13px',
                              color: isEditing ? '#1D4ED8' : '#0F172A',
                              py: isEditing ? 0.8 : 1.2,
                            }}
                          >
                            ₹{parseFloat(liveAmount || '0').toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </TableCell>

                          <TableCell align="center" sx={{ borderBottom: '1px solid #E2E8F0', py: isEditing ? 0.8 : 1.2 }}>
                            {isEditing ? (
                              <Box sx={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0.6 }}>
                                <Tooltip title="Save (Enter)" arrow>
                                  <IconButton
                                    size="small"
                                    onClick={() => handleSaveEditRow(row.id)}
                                    sx={{
                                      backgroundColor: '#16A34A',
                                      color: '#FFFFFF',
                                      borderRadius: '5px',
                                      width: '26px',
                                      height: '26px',
                                      p: 0,
                                      '&:hover': { backgroundColor: '#15803D' },
                                    }}
                                  >
                                    <CheckRoundedIcon sx={{ fontSize: 16 }} />
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title="Cancel (Esc)" arrow>
                                  <IconButton
                                    size="small"
                                    onClick={handleCancelEditRow}
                                    sx={{
                                      backgroundColor: '#F1F5F9',
                                      color: '#64748B',
                                      borderRadius: '5px',
                                      width: '26px',
                                      height: '26px',
                                      p: 0,
                                      '&:hover': { backgroundColor: '#E2E8F0', color: '#0F172A' },
                                    }}
                                  >
                                    <CloseRoundedIcon sx={{ fontSize: 16 }} />
                                  </IconButton>
                                </Tooltip>
                              </Box>
                            ) : (
                              <Box sx={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0.6 }}>
                                <Tooltip title="Edit Product Item" arrow>
                                  <IconButton
                                    size="small"
                                    onClick={() => handleStartEditRow(row)}
                                    sx={{
                                      backgroundColor: '#F0F9FF',
                                      color: '#1D4ED8',
                                      borderRadius: '5px',
                                      width: '26px',
                                      height: '26px',
                                      p: 0,
                                      '&:hover': { backgroundColor: '#BAE6FD' },
                                    }}
                                  >
                                    <ModeEditOutlineRoundedIcon sx={{ fontSize: 15 }} />
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title="Delete Item" arrow>
                                  <IconButton
                                    size="small"
                                    onClick={() => setProductRows((prev) => prev.filter((p) => p.id !== row.id))}
                                    sx={{
                                      backgroundColor: '#FEF2F2',
                                      color: '#DC2626',
                                      borderRadius: '5px',
                                      width: '26px',
                                      height: '26px',
                                      p: 0,
                                      '&:hover': { backgroundColor: '#FEE2E2' },
                                    }}
                                  >
                                    <DeleteOutlineRoundedIcon sx={{ fontSize: 15 }} />
                                  </IconButton>
                                </Tooltip>
                              </Box>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    <>
                      <TableRow sx={{ height: '65px' }}>
                        <TableCell sx={{ borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0' }} />
                        <TableCell sx={{ borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0' }} />
                        <TableCell sx={{ borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0' }} />
                        <TableCell sx={{ borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0' }} />
                        <TableCell sx={{ borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0' }} />
                        <TableCell sx={{ borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0' }} />
                        <TableCell sx={{ borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0' }} />
                        <TableCell sx={{ borderBottom: '1px solid #E2E8F0' }} />
                      </TableRow>
                    </>
                  )}
                </TableBody>
              </Table>
            </TableContainer>

            {/* Bottom Summary & Calculation Section (Right Side Bottom Corner for Discount, Packing, Tax) */}
            <Box
              sx={{
                p: 2,
                backgroundColor: '#F8FAFC',
                borderTop: '1px solid #E2E8F0',
                display: 'flex',
                flexDirection: { xs: 'column', md: 'row' },
                justifyContent: 'space-between',
                alignItems: { xs: 'stretch', md: 'flex-start' },
                gap: 2,
              }}
            >
              {/* Left Side: Summary Badges */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                <Chip
                  label={`Total Items: ${productRows.length}`}
                  sx={{
                    fontWeight: 700,
                    fontSize: '12px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    color: '#475569',
                  }}
                />
                <Chip
                  label={`Total Cases: ${caseCount} Cases`}
                  sx={{
                    fontWeight: 800,
                    fontSize: '12px',
                    backgroundColor: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    color: '#1D4ED8',
                  }}
                />
              </Box>

              {/* Right Side Bottom Corner: Discount, Packing, Tax & Totals */}
              <Box
                sx={{
                  width: { xs: '100%', sm: '380px', md: '400px' },
                  backgroundColor: '#FFFFFF',
                  borderRadius: '10px',
                  border: '1px solid #E2E8F0',
                  boxShadow: '0 2px 8px -2px rgba(15, 23, 42, 0.06)',
                  p: 2,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1.2,
                }}
              >
                {/* Subtotal */}
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#64748B' }}>
                    Subtotal:
                  </Typography>
                  <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                    ₹{subtotalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>

                {/* Discount */}
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', width: '110px', flexShrink: 0 }}>
                    Discount (% or ₹):
                  </Typography>
                  <TextField
                    size="small"
                    placeholder="e.g. 5% or 500"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    slotProps={{
                      input: {
                        sx: {
                          height: '32px',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          textAlign: 'right',
                          backgroundColor: '#F8FAFC',
                          borderRadius: '6px',
                          '& input': { textAlign: 'right', py: 0.5 },
                        },
                      },
                    }}
                    sx={{ width: '130px' }}
                  />
                  <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#DC2626', minWidth: '85px', textAlign: 'right' }}>
                    {discountVal > 0 ? `- ₹${discountVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '₹0.00'}
                  </Typography>
                </Box>

                {/* Packing */}
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', width: '110px', flexShrink: 0 }}>
                    Packing (% or ₹):
                  </Typography>
                  <TextField
                    size="small"
                    placeholder="e.g. 2% or 200"
                    value={packing}
                    onChange={(e) => setPacking(e.target.value)}
                    slotProps={{
                      input: {
                        sx: {
                          height: '32px',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          textAlign: 'right',
                          backgroundColor: '#F8FAFC',
                          borderRadius: '6px',
                          '& input': { textAlign: 'right', py: 0.5 },
                        },
                      },
                    }}
                    sx={{ width: '130px' }}
                  />
                  <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#2563EB', minWidth: '85px', textAlign: 'right' }}>
                    {packingVal > 0 ? `+ ₹${packingVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '₹0.00'}
                  </Typography>
                </Box>

                {/* Tax */}
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, width: '110px', flexShrink: 0 }}>
                    <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569' }}>
                      Tax:
                    </Typography>
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => setTax(tax ? '' : '18%')}
                      sx={{
                        fontSize: '10px',
                        fontWeight: 700,
                        p: 0,
                        px: 0.5,
                        minWidth: 0,
                        height: '18px',
                        color: tax ? '#DC2626' : '#166534',
                        backgroundColor: tax ? '#FEF2F2' : '#F0FDF4',
                        borderRadius: '3px',
                        textTransform: 'none',
                        lineHeight: 1,
                      }}
                    >
                      {tax ? '0' : '18%'}
                    </Button>
                  </Box>
                  <TextField
                    size="small"
                    placeholder="e.g. 18%"
                    value={tax}
                    onChange={(e) => setTax(e.target.value)}
                    slotProps={{
                      input: {
                        sx: {
                          height: '32px',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          textAlign: 'right',
                          backgroundColor: '#F8FAFC',
                          borderRadius: '6px',
                          '& input': { textAlign: 'right', py: 0.5 },
                        },
                      },
                    }}
                    sx={{ width: '130px' }}
                  />
                  <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#16A34A', minWidth: '85px', textAlign: 'right' }}>
                    {taxVal > 0 ? `+ ₹${taxVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '₹0.00'}
                  </Typography>
                </Box>

                <Box sx={{ borderTop: '1px dashed #CBD5E1', my: 0.5 }} />

                {/* Net Total */}
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                    Net Total:
                  </Typography>
                  <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#1D4ED8' }}>
                    ₹{parseFloat(finalTotalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>

                {/* Submit / Update Button in Bottom Right Corner */}
                <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                  {editingBillId && (
                    <Button
                      variant="outlined"
                      color="inherit"
                      onClick={handleCancelEditParticular}
                      disabled={createLoading}
                      sx={{
                        flex: 1,
                        height: '38px',
                        fontSize: '13px',
                        fontWeight: 700,
                        textTransform: 'none',
                        borderRadius: '6px',
                        color: '#64748B',
                        borderColor: '#CBD5E1',
                        '&:hover': {
                          backgroundColor: '#F1F5F9',
                          borderColor: '#94A3B8',
                        },
                      }}
                    >
                      Cancel Edit
                    </Button>
                  )}
                  <Button
                    variant="contained"
                    disableElevation
                    fullWidth={!editingBillId}
                    onClick={handleCreateParticular}
                    disabled={createLoading}
                    sx={{
                      flex: editingBillId ? 2 : 1,
                      backgroundColor: editingBillId ? '#0284C7' : '#1D4ED8',
                      color: '#FFFFFF !important',
                      height: '38px',
                      fontSize: '13.5px',
                      fontWeight: 700,
                      textTransform: 'none',
                      borderRadius: '6px',
                      '&:hover': {
                        backgroundColor: editingBillId ? '#0369A1' : '#1E40AF',
                      },
                    }}
                  >
                    {createLoading
                      ? (editingBillId ? 'Updating...' : 'Submitting...')
                      : (editingBillId ? `Update Bill #${editingBillNumber || billNo}` : 'Submit')}
                  </Button>
                </Box>
              </Box>
            </Box>
          </Paper>
        </Box>
      )}

      {/* View 3: Account Details View */}
      {activeSubTab === 'Account Details' && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {/* Top Metric Cards (Hidden for Admin, visible for Superadmin & Customer) */}
          {!isAdmin && (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
                gap: 2,
              }}
            >
              <Paper
                elevation={0}
                sx={{
                  p: 2.2,
                  borderRadius: '10px',
                  border: '1px solid #E2E8F0',
                  backgroundColor: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: '10px',
                    backgroundColor: '#FEF2F2',
                    color: '#DC2626',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ReceiptLongRoundedIcon sx={{ fontSize: 24 }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#64748B' }}>
                    Total Purchases (Debit)
                  </Typography>
                  <Typography sx={{ fontSize: '18px', fontWeight: 800, color: '#DC2626' }}>
                    ₹{overallTotals.totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>
              </Paper>

              <Paper
                elevation={0}
                sx={{
                  p: 2.2,
                  borderRadius: '10px',
                  border: '1px solid #E2E8F0',
                  backgroundColor: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: '10px',
                    backgroundColor: '#F0FDF4',
                    color: '#16A34A',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AccountBalanceWalletRoundedIcon sx={{ fontSize: 24 }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#64748B' }}>
                    Total Paid / Credits
                  </Typography>
                  <Typography sx={{ fontSize: '18px', fontWeight: 800, color: '#16A34A' }}>
                    ₹{overallTotals.totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>
              </Paper>

              <Paper
                elevation={0}
                sx={{
                  p: 2.2,
                  borderRadius: '10px',
                  border: '1px solid #E2E8F0',
                  backgroundColor: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: '10px',
                    backgroundColor: overallTotals.netBalance < 0 ? '#FEF2F2' : '#F0FDF4',
                    color: overallTotals.netBalance < 0 ? '#DC2626' : '#16A34A',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AccountBalanceWalletRoundedIcon sx={{ fontSize: 24 }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#64748B' }}>
                    Net Outstanding Balance
                  </Typography>
                  <Typography
                    sx={{
                      fontSize: '18px',
                      fontWeight: 800,
                      color: overallTotals.netBalance < 0 ? '#DC2626' : '#16A34A',
                    }}
                  >
                    ₹{overallTotals.netBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>
              </Paper>
            </Box>
          )}

          {/* Account Details Table */}
          <Paper
            elevation={0}
            sx={{
              width: '100%',
              backgroundColor: '#FFFFFF',
              borderRadius: '10px',
              border: '1px solid #E2E8F0',
              overflow: 'hidden',
            }}
          >
            <Box
              sx={{
                background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 55%, #38BDF8 100%)',
                px: { xs: 2, sm: 3 },
                py: 1.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 1.5,
                minHeight: '52px',
              }}
            >
              <Typography
                sx={{
                  color: '#FFFFFF',
                  fontSize: '15.5px',
                  fontWeight: 700,
                  letterSpacing: '-0.01em',
                }}
              >
                Account Details {isCustomer ? `- ${initialCustomerName || currentCustomerName || filterCustomer || 'My Account'}` : (filterCustomer && filterCustomer !== 'ALL' && filterCustomer !== 'All Customers' ? `- ${filterCustomer}` : '(All Customers)')}
              </Typography>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                {!isCustomer && (
                  <Autocomplete
                    size="small"
                    autoHighlight
                    options={[{ id: 'ALL', name: 'All Customers' }, ...customerOptions]}
                    getOptionLabel={(option) => (typeof option === 'string' ? option : option.name || '')}
                    isOptionEqualToValue={(option, val) => option.name === val.name}
                    value={
                      filterCustomer && filterCustomer !== 'ALL' && filterCustomer !== 'All Customers'
                        ? customerOptions.find((c) => c.name === filterCustomer) || { id: filterCustomer, name: filterCustomer }
                        : { id: 'ALL', name: 'All Customers' }
                    }
                    onChange={(_, val) => {
                      const selectedName = val ? (val.id === 'ALL' || val.name === 'All Customers' ? 'ALL' : val.name) : 'ALL';
                      setFilterCustomer(selectedName);
                      if (selectedName === 'ALL') {
                        setCurrentCustomerName('');
                        setSelectedCustomerId('');
                        localStorage.removeItem('gpk_active_customer');
                        fetchAccounts('ALL');
                      } else {
                        setCurrentCustomerName(selectedName);
                        setSelectedCustomerId(val ? val.id : '');
                        localStorage.setItem('gpk_active_customer', selectedName);
                        fetchAccounts(selectedName);
                      }
                    }}
                    sx={{ width: 220 }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        placeholder="Filter Customer..."
                        sx={{
                          backgroundColor: '#FFFFFF',
                          borderRadius: '6px',
                          '& .MuiOutlinedInput-root': {
                            height: '34px',
                            borderRadius: '6px',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            py: 0,
                          },
                        }}
                      />
                    )}
                  />
                )}
                {!isCustomer && (
                  <Button
                    variant="outlined"
                    onClick={() => {
                      const rows = accountDetails.map((row: any, idx: number) => {
                        const depositAcc =
                          row.type === 'BILL'
                            ? '-'
                            : row.depositAccount ||
                              (row.notes && row.notes.includes('to A/C:') ? row.notes.split('to A/C:')[1].trim() : '-');
                        return {
                          'S.No': idx + 1,
                          'Date': row.date || '-',
                          'Bill / Ref No': row.billNo ? (String(row.billNo).startsWith('#') ? row.billNo : `#${row.billNo}`) : '-',
                          'Customer Name': row.customerName || filterCustomer || '-',
                          'Type / Payment Mode': row.type === 'BILL' ? 'Bill / Particular' : row.paymentMode || 'Credit Received',
                          'Deposit Account': depositAcc,
                          'Bank Name': row.type === 'BILL' ? '-' : row.bankName || '-',
                          'Debit': row.debit || '-',
                          'Credit': row.credit || '-',
                          'Balance': row.balance || '-',
                        };
                      });
                      const safeCust =
                        filterCustomer && filterCustomer !== 'ALL'
                          ? filterCustomer.replace(/\s+/g, '_')
                          : 'All_Customers';
                      exportRowsToExcel(rows, 'Account Details', `Account_Details_${safeCust}`);
                    }}
                    startIcon={<FileDownloadRoundedIcon sx={{ fontSize: '18px !important' }} />}
                    sx={{
                      backgroundColor: '#FFFFFF',
                      color: '#0F766E',
                      borderColor: '#99F6E4',
                      fontSize: '13px',
                      fontWeight: 700,
                      textTransform: 'none',
                      px: 1.8,
                      py: 0.7,
                      borderRadius: '6px',
                      lineHeight: 1.2,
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
                  onClick={handleShareLedgerWhatsApp}
                  startIcon={<WhatsAppIcon sx={{ fontSize: '18px !important', color: '#FFFFFF' }} />}
                  sx={{
                    backgroundColor: '#25D366',
                    color: '#FFFFFF',
                    fontSize: '13px',
                    fontWeight: 700,
                    textTransform: 'none',
                    px: 2,
                    py: 0.7,
                    borderRadius: '6px',
                    lineHeight: 1.2,
                    '&:hover': {
                      backgroundColor: '#1EBE5D',
                    },
                  }}
                >
                  Share on WhatsApp
                </Button>
                <Button
                  variant="contained"
                  disableElevation
                  onClick={() => setOpenAccountDateModal(true)}
                  startIcon={<PrintOutlinedIcon sx={{ fontSize: '18px !important', color: '#FFFFFF' }} />}
                  sx={{
                    background: '#0F172A',
                    color: '#FFFFFF !important',
                    fontSize: '13px',
                    fontWeight: 700,
                    textTransform: 'none',
                    px: 2.2,
                    py: 0.7,
                    borderRadius: '6px',
                    lineHeight: 1.2,
                    border: '1px solid rgba(255, 255, 255, 0.25)',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                    whiteSpace: 'nowrap',
                    '& .MuiSvgIcon-root': {
                      color: '#FFFFFF',
                    },
                    '&:hover': {
                      background: '#1E293B',
                    },
                  }}
                >
                  Click to Print
                </Button>
              </Box>
            </Box>

            <TableContainer>
              <Table sx={{ width: '100%' }} aria-label="account details table">
                <TableHead>
                  <TableRow sx={{ backgroundColor: '#F8FAFC' }}>
                    <TableCell sx={{ py: 1.5, px: { xs: 1.5, sm: 2.5 }, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', width: '105px' }}>
                      DATE
                    </TableCell>
                    <TableCell sx={{ py: 1.5, px: { xs: 1.5, sm: 2 }, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', width: '55px' }}>
                      SL.NO
                    </TableCell>
                    <TableCell sx={{ py: 1.5, px: { xs: 1.5, sm: 2 }, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', width: '85px' }}>
                      BILL NO
                    </TableCell>
                    {!isSingleCustomer && (
                      <TableCell sx={{ py: 1.5, px: { xs: 1.5, sm: 2.5 }, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', width: '135px' }}>
                        CUSTOMER
                      </TableCell>
                    )}
                    <TableCell sx={{ py: 1.5, px: { xs: 1.5, sm: 2 }, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', width: '130px' }}>
                      PAYMENT TYPE
                    </TableCell>
                    <TableCell sx={{ py: 1.5, px: { xs: 1.5, sm: 2 }, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', width: '160px' }}>
                      DEPOSIT ACCOUNT
                    </TableCell>
                    <TableCell align="right" sx={{ py: 1.5, px: { xs: 1.5, sm: 2.5 }, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', width: '110px' }}>
                      DEBIT
                    </TableCell>
                    <TableCell align="right" sx={{ py: 1.5, px: { xs: 1.5, sm: 2.5 }, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', width: '110px' }}>
                      CREDIT
                    </TableCell>
                    <TableCell align="right" sx={{ py: 1.5, px: { xs: 1.5, sm: 2.5 }, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', width: '120px' }}>
                      BALANCE
                    </TableCell>
                    {!isCustomer && (
                      <TableCell align="center" sx={{ py: 1.5, px: { xs: 2, sm: 3 }, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', width: '70px' }}>
                        DELETE
                      </TableCell>
                    )}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {accountLoading ? (
                    <TableRow>
                      <TableCell colSpan={10 - (isSingleCustomer ? 1 : 0) - (isCustomer ? 1 : 0)} align="center" sx={{ py: 6 }}>
                        <CircularProgress size={32} sx={{ color: '#1D4ED8' }} />
                      </TableCell>
                    </TableRow>
                  ) : accountDetails.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10 - (isSingleCustomer ? 1 : 0) - (isCustomer ? 1 : 0)} align="center" sx={{ py: 6, color: '#64748B' }}>
                        No account details found {filterCustomer && filterCustomer !== 'ALL' ? `for ${filterCustomer}` : ''}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    accountDetails.map((row: any, index: number) => {
                      const isLast = index === accountDetails.length - 1;
                      const rowId = row._id || row.id || '';
                      return (
                        <TableRow
                          key={rowId || index}
                          sx={{
                            '&:hover': {
                              backgroundColor: '#F8FAFC',
                            },
                          }}
                        >
                          <TableCell sx={{ py: 1.6, px: { xs: 1.5, sm: 2.5 }, fontSize: '13.5px', fontWeight: 500, color: '#475569', borderBottom: isLast ? 'none' : '1px solid #EEF2F6' }}>
                            {row.date}
                          </TableCell>
                          <TableCell sx={{ py: 1.6, px: { xs: 1.5, sm: 2 }, fontSize: '13.5px', fontWeight: 600, color: '#1E293B', borderBottom: isLast ? 'none' : '1px solid #EEF2F6' }}>
                            {index + 1}
                          </TableCell>
                          <TableCell sx={{ py: 1.6, px: { xs: 1.5, sm: 2 }, fontSize: '13px', fontWeight: 700, color: '#0F172A', borderBottom: isLast ? 'none' : '1px solid #EEF2F6' }}>
                            {row.billNo ? (String(row.billNo).startsWith('#') ? row.billNo : `#${row.billNo}`) : '-'}
                          </TableCell>
                          {!isSingleCustomer && (
                            <TableCell sx={{ py: 1.6, px: { xs: 1.5, sm: 2.5 }, fontSize: '13.5px', fontWeight: 700, color: '#1D4ED8', borderBottom: isLast ? 'none' : '1px solid #EEF2F6' }}>
                              {row.customerName}
                            </TableCell>
                          )}
                          <TableCell sx={{ py: 1.6, px: { xs: 1.5, sm: 2 }, borderBottom: isLast ? 'none' : '1px solid #EEF2F6' }}>
                            {row.type === 'BILL' ? (
                              <Chip
                                label="Bill / Particular"
                                size="small"
                                sx={{
                                  height: 22,
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  backgroundColor: '#FEE2E2',
                                  color: '#DC2626',
                                  borderRadius: '4px',
                                }}
                              />
                            ) : (
                              <Chip
                                label={row.paymentMode || 'Credit Received'}
                                size="small"
                                sx={{
                                  height: 22,
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  backgroundColor: '#EFF6FF',
                                  color: '#1D4ED8',
                                  borderRadius: '4px',
                                }}
                              />
                            )}
                          </TableCell>
                          <TableCell sx={{ py: 1.6, px: { xs: 1.5, sm: 2 }, borderBottom: isLast ? 'none' : '1px solid #EEF2F6' }}>
                            {row.type === 'BILL' ? (
                              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>-</Typography>
                            ) : (
                              <Box>
                                <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>
                                  {row.depositAccount || (row.notes && row.notes.includes('to A/C:') ? row.notes.split('to A/C:')[1].trim() : '-')}
                                </Typography>
                                {row.bankName && (
                                  <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#1D4ED8', mt: 0.2 }}>
                                    {row.bankName}
                                  </Typography>
                                )}
                              </Box>
                            )}
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1.6, px: { xs: 1.5, sm: 2.5 }, fontSize: '13.5px', fontWeight: 500, color: '#DC2626', borderBottom: isLast ? 'none' : '1px solid #EEF2F6' }}>
                            {row.debit}
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1.6, px: { xs: 1.5, sm: 2.5 }, fontSize: '13.5px', fontWeight: 600, color: '#16A34A', borderBottom: isLast ? 'none' : '1px solid #EEF2F6' }}>
                            {row.credit}
                          </TableCell>
                          <TableCell
                            align="right"
                            sx={{
                              py: 1.6,
                              px: { xs: 1.5, sm: 2.5 },
                              fontSize: '13.5px',
                              fontWeight: 700,
                              color: String(row.balance).startsWith('-') ? '#DC2626' : '#16A34A',
                              borderBottom: isLast ? 'none' : '1px solid #EEF2F6',
                            }}
                          >
                            {row.balance}
                          </TableCell>
                          {!isCustomer && (
                            <TableCell align="center" sx={{ py: 1.6, px: { xs: 2, sm: 3 }, borderBottom: isLast ? 'none' : '1px solid #EEF2F6' }}>
                              <Tooltip title="Delete Record" arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => handleDeleteAccountEntry(rowId)}
                                  sx={{
                                    color: '#64748B',
                                    backgroundColor: '#F8FAFC',
                                    border: '1px solid #E2E8F0',
                                    borderRadius: '6px',
                                    p: 0.7,
                                    transition: 'all 0.15s ease',
                                    '&:hover': {
                                      color: '#DC2626',
                                      backgroundColor: '#FEF2F2',
                                      borderColor: '#FECACA',
                                    },
                                  }}
                                >
                                  <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Box>
      )}

      {/* View 4: Particular Details View */}
      {activeSubTab === 'Particular Details' && (
        <Paper
          elevation={0}
          sx={{
            width: '100%',
            backgroundColor: '#FFFFFF',
            borderRadius: '8px',
            border: '1px solid #E2E8F0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            overflow: 'hidden',
          }}
        >
          <Box
            sx={{
              background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 55%, #38BDF8 100%)',
              px: { xs: 2, sm: 3 },
              py: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1.5,
              minHeight: '52px',
            }}
          >
            <Typography
              sx={{
                color: '#FFFFFF',
                fontSize: '16px',
                fontWeight: 700,
                letterSpacing: '-0.01em',
              }}
            >
              Particular Details {isCustomer ? `- ${initialCustomerName || currentCustomerName || filterCustomer || 'My Bills'}` : (resolvedFilterName ? `- ${resolvedFilterName}` : '(All Bills)')}
            </Typography>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              {!isCustomer && (
                <Autocomplete
                  size="small"
                  autoHighlight
                  options={[{ id: 'ALL', name: 'All Customers' }, ...customerOptions]}
                  getOptionLabel={(option) => (typeof option === 'string' ? option : option.name || '')}
                  isOptionEqualToValue={(option, val) => option.name === val.name}
                  value={
                    filterCustomer && filterCustomer !== 'ALL' && filterCustomer !== 'All Customers'
                      ? customerOptions.find((c) => c.name === filterCustomer) || { id: filterCustomer, name: filterCustomer }
                      : { id: 'ALL', name: 'All Customers' }
                  }
                  onChange={(_, val) => {
                    const selectedName = val ? (val.id === 'ALL' || val.name === 'All Customers' ? 'ALL' : val.name) : 'ALL';
                    setFilterCustomer(selectedName);
                    if (selectedName === 'ALL') {
                      setCurrentCustomerName('');
                      setSelectedCustomerId('');
                      localStorage.removeItem('gpk_active_customer');
                      fetchParticulars('ALL');
                    } else {
                      setCurrentCustomerName(selectedName);
                      setSelectedCustomerId(val ? val.id : '');
                      localStorage.setItem('gpk_active_customer', selectedName);
                      fetchParticulars(selectedName);
                    }
                  }}
                  sx={{ width: 220 }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Filter Customer..."
                      sx={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '6px',
                        '& .MuiOutlinedInput-root': {
                          height: '34px',
                          borderRadius: '6px',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          py: 0,
                        },
                      }}
                    />
                  )}
                />
              )}

              {!isCustomer && (
                <Autocomplete
                  size="small"
                  autoHighlight
                  options={[{ id: 'ALL', name: 'All Companies' }, ...companyOptions]}
                  getOptionLabel={(option) => (typeof option === 'string' ? option : option.name || '')}
                  isOptionEqualToValue={(option, val) => option.name === val.name}
                  value={
                    filterParticularCompany && filterParticularCompany !== 'ALL'
                      ? companyOptions.find((c) => c.name === filterParticularCompany) || { id: filterParticularCompany, name: filterParticularCompany }
                      : { id: 'ALL', name: 'All Companies' }
                  }
                  onChange={(_, val) => {
                    setFilterParticularCompany(val ? (val.id === 'ALL' ? 'ALL' : val.name) : 'ALL');
                  }}
                  sx={{ width: 180 }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Filter Company..."
                      sx={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '6px',
                        '& .MuiOutlinedInput-root': {
                          height: '34px',
                          borderRadius: '6px',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          py: 0,
                        },
                      }}
                    />
                  )}
                />
              )}
              <Chip
                label={`${filteredParticularRows.length} Bills`}
                size="small"
                sx={{
                  backgroundColor: 'rgba(255,255,255,0.2)',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '12px',
                }}
              />
              <Button
                variant="contained"
                disableElevation
                onClick={handleShareParticularsListWhatsApp}
                startIcon={<WhatsAppIcon sx={{ fontSize: '18px !important', color: '#FFFFFF' }} />}
                sx={{
                  backgroundColor: '#25D366',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 700,
                  textTransform: 'none',
                  px: 2,
                  py: 0.6,
                  borderRadius: '6px',
                  '&:hover': {
                    backgroundColor: '#1EBE5D',
                  },
                }}
              >
                Share on WhatsApp
              </Button>
              <Button
                variant="contained"
                disableElevation
                onClick={() => setOpenParticularDateModal(true)}
                startIcon={<PrintOutlinedIcon sx={{ fontSize: '18px !important', color: '#FFFFFF' }} />}
                sx={{
                  background: '#0F172A',
                  color: '#FFFFFF !important',
                  fontSize: '13px',
                  fontWeight: 700,
                  textTransform: 'none',
                  px: 2,
                  py: 0.6,
                  borderRadius: '6px',
                  border: '1px solid rgba(255, 255, 255, 0.25)',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                  whiteSpace: 'nowrap',
                  '& .MuiSvgIcon-root': {
                    color: '#FFFFFF',
                  },
                  '&:hover': {
                    background: '#1E293B',
                  },
                }}
              >
                Print Bills List
              </Button>
            </Box>
          </Box>

          {/* Cases Calculation Summary Ribbon */}
          <Box
            sx={{
              backgroundColor: '#F8FAFC',
              borderBottom: '1px solid #E2E8F0',
              px: { xs: 2, sm: 3 },
              py: 1.2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1.5,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Cases Calculation:
              </Typography>
              <Chip
                label={`Total Booked: ${particularCasesSummary.totalBooked} Cases`}
                size="small"
                sx={{
                  backgroundColor: '#F0F9FF',
                  color: '#1D4ED8',
                  border: '1px solid #BFDBFE',
                  fontWeight: 800,
                  fontSize: '12px',
                  height: '26px',
                }}
              />
              <Typography sx={{ fontSize: '13px', fontWeight: 800, color: '#64748B' }}>-</Typography>
              <Chip
                label={`Out Cases: ${particularCasesSummary.totalOut} Cases`}
                size="small"
                sx={{
                  backgroundColor: '#DCFCE7',
                  color: '#15803D',
                  border: '1px solid #BBF7D0',
                  fontWeight: 800,
                  fontSize: '12px',
                  height: '26px',
                }}
              />
              <Typography sx={{ fontSize: '13px', fontWeight: 800, color: '#64748B' }}>=</Typography>
              <Chip
                label={`Balance Pending: ${particularCasesSummary.totalPending} Cases`}
                size="small"
                sx={{
                  backgroundColor: '#FEF3C7',
                  color: '#B45309',
                  border: '1px solid #FDE68A',
                  fontWeight: 800,
                  fontSize: '12px',
                  height: '26px',
                }}
              />
            </Box>

            <Typography sx={{ fontSize: '12px', color: '#64748B', fontWeight: 500 }}>
              {filterCustomer && filterCustomer !== 'ALL' && filterCustomer !== 'All Customers'
                ? `Customer balance: ${particularCasesSummary.totalBooked} Booked - ${particularCasesSummary.totalOut} Out = ${particularCasesSummary.totalPending} Pending`
                : `${particularCasesSummary.totalBills} bill(s) listed`}
            </Typography>
          </Box>

          <TableContainer>
            <Table sx={{ width: '100%', borderCollapse: 'collapse' }} aria-label="particular details table">
              <TableHead>
                <TableRow sx={{ backgroundColor: '#F8FAFC' }}>
                  <TableCell align="center" sx={{ py: 1.4, px: 1.5, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '95px' }}>
                    DATE
                  </TableCell>
                  <TableCell align="center" sx={{ py: 1.4, px: 1.5, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '85px' }}>
                    BILL.NO
                  </TableCell>
                  {!isSingleCustomer && (
                    <TableCell align="center" sx={{ py: 1.4, px: 1.5, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '130px' }}>
                      CUSTOMER
                    </TableCell>
                  )}
                  <TableCell align="center" sx={{ py: 1.4, px: 1.5, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '115px' }}>
                    COMPANY
                  </TableCell>
                  <TableCell align="center" sx={{ py: 1.4, px: 1, fontSize: '11.5px', fontWeight: 700, color: '#1D4ED8', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '105px' }}>
                    TOTAL CASES
                  </TableCell>
                  <TableCell align="center" sx={{ py: 1.4, px: 1, fontSize: '11.5px', fontWeight: 700, color: '#16A34A', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '105px' }}>
                    OUT CASES
                  </TableCell>
                  <TableCell align="center" sx={{ py: 1.4, px: 1, fontSize: '11.5px', fontWeight: 700, color: '#B45309', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '115px' }}>
                    PENDING CASES
                  </TableCell>
                  {/* SUBTOTAL, DISCOUNT, PACKING, TAX commented out */}
                  {/* <TableCell align="right" sx={{ py: 1.4, px: 1.5, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '100px' }}>
                    SUBTOTAL
                  </TableCell>
                  <TableCell align="center" sx={{ py: 1.4, px: 1, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '80px' }}>
                    DISCOUNT
                  </TableCell>
                  <TableCell align="center" sx={{ py: 1.4, px: 1, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '80px' }}>
                    PACKING
                  </TableCell>
                  <TableCell align="center" sx={{ py: 1.4, px: 1, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '75px' }}>
                    TAX
                  </TableCell> */}
                  <TableCell align="right" sx={{ py: 1.4, px: 1.5, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '110px' }}>
                    NET TOTAL
                  </TableCell>
                  <TableCell align="center" sx={{ py: 1.4, px: 1.5, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', borderRight: '1px solid #E2E8F0', width: '120px' }}>
                    TRANSPORT
                  </TableCell>
                  <TableCell align="center" sx={{ py: 1.4, px: 1.5, fontSize: '11.5px', fontWeight: 700, color: '#1E293B', letterSpacing: '0.04em', borderBottom: '1px solid #E2E8F0', width: '150px' }}>
                    ACTION
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {particularLoading ? (
                  <TableRow>
                    <TableCell colSpan={isSingleCustomer ? 9 : 10} align="center" sx={{ py: 6 }}>
                      <CircularProgress size={32} sx={{ color: '#1D4ED8' }} />
                    </TableCell>
                  </TableRow>
                ) : filteredParticularRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={isSingleCustomer ? 9 : 10} align="center" sx={{ py: 6, color: '#64748B' }}>
                      No particular bills found {filterCustomer !== 'ALL' ? `for ${filterCustomer}` : ''}{filterParticularCompany !== 'ALL' ? ` under ${filterParticularCompany}` : ''}.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredParticularRows.map((row, index) => {
                    const isLast = index === filteredParticularRows.length - 1;
                    const rowId = row._id || row.id || '';
                    // const subtotalNum = parseFloat(String(row.amount || row.total || '0').replace(/,/g, '')) || 0;
                    const totalNum = parseFloat(String(row.total || row.amount || '0').replace(/,/g, '')) || 0;
                    // const discStr = row.discount && parseFloat(row.discount) > 0 ? (parseFloat(row.discount) <= 100 ? `${row.discount}%` : `₹${row.discount}`) : '-';
                    // const packStr = row.packing && parseFloat(row.packing) > 0 ? (parseFloat(row.packing) <= 100 ? `${row.packing}%` : `₹${row.packing}`) : '-';
                    // const taxStr = row.tax && parseFloat(row.tax) > 0 ? `₹${parseFloat(row.tax).toLocaleString('en-IN')}` : '-';
                    const totalCustCasesVal = Number(row.totalCustomerCases) || 0;
                    const outCasesVal = Number(row.caseCount) || (row.products ? row.products.reduce((acc: number, p: any) => acc + (parseFloat(p.quantity) || 0), 0) : 0);
                    const totalOutVal = Number(row.deliveredCaseCount) || outCasesVal;
                    const pendingCasesVal = row.pendingCaseCount !== undefined && row.pendingCaseCount !== null && !isNaN(Number(row.pendingCaseCount))
                      ? Number(row.pendingCaseCount)
                      : (totalCustCasesVal > 0 ? Math.max(0, totalCustCasesVal - totalOutVal) : 0);

                    return (
                      <TableRow
                        key={rowId || index}
                        sx={{
                          '&:hover': {
                            backgroundColor: '#F8FAFC',
                          },
                        }}
                      >
                        <TableCell align="center" sx={{ py: 1.4, px: 1.5, fontSize: '12.5px', fontWeight: 500, color: '#475569', borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          {row.date}
                        </TableCell>
                        <TableCell align="center" sx={{ py: 1.4, px: 1.5, fontSize: '13px', fontWeight: 700, color: '#0F172A', borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          {row.billNo}
                        </TableCell>
                        {!isSingleCustomer && (
                          <TableCell align="center" sx={{ py: 1.4, px: 1.5, fontSize: '13px', fontWeight: 700, color: '#1D4ED8', borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                            {row.customerName}
                          </TableCell>
                        )}
                        <TableCell align="center" sx={{ py: 1.4, px: 1.5, borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          {row.companyName && row.companyName.trim() && row.companyName !== '-' ? (
                            <Chip
                              size="small"
                              label={row.companyName}
                              sx={{
                                backgroundColor: '#EFF6FF',
                                color: '#1D4ED8',
                                fontWeight: 700,
                                fontSize: '11px',
                                height: '22px',
                                borderRadius: '5px',
                                border: '1px solid #BFDBFE',
                              }}
                            />
                          ) : (
                            <Typography sx={{ fontSize: '12px', color: '#94A3B8' }}>-</Typography>
                          )}
                        </TableCell>
                        <TableCell align="center" sx={{ py: 1.4, px: 1, borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          {totalCustCasesVal > 0 ? (
                            <Tooltip title={`Customer Total Booked Cases: ${totalCustCasesVal}`} arrow>
                              <Chip
                                size="small"
                                label={`${totalCustCasesVal} Cases`}
                                sx={{
                                  backgroundColor: '#F0F9FF',
                                  color: '#1D4ED8',
                                  fontWeight: 800,
                                  fontSize: '11.5px',
                                  height: '22px',
                                  borderRadius: '5px',
                                  border: '1px solid #BFDBFE',
                                }}
                              />
                            </Tooltip>
                          ) : (
                            <Typography sx={{ fontSize: '12px', color: '#94A3B8', fontWeight: 600 }}>
                              -
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="center" sx={{ py: 1.4, px: 1, borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          {outCasesVal > 0 ? (
                            <Tooltip title={totalOutVal > outCasesVal ? `Bill Out: ${outCasesVal} Cases • Total Delivered So Far: ${totalOutVal} Cases` : `${outCasesVal} Cases dispatched in this bill`} arrow>
                              <Chip
                                size="small"
                                label={`${outCasesVal} Cases`}
                                sx={{
                                  backgroundColor: '#DCFCE7',
                                  color: '#15803D',
                                  fontWeight: 800,
                                  fontSize: '11.5px',
                                  height: '22px',
                                  borderRadius: '5px',
                                  border: '1px solid #BBF7D0',
                                }}
                              />
                            </Tooltip>
                          ) : (
                            <Typography sx={{ fontSize: '12px', color: '#94A3B8', fontWeight: 600 }}>
                              -
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="center" sx={{ py: 1.4, px: 1, borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          {pendingCasesVal > 0 ? (
                            <Tooltip title={totalCustCasesVal > 0 ? `Pending After This Bill: ${pendingCasesVal} Cases (${totalCustCasesVal} Total - ${totalOutVal} Delivered So Far)` : `${pendingCasesVal} Pending Cases`} arrow>
                              <Chip
                                size="small"
                                label={`${pendingCasesVal} Cases`}
                                sx={{
                                  backgroundColor: '#FEF3C7',
                                  color: '#B45309',
                                  fontWeight: 800,
                                  fontSize: '11.5px',
                                  height: '22px',
                                  borderRadius: '5px',
                                  border: '1px solid #FDE68A',
                                }}
                              />
                            </Tooltip>
                          ) : (
                            <Tooltip title={totalCustCasesVal > 0 ? `All ${totalCustCasesVal} cases fulfilled (${totalCustCasesVal} Total - ${totalOutVal} Delivered So Far = 0)` : 'Nil pending cases'} arrow>
                              <Typography sx={{ fontSize: '12px', color: '#16A34A', fontWeight: 700 }}>
                                0 (Nil)
                              </Typography>
                            </Tooltip>
                          )}
                        </TableCell>
                        {/* SUBTOTAL, DISCOUNT, PACKING, TAX commented out */}
                        {/* <TableCell align="right" sx={{ py: 1.4, px: 1.5, fontSize: '13px', fontWeight: 600, color: '#475569', borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          ₹{subtotalNum.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell align="center" sx={{ py: 1.4, px: 1, fontSize: '12.5px', fontWeight: 600, color: discStr !== '-' ? '#DC2626' : '#94A3B8', borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          {discStr}
                        </TableCell>
                        <TableCell align="center" sx={{ py: 1.4, px: 1, fontSize: '12.5px', fontWeight: 600, color: packStr !== '-' ? '#0F172A' : '#94A3B8', borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          {packStr}
                        </TableCell>
                        <TableCell align="center" sx={{ py: 1.4, px: 1, fontSize: '12.5px', fontWeight: 600, color: taxStr !== '-' ? '#0F172A' : '#94A3B8', borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          {taxStr}
                        </TableCell> */}
                        <TableCell align="right" sx={{ py: 1.4, px: 1.5, fontSize: '13.5px', fontWeight: 800, color: '#0F172A', borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          ₹{totalNum.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell align="center" sx={{ py: 1.4, px: 1.5, fontSize: '12.5px', fontWeight: 500, color: '#334155', borderBottom: isLast ? 'none' : '1px solid #EEF2F6', borderRight: '1px solid #EEF2F6' }}>
                          {row.transport || row.transportName || '-'}
                        </TableCell>
                        <TableCell align="center" sx={{ py: 1.4, px: 1.5, borderBottom: isLast ? 'none' : '1px solid #EEF2F6' }}>
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0.6 }}>
                            {isCustomer ? (
                              <Tooltip title="View Bill" arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => handleOpenBillPrint(row, false)}
                                  sx={{
                                    backgroundColor: '#1D4ED8',
                                    color: '#FFFFFF',
                                    borderRadius: '6px',
                                    width: '32px',
                                    height: '28px',
                                    p: 0,
                                    '&:hover': { backgroundColor: '#1E40AF' },
                                  }}
                                >
                                  <VisibilityRoundedIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                            ) : (
                              <>
                                <Tooltip title="Share on WhatsApp" arrow>
                                  <IconButton
                                    size="small"
                                    onClick={() => handleShareBillWhatsApp(row)}
                                    sx={{
                                      backgroundColor: '#25D366',
                                      color: '#FFFFFF',
                                      borderRadius: '4px',
                                      width: '24px',
                                      height: '22px',
                                      p: 0,
                                      '&:hover': { backgroundColor: '#1EBE5D' },
                                    }}
                                  >
                                    <WhatsAppIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </Tooltip>

                                <Tooltip title="View" arrow>
                                  <IconButton
                                    size="small"
                                    onClick={() => handleOpenBillPrint(row, false)}
                                    sx={{
                                      backgroundColor: '#1D4ED8',
                                      color: '#FFFFFF',
                                      borderRadius: '4px',
                                      width: '24px',
                                      height: '22px',
                                      p: 0,
                                      '&:hover': { backgroundColor: '#1E40AF' },
                                    }}
                                  >
                                    <VisibilityRoundedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </Tooltip>

                                <Tooltip title="Print" arrow>
                                  <IconButton
                                    size="small"
                                    onClick={() => handleOpenBillPrint(row, true)}
                                    sx={{
                                      backgroundColor: '#334155',
                                      color: '#FFFFFF',
                                      borderRadius: '4px',
                                      width: '24px',
                                      height: '22px',
                                      p: 0,
                                      '&:hover': { backgroundColor: '#1E293B' },
                                    }}
                                  >
                                    <PrintOutlinedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </Tooltip>

                                {/* Edit Particular Bill Button (Admin & Super Admin only) */}
                                <Tooltip title="Edit Bill Details" arrow>
                                  <IconButton
                                    size="small"
                                    onClick={() => handleOpenEditParticular(row)}
                                    sx={{
                                      backgroundColor: '#0284C7',
                                      color: '#FFFFFF',
                                      borderRadius: '4px',
                                      width: '24px',
                                      height: '22px',
                                      p: 0,
                                      '&:hover': { backgroundColor: '#0369A1' },
                                    }}
                                  >
                                    <ModeEditOutlineRoundedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </Tooltip>

                                {/* Delete Button (Admin & Super Admin only) */}
                                <Tooltip title="Delete" arrow>
                                  <IconButton
                                    size="small"
                                    onClick={() => handleDeleteParticular(rowId)}
                                    sx={{
                                      backgroundColor: '#DC2626',
                                      color: '#FFFFFF',
                                      borderRadius: '4px',
                                      width: '24px',
                                      height: '22px',
                                      p: 0,
                                      '&:hover': { backgroundColor: '#B91C1C' },
                                    }}
                                  >
                                    <DeleteOutlineRoundedIcon sx={{ fontSize: 14 }} />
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
      )}

      {/* View 5: Add Credit View */}
      {activeSubTab === 'Add Credit' && (
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            width: '100%',
            py: { xs: 2, sm: 4, md: 5 },
          }}
        >
          <Paper
            elevation={0}
            sx={{
              width: '100%',
              maxWidth: { xs: '100%', sm: '680px', md: '780px', lg: '840px' },
              backgroundColor: '#FFFFFF',
              borderRadius: '8px',
              border: '1px solid #E2E8F0',
              boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
              overflow: 'hidden',
            }}
          >
            <Box
              sx={{
                background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 55%, #38BDF8 100%)',
                px: { xs: 2.5, sm: 3.5 },
                py: 2,
                minHeight: '52px',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <Typography
                sx={{
                  color: '#FFFFFF',
                  fontSize: '16px',
                  fontWeight: 700,
                  letterSpacing: '-0.01em',
                }}
              >
                Add Credit - {currentCustomerName || 'Customer'}
              </Typography>
            </Box>

            <Box
              sx={{
                p: { xs: 3, sm: 5, md: 6 },
                pb: { xs: 4, sm: 6, md: 7 },
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
              }}
            >

              {/* Date */}
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', sm: 'row' },
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  gap: { xs: 1, sm: 3.5 },
                }}
              >
                <Typography
                  sx={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: '#0F172A',
                    minWidth: '150px',
                    textAlign: { sm: 'right' },
                  }}
                >
                  Date
                </Typography>
                <DatePickerField
                  value={creditDate}
                  onChange={setCreditDate}
                  placeholder="dd-mm-yyyy"
                  iconSize={18}
                  inputSx={{
                    fontSize: '13.5px',
                    height: '42px',
                  }}
                />
              </Box>

              {/* Customer Name */}
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', sm: 'row' },
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  gap: { xs: 1, sm: 3.5 },
                }}
              >
                <Typography
                  sx={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: '#0F172A',
                    minWidth: '150px',
                    textAlign: { sm: 'right' },
                  }}
                >
                  Customer Name
                </Typography>
                <Autocomplete
                  fullWidth
                  size="small"
                  autoHighlight
                  options={customerOptions}
                  getOptionLabel={(option) => (typeof option === 'string' ? option : option.name || '')}
                  isOptionEqualToValue={(option, val) => option.id === val.id || option.name === val.name}
                  value={customerOptions.find((c) => c.name === (addCreditCustomerName || currentCustomerName)) || null}
                  onChange={(_, val) => setAddCreditCustomerName(val ? val.name : '')}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Search Customer..."
                      sx={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '6px',
                        '& .MuiOutlinedInput-root': {
                          height: '42px',
                          borderRadius: '6px',
                          fontSize: '13.5px',
                          fontWeight: 600,
                          color: '#0F172A',
                          '& fieldset': {
                            borderColor: '#CBD5E1',
                          },
                          '&:hover fieldset': {
                            borderColor: '#94A3B8',
                          },
                          '&.Mui-focused fieldset': {
                            borderColor: '#1D4ED8',
                            borderWidth: '1.5px',
                          },
                        },
                      }}
                    />
                  )}
                />
              </Box>

              {/* Credit Amount */}
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', sm: 'row' },
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  gap: { xs: 1, sm: 3.5 },
                }}
              >
                <Typography
                  sx={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: '#0F172A',
                    minWidth: '150px',
                    textAlign: { sm: 'right' },
                  }}
                >
                  Credit Amount
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  inputMode="decimal"
                  placeholder="e.g. 1000000"
                  value={creditAmount}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d*$/.test(val)) {
                      setCreditAmount(val);
                    }
                  }}
                  slotProps={{
                    input: {
                      sx: {
                        fontSize: '13.5px',
                        fontWeight: 600,
                        height: '42px',
                        backgroundColor: '#FFFFFF',
                        borderRadius: '6px',
                        '& input::-webkit-inner-spin-button, & input::-webkit-outer-spin-button': {
                          WebkitAppearance: 'none',
                          margin: 0,
                        },
                        '& input': {
                          MozAppearance: 'textfield',
                        },
                        '& .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#CBD5E1',
                        },
                        '&:hover .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#94A3B8',
                        },
                      },
                    },
                  }}
                />
              </Box>

              {/* Payment Type (placed below Credit Amount) */}
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', sm: 'row' },
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  gap: { xs: 1, sm: 3.5 },
                }}
              >
                <Typography
                  sx={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: '#0F172A',
                    minWidth: '150px',
                    textAlign: { sm: 'right' },
                  }}
                >
                  Payment Type
                </Typography>
                <FormControl fullWidth size="small">
                  <Select
                    value={creditPaymentMode}
                    onChange={(e: any) => setCreditPaymentMode(e.target.value)}
                    MenuProps={{
                      anchorOrigin: {
                        vertical: 'bottom',
                        horizontal: 'left',
                      },
                      transformOrigin: {
                        vertical: 'top',
                        horizontal: 'left',
                      },
                      slotProps: {
                        paper: {
                          sx: {
                            mt: 0.5,
                            maxHeight: 280,
                            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
                            borderRadius: '8px',
                            border: '1px solid #E2E8F0',
                          },
                        },
                      },
                    }}
                    sx={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '6px',
                      height: '42px',
                      fontSize: '13.5px',
                      fontWeight: 600,
                      color: '#0F172A',
                      '& .MuiOutlinedInput-notchedOutline': {
                        borderColor: '#CBD5E1',
                      },
                      '&:hover .MuiOutlinedInput-notchedOutline': {
                        borderColor: '#94A3B8',
                      },
                      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                        borderColor: '#1D4ED8',
                        borderWidth: '1.5px',
                      },
                    }}
                  >
                    <MenuItem value="Bank Transfer">Bank Transfer (NEFT / RTGS / IMPS)</MenuItem>
                    <MenuItem value="GPay / PhonePe / UPI">GPay / PhonePe / UPI</MenuItem>
                    <MenuItem value="Cash">Cash Counter / In Hand</MenuItem>
                    <MenuItem value="Cheque">Cheque</MenuItem>
                    <MenuItem value="Net Banking">Net Banking</MenuItem>
                  </Select>
                </FormControl>
              </Box>

              {/* Bank Name (with dropdown and Add Bank button on right) */}
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', sm: 'row' },
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  gap: { xs: 1, sm: 3.5 },
                }}
              >
                <Typography
                  sx={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: '#0F172A',
                    minWidth: '150px',
                    textAlign: { sm: 'right' },
                  }}
                >
                  Bank Name
                </Typography>
                <Box sx={{ display: 'flex', gap: 1.5, width: '100%', alignItems: 'center' }}>
                  <FormControl fullWidth size="small">
                    <Select
                      value={creditBankName}
                      onChange={(e: any) => setCreditBankName(e.target.value)}
                      displayEmpty
                      MenuProps={{
                        anchorOrigin: {
                          vertical: 'bottom',
                          horizontal: 'left',
                        },
                        transformOrigin: {
                          vertical: 'top',
                          horizontal: 'left',
                        },
                        slotProps: {
                          paper: {
                            sx: {
                              mt: 0.5,
                              maxHeight: 280,
                              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
                              borderRadius: '8px',
                              border: '1px solid #E2E8F0',
                            },
                          },
                        },
                      }}
                      sx={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '6px',
                        height: '42px',
                        fontSize: '13.5px',
                        fontWeight: 600,
                        color: '#0F172A',
                        '& .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#CBD5E1',
                        },
                        '&:hover .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#94A3B8',
                        },
                        '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#1D4ED8',
                          borderWidth: '1.5px',
                        },
                      }}
                    >
                      {bankNameOptions.map((bName) => (
                        <MenuItem key={bName} value={bName}>
                          {bName}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <Button
                    variant="contained"
                    onClick={() => {
                      setNewBankNameInput('');
                      setOpenAddBankDialog(true);
                    }}
                    sx={{
                      minWidth: '135px',
                      height: '42px',
                      backgroundColor: '#1D4ED8',
                      color: '#FFFFFF',
                      fontSize: '13px',
                      fontWeight: 700,
                      textTransform: 'none',
                      borderRadius: '6px',
                      whiteSpace: 'nowrap',
                      boxShadow: 'none',
                      px: 2,
                      '&:hover': {
                        backgroundColor: '#1E40AF',
                      },
                    }}
                    startIcon={<AddRoundedIcon sx={{ fontSize: 18 }} />}
                  >
                    Manage / Add
                  </Button>
                </Box>
              </Box>

              {/* Transferred To Account / Person Name (with dropdown and Add Name button on right) */}
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', sm: 'row' },
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  gap: { xs: 1, sm: 3.5 },
                }}
              >
                <Typography
                  sx={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: '#0F172A',
                    minWidth: '150px',
                    textAlign: { sm: 'right' },
                  }}
                >
                  Transferred To
                </Typography>
                <Box sx={{ display: 'flex', gap: 1.5, width: '100%', alignItems: 'center' }}>
                  <FormControl fullWidth size="small">
                    <Select
                      value={creditDepositAccount}
                      onChange={(e: any) => setCreditDepositAccount(e.target.value)}
                      displayEmpty
                      MenuProps={{
                        anchorOrigin: {
                          vertical: 'bottom',
                          horizontal: 'left',
                        },
                        transformOrigin: {
                          vertical: 'top',
                          horizontal: 'left',
                        },
                        slotProps: {
                          paper: {
                            sx: {
                              mt: 0.5,
                              maxHeight: 280,
                              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
                              borderRadius: '8px',
                              border: '1px solid #E2E8F0',
                            },
                          },
                        },
                      }}
                      sx={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '6px',
                        height: '42px',
                        fontSize: '13.5px',
                        fontWeight: 600,
                        color: '#0F172A',
                        '& .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#CBD5E1',
                        },
                        '&:hover .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#94A3B8',
                        },
                        '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                          borderColor: '#1D4ED8',
                          borderWidth: '1.5px',
                        },
                      }}
                    >
                      {transferAccountOptions.map((accName) => (
                        <MenuItem key={accName} value={accName}>
                          {accName}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <Button
                    variant="contained"
                    onClick={() => {
                      setNewAccountNameInput('');
                      setOpenAddAccountDialog(true);
                    }}
                    sx={{
                      minWidth: '135px',
                      height: '42px',
                      backgroundColor: '#1D4ED8',
                      color: '#FFFFFF',
                      fontSize: '13px',
                      fontWeight: 700,
                      textTransform: 'none',
                      borderRadius: '6px',
                      whiteSpace: 'nowrap',
                      boxShadow: 'none',
                      px: 2,
                      '&:hover': {
                        backgroundColor: '#1E40AF',
                      },
                    }}
                    startIcon={<AddRoundedIcon sx={{ fontSize: 18 }} />}
                  >
                    Manage / Add
                  </Button>
                </Box>
              </Box>

              {/* Action Button */}
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'flex-start',
                  pl: { xs: 0, sm: '178px' },
                  mt: 1,
                }}
              >
                <Button
                  variant="contained"
                  disableElevation
                  onClick={handleAddCreditSubmit}
                  disabled={creditLoading}
                  sx={{
                    backgroundColor: '#1D4ED8',
                    color: '#FFFFFF',
                    height: '42px',
                    fontSize: '14px',
                    fontWeight: 700,
                    textTransform: 'none',
                    borderRadius: '6px',
                    px: 3.5,
                    '&:hover': {
                      backgroundColor: '#1E40AF',
                    },
                  }}
                >
                  {creditLoading ? 'Saving...' : 'Submit'}
                </Button>
              </Box>
            </Box>
          </Paper>
        </Box>
      )}

      {/* Bill Print & Preview Modal */}
      <BillPrintModal
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        bill={selectedBillForPrint}
      />

      {/* Toast Notification */}
      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setToast((prev) => ({ ...prev, open: false }))}
          severity={toast.severity}
          variant="filled"
          sx={{ width: '100%', borderRadius: '8px', fontWeight: 600, fontSize: '13px' }}
        >
          {toast.message}
        </Alert>
      </Snackbar>

      {/* Account Statement Date Range Print Modal */}
      <DateRangePrintModal
        open={openAccountDateModal}
        onClose={() => setOpenAccountDateModal(false)}
        title={`Print Account Statement - ${resolvedFilterName || 'All Customers'}`}
        subtitle="Select transaction date range to filter ledger entries for A4 print."
        items={accountDetails}
        getDateFromItem={(a) => a.date || ''}
        onConfirmPrint={(itemsToPrint, rangeText) => {
          printLedgerStatementDirectly(
            resolvedFilterName || 'All Customers',
            itemsToPrint,
            rangeText
          );
        }}
      />

      {/* Particulars Bills Date Range Print Modal */}
      <DateRangePrintModal
        open={openParticularDateModal}
        onClose={() => setOpenParticularDateModal(false)}
        title="Print Particulars Bills Master Report"
        subtitle="Select bill date range to filter bills for A4 print."
        items={particularDetails}
        getDateFromItem={(p) => p.date || ''}
        onConfirmPrint={(itemsToPrint, rangeText) => {
          printParticularsListDirectly(itemsToPrint, rangeText);
        }}
      />

      {/* Edit Particular Bill Dialog */}
      <Dialog
        open={openEditParticularModal && !isCustomer}
        onClose={() => setOpenEditParticularModal(false)}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: '12px',
              p: 1,
            },
          },
        }}
      >
        <DialogTitle
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            pb: 1,
            borderBottom: '1px solid #EEF2F6',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <ModeEditOutlineRoundedIcon sx={{ color: '#1D4ED8', fontSize: 24 }} />
            <Typography sx={{ fontSize: '18px', fontWeight: 800, color: '#0F172A' }}>
              Edit Bill #{editBillForm.billNo} {editBillForm.customerName ? `- ${editBillForm.customerName}` : ''}
            </Typography>
          </Box>
          <IconButton size="small" onClick={() => setOpenEditParticularModal(false)} sx={{ color: '#64748B' }}>
            <CloseRoundedIcon sx={{ fontSize: 20 }} />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ pt: 2.5 }}>
          {/* Bill Info Grid */}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1.2fr 1.2fr 1fr' }, gap: 2, mb: 2.5 }}>
            <Box>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Bill No *
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={editBillForm.billNo}
                onChange={(e) => setEditBillForm((prev) => ({ ...prev, billNo: e.target.value }))}
                slotProps={{
                  input: { sx: { fontSize: '13px', fontWeight: 700, borderRadius: '6px' } },
                }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Customer Name *
              </Typography>
              <Autocomplete
                freeSolo
                options={customerOptions.map((c) => c.name)}
                value={editBillForm.customerName}
                onInputChange={(_e, newVal) => setEditBillForm((prev) => ({ ...prev, customerName: newVal }))}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    size="small"
                    placeholder="Customer Name"
                  />
                )}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Company Name
              </Typography>
              <Autocomplete
                freeSolo
                options={companyOptions.map((c) => c.name)}
                value={editBillForm.companyName}
                onInputChange={(_e, newVal) => setEditBillForm((prev) => ({ ...prev, companyName: newVal }))}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    size="small"
                    placeholder="Company Name"
                  />
                )}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Date (DD-MM-YYYY)
              </Typography>
              <DatePickerField
                value={editBillForm.date}
                onChange={(val) => setEditBillForm((prev) => ({ ...prev, date: val }))}
                placeholder="DD-MM-YYYY"
                iconSize={16}
                inputSx={{ fontSize: '13px', fontWeight: 600 }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Transport Name
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={editBillForm.transport}
                onChange={(e) => setEditBillForm((prev) => ({ ...prev, transport: e.target.value }))}
                slotProps={{
                  input: { sx: { fontSize: '13px', fontWeight: 500, borderRadius: '6px' } },
                }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                No. of Cases
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={editBillForm.caseCount}
                onChange={(e) => setEditBillForm((prev) => ({ ...prev, caseCount: e.target.value }))}
                slotProps={{
                  input: { sx: { fontSize: '13px', fontWeight: 500, borderRadius: '6px' } },
                }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Discount (% or ₹)
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={editBillForm.discount}
                onChange={(e) => setEditBillForm((prev) => ({ ...prev, discount: e.target.value }))}
                slotProps={{
                  input: { sx: { fontSize: '13px', fontWeight: 500, borderRadius: '6px' } },
                }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Packing (% or ₹)
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={editBillForm.packing}
                onChange={(e) => setEditBillForm((prev) => ({ ...prev, packing: e.target.value }))}
                slotProps={{
                  input: { sx: { fontSize: '13px', fontWeight: 500, borderRadius: '6px' } },
                }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Tax (₹)
              </Typography>
              <TextField
                fullWidth
                size="small"
                placeholder="Enter Tax Amount"
                value={editBillForm.tax}
                onChange={(e) => setEditBillForm((prev) => ({ ...prev, tax: e.target.value }))}
                slotProps={{
                  input: { sx: { fontSize: '13px', fontWeight: 500, borderRadius: '6px' } },
                }}
              />
            </Box>
          </Box>

          {/* Product Items Header */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5, mt: 1 }}>
            <Typography sx={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>
              Product Items ({editBillForm.products.length})
            </Typography>
            <Button
              variant="outlined"
              size="small"
              onClick={handleAddEditProductRow}
              startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
              sx={{
                fontSize: '12px',
                fontWeight: 700,
                textTransform: 'none',
                borderRadius: '6px',
              }}
            >
              Add Item
            </Button>
          </Box>

          {/* Product Items Table */}
          <TableContainer sx={{ border: '1px solid #E2E8F0', borderRadius: '8px', mb: 2 }}>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ backgroundColor: '#F8FAFC' }}>
                  <TableCell sx={{ fontSize: '11px', fontWeight: 700, width: '45px' }}>S.No</TableCell>
                  <TableCell sx={{ fontSize: '11px', fontWeight: 700, width: '115px' }}>Category</TableCell>
                  <TableCell sx={{ fontSize: '11px', fontWeight: 700 }}>Name of the Products</TableCell>
                  <TableCell sx={{ fontSize: '11px', fontWeight: 700, width: '80px' }}>Rate (₹)</TableCell>
                  <TableCell sx={{ fontSize: '11px', fontWeight: 700, width: '85px' }}>Rate Per</TableCell>
                  <TableCell sx={{ fontSize: '11px', fontWeight: 700, width: '125px' }}>Case Contents (Approx.)</TableCell>
                  <TableCell sx={{ fontSize: '11px', fontWeight: 700, width: '70px' }}>Cases</TableCell>
                  <TableCell align="right" sx={{ fontSize: '11px', fontWeight: 700, width: '105px' }}>Amount (₹)</TableCell>
                  <TableCell align="center" sx={{ fontSize: '11px', fontWeight: 700, width: '45px' }}>Del</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {editBillForm.products.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} align="center" sx={{ py: 3, color: '#64748B', fontSize: '12.5px' }}>
                      No items. Click "+ Add Item" above to add products.
                    </TableCell>
                  </TableRow>
                ) : (
                  editBillForm.products.map((prod, idx) => (
                    <TableRow key={prod.id || idx}>
                      <TableCell sx={{ fontSize: '12px', fontWeight: 600 }}>{prod.slNo || idx + 1}</TableCell>
                      <TableCell>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="Category"
                          value={prod.category || ''}
                          onChange={(e) => handleUpdateEditProductRow(idx, 'category', e.target.value)}
                          slotProps={{
                            input: { sx: { fontSize: '12px', height: '32px' } },
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="Item Name"
                          value={prod.particular}
                          onChange={(e) => handleUpdateEditProductRow(idx, 'particular', e.target.value)}
                          slotProps={{
                            input: { sx: { fontSize: '12.5px', fontWeight: 600, height: '32px' } },
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="Rate"
                          value={prod.rate}
                          onChange={(e) => handleUpdateEditProductRow(idx, 'rate', e.target.value)}
                          slotProps={{
                            input: { sx: { fontSize: '12.5px', height: '32px' } },
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="Rate Per"
                          value={prod.ratePer || ''}
                          onChange={(e) => handleUpdateEditProductRow(idx, 'ratePer', e.target.value)}
                          slotProps={{
                            input: { sx: { fontSize: '12px', height: '32px' } },
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="Case Contents"
                          value={prod.caseContents || ''}
                          onChange={(e) => handleUpdateEditProductRow(idx, 'caseContents', e.target.value)}
                          slotProps={{
                            input: { sx: { fontSize: '12px', height: '32px' } },
                          }}
                        />
                      </TableCell>
                      <TableCell>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="Cases"
                          value={prod.quantity}
                          onChange={(e) => handleUpdateEditProductRow(idx, 'quantity', e.target.value)}
                          slotProps={{
                            input: { sx: { fontSize: '12.5px', height: '32px' } },
                          }}
                        />
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '12.5px', fontWeight: 700, color: '#0F172A' }}>
                        ₹{parseFloat(prod.amount || '0').toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell align="center">
                        <IconButton
                          size="small"
                          onClick={() => handleDeleteEditProductRow(idx)}
                          sx={{ color: '#DC2626', p: 0.4 }}
                        >
                          <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>

          {/* Live Summary Calculation Banner */}
          <Box
            sx={{
              p: 2,
              borderRadius: '8px',
              backgroundColor: '#F8FAFC',
              border: '1px solid #E2E8F0',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 2,
            }}
          >
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', fontSize: '12.5px' }}>
              <div>
                <span style={{ color: '#64748B' }}>Subtotal: </span>
                <strong style={{ color: '#0F172A' }}>₹ {editSubtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </div>
              {editDiscountVal > 0 && (
                <div>
                  <span style={{ color: '#DC2626' }}>Discount: </span>
                  <strong style={{ color: '#DC2626' }}>- ₹ {editDiscountVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                </div>
              )}
              {editPackingVal > 0 && (
                <div>
                  <span style={{ color: '#64748B' }}>Packing: </span>
                  <strong>+ ₹ {editPackingVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                </div>
              )}
              {editTaxVal > 0 && (
                <div>
                  <span style={{ color: '#64748B' }}>Tax: </span>
                  <strong>+ ₹ {editTaxVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                </div>
              )}
            </Box>

            <Box sx={{ textAlign: 'right' }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                Updated Net Total
              </Typography>
              <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#1D4ED8' }}>
                ₹ {parseFloat(editFinalTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Typography>
            </Box>
          </Box>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2, pt: 1 }}>
          <Button onClick={() => setOpenEditParticularModal(false)} sx={{ color: '#64748B', fontWeight: 600, textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disableElevation
            onClick={handleSaveEditParticular}
            disabled={editBillLoading}
            sx={{
              backgroundColor: '#1D4ED8',
              color: '#FFFFFF',
              fontWeight: 700,
              textTransform: 'none',
              px: 3,
              borderRadius: '6px',
              '&:hover': { backgroundColor: '#1E40AF' },
            }}
          >
            {editBillLoading ? 'Saving...' : 'Save Bill Changes'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Additional Product / Exceeded Cases Warning Dialog */}
      <Dialog
        open={warningDialog.open}
        onClose={() => setWarningDialog((prev) => ({ ...prev, open: false }))}
        maxWidth="sm"
        fullWidth
        sx={{
          '& .MuiDialog-paper': {
            borderRadius: '12px',
            overflow: 'hidden',
          },
        }}
      >
        <DialogTitle
          sx={{
            backgroundColor: warningDialog.type === 'NEW_PRODUCT' ? '#FEF2F2' : '#FEF3C7',
            borderBottom: warningDialog.type === 'NEW_PRODUCT' ? '1px solid #FEE2E2' : '1px solid #FDE68A',
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            py: 2,
          }}
        >
          <Box
            sx={{
              backgroundColor: warningDialog.type === 'NEW_PRODUCT' ? '#DC2626' : '#F59E0B',
              color: '#FFFFFF',
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {warningDialog.type === 'NEW_PRODUCT' ? (
              <ErrorOutlineRoundedIcon sx={{ fontSize: 24 }} />
            ) : (
              <WarningAmberRoundedIcon sx={{ fontSize: 24 }} />
            )}
          </Box>
          <Box>
            <Typography
              sx={{
                fontSize: '16px',
                fontWeight: 800,
                color: warningDialog.type === 'NEW_PRODUCT' ? '#991B1B' : '#92400E',
              }}
            >
              {warningDialog.type === 'NEW_PRODUCT'
                ? 'Product Not in Performa Quotation'
                : 'Exceeded Performa Cases Warning'}
            </Typography>
            <Typography
              sx={{
                fontSize: '12px',
                color: warningDialog.type === 'NEW_PRODUCT' ? '#B91C1C' : '#B45309',
                fontWeight: 500,
              }}
            >
              Customer: <strong>{currentCustomerName || 'Selected Customer'}</strong> • Active Performa: <strong>{warningDialog.performaNumber}</strong>
            </Typography>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: 3, pt: 3 }}>
          {warningDialog.type === 'NEW_PRODUCT' ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Alert
                severity="error"
                sx={{
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  backgroundColor: '#FEF2F2',
                  border: '1px solid #FECACA',
                  color: '#991B1B',
                  '& .MuiAlert-icon': { color: '#DC2626' },
                }}
              >
                The product <strong>&quot;{warningDialog.productName}&quot;</strong> is NOT listed in customer&apos;s active Performa quotation (<strong>{warningDialog.performaNumber}</strong>).
              </Alert>

              <Typography sx={{ fontSize: '13.5px', color: '#334155', lineHeight: 1.6 }}>
                You cannot add unquoted products directly into this bill. To bill this product, please go to <strong>Performa</strong>, add <strong>&quot;{warningDialog.productName}&quot;</strong> to the customer&apos;s quotation first, and then return here.
              </Typography>

              <Box sx={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', p: 2 }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#64748B', mb: 1, textTransform: 'uppercase' }}>
                  Attempted Product Details
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.5, fontSize: '13px' }}>
                  <Box>
                    <Typography sx={{ fontSize: '11px', color: '#64748B' }}>Product Name</Typography>
                    <Typography sx={{ fontWeight: 700, color: '#0F172A' }}>{warningDialog.productName}</Typography>
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: '11px', color: '#64748B' }}>Cases</Typography>
                    <Typography sx={{ fontWeight: 700, color: '#0F172A' }}>{warningDialog.quantity}</Typography>
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: '11px', color: '#64748B' }}>Rate / Pkt</Typography>
                    <Typography sx={{ fontWeight: 700, color: '#0F172A' }}>₹{warningDialog.rate}</Typography>
                  </Box>
                </Box>
              </Box>
            </Box>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Alert
                severity="error"
                sx={{
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  backgroundColor: '#FEF2F2',
                  border: '1px solid #FECACA',
                  color: '#991B1B',
                  '& .MuiAlert-icon': { color: '#DC2626' },
                }}
              >
                Performa <strong>{warningDialog.performaNumber}</strong> has only <strong>{warningDialog.remainingCases} remaining cases</strong> for &quot;{warningDialog.productName}&quot;, but you entered <strong>{warningDialog.quantity} cases</strong> (+{warningDialog.extraCases} extra cases).
              </Alert>

              <Typography sx={{ fontSize: '13.5px', color: '#334155', lineHeight: 1.6 }}>
                You cannot add extra cases directly on this bill. Please go to <strong>Performa</strong>, update the quotation quantity for <strong>&quot;{warningDialog.productName}&quot;</strong> first, and then return here to bill it.
              </Typography>

              <Box sx={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', p: 2 }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#64748B', mb: 1, textTransform: 'uppercase' }}>
                  Case Allocation Breakdown
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.5, fontSize: '13px' }}>
                  <Box>
                    <Typography sx={{ fontSize: '11px', color: '#166534' }}>Performa Quota</Typography>
                    <Typography sx={{ fontWeight: 700, color: '#166534' }}>{warningDialog.remainingCases} cases</Typography>
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: '11px', color: '#DC2626' }}>Extra Cases</Typography>
                    <Typography sx={{ fontWeight: 700, color: '#DC2626' }}>+{warningDialog.extraCases} cases</Typography>
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: '11px', color: '#0F172A' }}>Entered Cases</Typography>
                    <Typography sx={{ fontWeight: 700, color: '#0F172A' }}>{warningDialog.quantity} cases</Typography>
                  </Box>
                </Box>
              </Box>
            </Box>
          )}
        </DialogContent>

        <DialogActions
          sx={{
            p: 2.5,
            backgroundColor: '#F8FAFC',
            borderTop: '1px solid #E2E8F0',
            justifyContent: 'space-between',
            gap: 1,
          }}
        >
          <Button
            onClick={() => setWarningDialog((prev) => ({ ...prev, open: false }))}
            sx={{ textTransform: 'none', color: '#64748B', fontWeight: 600 }}
          >
            Cancel
          </Button>

          <Button
            variant="contained"
            disableElevation
            onClick={handleGoToCustomerPerforma}
            startIcon={<ReceiptLongRoundedIcon sx={{ fontSize: 18 }} />}
            sx={{
              backgroundColor: '#1D4ED8',
              color: '#FFFFFF',
              textTransform: 'none',
              fontWeight: 700,
              px: 2.5,
              borderRadius: '6px',
              '&:hover': { backgroundColor: '#1E40AF' },
            }}
          >
            {warningDialog.type === 'NEW_PRODUCT'
              ? 'Go to Performa to Add Product'
              : 'Go to Performa to Update Quantity'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog to Manage / Add Account / Person Name */}
      <Dialog
        open={openAddAccountDialog}
        onClose={() => {
          setOpenAddAccountDialog(false);
          setNewAccountNameInput('');
        }}
        maxWidth="xs"
        fullWidth
        sx={{
          '& .MuiDialog-paper': {
            borderRadius: '12px',
            p: 1,
            backgroundColor: '#FFFFFF',
          },
        }}
      >
        <DialogTitle sx={{ fontWeight: 800, fontSize: '16px', color: '#0F172A', pb: 0.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>Manage / Add Account Names</span>
          <IconButton
            size="small"
            onClick={() => {
              setOpenAddAccountDialog(false);
              setNewAccountNameInput('');
            }}
            sx={{ color: '#64748B' }}
          >
            <CloseRoundedIcon sx={{ fontSize: 20 }} />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          <Typography sx={{ fontSize: '13px', color: '#64748B', mb: 2 }}>
            Add new person / bank account or delete unwanted names from the dropdown list.
          </Typography>

          {/* Add New Account Form */}
          <Box sx={{ display: 'flex', gap: 1, mb: 2.5 }}>
            <TextField
              autoFocus
              fullWidth
              size="small"
              placeholder="e.g. S. Nagaraj A/C, Murugan"
              value={newAccountNameInput}
              onChange={(e) => setNewAccountNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSaveNewAccount();
                }
              }}
              slotProps={{
                input: {
                  sx: {
                    fontSize: '13px',
                    fontWeight: 600,
                    height: '40px',
                    backgroundColor: '#FFFFFF',
                    borderRadius: '6px',
                  },
                },
              }}
            />
            <Button
              variant="contained"
              disableElevation
              onClick={handleSaveNewAccount}
              disabled={!newAccountNameInput.trim()}
              sx={{
                backgroundColor: '#1D4ED8',
                color: '#FFFFFF',
                fontWeight: 700,
                textTransform: 'none',
                fontSize: '13px',
                borderRadius: '6px',
                px: 2.5,
                whiteSpace: 'nowrap',
                '&:hover': {
                  backgroundColor: '#1E40AF',
                },
              }}
            >
              Add
            </Button>
          </Box>

          {/* Saved Accounts List with Delete Option */}
          <Typography
            sx={{
              fontSize: '11.5px',
              fontWeight: 700,
              color: '#475569',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              mb: 1,
            }}
          >
            Saved Account Names ({transferAccountOptions.length})
          </Typography>

          <Box
            sx={{
              maxHeight: '220px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 0.8,
              pr: 0.5,
            }}
          >
            {transferAccountOptions.length === 0 ? (
              <Typography sx={{ fontSize: '13px', color: '#94A3B8', py: 1.5, textAlign: 'center', fontStyle: 'italic' }}>
                No accounts saved. Add a name above.
              </Typography>
            ) : (
              transferAccountOptions.map((accName) => (
                <Box
                  key={accName}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    px: 1.5,
                    py: 1,
                    backgroundColor: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: '8px',
                    transition: 'all 0.15s ease',
                    '&:hover': {
                      backgroundColor: '#F1F5F9',
                      borderColor: '#CBD5E1',
                    },
                  }}
                >
                  <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#1E293B', wordBreak: 'break-word' }}>
                    {accName}
                  </Typography>
                  <Tooltip title="Delete account name">
                    <IconButton
                      size="small"
                      onClick={() => handleDeleteAccountOption(accName)}
                      sx={{
                        color: '#EF4444',
                        p: 0.5,
                        ml: 1,
                        '&:hover': {
                          backgroundColor: '#FEE2E2',
                          color: '#DC2626',
                        },
                      }}
                    >
                      <DeleteOutlineRoundedIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                </Box>
              ))
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2, pt: 1 }}>
          <Button
            onClick={() => {
              setOpenAddAccountDialog(false);
              setNewAccountNameInput('');
            }}
            variant="outlined"
            sx={{
              color: '#475569',
              borderColor: '#CBD5E1',
              fontWeight: 600,
              textTransform: 'none',
              fontSize: '13px',
              borderRadius: '6px',
              px: 2.5,
              '&:hover': {
                borderColor: '#94A3B8',
                backgroundColor: '#F8FAFC',
              },
            }}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {/* Manage / Add Bank Names Dialog */}
      <Dialog
        open={openAddBankDialog}
        onClose={() => {
          setOpenAddBankDialog(false);
          setNewBankNameInput('');
        }}
        maxWidth="xs"
        fullWidth
        sx={{
          '& .MuiDialog-paper': {
            borderRadius: '12px',
            p: 1,
            backgroundColor: '#FFFFFF',
          },
        }}
      >
        <DialogTitle sx={{ fontWeight: 800, fontSize: '16px', color: '#0F172A', pb: 0.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>Manage / Add Bank Names</span>
          <IconButton
            size="small"
            onClick={() => {
              setOpenAddBankDialog(false);
              setNewBankNameInput('');
            }}
            sx={{ color: '#64748B' }}
          >
            <CloseRoundedIcon sx={{ fontSize: 20 }} />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          <Typography sx={{ fontSize: '13px', color: '#64748B', mb: 2 }}>
            Add new bank name or delete unwanted banks from the dropdown list.
          </Typography>

          {/* Add New Bank Form */}
          <Box sx={{ display: 'flex', gap: 1, mb: 2.5 }}>
            <TextField
              autoFocus
              fullWidth
              size="small"
              placeholder="e.g. State Bank of India, Indian Overseas Bank"
              value={newBankNameInput}
              onChange={(e) => setNewBankNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSaveNewBank();
                }
              }}
              slotProps={{
                input: {
                  sx: {
                    fontSize: '13px',
                    fontWeight: 600,
                    height: '40px',
                    backgroundColor: '#FFFFFF',
                    borderRadius: '6px',
                  },
                },
              }}
            />
            <Button
              variant="contained"
              disableElevation
              onClick={handleSaveNewBank}
              disabled={!newBankNameInput.trim()}
              sx={{
                backgroundColor: '#1D4ED8',
                color: '#FFFFFF',
                fontWeight: 700,
                textTransform: 'none',
                fontSize: '13px',
                borderRadius: '6px',
                px: 2.5,
                whiteSpace: 'nowrap',
                '&:hover': {
                  backgroundColor: '#1E40AF',
                },
              }}
            >
              Add
            </Button>
          </Box>

          {/* Saved Bank Names List with Delete Option */}
          <Typography
            sx={{
              fontSize: '11.5px',
              fontWeight: 700,
              color: '#475569',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              mb: 1,
            }}
          >
            Saved Bank Names ({bankNameOptions.length})
          </Typography>

          <Box
            sx={{
              maxHeight: '220px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 0.8,
              pr: 0.5,
            }}
          >
            {bankNameOptions.length === 0 ? (
              <Typography sx={{ fontSize: '13px', color: '#94A3B8', py: 1.5, textAlign: 'center', fontStyle: 'italic' }}>
                No banks saved. Add a bank name above.
              </Typography>
            ) : (
              bankNameOptions.map((bName) => (
                <Box
                  key={bName}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    px: 1.5,
                    py: 1,
                    backgroundColor: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: '8px',
                    transition: 'all 0.15s ease',
                    '&:hover': {
                      backgroundColor: '#F1F5F9',
                      borderColor: '#CBD5E1',
                    },
                  }}
                >
                  <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#1E293B', wordBreak: 'break-word' }}>
                    {bName}
                  </Typography>
                  <Tooltip title="Delete bank name">
                    <IconButton
                      size="small"
                      onClick={() => handleDeleteBankOption(bName)}
                      sx={{
                        color: '#EF4444',
                        p: 0.5,
                        ml: 1,
                        '&:hover': {
                          backgroundColor: '#FEE2E2',
                          color: '#DC2626',
                        },
                      }}
                    >
                      <DeleteOutlineRoundedIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                </Box>
              ))
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2, pt: 1 }}>
          <Button
            onClick={() => {
              setOpenAddBankDialog(false);
              setNewBankNameInput('');
            }}
            variant="outlined"
            sx={{
              color: '#475569',
              borderColor: '#CBD5E1',
              fontWeight: 600,
              textTransform: 'none',
              fontSize: '13px',
              borderRadius: '6px',
              px: 2.5,
              '&:hover': {
                borderColor: '#94A3B8',
                backgroundColor: '#F8FAFC',
              },
            }}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

