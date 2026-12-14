import { useState, useEffect, useMemo, type FC } from 'react';
import {
  Box,
  Typography,
  Button,
  InputBase,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  IconButton,
  Tooltip,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Chip,
  Autocomplete,
  Select,
  MenuItem,
  FormControl,
} from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ModeEditOutlineRoundedIcon from '@mui/icons-material/ModeEditOutlineRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import { CustomersApi, AccountsApi } from '../services/api';
import { printCustomerListDirectly } from '../utils/printUtils';
import { exportRowsToExcel } from '../utils/excelUtils';
import { DateRangePrintModal } from './DateRangePrintModal';
import { DatePickerField } from './DatePickerField';
import { INDIAN_STATES, TAX_ID_TYPES } from '../utils/indianStates';

export interface Customer {
  _id?: string;
  id?: string;
  idCode?: string;
  name: string;
  avatarLetter?: string;
  avatarBg?: string;
  avatarColor?: string;
  address: string;
  state?: string;
  mobile: string;
  gst: string;
  taxIdType?: string;
  taxIdNumber?: string;
  totalDebit?: number;
  totalCredit?: number;
  pendingDue?: number;
  netBalance?: number;
  totalAdvanceReceived?: number;
  totalAdvanceUsed?: number;
  availableAdvance?: number;
  status?: 'PENDING' | 'SETTLED' | 'ADVANCE';
}

interface CustomersPageProps {
  onAddNew?: () => void;
  onEditCustomer?: (customer: Customer) => void;
  refreshKey?: number;
  onSelectCustomerForParticular?: (customerName: string, subTab?: 'Account Details' | 'Create Particular') => void;
  userRole?: 'superadmin' | 'admin' | 'user';
}

