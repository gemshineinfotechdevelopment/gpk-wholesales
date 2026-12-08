import { useState, useEffect, useMemo, useRef, type FC, type ChangeEvent } from 'react';
import {
  Box,
  Typography,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  CircularProgress,
  InputBase,
  MenuItem,
  Chip,
  Alert,
  Card,
  CardContent,
  Checkbox,
} from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ModeEditOutlineRoundedIcon from '@mui/icons-material/ModeEditOutlineRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import DomainOutlinedIcon from '@mui/icons-material/DomainOutlined';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import TableRowsRoundedIcon from '@mui/icons-material/TableRowsRounded';
import { ProductsApi, CompaniesApi, type AuthUser } from '../services/api';
import { CustomerOrderView } from './CustomerOrderView';
import { printProductsListDirectly } from '../utils/printUtils';
import {
  parseProductsExcel,
  downloadSampleProductsTemplate,
  type ParsedProductRow,
} from '../utils/excelUtils';

export interface ProductItem {
  _id?: string;
  id?: string;
  slNo: number;
  name: string;
  code?: string;
  category?: string;
  company?: string;
  caseCount?: number;
  rate?: number;
  pktUnit?: string;
  ratePer?: string;
  caseContents?: string;
}

export interface CompanyItem {
  _id?: string;
  id?: string;
  slNo?: string;
  name: string;
  phone?: string;
  address?: string;
  gstin?: string;
  avatarLetter?: string;
  avatarBg?: string;
  avatarColor?: string;
}

export interface ProductsPageProps {
  user?: AuthUser | null;
}

export const ProductsPage: FC<ProductsPageProps> = ({ user }) => {
  // If logged-in user is a Customer, show dedicated Customer Catalog & Ordering view
  if (user?.role === 'user') {
    return <CustomerOrderView user={user} />;
  }
  return <AdminProductsPage />;
};