export const CustomersPage: FC<CustomersPageProps> = ({
  onAddNew,
  onEditCustomer,
  refreshKey,
  onSelectCustomerForParticular,
  userRole = 'admin',
}) => {
  const isSuperAdmin = userRole === 'superadmin';
  const [searchTerm, setSearchTerm] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit Customer Dialog State
  const [openEditModal, setOpenEditModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editFormData, setEditFormData] = useState({
    name: '',
    mobile: '',
    taxIdType: 'GSTIN' as 'GSTIN' | 'PAN' | 'Aadhaar',
    taxIdNumber: '',
    state: '',
    address: '',
  });
  const [editLoading, setEditLoading] = useState(false);

  // Quick Payment / Add Credit Modal State
  const [openPaymentModal, setOpenPaymentModal] = useState(false);
  const [openDatePrintModal, setOpenDatePrintModal] = useState(false);
  const [paymentCustomer, setPaymentCustomer] = useState<Customer | null>(null);
  const [paymentForm, setPaymentForm] = useState({
    creditAmount: '',
    paymentMode: 'Bank Transfer',
    depositAccount: '',
    date: new Date().toLocaleDateString('en-GB').replace(/\//g, '-'),
  });
  const [paymentLoading, setPaymentLoading] = useState(false);

  const fetchCustomers = async () => {
    try {
      setLoading(true);
      const data = await CustomersApi.getAll();
      setCustomers(data || []);
    } catch (err) {
      console.error('Failed to fetch customers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, [refreshKey]);

  const handleExportExcel = () => {
    const rows = filteredCustomers.map((cust, idx) => ({
      'S.No': idx + 1,
      'Customer Code': cust.idCode || '-',
      'Customer Name': cust.name || '',
      'Mobile': cust.mobile || '-',
      'State': cust.state || '-',
      'Tax ID Type': cust.taxIdType || 'GSTIN',
      'Tax ID Number': cust.taxIdNumber || cust.gst || '-',
      'Address': cust.address || '-',
      'Pending Due (INR)': Number(cust.pendingDue || 0),
      'Available Advance (INR)': Number(cust.availableAdvance || 0),
      'Status': cust.status || 'SETTLED',
    }));
    exportRowsToExcel(rows, 'Customers', 'Customers_List');
  };

  const handleOpenEdit = (customer: Customer) => {
    setEditingCustomer(customer);
    setEditFormData({
      name: customer.name || '',
      mobile: customer.mobile || '',
      taxIdType: (customer.taxIdType as 'GSTIN' | 'PAN' | 'Aadhaar') || 'GSTIN',
      taxIdNumber: customer.taxIdNumber || (customer.gst !== 'N/A' ? customer.gst : '') || '',
      state: customer.state || '',
      address: customer.address || '',
    });
    setOpenEditModal(true);
  };

  const handleSaveEdit = async () => {
    if (!editingCustomer) return;
    const id = editingCustomer._id || editingCustomer.id;
    if (!id) return;

    if (!editFormData.name.trim() || !editFormData.address.trim()) {
      alert('Please fill in Customer Name and Address');
      return;
    }

    const rawMobile = editFormData.mobile.trim();
    const cleanMobile = rawMobile.replace(/\D/g, '').slice(0, 10);
    if (rawMobile && rawMobile !== 'N/A' && cleanMobile.length !== 10) {
      alert('Mobile number must be exactly 10 digits.');
      return;
    }

    try {
      setEditLoading(true);
      const taxType = editFormData.taxIdType || 'GSTIN';
      const cleanTaxNumber =
        taxType === 'GSTIN' || taxType === 'PAN'
          ? editFormData.taxIdNumber.trim().toUpperCase()
          : editFormData.taxIdNumber.trim();
      await CustomersApi.update(id, {
        name: editFormData.name.trim(),
        mobile: cleanMobile || 'N/A',
        gst: cleanTaxNumber || 'N/A',
        taxIdType: taxType,
        taxIdNumber: cleanTaxNumber,
        state: editFormData.state.trim(),
        address: editFormData.address.trim(),
        avatarLetter: editFormData.name.trim().charAt(0).toUpperCase(),
      });
      setOpenEditModal(false);
      fetchCustomers();
    } catch (err) {
      console.error('Failed to update customer:', err);
      alert('Error updating customer');
    } finally {
      setEditLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (
      !window.confirm(
        'Are you sure you want to delete this customer? This will also delete all associated particular bills and account ledger records.'
      )
    )
      return;
    try {
      const deletedCust = customers.find((c) => (c._id || c.id) === id);
      await CustomersApi.delete(id);
      setCustomers((prev) => prev.filter((c) => (c._id || c.id) !== id));
      if (deletedCust && (localStorage.getItem('gpk_active_customer') === deletedCust.name || localStorage.getItem('dheeksha_active_customer') === deletedCust.name)) {
        localStorage.removeItem('gpk_active_customer');
        localStorage.removeItem('dheeksha_active_customer');
      }
    } catch (err) {
      console.error('Failed to delete customer:', err);
      alert('Error deleting customer');
    }
  };

  const handleOpenPayment = (customer: Customer) => {
    setPaymentCustomer(customer);
    const due = customer.pendingDue || 0;
    setPaymentForm({
      creditAmount: due > 0 ? String(due) : '',
      paymentMode: 'Bank Transfer',
      depositAccount: '',
      date: new Date().toLocaleDateString('en-GB').replace(/\//g, '-'),
    });
    setOpenPaymentModal(true);
  };

  const handleSavePayment = async () => {
    if (!paymentCustomer) return;
    const amountNum = parseFloat(paymentForm.creditAmount.replace(/,/g, ''));
    if (isNaN(amountNum) || amountNum <= 0) {
      alert('Please enter a valid amount');
      return;
    }

    try {
      setPaymentLoading(true);
      await AccountsApi.addCredit({
        customerName: paymentCustomer.name,
        paymentMode: paymentForm.paymentMode || 'Bank Transfer',
        depositAccount: paymentForm.depositAccount ? paymentForm.depositAccount.trim() : '-',
        creditAmount: amountNum.toFixed(2),
        date: paymentForm.date || new Date().toLocaleDateString('en-GB').replace(/\//g, '-'),
      });
      setOpenPaymentModal(false);
      await fetchCustomers();
    } catch (err) {
      console.error('Failed to record payment:', err);
      alert('Error recording payment');
    } finally {
      setPaymentLoading(false);
    }
  };

  const filteredCustomers = useMemo(() => {
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          c.address.toLowerCase().includes(searchTerm.toLowerCase()) ||
          c.gst.toLowerCase().includes(searchTerm.toLowerCase()) ||
          c.mobile.includes(searchTerm) ||
          (c.idCode && c.idCode.toLowerCase().includes(searchTerm.toLowerCase()))
      )
      .sort((a, b) => {
        const numA = parseInt(String(a.idCode || '').replace(/\D/g, ''), 10) || 999999;
        const numB = parseInt(String(b.idCode || '').replace(/\D/g, ''), 10) || 999999;
        if (numA !== numB) return numA - numB;
        return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
      });
  }, [customers, searchTerm]);

  return (
    <Box
      sx={{
        width: '100%',
        px: { xs: 2, sm: 3, md: 4 },
        py: { xs: 2.5, md: 3 },
        boxSizing: 'border-box',
      }}
    >
      {/* Page Header */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', sm: 'row' },
          justifyContent: 'space-between',
          alignItems: { xs: 'flex-start', sm: 'center' },
          gap: 2,
          mb: 3,
        }}
      >
        <Box>
          <Typography
            variant="h1"
            sx={{
              fontSize: '28px',
              fontWeight: 800,
              color: '#0F172A',
              letterSpacing: '-0.025em',
              lineHeight: 1.2,
            }}
          >
            Customers
          </Typography>
          <Typography sx={{ fontSize: '13px', color: '#64748B', mt: 0.3, fontWeight: 500 }}>
            Customer directory with live Debit (Purchases), Credit (Paid/Advance), and Balance
          </Typography>
        </Box>

        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            width: { xs: '100%', sm: 'auto' },
            flexWrap: 'wrap',
          }}
        >
          {/* Search Box */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              backgroundColor: '#FFFFFF',
              borderRadius: '8px',
              border: '1px solid #E2E8F0',
              px: 1.5,
              height: '38px',
              width: { xs: '100%', sm: '250px' },
              boxSizing: 'border-box',
              transition: 'border-color 0.2s',
              '&:hover': {
                borderColor: '#CBD5E1',
              },
              '&:focus-within': {
                borderColor: '#1D4ED8',
              },
            }}
          >
            <SearchRoundedIcon
              sx={{
                color: '#8E9AA8',
                fontSize: 19,
                mr: 1,
              }}
            />
            <InputBase
              placeholder="Search customers..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              sx={{
                fontSize: '13.5px',
                fontWeight: 500,
                color: '#1E293B',
                width: '100%',
                '& input': {
                  p: 0,
                  '&::placeholder': {
                    color: '#8E9AA8',
                    opacity: 1,
                  },
                },
              }}
            />
          </Box>

          {/* Export Excel Button */}
          <Button
            variant="outlined"
            onClick={handleExportExcel}
            startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 18 }} />}
            sx={{
              backgroundColor: '#FFFFFF',
              color: '#0F766E',
              borderColor: '#99F6E4',
              height: '38px',
              px: 1.8,
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              textTransform: 'none',
              letterSpacing: '-0.01em',
              whiteSpace: 'nowrap',
              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
              '&:hover': {
                backgroundColor: '#F0FDFA',
                borderColor: '#0F766E',
              },
            }}
          >
            Export as Excel
          </Button>

          {/* Print Customers List Button with Date Range Filter */}
          <Button
            variant="outlined"
            onClick={() => setOpenDatePrintModal(true)}
            startIcon={<PrintOutlinedIcon sx={{ fontSize: 18 }} />}
            sx={{
              backgroundColor: '#FFFFFF',
              color: '#0F172A',
              borderColor: '#CBD5E1',
              height: '38px',
              px: 1.8,
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              textTransform: 'none',
              letterSpacing: '-0.01em',
              whiteSpace: 'nowrap',
              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
              '&:hover': {
                backgroundColor: '#F8FAFC',
                borderColor: '#94A3B8',
              },
            }}
          >
            Print List ({filteredCustomers.length})
          </Button>

          {/* Add New Customer Button */}
          {onAddNew && (
            <Button
              variant="contained"
              disableElevation
              onClick={onAddNew}
              startIcon={<AddRoundedIcon sx={{ fontSize: 19 }} />}
              sx={{
                backgroundColor: '#1D4ED8',
                color: '#FFFFFF',
                height: '38px',
                px: 2,
                borderRadius: '8px',
                fontSize: '13.5px',
                fontWeight: 700,
                textTransform: 'none',
                letterSpacing: '-0.01em',
                whiteSpace: 'nowrap',
                boxShadow: '0 1px 2px rgba(37, 99, 235, 0.15)',
                '&:hover': {
                  background: 'linear-gradient(135deg, #172554 0%, #1D4ED8 55%, #0284C7 100%)',
                },
              }}
            >
              Add New Customer
            </Button>
          )}
        </Box>
      </Box>

      {/* Main Table Card */}
      <Paper
        elevation={0}
        sx={{
          width: '100%',
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          border: '1px solid #EEF2F6',
          boxShadow: '0 1px 3px 0 rgba(15, 23, 42, 0.03), 0 1px 2px -1px rgba(15, 23, 42, 0.03)',
          overflow: 'hidden',
        }}
      >
        <TableContainer>
          <Table sx={{ minWidth: 900 }} aria-label="customers table">
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8FAFC' }}>
                <TableCell
                  sx={{
                    py: 1.6,
                    px: 2.5,
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: '#475569',
                    letterSpacing: '0.04em',
                    borderBottom: '1px solid #EEF2F6',
                    width: '80px',
                  }}
                >
                  ID
                </TableCell>
                <TableCell
                  sx={{
                    py: 1.6,
                    px: 2.5,
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: '#475569',
                    letterSpacing: '0.04em',
                    borderBottom: '1px solid #EEF2F6',
                  }}
                >
                  CUSTOMER NAME
                </TableCell>
                <TableCell
                  sx={{
                    py: 1.6,
                    px: 2.5,
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: '#475569',
                    letterSpacing: '0.04em',
                    borderBottom: '1px solid #EEF2F6',
                  }}
                >
                  ADDRESS & CONTACT
                </TableCell>
                {isSuperAdmin ? (
                  <>
                    <TableCell
                      align="right"
                      sx={{
                        py: 1.6,
                        px: 2.5,
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: '#1E293B',
                        letterSpacing: '0.04em',
                        borderBottom: '1px solid #EEF2F6',
                        width: '130px',
                      }}
                    >
                      DEBIT (DR)
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{
                        py: 1.6,
                        px: 2.5,
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: '#16A34A',
                        letterSpacing: '0.04em',
                        borderBottom: '1px solid #EEF2F6',
                        width: '130px',
                      }}
                    >
                      CREDIT (CR)
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{
                        py: 1.6,
                        px: 2.5,
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: '#475569',
                        letterSpacing: '0.04em',
                        borderBottom: '1px solid #EEF2F6',
                        width: '140px',
                      }}
                    >
                      NET BALANCE
                    </TableCell>
                  </>
                ) : (
                  <TableCell
                    align="center"
                    sx={{
                      py: 1.6,
                      px: 2.5,
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#475569',
                      letterSpacing: '0.04em',
                      borderBottom: '1px solid #EEF2F6',
                      width: '130px',
                    }}
                  >
                    STATUS
                  </TableCell>
                )}
                <TableCell
                  align="center"
                  sx={{
                    py: 1.6,
                    px: 2.5,
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: '#475569',
                    letterSpacing: '0.04em',
                    borderBottom: '1px solid #EEF2F6',
                    width: '190px',
                  }}
                >
                  ACTIONS
                </TableCell>
              </TableRow>
            </TableHead>

            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 6 }}>
                    <CircularProgress size={32} sx={{ color: '#1D4ED8' }} />
                  </TableCell>
                </TableRow>
              ) : filteredCustomers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 6, color: '#64748B' }}>
                    No customers found.
                  </TableCell>
                </TableRow>
              ) : (
                filteredCustomers.map((customer, index) => {
                  const isLast = index === filteredCustomers.length - 1;
                  const recordId = customer._id || customer.id || '';
                  const idDisplay = customer.idCode || `#${(index + 1).toString().padStart(4, '0')}`;
                  const avatarInitial = customer.avatarLetter || customer.name.charAt(0).toUpperCase();

                  const totalDebitNum = customer.totalDebit || 0;
                  const totalCreditNum = customer.totalCredit || 0;
                  const pendingDueNum = customer.pendingDue || 0;
                  const netBalanceNum = customer.netBalance || 0;

                  return (
                    <TableRow
                      key={recordId || index}
                      sx={{
                        transition: 'background-color 0.15s ease',
                        '&:hover': {
                          backgroundColor: '#F8FAFC',
                        },
                      }}
                    >
                      {/* ID */}
                      <TableCell
                        sx={{
                          py: 1.6,
                          px: 2.5,
                          fontSize: '13px',
                          color: '#64748B',
                          fontWeight: 600,
                          borderBottom: isLast ? 'none' : '1px solid #F1F5F9',
                        }}
                      >
                        {idDisplay}
                      </TableCell>

                      {/* Customer Name with Avatar */}
                      <TableCell
                        sx={{
                          py: 1.6,
                          px: 2.5,
                          borderBottom: isLast ? 'none' : '1px solid #F1F5F9',
                        }}
                      >
                        <Box
                          onClick={() => onSelectCustomerForParticular?.(customer.name, 'Account Details')}
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1.5,
                            cursor: 'pointer',
                          }}
                        >
                          <Box
                            sx={{
                              width: 34,
                              height: 34,
                              borderRadius: '50%',
                              backgroundColor: customer.avatarBg || '#BAE6FD',
                              color: customer.avatarColor || '#1D4ED8',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '13.5px',
                              fontWeight: 700,
                              flexShrink: 0,
                            }}
                          >
                            {avatarInitial}
                          </Box>
                          <Box>
                            <Typography
                              sx={{
                                fontSize: '14px',
                                fontWeight: 700,
                                color: '#0F172A',
                                letterSpacing: '-0.01em',
                                '&:hover': {
                                  color: '#1D4ED8',
                                  textDecoration: 'underline',
                                },
                              }}
                            >
                              {customer.name}
                            </Typography>
                            {((customer.taxIdNumber && customer.taxIdNumber !== 'N/A') || (customer.gst && customer.gst !== 'N/A')) && (
                              <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                                {customer.taxIdType || 'GST'}: {customer.taxIdNumber || customer.gst}
                              </Typography>
                            )}
                          </Box>
                        </Box>
                      </TableCell>

                      {/* Address & Mobile */}
                      <TableCell
                        sx={{
                          py: 1.6,
                          px: 2.5,
                          fontSize: '13px',
                          color: '#334155',
                          fontWeight: 500,
                          borderBottom: isLast ? 'none' : '1px solid #F1F5F9',
                        }}
                      >
                        <Typography sx={{ fontSize: '13px', color: '#334155', fontWeight: 500, maxWidth: '220px' }}>
                          {customer.address}{customer.state ? `, ${customer.state}` : ''}
                        </Typography>
                        <Typography sx={{ fontSize: '11.5px', color: '#64748B', fontWeight: 600 }}>
                          📞 {customer.mobile || 'N/A'}
                        </Typography>
                      </TableCell>

                      {/* Super Admin Financial Columns or Admin Status Column */}
                      {isSuperAdmin ? (
                        <>
                          {/* Total Debit (Dr) */}
                          <TableCell
                            align="right"
                            sx={{
                              py: 1.6,
                              px: 2.5,
                              fontSize: '13.5px',
                              fontWeight: 700,
                              color: '#1E293B',
                              borderBottom: isLast ? 'none' : '1px solid #F1F5F9',
                            }}
                          >
                            ₹{totalDebitNum.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </TableCell>

                          {/* Total Credit (Cr) */}
                          <TableCell
                            align="right"
                            sx={{
                              py: 1.6,
                              px: 2.5,
                              fontSize: '13.5px',
                              fontWeight: 700,
                              color: '#16A34A',
                              borderBottom: isLast ? 'none' : '1px solid #F1F5F9',
                            }}
                          >
                            ₹{totalCreditNum.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </TableCell>

                          {/* Net Balance / Status */}
                          <TableCell
                            align="right"
                            sx={{
                              py: 1.6,
                              px: 2.5,
                              borderBottom: isLast ? 'none' : '1px solid #F1F5F9',
                            }}
                          >
                            {pendingDueNum > 0 ? (
                              <Box sx={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                                <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#DC2626' }}>
                                  ₹{pendingDueNum.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                </Typography>
                                <Chip
                                  label="Due"
                                  size="small"
                                  sx={{
                                    height: '18px',
                                    fontSize: '10px',
                                    fontWeight: 700,
                                    backgroundColor: '#FEE2E2',
                                    color: '#DC2626',
                                    borderRadius: '4px',
                                    mt: 0.2,
                                  }}
                                />
                              </Box>
                            ) : netBalanceNum > 0 ? (
                              <Box sx={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                                <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0284C7' }}>
                                  +₹{netBalanceNum.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                </Typography>
                                <Chip
                                  label="Advance"
                                  size="small"
                                  sx={{
                                    height: '18px',
                                    fontSize: '10px',
                                    fontWeight: 700,
                                    backgroundColor: '#E0F2FE',
                                    color: '#0284C7',
                                    borderRadius: '4px',
                                    mt: 0.2,
                                  }}
                                />
                              </Box>
                            ) : (
                              <Box sx={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                                <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#16A34A' }}>
                                  ₹0.00
                                </Typography>
                                <Chip
                                  label="Settled"
                                  size="small"
                                  sx={{
                                    height: '18px',
                                    fontSize: '10px',
                                    fontWeight: 700,
                                    backgroundColor: '#DCFCE7',
                                    color: '#16A34A',
                                    borderRadius: '4px',
                                    mt: 0.2,
                                  }}
                                />
                              </Box>
                            )}
                          </TableCell>
                        </>
                      ) : (
                        <TableCell
                          align="center"
                          sx={{
                            py: 1.6,
                            px: 2.5,
                            borderBottom: isLast ? 'none' : '1px solid #F1F5F9',
                          }}
                        >
                          <Chip
                            label={pendingDueNum > 0 ? 'Pending Due' : netBalanceNum > 0 ? 'Advance' : 'Settled'}
                            size="small"
                            sx={{
                              height: '24px',
                              fontSize: '11px',
                              fontWeight: 700,
                              backgroundColor: pendingDueNum > 0 ? '#FEE2E2' : netBalanceNum > 0 ? '#E0F2FE' : '#DCFCE7',
                              color: pendingDueNum > 0 ? '#DC2626' : netBalanceNum > 0 ? '#0284C7' : '#16A34A',
                              borderRadius: '6px',
                            }}
                          />
                        </TableCell>
                      )}

                      {/* Actions */}
                      <TableCell
                        align="center"
                        sx={{
                          py: 1.6,
                          px: 2,
                          borderBottom: isLast ? 'none' : '1px solid #F1F5F9',
                        }}
                      >
                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.8 }}>
                          {/* Statement Button */}
                          <Tooltip title="View Statement" arrow>
                            <IconButton
                              size="small"
                              onClick={() => onSelectCustomerForParticular?.(customer.name, 'Account Details')}
                              sx={{
                                color: '#1D4ED8',
                                backgroundColor: '#F0F9FF',
                                border: '1px solid #BFDBFE',
                                borderRadius: '6px',
                                p: 0.7,
                                '&:hover': {
                                  color: '#FFFFFF',
                                  backgroundColor: '#1D4ED8',
                                  borderColor: '#1D4ED8',
                                },
                              }}
                            >
                              <AccountBalanceWalletRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>

                          {/* Record Payment Button */}
                          <Tooltip title="Record Payment / Credit" arrow>
                            <IconButton
                              size="small"
                              onClick={() => handleOpenPayment(customer)}
                              sx={{
                                color: '#16A34A',
                                backgroundColor: '#F0FDF4',
                                border: '1px solid #BBF7D0',
                                borderRadius: '6px',
                                p: 0.7,
                                '&:hover': {
                                  color: '#FFFFFF',
                                  backgroundColor: '#16A34A',
                                  borderColor: '#16A34A',
                                },
                              }}
                            >
                              <PaymentsRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>

                          {/* Edit Customer Button */}
                          <Tooltip title="Edit Customer" arrow>
                            <IconButton
                              size="small"
                              onClick={() => (onEditCustomer ? onEditCustomer(customer) : handleOpenEdit(customer))}
                              sx={{
                                color: '#64748B',
                                backgroundColor: '#F8FAFC',
                                border: '1px solid #E2E8F0',
                                borderRadius: '6px',
                                p: 0.7,
                                '&:hover': {
                                  color: '#1D4ED8',
                                  backgroundColor: '#F0F9FF',
                                  borderColor: '#BFDBFE',
                                },
                              }}
                            >
                              <ModeEditOutlineRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>

                          {/* Delete Customer Button */}
                          <Tooltip title="Delete Customer" arrow>
                            <IconButton
                              size="small"
                              onClick={() => handleDelete(recordId)}
                              sx={{
                                color: '#64748B',
                                backgroundColor: '#F8FAFC',
                                border: '1px solid #E2E8F0',
                                borderRadius: '6px',
                                p: 0.7,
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

      {/* Quick Payment Modal */}
      <Dialog
        open={openPaymentModal}
        onClose={() => setOpenPaymentModal(false)}
        maxWidth="xs"
        fullWidth
        slotProps={{
          paper: {
            sx: { borderRadius: '12px', p: 1 },
          },
        }}
      >
        <DialogTitle sx={{ fontSize: '18px', fontWeight: 700, color: '#0F172A', pb: 0.5 }}>
          Record Payment / Credit
        </DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            {paymentCustomer && (
              <Box sx={{ p: 1.5, borderRadius: '8px', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <Typography sx={{ fontSize: '12px', color: '#64748B', fontWeight: 600 }}>Customer</Typography>
                <Typography sx={{ fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  {paymentCustomer.name}
                </Typography>
              </Box>
            )}

            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Credit Amount (₹) *
              </Typography>
              <TextField
                fullWidth
                size="small"
                type="number"
                placeholder="Enter amount"
                value={paymentForm.creditAmount}
                onChange={(e) => setPaymentForm({ ...paymentForm, creditAmount: e.target.value })}
                slotProps={{
                  input: { sx: { fontSize: '14px', fontWeight: 700, borderRadius: '6px' } },
                }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Payment Type
              </Typography>
              <FormControl fullWidth size="small">
                <Select
                  value={paymentForm.paymentMode}
                  onChange={(e) => setPaymentForm({ ...paymentForm, paymentMode: e.target.value })}
                  sx={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '6px',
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

            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Deposit Account Number
              </Typography>
              <TextField
                fullWidth
                size="small"
                placeholder="Enter Account Number (e.g. 1234567890 / Bank A/C)"
                value={paymentForm.depositAccount}
                onChange={(e) => setPaymentForm({ ...paymentForm, depositAccount: e.target.value })}
                slotProps={{
                  input: {
                    sx: {
                      fontSize: '13.5px',
                      fontWeight: 600,
                      backgroundColor: '#FFFFFF',
                      borderRadius: '6px',
                    },
                  },
                }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Payment Date
              </Typography>
              <DatePickerField
                value={paymentForm.date}
                onChange={(val) => setPaymentForm({ ...paymentForm, date: val })}
                placeholder="DD-MM-YYYY"
              />
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 1 }}>
          <Button onClick={() => setOpenPaymentModal(false)} sx={{ color: '#64748B', fontWeight: 600, textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disableElevation
            onClick={handleSavePayment}
            disabled={paymentLoading}
            sx={{
              backgroundColor: '#16A34A',
              color: '#FFFFFF',
              fontWeight: 700,
              textTransform: 'none',
              px: 2.5,
              borderRadius: '6px',
              '&:hover': { backgroundColor: '#15803D' },
            }}
          >
            {paymentLoading ? 'Saving...' : 'Record Credit'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit Customer Dialog Modal */}
      <Dialog
        open={openEditModal}
        onClose={() => setOpenEditModal(false)}
        maxWidth="sm"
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
        <DialogTitle sx={{ fontSize: '18px', fontWeight: 700, color: '#0F172A', pb: 1 }}>
          Edit Customer Details
        </DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Full Name / Business Name *
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={editFormData.name}
                onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                slotProps={{
                  input: { sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' } },
                }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Mobile Number
              </Typography>
              <TextField
                fullWidth
                size="small"
                placeholder="10-digit mobile number"
                value={editFormData.mobile}
                onChange={(e) =>
                  setEditFormData({
                    ...editFormData,
                    mobile: e.target.value.replace(/\D/g, '').slice(0, 10),
                  })
                }
                slotProps={{
                  htmlInput: { maxLength: 10, inputMode: 'numeric' },
                  input: { sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' } },
                }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Tax / ID Proof Type
              </Typography>
              <Select
                fullWidth
                size="small"
                value={editFormData.taxIdType}
                onChange={(e) => {
                  const nextType = e.target.value as 'GSTIN' | 'PAN' | 'Aadhaar';
                  setEditFormData({
                    ...editFormData,
                    taxIdType: nextType,
                    taxIdNumber:
                      nextType === 'GSTIN' || nextType === 'PAN'
                        ? editFormData.taxIdNumber.toUpperCase()
                        : editFormData.taxIdNumber,
                  });
                }}
                sx={{ fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' }}
              >
                {TAX_ID_TYPES.map((t) => (
                  <MenuItem key={t.value} value={t.value}>
                    {t.label}
                  </MenuItem>
                ))}
              </Select>
            </Box>

            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                {(TAX_ID_TYPES.find((t) => t.value === editFormData.taxIdType) || TAX_ID_TYPES[0]).label} Number
              </Typography>
              <TextField
                fullWidth
                size="small"
                placeholder={(TAX_ID_TYPES.find((t) => t.value === editFormData.taxIdType) || TAX_ID_TYPES[0]).placeholder}
                value={editFormData.taxIdNumber}
                onChange={(e) => {
                  const raw = e.target.value;
                  setEditFormData({
                    ...editFormData,
                    taxIdNumber:
                      editFormData.taxIdType === 'GSTIN' || editFormData.taxIdType === 'PAN'
                        ? raw.toUpperCase()
                        : raw,
                  });
                }}
                slotProps={{
                  htmlInput: {
                    maxLength: editFormData.taxIdType === 'GSTIN' ? 15 : editFormData.taxIdType === 'PAN' ? 10 : 14,
                    style:
                      editFormData.taxIdType === 'GSTIN' || editFormData.taxIdType === 'PAN'
                        ? { textTransform: 'uppercase' }
                        : undefined,
                  },
                  input: { sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' } },
                }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                State
              </Typography>
              <Autocomplete
                fullWidth
                size="small"
                autoHighlight
                options={INDIAN_STATES}
                value={editFormData.state || null}
                onChange={(_e, val) => setEditFormData({ ...editFormData, state: val || '' })}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Select or search state..."
                    slotProps={{
                      input: { sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' } },
                    }}
                  />
                )}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Address *
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={editFormData.address}
                onChange={(e) => setEditFormData({ ...editFormData, address: e.target.value })}
                slotProps={{
                  input: { sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' } },
                }}
              />
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 1 }}>
          <Button
            onClick={() => setOpenEditModal(false)}
            sx={{ color: '#64748B', fontWeight: 600, textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            disableElevation
            onClick={handleSaveEdit}
            disabled={editLoading}
            sx={{
              backgroundColor: '#1D4ED8',
              color: '#FFFFFF',
              fontWeight: 700,
              textTransform: 'none',
              px: 2.5,
              borderRadius: '6px',
              '&:hover': { backgroundColor: '#1E40AF' },
            }}
          >
            {editLoading ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Date Range Filter Print Modal */}
      <DateRangePrintModal
        open={openDatePrintModal}
        onClose={() => setOpenDatePrintModal(false)}
        title="Print Customers Directory & Balances"
        subtitle="Select transaction date range to filter customer records for A4 print."
        items={filteredCustomers}
        getDateFromItem={(c) => (c as any).lastTransactionDate || ''}
        onConfirmPrint={(itemsToPrint, rangeText) => {
          printCustomerListDirectly(
            itemsToPrint,
            'CUSTOMERS DIRECTORY & BALANCES MASTER LIST',
            rangeText
          );
        }}
      />
    </Box>
  );
};