const AdminProductsPage: FC = () => {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [companies, setCompanies] = useState<CompanyItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Active Company drill-down (null = show companies list, non-null = inside company view)
  const [activeCompany, setActiveCompany] = useState<CompanyItem | null>(null);

  // Toggle for master table view of all products
  const [showAllProductsView, setShowAllProductsView] = useState(false);

  // Filter & Search states
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [companySearchTerm, setCompanySearchTerm] = useState('');

  // Multi-select & Bulk Delete state
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // Add / Edit Modal State
  const [openModal, setOpenModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [formData, setFormData] = useState({
    slNo: '',
    category: '',
    name: '',
    company: '',
    caseCount: '',
    rate: '',
    pktUnit: '1',
    ratePer: '',
    caseContents: '',
  });
  const [modalLoading, setModalLoading] = useState(false);

  // Bulk Upload Modal State
  const [openBulkModal, setOpenBulkModal] = useState(false);
  const [bulkCompany, setBulkCompany] = useState<string>('');
  const [bulkRows, setBulkRows] = useState<ParsedProductRow[]>([]);
  const [bulkFileName, setBulkFileName] = useState<string>('');
  const [bulkParsing, setBulkParsing] = useState(false);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkError, setBulkError] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchInitialData = async () => {
    try {
      setLoading(true);
      const [prodsData, compsData] = await Promise.all([
        ProductsApi.getAll(),
        CompaniesApi.getAll(),
      ]);
      setProducts(prodsData || []);
      setCompanies(compsData || []);
    } catch (err) {
      console.error('Failed to fetch products/companies:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  // Product counts per company
  const companyCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    products.forEach((p) => {
      const comp = (p.company || '').trim().toLowerCase();
      if (comp) {
        counts[comp] = (counts[comp] || 0) + 1;
      }
    });
    return counts;
  }, [products]);

  // Filtered companies for the Companies view
  const filteredCompanies = useMemo(() => {
    if (!companySearchTerm.trim()) return companies;
    const term = companySearchTerm.toLowerCase().trim();
    return companies.filter(
      (c) =>
        c.name.toLowerCase().includes(term) ||
        (c.phone && c.phone.includes(term)) ||
        (c.gstin && c.gstin.toLowerCase().includes(term))
    );
  }, [companies, companySearchTerm]);

  // Distinct categories available in the current view (company or all products)
  const availableCategories = useMemo(() => {
    let list = products;
    if (activeCompany) {
      list = list.filter(
        (p) => (p.company || '').trim().toLowerCase() === activeCompany.name.trim().toLowerCase()
      );
    }
    const set = new Set<string>();
    list.forEach((p) => {
      if (p.category && p.category.trim()) {
        set.add(p.category.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products, activeCompany]);

  // Filtered products when inside a company or in All Products view
  const currentCompanyProducts = useMemo(() => {
    let list = products;
    if (activeCompany) {
      list = list.filter(
        (p) => (p.company || '').trim().toLowerCase() === activeCompany.name.trim().toLowerCase()
      );
    }
    if (categoryFilter) {
      list = list.filter(
        (p) => (p.category || '').trim().toLowerCase() === categoryFilter.trim().toLowerCase()
      );
    }
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(term) ||
          (p.category && p.category.toLowerCase().includes(term)) ||
          String(p.slNo).includes(term) ||
          (p.company && p.company.toLowerCase().includes(term)) ||
          (p.ratePer && p.ratePer.toLowerCase().includes(term)) ||
          (p.caseContents && p.caseContents.toLowerCase().includes(term)) ||
          (p.pktUnit && p.pktUnit.toLowerCase().includes(term))
      );
    }
    return [...list].sort((a, b) => (Number(a.slNo) || 0) - (Number(b.slNo) || 0));
  }, [products, activeCompany, categoryFilter, searchTerm]);

  // Open Add modal for a specific company
  const handleOpenAddForCompany = (companyName?: string) => {
    setEditingProduct(null);
    const targetComp = companyName || activeCompany?.name || (companies[0]?.name || '');
    const companyProducts = products.filter(
      (p) => (p.company || '').trim().toLowerCase() === targetComp.trim().toLowerCase()
    );
    const maxSlNo = companyProducts.reduce((max, p) => Math.max(max, Number(p.slNo) || 0), 0);
    setFormData({
      slNo: String(maxSlNo + 1),
      category: '',
      name: '',
      company: targetComp,
      caseCount: '',
      rate: '',
      pktUnit: '1',
      ratePer: '',
      caseContents: '',
    });
    setOpenModal(true);
  };

  const resolveCompanyOptionName = (rawName?: string): string => {
    const trimmed = (rawName || '').trim();
    if (!trimmed) return '';
    const matched = companies.find(
      (c) => (c.name || '').trim().toLowerCase() === trimmed.toLowerCase()
    );
    return matched ? matched.name : trimmed;
  };

  const handleOpenEdit = (product: ProductItem) => {
    setEditingProduct(product);
    const resolvedCompany = resolveCompanyOptionName(product.company || activeCompany?.name || '');
    setFormData({
      slNo: product.slNo !== undefined && product.slNo !== null ? String(product.slNo) : '',
      category: product.category || '',
      name: product.name || '',
      company: resolvedCompany,
      caseCount: product.caseCount !== undefined && product.caseCount !== null ? String(product.caseCount) : '',
      rate: product.rate !== undefined && product.rate !== null ? String(product.rate) : '',
      pktUnit: product.pktUnit || '1',
      ratePer: product.ratePer || '',
      caseContents: product.caseContents || '',
    });
    setOpenModal(true);
  };

  const handleSaveProduct = async () => {
    if (!formData.name.trim()) {
      alert('Please enter product name');
      return;
    }

    try {
      setModalLoading(true);
      const parsedSlNo = Number(formData.slNo);
      const trimmedCaseContents = formData.caseContents.trim();
      const leadingCaseMatch = trimmedCaseContents.match(/^\s*(\d+(?:\.\d+)?)/);
      const derivedCaseCount = leadingCaseMatch
        ? parseFloat(leadingCaseMatch[1])
        : formData.caseCount
          ? parseFloat(formData.caseCount)
          : 0;
      const trimmedRatePer = formData.ratePer.trim();
      const derivedPktUnit = /^\d+(?:\.\d+)?$/.test(trimmedRatePer)
        ? trimmedRatePer
        : formData.pktUnit.trim() || '1';

      const payload: Record<string, any> = {
        name: formData.name.trim(),
        category: formData.category.trim(),
        company: formData.company.trim(),
        caseCount: isNaN(derivedCaseCount) ? 0 : derivedCaseCount,
        rate: formData.rate ? parseFloat(formData.rate) : 0,
        pktUnit: derivedPktUnit,
        ratePer: trimmedRatePer,
        caseContents: trimmedCaseContents,
      };
      if (Number.isFinite(parsedSlNo) && parsedSlNo > 0) {
        payload.slNo = parsedSlNo;
      }

      if (editingProduct) {
        const id = editingProduct._id || editingProduct.id || '';
        await ProductsApi.update(id, payload);
      } else {
        await ProductsApi.create(payload);
      }
      setOpenModal(false);
      const updatedProducts = await ProductsApi.getAll();
      setProducts(updatedProducts || []);
    } catch (err) {
      console.error('Failed to save product:', err);
      alert('Error saving product');
    } finally {
      setModalLoading(false);
    }
  };

  const handleDeleteProduct = async (product: ProductItem) => {
    const id = product._id || product.id || '';
    if (!id) return;
    if (!window.confirm(`Delete product "${product.name}"?`)) return;

    try {
      await ProductsApi.delete(id);
      setSelectedProductIds((prev) => prev.filter((itemId) => itemId !== id));
      const updatedProducts = await ProductsApi.getAll();
      setProducts(updatedProducts || []);
    } catch (err) {
      console.error('Failed to delete product:', err);
      alert('Error deleting product');
    }
  };

  // Multi-select helpers for visible products
  const visibleProductIds = useMemo(
    () => currentCompanyProducts.map((p) => p._id || p.id || '').filter(Boolean),
    [currentCompanyProducts]
  );

  const selectedVisibleIds = useMemo(() => {
    const selectedSet = new Set(selectedProductIds);
    return visibleProductIds.filter((id) => selectedSet.has(id));
  }, [visibleProductIds, selectedProductIds]);

  const allVisibleSelected = visibleProductIds.length > 0 && selectedVisibleIds.length === visibleProductIds.length;
  const someVisibleSelected = selectedVisibleIds.length > 0 && !allVisibleSelected;

  const handleToggleSelectProduct = (id: string) => {
    if (!id) return;
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleProductIds);
      setSelectedProductIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedProductIds((prev) => Array.from(new Set([...prev, ...visibleProductIds])));
    }
  };

  const handleBulkDeleteSelected = async () => {
    if (selectedVisibleIds.length === 0) return;
    const count = selectedVisibleIds.length;
    if (!window.confirm(`Delete ${count} selected ${count === 1 ? 'product' : 'products'}?`)) return;

    try {
      setBulkDeleting(true);
      await ProductsApi.bulkDelete(selectedVisibleIds);
      const deletedSet = new Set(selectedVisibleIds);
      setSelectedProductIds((prev) => prev.filter((id) => !deletedSet.has(id)));
      const updatedProducts = await ProductsApi.getAll();
      setProducts(updatedProducts || []);
    } catch (err) {
      console.error('Failed to bulk delete products:', err);
      alert('Error deleting selected products');
    } finally {
      setBulkDeleting(false);
    }
  };

  // Clear selection whenever switching between companies / overview
  useEffect(() => {
    setSelectedProductIds([]);
  }, [activeCompany, showAllProductsView]);

  // Open Bulk Upload modal for a specific company
  const handleOpenBulkUploadForCompany = (companyName: string) => {
    setBulkCompany(companyName);
    setBulkRows([]);
    setBulkFileName('');
    setBulkError('');
    setOpenBulkModal(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setBulkParsing(true);
      setBulkError('');
      setBulkFileName(file.name);
      const rows = await parseProductsExcel(file);
      if (rows.length === 0) {
        setBulkError('No valid product rows found in the uploaded file. Ensure headers match: S.No, Category, Name of the Products, Rate (₹), Rate Per, Case Contents (Approx.)');
        setBulkRows([]);
      } else {
        setBulkRows(rows);
      }
    } catch (err: any) {
      console.error('Failed to parse excel:', err);
      setBulkError(err?.message || 'Failed to parse Excel file. Please check format.');
      setBulkRows([]);
    } finally {
      setBulkParsing(false);
    }
  };

  const handleConfirmBulkUpload = async () => {
    if (bulkRows.length === 0) {
      alert('Please upload a valid Excel or CSV file with product rows');
      return;
    }

    try {
      setBulkSubmitting(true);
      setBulkError('');
      const preparedProducts = bulkRows.map((r, idx) => {
        const cleanSlMatch = String(r.slNo ?? '').trim().match(/\d+/);
        const parsedSlNo = cleanSlMatch ? parseInt(cleanSlMatch[0], 10) : NaN;
        return {
          slNo: Number.isFinite(parsedSlNo) && parsedSlNo > 0 ? parsedSlNo : idx + 1,
          name: r.name,
          category: r.category || '',
          caseCount: r.caseCount,
          rate: r.rate,
          pktUnit: r.pktUnit,
          ratePer: r.ratePer || '',
          caseContents: r.caseContents || '',
          company: resolveCompanyOptionName(r.company || bulkCompany || ''),
        };
      });

      await ProductsApi.bulkCreate({
        company: bulkCompany,
        products: preparedProducts,
      });

      alert(`Successfully uploaded ${preparedProducts.length} products for "${bulkCompany}"!`);
      setOpenBulkModal(false);

      // Refresh products
      const updatedProducts = await ProductsApi.getAll();
      setProducts(updatedProducts || []);

      // If user uploaded for a company, set that company as active
      const targetCompObj = companies.find((c) => c.name.toLowerCase() === bulkCompany.toLowerCase());
      if (targetCompObj) {
        setActiveCompany(targetCompObj);
        setShowAllProductsView(false);
      }
    } catch (err: any) {
      console.error('Bulk upload failed:', err);
      setBulkError(err?.message || 'Failed to upload products. Please try again.');
    } finally {
      setBulkSubmitting(false);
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
      <Paper
        elevation={0}
        sx={{
          width: '100%',
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          border: '1px solid #E2E8F0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
          overflow: 'hidden',
        }}
      >
        {/* Top Header Banner */}
        <Box
          sx={{
            backgroundColor: '#1D4ED8',
            px: { xs: 2, sm: 3 },
            py: 1.6,
            display: 'flex',
            flexDirection: { xs: 'column', md: 'row' },
            alignItems: { xs: 'stretch', md: 'center' },
            justifyContent: 'space-between',
            gap: 1.5,
            minHeight: '56px',
          }}
        >
          {/* Breadcrumb / Title Area */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, flexWrap: 'wrap' }}>
            {activeCompany ? (
              <>
                <Button
                  size="small"
                  onClick={() => {
                    setActiveCompany(null);
                    setShowAllProductsView(false);
                    setSearchTerm('');
                    setCategoryFilter('');
                  }}
                  startIcon={<ArrowBackRoundedIcon sx={{ fontSize: 18 }} />}
                  sx={{
                    color: '#FFFFFF',
                    backgroundColor: 'rgba(255, 255, 255, 0.15)',
                    border: '1px solid rgba(255, 255, 255, 0.3)',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    textTransform: 'none',
                    borderRadius: '6px',
                    px: 1.4,
                    py: 0.4,
                    '&:hover': {
                      backgroundColor: 'rgba(255, 255, 255, 0.25)',
                    },
                  }}
                >
                  All Companies
                </Button>
                <Typography sx={{ color: 'rgba(255, 255, 255, 0.7)', fontSize: '15px' }}>›</Typography>
                <Typography
                  sx={{
                    color: '#FFFFFF',
                    fontSize: '17px',
                    fontWeight: 800,
                    letterSpacing: '-0.01em',
                  }}
                >
                  {activeCompany.name}
                </Typography>
                <Typography
                  sx={{
                    color: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 700,
                    backgroundColor: 'rgba(255, 255, 255, 0.2)',
                    px: 1.4,
                    py: 0.35,
                    borderRadius: '12px',
                  }}
                >
                  {currentCompanyProducts.length} {currentCompanyProducts.length === 1 ? 'product' : 'products'}
                </Typography>
              </>
            ) : showAllProductsView ? (
              <>
                <Button
                  size="small"
                  onClick={() => {
                    setShowAllProductsView(false);
                    setCategoryFilter('');
                  }}
                  startIcon={<ArrowBackRoundedIcon sx={{ fontSize: 18 }} />}
                  sx={{
                    color: '#FFFFFF',
                    backgroundColor: 'rgba(255, 255, 255, 0.15)',
                    border: '1px solid rgba(255, 255, 255, 0.3)',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    textTransform: 'none',
                    borderRadius: '6px',
                    px: 1.4,
                    py: 0.4,
                    '&:hover': {
                      backgroundColor: 'rgba(255, 255, 255, 0.25)',
                    },
                  }}
                >
                  Companies View
                </Button>
                <Typography sx={{ color: 'rgba(255, 255, 255, 0.7)', fontSize: '15px' }}>›</Typography>
                <Typography
                  sx={{
                    color: '#FFFFFF',
                    fontSize: '17px',
                    fontWeight: 800,
                    letterSpacing: '-0.01em',
                  }}
                >
                  All Products ({products.length})
                </Typography>
              </>
            ) : (
              <>
                <DomainOutlinedIcon sx={{ color: '#FFFFFF', fontSize: 22 }} />
                <Typography
                  sx={{
                    color: '#FFFFFF',
                    fontSize: '17px',
                    fontWeight: 800,
                    letterSpacing: '-0.01em',
                  }}
                >
                  Products by Company
                </Typography>
                <Typography
                  sx={{
                    color: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 700,
                    backgroundColor: 'rgba(255, 255, 255, 0.2)',
                    px: 1.4,
                    py: 0.35,
                    borderRadius: '12px',
                  }}
                >
                  {companies.length} Companies
                </Typography>
              </>
            )}
          </Box>

          {/* Right Header Action Controls */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.2,
              flexWrap: { xs: 'wrap', sm: 'nowrap' },
            }}
          >
            {/* When viewing a company's products */}
            {activeCompany && (
              <>
                {/* Search Box inside Company */}
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    backgroundColor: '#FFFFFF',
                    borderRadius: '6px',
                    px: 1.2,
                    height: '36px',
                    width: { xs: '100%', sm: '190px' },
                    boxSizing: 'border-box',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                  }}
                >
                  <SearchRoundedIcon sx={{ color: '#64748B', fontSize: 18, mr: 0.8 }} />
                  <InputBase
                    placeholder="Search in company..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    sx={{
                      fontSize: '12.5px',
                      fontWeight: 500,
                      color: '#0F172A',
                      width: '100%',
                      '& input::placeholder': { color: '#94A3B8', opacity: 1 },
                    }}
                  />
                  {searchTerm && (
                    <IconButton size="small" onClick={() => setSearchTerm('')} sx={{ p: 0.4 }}>
                      <ClearRoundedIcon sx={{ fontSize: 15 }} />
                    </IconButton>
                  )}
                </Box>

                {/* Category Filter inside Company */}
                {availableCategories.length > 0 && (
                  <TextField
                    select
                    size="small"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    slotProps={{
                      select: { displayEmpty: true },
                      input: {
                        sx: {
                          height: '36px',
                          backgroundColor: '#FFFFFF',
                          borderRadius: '6px',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          color: '#0F172A',
                          minWidth: '150px',
                        },
                      },
                    }}
                  >
                    <MenuItem value="">All Categories</MenuItem>
                    {availableCategories.map((cat) => (
                      <MenuItem key={cat} value={cat}>
                        {cat}
                      </MenuItem>
                    ))}
                  </TextField>
                )}

                {/* Print List Button */}
                <Button
                  variant="contained"
                  disableElevation
                  onClick={() => printProductsListDirectly(currentCompanyProducts)}
                  startIcon={<PrintOutlinedIcon sx={{ fontSize: 17 }} />}
                  sx={{
                    backgroundColor: 'rgba(255, 255, 255, 0.15)',
                    color: '#FFFFFF',
                    border: '1px solid rgba(255, 255, 255, 0.3)',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    textTransform: 'none',
                    px: 1.5,
                    height: '36px',
                    borderRadius: '6px',
                    whiteSpace: 'nowrap',
                    '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.25)' },
                  }}
                >
                  Print List
                </Button>

                {/* Bulk Upload Button for this company */}
                <Button
                  variant="contained"
                  disableElevation
                  onClick={() => handleOpenBulkUploadForCompany(activeCompany.name)}
                  startIcon={<UploadFileRoundedIcon sx={{ fontSize: 18, color: '#FFFFFF' }} />}
                  sx={{
                    background: 'rgba(16, 185, 129, 0.9)',
                    color: '#FFFFFF !important',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    textTransform: 'none',
                    px: 1.6,
                    height: '36px',
                    borderRadius: '6px',
                    border: '1px solid rgba(255, 255, 255, 0.3)',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
                    whiteSpace: 'nowrap',
                    '&:hover': { background: 'rgb(5, 150, 105)' },
                  }}
                >
                  Bulk Upload Excel
                </Button>

                {/* Add Product Button */}
                <Button
                  variant="contained"
                  disableElevation
                  onClick={() => handleOpenAddForCompany(activeCompany.name)}
                  startIcon={<AddRoundedIcon sx={{ fontSize: 18, color: '#FFFFFF' }} />}
                  sx={{
                    background: '#0F172A',
                    color: '#FFFFFF !important',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    textTransform: 'none',
                    px: 1.8,
                    height: '36px',
                    borderRadius: '6px',
                    border: '1px solid rgba(255, 255, 255, 0.25)',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                    whiteSpace: 'nowrap',
                    '& .MuiSvgIcon-root': { color: '#FFFFFF' },
                    '&:hover': { background: '#1E293B' },
                  }}
                >
                  Add Product
                </Button>
              </>
            )}

            {/* When on Companies Overview page */}
            {!activeCompany && !showAllProductsView && (
              <>
                {/* Search Company Box */}
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    backgroundColor: '#FFFFFF',
                    borderRadius: '6px',
                    px: 1.2,
                    height: '36px',
                    width: { xs: '100%', sm: '210px' },
                    boxSizing: 'border-box',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                  }}
                >
                  <SearchRoundedIcon sx={{ color: '#64748B', fontSize: 18, mr: 0.8 }} />
                  <InputBase
                    placeholder="Search company..."
                    value={companySearchTerm}
                    onChange={(e) => setCompanySearchTerm(e.target.value)}
                    sx={{
                      fontSize: '12.5px',
                      fontWeight: 500,
                      color: '#0F172A',
                      width: '100%',
                      '& input::placeholder': { color: '#94A3B8', opacity: 1 },
                    }}
                  />
                  {companySearchTerm && (
                    <IconButton size="small" onClick={() => setCompanySearchTerm('')} sx={{ p: 0.4 }}>
                      <ClearRoundedIcon sx={{ fontSize: 15 }} />
                    </IconButton>
                  )}
                </Box>

                {/* View All Products Button */}
                <Button
                  variant="contained"
                  disableElevation
                  onClick={() => setShowAllProductsView(true)}
                  startIcon={<TableRowsRoundedIcon sx={{ fontSize: 18 }} />}
                  sx={{
                    backgroundColor: 'rgba(255, 255, 255, 0.15)',
                    color: '#FFFFFF',
                    border: '1px solid rgba(255, 255, 255, 0.3)',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    textTransform: 'none',
                    px: 1.6,
                    height: '36px',
                    borderRadius: '6px',
                    whiteSpace: 'nowrap',
                    '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.25)' },
                  }}
                >
                  View All Products Table
                </Button>
              </>
            )}

            {/* When on All Products Table view */}
            {!activeCompany && showAllProductsView && (
              <>
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    backgroundColor: '#FFFFFF',
                    borderRadius: '6px',
                    px: 1.2,
                    height: '36px',
                    width: { xs: '100%', sm: '210px' },
                    boxSizing: 'border-box',
                  }}
                >
                  <SearchRoundedIcon sx={{ color: '#64748B', fontSize: 18, mr: 0.8 }} />
                  <InputBase
                    placeholder="Search products..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    sx={{
                      fontSize: '12.5px',
                      fontWeight: 500,
                      color: '#0F172A',
                      width: '100%',
                      '& input::placeholder': { color: '#94A3B8', opacity: 1 },
                    }}
                  />
                  {searchTerm && (
                    <IconButton size="small" onClick={() => setSearchTerm('')} sx={{ p: 0.4 }}>
                      <ClearRoundedIcon sx={{ fontSize: 15 }} />
                    </IconButton>
                  )}
                </Box>

                {availableCategories.length > 0 && (
                  <TextField
                    select
                    size="small"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    slotProps={{
                      select: { displayEmpty: true },
                      input: {
                        sx: {
                          height: '36px',
                          backgroundColor: '#FFFFFF',
                          borderRadius: '6px',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          color: '#0F172A',
                          minWidth: '150px',
                        },
                      },
                    }}
                  >
                    <MenuItem value="">All Categories</MenuItem>
                    {availableCategories.map((cat) => (
                      <MenuItem key={cat} value={cat}>
                        {cat}
                      </MenuItem>
                    ))}
                  </TextField>
                )}

                <Button
                  variant="contained"
                  disableElevation
                  onClick={() => printProductsListDirectly(currentCompanyProducts)}
                  startIcon={<PrintOutlinedIcon sx={{ fontSize: 17 }} />}
                  sx={{
                    backgroundColor: 'rgba(255, 255, 255, 0.15)',
                    color: '#FFFFFF',
                    border: '1px solid rgba(255, 255, 255, 0.3)',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    textTransform: 'none',
                    px: 1.5,
                    height: '36px',
                    borderRadius: '6px',
                    '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.25)' },
                  }}
                >
                  Print List
                </Button>

                <Button
                  variant="contained"
                  disableElevation
                  onClick={() => handleOpenAddForCompany()}
                  startIcon={<AddRoundedIcon sx={{ fontSize: 18, color: '#FFFFFF' }} />}
                  sx={{
                    background: '#0F172A',
                    color: '#FFFFFF !important',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    textTransform: 'none',
                    px: 1.8,
                    height: '36px',
                    borderRadius: '6px',
                    border: '1px solid rgba(255, 255, 255, 0.25)',
                    whiteSpace: 'nowrap',
                    '& .MuiSvgIcon-root': { color: '#FFFFFF' },
                    '&:hover': { background: '#1E293B' },
                  }}
                >
                  Add Product
                </Button>
              </>
            )}
          </Box>
        </Box>

        {/* ---------------------------------------------------- */}
        {/* VIEW 1: COMPANIES CARDS / TILES (Default Product Page)*/}
        {/* ---------------------------------------------------- */}
        {!activeCompany && !showAllProductsView && (
          <Box sx={{ p: { xs: 2, sm: 3 } }}>
            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                <CircularProgress size={36} sx={{ color: '#1D4ED8' }} />
              </Box>
            ) : filteredCompanies.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 8, color: '#64748B' }}>
                <DomainOutlinedIcon sx={{ fontSize: 48, color: '#CBD5E1', mb: 1 }} />
                <Typography sx={{ fontSize: '15px', fontWeight: 600 }}>
                  {companySearchTerm
                    ? `No companies matching "${companySearchTerm}" found.`
                    : 'No companies registered yet.'}
                </Typography>
              </Box>
            ) : (
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: {
                    xs: '1fr',
                    sm: 'repeat(2, 1fr)',
                    md: 'repeat(3, 1fr)',
                    lg: 'repeat(3, 1fr)',
                  },
                  gap: 2.5,
                }}
              >
                {filteredCompanies.map((company) => {
                  const compName = company.name;
                  const count = companyCounts[compName.toLowerCase()] || 0;
                  const initial = company.avatarLetter || compName.charAt(0).toUpperCase();

                  return (
                    <Card
                      key={company._id || company.id || compName}
                      elevation={0}
                      sx={{
                        border: '1px solid #E2E8F0',
                        borderRadius: '12px',
                        backgroundColor: '#FFFFFF',
                        transition: 'all 0.2s ease',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        overflow: 'hidden',
                        '&:hover': {
                          borderColor: '#3B82F6',
                          boxShadow: '0 8px 20px -4px rgba(37, 99, 235, 0.12)',
                          transform: 'translateY(-2px)',
                        },
                      }}
                    >
                      <CardContent sx={{ p: 2.5, pb: 2 }}>
                        {/* Company Header Row */}
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, mb: 1.5 }}>
                          <Box
                            sx={{
                              width: 44,
                              height: 44,
                              borderRadius: '10px',
                              backgroundColor: company.avatarBg || '#EFF6FF',
                              color: company.avatarColor || '#1D4ED8',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '18px',
                              fontWeight: 800,
                              flexShrink: 0,
                              border: '1px solid rgba(29, 78, 216, 0.15)',
                            }}
                          >
                            {initial}
                          </Box>

                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography
                              onClick={() => setActiveCompany(company)}
                              title={compName}
                              sx={{
                                fontSize: '15px',
                                fontWeight: 700,
                                color: '#0F172A',
                                lineHeight: 1.3,
                                cursor: 'pointer',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                '&:hover': { color: '#1D4ED8', textDecoration: 'underline' },
                              }}
                            >
                              {compName}
                            </Typography>

                            {company.phone && (
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.4 }}>
                                <PhoneOutlinedIcon sx={{ fontSize: 13, color: '#64748B' }} />
                                <Typography sx={{ fontSize: '12px', color: '#64748B', fontWeight: 500 }}>
                                  {company.phone}
                                </Typography>
                              </Box>
                            )}
                          </Box>
                        </Box>

                        {/* Products Count Badge */}
                        <Box
                          onClick={() => setActiveCompany(company)}
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            backgroundColor: '#F8FAFC',
                            borderRadius: '8px',
                            p: 1.2,
                            px: 1.5,
                            mt: 1,
                            cursor: 'pointer',
                            border: '1px solid #F1F5F9',
                            '&:hover': { backgroundColor: '#F0F9FF', borderColor: '#BFDBFE' },
                          }}
                        >
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                            <Inventory2OutlinedIcon sx={{ fontSize: 17, color: '#2563EB' }} />
                            <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#334155' }}>
                              Total Products
                            </Typography>
                          </Box>
                          <Typography
                            sx={{
                              fontSize: '13px',
                              fontWeight: 800,
                              color: count > 0 ? '#1D4ED8' : '#94A3B8',
                              backgroundColor: count > 0 ? '#DBEAFE' : '#E2E8F0',
                              px: 1.2,
                              py: 0.2,
                              borderRadius: '12px',
                            }}
                          >
                            {count}
                          </Typography>
                        </Box>
                      </CardContent>

                      {/* Action Buttons: View Products & Dedicated Bulk Upload for THIS Company */}
                      <Box
                        sx={{
                          p: 1.8,
                          pt: 1.2,
                          backgroundColor: '#FAFAFA',
                          borderTop: '1px solid #F1F5F9',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1,
                        }}
                      >
                        {/* Dedicated Bulk Upload button for THIS company */}
                        <Button
                          fullWidth
                          size="small"
                          variant="outlined"
                          onClick={() => handleOpenBulkUploadForCompany(compName)}
                          startIcon={<UploadFileRoundedIcon sx={{ fontSize: 16 }} />}
                          sx={{
                            height: '34px',
                            borderColor: '#10B981',
                            color: '#059669',
                            fontSize: '12px',
                            fontWeight: 700,
                            textTransform: 'none',
                            borderRadius: '6px',
                            '&:hover': {
                              backgroundColor: '#ECFDF5',
                              borderColor: '#059669',
                            },
                          }}
                        >
                          Bulk Upload
                        </Button>

                        {/* View Products button */}
                        <Button
                          fullWidth
                          size="small"
                          variant="contained"
                          disableElevation
                          onClick={() => setActiveCompany(company)}
                          endIcon={<ArrowForwardRoundedIcon sx={{ fontSize: 16 }} />}
                          sx={{
                            height: '34px',
                            backgroundColor: '#1D4ED8',
                            color: '#FFFFFF !important',
                            fontSize: '12px',
                            fontWeight: 700,
                            textTransform: 'none',
                            borderRadius: '6px',
                            '&:hover': {
                              background: 'linear-gradient(135deg, #172554 0%, #1D4ED8 100%)',
                            },
                          }}
                        >
                          View Products
                        </Button>
                      </Box>
                    </Card>
                  );
                })}
              </Box>
            )}
          </Box>
        )}

        {/* ---------------------------------------------------- */}
        {/* VIEW 2: INSIDE A COMPANY (Drilled-Down Products View) */}
        {/* ---------------------------------------------------- */}
        {(activeCompany || showAllProductsView) && (
          <>
            {visibleProductIds.length > 0 && (
              <Box
                sx={{
                  px: { xs: 2, sm: 3 },
                  py: 1.1,
                  backgroundColor: selectedVisibleIds.length > 0 ? '#FEF2F2' : '#F8FAFC',
                  borderBottom: '1px solid #E2E8F0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 1.2,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Checkbox
                    size="small"
                    checked={allVisibleSelected}
                    indeterminate={someVisibleSelected}
                    disabled={bulkDeleting}
                    onChange={handleToggleSelectAll}
                    sx={{ p: 0.4, color: '#64748B', '&.Mui-checked, &.MuiCheckbox-indeterminate': { color: '#1D4ED8' } }}
                  />
                  <Button
                    size="small"
                    variant="text"
                    disabled={bulkDeleting}
                    onClick={handleToggleSelectAll}
                    sx={{
                      textTransform: 'none',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      color: '#1E293B',
                      minWidth: 0,
                      px: 0.8,
                      '&:hover': { backgroundColor: 'rgba(15, 23, 42, 0.05)' },
                    }}
                  >
                    {allVisibleSelected ? 'Deselect All' : `Select All (${visibleProductIds.length})`}
                  </Button>
                  {selectedVisibleIds.length > 0 && (
                    <Chip
                      label={`${selectedVisibleIds.length} selected`}
                      size="small"
                      sx={{
                        height: 22,
                        fontSize: '11.5px',
                        fontWeight: 700,
                        backgroundColor: '#DBEAFE',
                        color: '#1D4ED8',
                      }}
                    />
                  )}
                </Box>

                {selectedVisibleIds.length > 0 && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={bulkDeleting}
                      onClick={() => setSelectedProductIds([])}
                      sx={{
                        textTransform: 'none',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: '#475569',
                        borderColor: '#CBD5E1',
                        height: '32px',
                        '&:hover': { borderColor: '#94A3B8', backgroundColor: '#FFFFFF' },
                      }}
                    >
                      Clear
                    </Button>
                    <Button
                      size="small"
                      variant="contained"
                      color="error"
                      disableElevation
                      disabled={bulkDeleting}
                      onClick={handleBulkDeleteSelected}
                      startIcon={
                        bulkDeleting ? (
                          <CircularProgress size={14} sx={{ color: '#FFFFFF' }} />
                        ) : (
                          <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                        )
                      }
                      sx={{
                        textTransform: 'none',
                        fontSize: '12.5px',
                        fontWeight: 700,
                        height: '32px',
                        px: 1.6,
                        borderRadius: '6px',
                      }}
                    >
                      {bulkDeleting ? 'Deleting...' : `Delete Selected (${selectedVisibleIds.length})`}
                    </Button>
                  </Box>
                )}
              </Box>
            )}

            <TableContainer>
              <Table sx={{ width: '100%' }} aria-label="product table">
                <TableHead>
                  <TableRow sx={{ backgroundColor: '#F8FAFC' }}>
                    <TableCell
                      padding="checkbox"
                      sx={{
                        py: 1.5,
                        pl: { xs: 1.5, sm: 2.5 },
                        pr: 0.5,
                        borderBottom: '1px solid #E2E8F0',
                        width: '48px',
                      }}
                    >
                      <Checkbox
                        size="small"
                        checked={allVisibleSelected}
                        indeterminate={someVisibleSelected}
                        disabled={visibleProductIds.length === 0 || bulkDeleting}
                        onChange={handleToggleSelectAll}
                        slotProps={{ input: { 'aria-label': 'select all products' } }}
                        sx={{ p: 0.4, color: '#64748B', '&.Mui-checked, &.MuiCheckbox-indeterminate': { color: '#1D4ED8' } }}
                      />
                    </TableCell>
                    <TableCell
                    sx={{
                      py: 1.5,
                      px: { xs: 2, sm: 3 },
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#1E293B',
                      letterSpacing: '0.04em',
                      borderBottom: '1px solid #E2E8F0',
                      width: '75px',
                    }}
                  >
                    S.NO
                  </TableCell>
                  <TableCell
                    sx={{
                      py: 1.5,
                      px: 2,
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#1E293B',
                      letterSpacing: '0.04em',
                      borderBottom: '1px solid #E2E8F0',
                      minWidth: '150px',
                    }}
                  >
                    CATEGORY
                  </TableCell>
                  <TableCell
                    sx={{
                      py: 1.5,
                      px: { xs: 2, sm: 3 },
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#1E293B',
                      letterSpacing: '0.04em',
                      borderBottom: '1px solid #E2E8F0',
                    }}
                  >
                    NAME OF THE PRODUCTS
                  </TableCell>
                  {showAllProductsView && (
                    <TableCell
                      sx={{
                        py: 1.5,
                        px: 2,
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: '#1E293B',
                        letterSpacing: '0.04em',
                        borderBottom: '1px solid #E2E8F0',
                      }}
                    >
                      COMPANY
                    </TableCell>
                  )}
                  <TableCell
                    align="right"
                    sx={{
                      py: 1.5,
                      px: 2,
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#1E293B',
                      letterSpacing: '0.04em',
                      borderBottom: '1px solid #E2E8F0',
                      width: '115px',
                    }}
                  >
                    RATE (₹)
                  </TableCell>
                  <TableCell
                    align="center"
                    sx={{
                      py: 1.5,
                      px: 2,
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#1E293B',
                      letterSpacing: '0.04em',
                      borderBottom: '1px solid #E2E8F0',
                      width: '120px',
                    }}
                  >
                    RATE PER
                  </TableCell>
                  <TableCell
                    align="center"
                    sx={{
                      py: 1.5,
                      px: 2,
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#1E293B',
                      letterSpacing: '0.04em',
                      borderBottom: '1px solid #E2E8F0',
                      width: '165px',
                    }}
                  >
                    CASE CONTENTS (APPROX.)
                  </TableCell>
                  <TableCell
                    align="center"
                    sx={{
                      py: 1.5,
                      px: 1.5,
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#1E293B',
                      letterSpacing: '0.04em',
                      borderBottom: '1px solid #E2E8F0',
                      width: '80px',
                    }}
                  >
                    EDIT
                  </TableCell>
                  <TableCell
                    align="center"
                    sx={{
                      py: 1.5,
                      px: 2,
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#1E293B',
                      letterSpacing: '0.04em',
                      borderBottom: '1px solid #E2E8F0',
                      width: '80px',
                    }}
                  >
                    DELETE
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={showAllProductsView ? 10 : 9} align="center" sx={{ py: 6 }}>
                      <CircularProgress size={32} sx={{ color: '#1D4ED8' }} />
                    </TableCell>
                  </TableRow>
                ) : currentCompanyProducts.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={showAllProductsView ? 10 : 9}
                      align="center"
                      sx={{ py: 6, color: '#64748B' }}
                    >
                      {searchTerm ? (
                        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                          <Typography sx={{ fontSize: '14px', color: '#64748B', fontWeight: 500 }}>
                            No products matching "{searchTerm}" found.
                          </Typography>
                          <Button
                            size="small"
                            onClick={() => setSearchTerm('')}
                            sx={{ textTransform: 'none', color: '#1D4ED8', fontWeight: 600 }}
                          >
                            Clear Search
                          </Button>
                        </Box>
                      ) : activeCompany ? (
                        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
                          <Typography sx={{ fontSize: '14px', color: '#64748B', fontWeight: 600 }}>
                            No products added for <b>{activeCompany.name}</b> yet.
                          </Typography>
                          <Box sx={{ display: 'flex', gap: 1.5, mt: 0.5 }}>
                            <Button
                              variant="outlined"
                              onClick={() => handleOpenBulkUploadForCompany(activeCompany.name)}
                              startIcon={<UploadFileRoundedIcon sx={{ fontSize: 17 }} />}
                              sx={{
                                textTransform: 'none',
                                fontWeight: 700,
                                borderColor: '#10B981',
                                color: '#059669',
                                '&:hover': { backgroundColor: '#ECFDF5', borderColor: '#059669' },
                              }}
                            >
                              Bulk Upload Excel for {activeCompany.name}
                            </Button>
                            <Button
                              variant="contained"
                              onClick={() => handleOpenAddForCompany(activeCompany.name)}
                              startIcon={<AddRoundedIcon sx={{ fontSize: 17 }} />}
                              sx={{
                                textTransform: 'none',
                                fontWeight: 700,
                                backgroundColor: '#1D4ED8',
                              }}
                            >
                              Add Product
                            </Button>
                          </Box>
                        </Box>
                      ) : (
                        'No products found.'
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  currentCompanyProducts.map((product, index) => {
                    const isLast = index === currentCompanyProducts.length - 1;
                    const prodId = product._id || product.id || '';
                    const isSelected = Boolean(prodId && selectedProductIds.includes(prodId));
                    return (
                      <TableRow
                        key={prodId || index}
                        selected={isSelected}
                        sx={{
                          backgroundColor: isSelected ? '#EFF6FF' : undefined,
                          '&:hover': {
                            backgroundColor: isSelected ? '#DBEAFE' : '#F8FAFC',
                          },
                        }}
                      >
                        {/* Selection Checkbox */}
                        <TableCell
                          padding="checkbox"
                          sx={{
                            py: 1.6,
                            pl: { xs: 1.5, sm: 2.5 },
                            pr: 0.5,
                            borderBottom: isLast ? 'none' : '1px solid #EEF2F6',
                          }}
                        >
                          <Checkbox
                            size="small"
                            checked={isSelected}
                            disabled={!prodId || bulkDeleting}
                            onChange={() => handleToggleSelectProduct(prodId)}
                            slotProps={{ input: { 'aria-label': `select ${product.name}` } }}
                            sx={{ p: 0.4, color: '#64748B', '&.Mui-checked': { color: '#1D4ED8' } }}
                          />
                        </TableCell>

                        {/* S.No */}
                        <TableCell
                          sx={{
                            py: 1.6,
                            px: { xs: 2, sm: 3 },
                            fontSize: '13.5px',
                            fontWeight: 600,
                            color: '#1E293B',
                            borderBottom: isLast ? 'none' : '1px solid #EEF2F6',
                          }}
                        >
                          {product.slNo || index + 1}
                        </TableCell>

                        {/* Category */}
                        <TableCell
                          sx={{
                            py: 1.6,
                            px: 2,
                            borderBottom: isLast ? 'none' : '1px solid #EEF2F6',
                          }}
                        >
                          {product.category ? (
                            <Chip
                              label={product.category}
                              size="small"
                              sx={{
                                backgroundColor: '#F1F5F9',
                                color: '#334155',
                                fontWeight: 600,
                                fontSize: '11.5px',
                                border: '1px solid #E2E8F0',
                              }}
                            />
                          ) : (
                            <Typography sx={{ fontSize: '13px', color: '#94A3B8' }}>-</Typography>
                          )}
                        </TableCell>

                        {/* Name of the Products */}
                        <TableCell
                          sx={{
                            py: 1.6,
                            px: { xs: 2, sm: 3 },
                            fontSize: '13.5px',
                            fontWeight: 700,
                            color: '#0F172A',
                            letterSpacing: '0.01em',
                            borderBottom: isLast ? 'none' : '1px solid #EEF2F6',
                          }}
                        >
                          {product.name}
                        </TableCell>

                        {/* Company (if in All Products view) */}
                        {showAllProductsView && (
                          <TableCell
                            sx={{
                              py: 1.6,
                              px: 2,
                              borderBottom: isLast ? 'none' : '1px solid #EEF2F6',
                            }}
                          >
                            {product.company ? (
                              <Chip
                                label={product.company}
                                size="small"
                                onClick={() => {
                                  const compObj = companies.find(
                                    (c) => c.name.toLowerCase() === product.company!.toLowerCase()
                                  );
                                  if (compObj) {
                                    setActiveCompany(compObj);
                                    setShowAllProductsView(false);
                                    setCategoryFilter('');
                                  }
                                }}
                                sx={{
                                  backgroundColor: '#EFF6FF',
                                  color: '#1D4ED8',
                                  fontWeight: 700,
                                  fontSize: '11.5px',
                                  border: '1px solid #BFDBFE',
                                  cursor: 'pointer',
                                  '&:hover': { backgroundColor: '#DBEAFE' },
                                }}
                              />
                            ) : (
                              <Typography sx={{ fontSize: '13px', color: '#94A3B8' }}>-</Typography>
                            )}
                          </TableCell>
                        )}

                        {/* Rate (₹) */}
                        <TableCell
                          align="right"
                          sx={{
                            py: 1.6,
                            px: 2,
                            fontSize: '13.5px',
                            fontWeight: 700,
                            color: '#1D4ED8',
                            borderBottom: isLast ? 'none' : '1px solid #EEF2F6',
                          }}
                        >
                          {product.rate !== undefined && product.rate !== null && product.rate > 0
                            ? `₹ ${Number(product.rate).toFixed(2)}`
                            : '-'}
                        </TableCell>

                        {/* Rate Per */}
                        <TableCell
                          align="center"
                          sx={{
                            py: 1.6,
                            px: 2,
                            fontSize: '13px',
                            fontWeight: 600,
                            color: '#475569',
                            borderBottom: isLast ? 'none' : '1px solid #EEF2F6',
                          }}
                        >
                          {product.ratePer || product.pktUnit || '-'}
                        </TableCell>

                        {/* Case Contents (Approx.) */}
                        <TableCell
                          align="center"
                          sx={{
                            py: 1.6,
                            px: 2,
                            fontSize: '13.5px',
                            fontWeight: 600,
                            color: '#334155',
                            borderBottom: isLast ? 'none' : '1px solid #EEF2F6',
                          }}
                        >
                          {product.caseContents ||
                            (product.caseCount !== undefined && product.caseCount !== null && product.caseCount > 0
                              ? product.caseCount
                              : '-')}
                        </TableCell>

                        {/* Edit Button */}
                        <TableCell
                          align="center"
                          sx={{
                            py: 1.6,
                            px: 1.5,
                            borderBottom: isLast ? 'none' : '1px solid #EEF2F6',
                          }}
                        >
                          <Tooltip title="Edit Product" arrow>
                            <IconButton
                              size="small"
                              onClick={() => handleOpenEdit(product)}
                              sx={{
                                color: '#64748B',
                                backgroundColor: '#F8FAFC',
                                border: '1px solid #E2E8F0',
                                borderRadius: '6px',
                                p: 0.7,
                                transition: 'all 0.15s ease',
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
                        </TableCell>

                        {/* Delete Button */}
                        <TableCell
                          align="center"
                          sx={{
                            py: 1.6,
                            px: 2,
                            borderBottom: isLast ? 'none' : '1px solid #EEF2F6',
                          }}
                        >
                          <Tooltip title="Delete Product" arrow>
                            <IconButton
                              size="small"
                              onClick={() => handleDeleteProduct(product)}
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
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>
          </>
        )}
      </Paper>

      {/* ---------------------------------------------------- */}
      {/* MODAL: ADD / EDIT PRODUCT                            */}
      {/* ---------------------------------------------------- */}
      <Dialog
        open={openModal}
        onClose={() => setOpenModal(false)}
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
        <DialogTitle sx={{ fontSize: '18px', fontWeight: 700, color: '#0F172A' }}>
          {editingProduct ? 'Edit Product' : 'Add New Product'}
        </DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            {/* S.No & Category */}
            <Box sx={{ display: 'grid', gridTemplateColumns: '100px 1fr', gap: 1.5 }}>
              <Box>
                <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                  S.No
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  placeholder="1"
                  value={formData.slNo}
                  onChange={(e) => setFormData({ ...formData, slNo: e.target.value })}
                  slotProps={{
                    input: {
                      sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' },
                    },
                  }}
                />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                  Category
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="e.g. ONE SOUND CRACKERS"
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  slotProps={{
                    input: {
                      sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' },
                    },
                  }}
                />
              </Box>
            </Box>

            {/* Name of the Products */}
            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Name of the Products *
              </Typography>
              <TextField
                autoFocus
                fullWidth
                size="small"
                placeholder="e.g. 2 1/2 KURUVI"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                slotProps={{
                  input: {
                    sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' },
                  },
                }}
              />
            </Box>

            {/* Company Selection (Read-only fixed company in Edit mode, dropdown in Add mode) */}
            <Box>
              <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                Company Name
              </Typography>
              {editingProduct ? (
                <TextField
                  fullWidth
                  size="small"
                  value={formData.company || activeCompany?.name || '(None / General)'}
                  slotProps={{
                    input: {
                      readOnly: true,
                      sx: {
                        fontSize: '13.5px',
                        fontWeight: 600,
                        borderRadius: '6px',
                        backgroundColor: '#F8FAFC',
                        color: '#334155',
                      },
                    },
                  }}
                />
              ) : (
                <TextField
                  select
                  fullWidth
                  size="small"
                  value={formData.company}
                  onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                  slotProps={{
                    select: {
                      displayEmpty: true,
                    },
                    input: {
                      sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' },
                    },
                  }}
                >
                  <MenuItem value="">
                    <em>(None / General)</em>
                  </MenuItem>
                  {formData.company &&
                    !companies.some(
                      (c) => (c.name || '').trim().toLowerCase() === formData.company.trim().toLowerCase()
                    ) && (
                      <MenuItem key={formData.company} value={formData.company}>
                        {formData.company}
                      </MenuItem>
                    )}
                  {companies.map((c) => (
                    <MenuItem key={c._id || c.id || c.name} value={c.name}>
                      {c.name}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 1.5 }}>
              {/* Rate (₹) */}
              <Box>
                <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                  Rate (₹)
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  placeholder="e.g. 150"
                  value={formData.rate}
                  onChange={(e) => setFormData({ ...formData, rate: e.target.value })}
                  slotProps={{
                    input: {
                      sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' },
                    },
                  }}
                />
              </Box>

              {/* Rate Per */}
              <Box>
                <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                  Rate Per
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="e.g. 1 Box / 1 Pkt"
                  value={formData.ratePer}
                  onChange={(e) => setFormData({ ...formData, ratePer: e.target.value })}
                  slotProps={{
                    input: {
                      sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' },
                    },
                  }}
                />
              </Box>

              {/* Case Contents (Approx.) */}
              <Box>
                <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#475569', mb: 0.5 }}>
                  Case Contents (Approx.)
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="e.g. 100 Pkts"
                  value={formData.caseContents}
                  onChange={(e) => setFormData({ ...formData, caseContents: e.target.value })}
                  slotProps={{
                    input: {
                      sx: { fontSize: '13.5px', fontWeight: 500, borderRadius: '6px' },
                    },
                  }}
                />
              </Box>
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 1 }}>
          <Button
            onClick={() => setOpenModal(false)}
            sx={{ color: '#64748B', fontWeight: 600, textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            disableElevation
            onClick={handleSaveProduct}
            disabled={modalLoading}
            sx={{
              backgroundColor: '#1D4ED8',
              color: '#FFFFFF !important',
              fontWeight: 700,
              textTransform: 'none',
              px: 2.5,
              borderRadius: '6px',
              '&:hover': { backgroundColor: '#1E40AF' },
            }}
          >
            {modalLoading ? 'Saving...' : 'Save Product'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ---------------------------------------------------- */}
      {/* MODAL: BULK EXCEL UPLOAD FOR COMPANY                 */}
      {/* ---------------------------------------------------- */}
      <Dialog
        open={openBulkModal}
        onClose={() => !bulkSubmitting && setOpenBulkModal(false)}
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
        <DialogTitle sx={{ fontSize: '18px', fontWeight: 700, color: '#0F172A', pb: 1 }}>
          Bulk Upload Products for: <span style={{ color: '#1D4ED8' }}>{bulkCompany || 'Company'}</span>
        </DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, mt: 1 }}>
            {/* Target Company Banner & Sample Template */}
            <Box
              sx={{
                p: 2,
                backgroundColor: '#F8FAFC',
                borderRadius: '8px',
                border: '1px solid #E2E8F0',
                display: 'flex',
                flexDirection: { xs: 'column', sm: 'row' },
                alignItems: { xs: 'stretch', sm: 'center' },
                justifyContent: 'space-between',
                gap: 2,
              }}
            >
              <Box sx={{ flex: 1 }}>
                <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#1E293B', mb: 0.5 }}>
                  Selected Company:
                </Typography>
                <TextField
                  select
                  fullWidth
                  size="small"
                  value={bulkCompany}
                  onChange={(e) => setBulkCompany(e.target.value)}
                  slotProps={{
                    input: {
                      sx: { fontSize: '13.5px', fontWeight: 700, color: '#1D4ED8', backgroundColor: '#FFFFFF' },
                    },
                  }}
                >
                  {companies.map((c) => (
                    <MenuItem key={c._id || c.id || c.name} value={c.name}>
                      {c.name}
                    </MenuItem>
                  ))}
                </TextField>
              </Box>

              <Button
                variant="outlined"
                onClick={downloadSampleProductsTemplate}
                startIcon={<DownloadRoundedIcon sx={{ fontSize: 18 }} />}
                sx={{
                  height: '40px',
                  alignSelf: { xs: 'stretch', sm: 'flex-end' },
                  borderColor: '#CBD5E1',
                  color: '#1D4ED8',
                  backgroundColor: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '12.5px',
                  textTransform: 'none',
                  whiteSpace: 'nowrap',
                  '&:hover': {
                    borderColor: '#1D4ED8',
                    backgroundColor: '#EFF6FF',
                  },
                }}
              >
                Download Sample Excel
              </Button>
            </Box>

            {/* File Upload Box */}
            <Box
              sx={{
                border: '2px dashed #CBD5E1',
                borderRadius: '8px',
                p: 3,
                textAlign: 'center',
                backgroundColor: '#F8FAFC',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                '&:hover': {
                  borderColor: '#2563EB',
                  backgroundColor: '#F0F9FF',
                },
              }}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx, .xls, .csv"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
              <UploadFileRoundedIcon sx={{ fontSize: 42, color: '#3B82F6', mb: 1 }} />
              <Typography sx={{ fontSize: '14px', fontWeight: 700, color: '#0F172A' }}>
                {bulkFileName ? bulkFileName : `Click to select Excel (.xlsx, .xls) or CSV file for ${bulkCompany}`}
              </Typography>
              <Typography sx={{ fontSize: '12px', color: '#64748B', mt: 0.5 }}>
                Expected format: <b>S.No</b>, <b>Category</b>, <b>Name of the Products</b>, <b>Rate (₹)</b>, <b>Rate Per</b>, <b>Case Contents (Approx.)</b>
              </Typography>
            </Box>

            {/* Parsing State */}
            {bulkParsing && (
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5, py: 2 }}>
                <CircularProgress size={22} sx={{ color: '#1D4ED8' }} />
                <Typography sx={{ fontSize: '13.5px', fontWeight: 600, color: '#1D4ED8' }}>
                  Parsing Excel data...
                </Typography>
              </Box>
            )}

            {/* Error Message */}
            {bulkError && (
              <Alert severity="error" sx={{ fontSize: '13px' }}>
                {bulkError}
              </Alert>
            )}

            {/* Preview of Parsed Rows */}
            {bulkRows.length > 0 && (
              <Box>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <CheckCircleOutlineRoundedIcon sx={{ color: '#10B981', fontSize: 20 }} />
                    <Typography sx={{ fontSize: '13.5px', fontWeight: 700, color: '#0F172A' }}>
                      Ready to upload: {bulkRows.length} products
                    </Typography>
                  </Box>
                  <Chip
                    label={`Company: ${bulkCompany}`}
                    size="small"
                    sx={{ backgroundColor: '#DBEAFE', color: '#1D4ED8', fontWeight: 700 }}
                  />
                </Box>

                <TableContainer
                  component={Paper}
                  variant="outlined"
                  sx={{ maxHeight: 250, borderRadius: '8px' }}
                >
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell
                          align="center"
                          sx={{
                            fontWeight: 700,
                            fontSize: '11.5px',
                            width: '60px',
                            backgroundColor: '#3B66B0',
                            color: '#FFFFFF',
                            borderRight: '1px solid rgba(255,255,255,0.2)',
                          }}
                        >
                          S.No
                        </TableCell>
                        <TableCell
                          sx={{
                            fontWeight: 700,
                            fontSize: '11.5px',
                            backgroundColor: '#3B66B0',
                            color: '#FFFFFF',
                            borderRight: '1px solid rgba(255,255,255,0.2)',
                          }}
                        >
                          Category
                        </TableCell>
                        <TableCell
                          sx={{
                            fontWeight: 700,
                            fontSize: '11.5px',
                            backgroundColor: '#3B66B0',
                            color: '#FFFFFF',
                            borderRight: '1px solid rgba(255,255,255,0.2)',
                          }}
                        >
                          Name of the Products
                        </TableCell>
                        <TableCell
                          align="right"
                          sx={{
                            fontWeight: 700,
                            fontSize: '11.5px',
                            width: '95px',
                            backgroundColor: '#3B66B0',
                            color: '#FFFFFF',
                            borderRight: '1px solid rgba(255,255,255,0.2)',
                          }}
                        >
                          Rate (₹)
                        </TableCell>
                        <TableCell
                          align="center"
                          sx={{
                            fontWeight: 700,
                            fontSize: '11.5px',
                            width: '100px',
                            backgroundColor: '#3B66B0',
                            color: '#FFFFFF',
                            borderRight: '1px solid rgba(255,255,255,0.2)',
                          }}
                        >
                          Rate Per
                        </TableCell>
                        <TableCell
                          align="center"
                          sx={{
                            fontWeight: 700,
                            fontSize: '11.5px',
                            width: '155px',
                            backgroundColor: '#3B66B0',
                            color: '#FFFFFF',
                          }}
                        >
                          Case Contents (Approx.)
                        </TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {bulkRows.slice(0, 100).map((row, idx) => (
                        <TableRow key={idx} sx={{ '&:nth-of-type(even)': { backgroundColor: '#F8FAFC' } }}>
                          <TableCell align="center" sx={{ fontSize: '12px', color: '#64748B' }}>
                            {row.slNo || idx + 1}
                          </TableCell>
                          <TableCell sx={{ fontSize: '12px', color: '#475569', fontWeight: 500 }}>
                            {row.category || '-'}
                          </TableCell>
                          <TableCell sx={{ fontSize: '12.5px', fontWeight: 600, color: '#0F172A' }}>
                            {row.name}
                          </TableCell>
                          <TableCell align="right" sx={{ fontSize: '12px', fontWeight: 700, color: '#1D4ED8' }}>
                            {row.rate > 0 ? `₹ ${row.rate.toFixed(2)}` : '-'}
                          </TableCell>
                          <TableCell align="center" sx={{ fontSize: '12px', color: '#334155' }}>
                            {row.ratePer || row.pktUnit || '-'}
                          </TableCell>
                          <TableCell align="center" sx={{ fontSize: '12px', color: '#334155' }}>
                            {row.caseContents || (row.caseCount > 0 ? row.caseCount : '-')}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
                {bulkRows.length > 100 && (
                  <Typography sx={{ fontSize: '11.5px', color: '#64748B', mt: 0.5, textAlign: 'right' }}>
                    Showing first 100 of {bulkRows.length} items
                  </Typography>
                )}
              </Box>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2, pt: 1 }}>
          <Button
            onClick={() => setOpenBulkModal(false)}
            disabled={bulkSubmitting}
            sx={{ color: '#64748B', fontWeight: 600, textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            disableElevation
            onClick={handleConfirmBulkUpload}
            disabled={bulkRows.length === 0 || bulkSubmitting}
            startIcon={
              bulkSubmitting ? (
                <CircularProgress size={16} sx={{ color: '#FFFFFF' }} />
              ) : (
                <UploadFileRoundedIcon sx={{ fontSize: 18 }} />
              )
            }
            sx={{
              background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
              color: '#FFFFFF !important',
              fontWeight: 700,
              textTransform: 'none',
              px: 2.5,
              borderRadius: '6px',
              '&:hover': { background: 'linear-gradient(135deg, #059669 0%, #047857 100%)' },
            }}
          >
            {bulkSubmitting
              ? 'Uploading Products...'
              : `Upload (${bulkRows.length}) Products to ${bulkCompany}`}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
