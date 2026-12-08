/**
 * Centralized API Service for GPK Crackers
 * Automatically resolves and normalizes backend base URL from Vite environment variables.
 */

const getApiBaseUrl = (): string => {
  // Check for standard VITE_API_URL or legacy VITE_API_BASE_URL
  const rawUrl = (
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    ''
  ).trim();

  if (rawUrl) {
    // Strip trailing slashes
    const sanitized = rawUrl.replace(/\/+$/, '');
    // Ensure /api path is present
    return sanitized.endsWith('/api') ? sanitized : `${sanitized}/api`;
  }

  // Safe development fallback: ONLY used during local `vite dev`
  if (import.meta.env.DEV) {
    return 'http://localhost:5032/api';
  }

  // In production builds when no environment variable is provided,
  // use relative '/api' endpoint rather than failing or targeting localhost
  return '/api';
};

export const API_BASE_URL = getApiBaseUrl();

export interface ApiResponse<T> {
  success: boolean;
  count?: number;
  data: T;
  error?: string;
  message?: string;
}

// Generic Request Helper
async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${normalizedEndpoint}`;

  // Retrieve auth token and user role if stored
  const token = typeof window !== 'undefined'
    ? localStorage.getItem('gpk_auth_token') || localStorage.getItem('dheeksha_auth_token')
    : null;

  let userRole = '';
  let customerNameHeader = '';
  if (typeof window !== 'undefined') {
    const userStr =
      localStorage.getItem('gpk_auth_user') ||
      localStorage.getItem('dheeksha_auth_user') ||
      localStorage.getItem('gpk_user');
    if (userStr) {
      try {
        const u = JSON.parse(userStr);
        userRole = u.role || '';
        customerNameHeader = u.customerName || u.name || (u.role === 'user' ? u.username : '');
      } catch {}
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(userRole ? { 'x-user-role': userRole } : {}),
    ...(customerNameHeader ? { 'x-customer-name': customerNameHeader } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  try {
    const response = await fetch(url, {
      ...options,
      headers,
    });

    let json: any = {};
    const text = await response.text();
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = { error: text };
      }
    }

    if (!response.ok) {
      throw new Error(json.error || json.message || `HTTP error! Status: ${response.status}`);
    }

    return json.data !== undefined ? json.data : json;
  } catch (error: any) {
    console.error(`[API Error] Request to ${endpoint} failed:`, error);
    if (
      error?.name === 'TypeError' &&
      (String(error?.message).toLowerCase().includes('fetch') ||
       String(error?.message).toLowerCase().includes('network') ||
       String(error?.message).toLowerCase().includes('failed'))
    ) {
      throw new Error('Backend server is not reachable. Please ensure your backend server is running on port 5032 (npm run dev:server).');
    }
    throw error;
  }
}

// Customers API
export const CustomersApi = {
  getAll: () => request<any[]>('/customers'),
  getById: (id: string) => request<any>(`/customers/${id}`),
  create: (data: any) => request<any>('/customers', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/customers/${id}`, { method: 'DELETE' }),
};

// Companies API
export const CompaniesApi = {
  getAll: () => request<any[]>('/companies'),
  getById: (id: string) => request<any>(`/companies/${id}`),
  create: (data: any) => request<any>('/companies', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/companies/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/companies/${id}`, { method: 'DELETE' }),
};

// Products API
export const ProductsApi = {
  getAll: (company?: string) =>
    request<any[]>(`/products${company && company !== 'ALL' ? `?company=${encodeURIComponent(company)}` : ''}`),
  getById: (id: string) => request<any>(`/products/${id}`),
  create: (data: any) => request<any>('/products', { method: 'POST', body: JSON.stringify(data) }),
  bulkCreate: (data: { company?: string; products: any[] } | any[]) =>
    request<{ count: number; data: any[] }>('/products/bulk', {
      method: 'POST',
      body: JSON.stringify(Array.isArray(data) ? { products: data } : data),
    }),
  update: (id: string, data: any) => request<any>(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/products/${id}`, { method: 'DELETE' }),
  bulkDelete: (ids: string[]) =>
    request<{ deletedCount: number }>('/products/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
};

// Particulars API
export const ParticularsApi = {
  getAll: (customerName?: string) =>
    request<any[]>(`/particulars${customerName && customerName !== 'ALL' ? `?customerName=${encodeURIComponent(customerName)}` : ''}`),
  getNextBillNo: () => request<{ nextBillNo: string }>('/particulars/next-bill-no'),
  getById: (id: string) => request<any>(`/particulars/${id}`),
  create: (data: any) => request<any>('/particulars', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/particulars/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/particulars/${id}`, { method: 'DELETE' }),
  uploadPdf: (id: string, pdfData: string, pdfName: string) =>
    request<any>(`/particulars/${id}/pdf`, {
      method: 'POST',
      body: JSON.stringify({ pdfData, pdfName }),
    }),
  deletePdf: (id: string) =>
    request<any>(`/particulars/${id}/pdf`, {
      method: 'DELETE',
    }),
};

// Account / Ledger API
export const AccountsApi = {
  getAll: (customerName?: string) =>
    request<any[]>(`/accounts${customerName && customerName !== 'ALL' ? `?customerName=${encodeURIComponent(customerName)}` : ''}`),
  addCredit: (data: {
    customerId?: string;
    customerName: string;
    companyName?: string;
    creditAmount: string | number;
    date: string;
    paymentMode?: string;
    depositAccount?: string;
    bankName?: string;
    reference?: string;
    notes?: string;
  }) => request<any>('/accounts/credit', { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/accounts/${id}`, { method: 'DELETE' }),
};

// Performas API
export const PerformasApi = {
  getAll: (params?: {
    customerName?: string;
    customerId?: string;
    companyName?: string;
    status?: string;
    search?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    source?: string;
  }) => {
    const searchParams = new URLSearchParams();
    if (params?.customerName && params.customerName !== 'ALL') searchParams.append('customerName', params.customerName);
    if (params?.customerId) searchParams.append('customerId', params.customerId);
    if (params?.companyName && params.companyName !== 'ALL') searchParams.append('companyName', params.companyName);
    if (params?.status && params.status !== 'ALL') searchParams.append('status', params.status);
    if (params?.source && params.source !== 'ALL') searchParams.append('source', params.source);
    if (params?.search) searchParams.append('search', params.search);
    if (params?.startDate) searchParams.append('startDate', params.startDate);
    if (params?.endDate) searchParams.append('endDate', params.endDate);
    if (params?.sortBy) searchParams.append('sortBy', params.sortBy);
    if (params?.sortOrder) searchParams.append('sortOrder', params.sortOrder);
    const queryStr = searchParams.toString();
    return request<{ data: any[]; summary: any } | any[]>(`/performas${queryStr ? `?${queryStr}` : ''}`);
  },
  getNextNumber: () => request<{ nextPerformaNumber: string }>('/performas/next-number'),
  getById: (id: string) => request<any>(`/performas/${id}`),
  create: (data: any) => request<any>('/performas', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/performas/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/performas/${id}`, { method: 'DELETE' }),
  cancel: (id: string) => request<any>(`/performas/${id}/cancel`, { method: 'PATCH' }),
  addAdvance: (data: {
    customerId?: string;
    customerName: string;
    performaId?: string;
    amount: number | string;
    date?: string;
    reference?: string;
    notes?: string;
  }) => request<any>('/performas/advance', { method: 'POST', body: JSON.stringify(data) }),
  getCustomerSummary: (customerId: string) =>
    request<any>(`/performas/customer/${encodeURIComponent(customerId)}/summary`),
  getCustomerAudit: (customerId: string) =>
    request<any[]>(`/performas/customer/${encodeURIComponent(customerId)}/audit`),
  getPendingCases: (params?: { search?: string; companyName?: string; customerName?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.search) searchParams.append('search', params.search);
    if (params?.companyName && params.companyName !== 'ALL') searchParams.append('companyName', params.companyName);
    if (params?.customerName && params.customerName !== 'ALL') searchParams.append('customerName', params.customerName);
    const queryStr = searchParams.toString();
    return request<PendingCasesResponse>(`/performas/pending-cases${queryStr ? `?${queryStr}` : ''}`);
  },
};

export interface AuthUser {
  username: string;
  role: 'superadmin' | 'admin' | 'user';
  customerName?: string;
  customerId?: string;
  mobile?: string;
}

export const PerformaApi = PerformasApi;

export interface PendingCasesCustomerItem {
  performaId: string;
  performaNumber: string;
  performaDate: string;
  productId?: string;
  productName: string;
  productCode: string;
  category: string;
  companyName: string;
  requiredCases: number;
  usedCases: number;
  remainingCases: number;
  rate: number;
  pktPerUnit: number;
  remainingAmount: number;
}

export interface PendingCustomerGroup {
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerCompany: string;
  customerAddress: string;
  customerGst?: string;
  totalPendingCases: number;
  totalPendingAmount: number;
  totalRequiredCases: number;
  totalUsedCases: number;
  performasCount: number;
  performaNumbers: string[];
  items: PendingCasesCustomerItem[];
}

export interface PendingProductSummary {
  productName: string;
  productCode: string;
  category: string;
  totalStockCases?: number;
  totalGivenCases?: number;
  totalBalanceCases?: number;
  totalRemainingCases: number;
  totalRequiredCases: number;
  totalUsedCases: number;
  rate: number;
  balanceAmount?: number;
  totalStockAmount?: number;
  estimatedAmount: number;
  customers: Array<{
    customerName: string;
    customerPhone: string;
    performaNumber: string;
    orderedCases?: number;
    givenCases?: number;
    balanceCases?: number;
    remainingCases: number;
    date: string;
  }>;
}

export interface PendingCompanyItem {
  performaId: string;
  performaNumber: string;
  performaDate: string;
  customerName: string;
  customerPhone: string;
  productId?: string;
  productName: string;
  productCode: string;
  category: string;
  orderedCases?: number;
  givenCases?: number;
  balanceCases?: number;
  remainingCases: number;
  requiredCases: number;
  usedCases: number;
  rate: number;
  balanceAmount?: number;
  remainingAmount: number;
}

export interface PendingCompanyGroup {
  companyName: string;
  companyId?: string;
  address?: string;
  gstin?: string;
  avatarLetter?: string;
  avatarBg?: string;
  avatarColor?: string;
  totalStockCases?: number;
  totalGivenCases?: number;
  totalBalanceCases?: number;
  totalStockAmount?: number;
  totalGivenAmount?: number;
  totalBalanceAmount?: number;
  deliveryPercentage?: number;
  totalPendingCases: number;
  totalPendingAmount: number;
  customersCount: number;
  customersWaitingNames: string[];
  productSummaries: PendingProductSummary[];
  items: PendingCompanyItem[];
}

export interface PendingCasesResponse {
  success: boolean;
  summary: {
    totalPendingCases: number;
    totalPendingAmount: number;
    totalCustomersWithPending: number;
    totalCompaniesWithPending: number;
  };
  customerCases: PendingCustomerGroup[];
  companyCases: PendingCompanyGroup[];
}

// Auth API
export const AuthApi = {
  login: (credentials: { username: string; password: string }) =>
    request<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    }),
  getMe: () => request<any>('/auth/me'),
  getSuperAdminAccount: () =>
    request<{ success: boolean; data: { username: string; role: string } }>('/auth/superadmin-account'),
  updateSuperAdminAccount: (data: { newUsername?: string; newPassword?: string }) =>
    request<{ success: boolean; message: string; data?: any }>('/auth/superadmin-account', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  getAdminAccount: () =>
    request<{ success: boolean; data: { username: string; role: string } }>('/auth/admin-account'),
  updateAdminAccount: (data: { newUsername?: string; newPassword?: string }) =>
    request<{ success: boolean; message: string; data?: any }>('/auth/admin-account', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  getCustomerLogin: (customerId: string) =>
    request<{
      success: boolean;
      data: {
        customerId: string;
        name: string;
        mobile: string;
        loginUsername: string;
        isLoginEnabled: boolean;
        hasPassword: boolean;
      };
    }>(`/auth/customer-login/${encodeURIComponent(customerId)}`),
  setCustomerLogin: (data: { customerId: string; password?: string; isLoginEnabled: boolean }) =>
    request<{ success: boolean; message: string; data?: any }>('/auth/customer-login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  customerChangePassword: (data: { customerId?: string; mobile?: string; newPassword: string }) =>
    request<{ success: boolean; message: string; customerId?: string }>('/auth/customer-change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

// System & Business Settings API
export interface AppSettings {
  _id?: string;
  companyName: string;
  tagline: string;
  logoUrl?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  pincode?: string;
  gstin?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  branchName?: string;
  upiId?: string;
  billTerms?: string;
  taxBasePerCase?: number;
}

export const getStoredTaxBasePerCase = (): number => {
  try {
    if (typeof window !== 'undefined') {
      const val = Number(localStorage.getItem('gpk_tax_base_per_case'));
      if (!isNaN(val) && val >= 0 && localStorage.getItem('gpk_tax_base_per_case') !== null) {
        return val;
      }
    }
  } catch {}
  return 2500;
};

export const SettingsApi = {
  get: () => request<{ success: boolean; data: AppSettings }>('/settings'),
  update: (data: Partial<AppSettings>) =>
    request<{ success: boolean; message: string; data: AppSettings }>('/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  uploadLogo: (imageBase64: string) =>
    request<{ success: boolean; message: string; data: { logoUrl: string } }>('/settings/logo', {
      method: 'POST',
      body: JSON.stringify({ imageBase64 }),
    }),
};

// Health Check API
export const HealthApi = {
  check: () => request<{ status: string; message: string; timestamp: string }>('/health'),
};

// Customer Orders API
export interface OrderItem {
  productId?: string;
  slNo?: number;
  productName: string;
  code?: string;
  company?: string;
  category?: string;
  caseCount?: number;
  rate: number;
  pktUnit?: string;
  quantity: number;
  total: number;
}

export interface CustomerOrder {
  _id?: string;
  id?: string;
  orderNumber: string;
  customerId?: string;
  customerName: string;
  customerMobile?: string;
  customerAddress?: string;
  companyName?: string;
  products: OrderItem[];
  totalCases: number;
  totalAmount: number;
  status: 'PENDING' | 'SEEN' | 'VERIFIED' | 'SENT' | 'COMPLETED' | 'REJECTED';
  date: string;
  notes?: string;
  performaId?: string;
  performaNumber?: string;
  isApproved?: boolean;
  approvedForAdmin?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export const OrdersApi = {
  getAll: (params?: { customerName?: string; status?: string }): Promise<CustomerOrder[]> => {
    const q = new URLSearchParams();
    if (params?.customerName) q.append('customerName', params.customerName);
    if (params?.status) q.append('status', params.status);
    const queryString = q.toString() ? `?${q.toString()}` : '';
    return request<any>(`/orders${queryString}`).then((res) => {
      if (Array.isArray(res)) return res;
      if (res && Array.isArray(res.data)) return res.data;
      return [];
    });
  },
  getById: (id: string): Promise<CustomerOrder> =>
    request<any>(`/orders/${encodeURIComponent(id)}`).then((res) => {
      if (res && res.data) return res.data;
      return res;
    }),
  create: (data: {
    customerName?: string;
    customerMobile?: string;
    customerAddress?: string;
    companyName?: string;
    products: any[];
    date?: string;
    notes?: string;
  }) =>
    request<any>('/orders', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateStatus: (
    id: string,
    status: 'PENDING' | 'SEEN' | 'VERIFIED' | 'SENT' | 'COMPLETED' | 'REJECTED'
  ) =>
    request<any>(`/orders/${encodeURIComponent(id)}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    }),
  updateApproval: (id: string, approvedForAdmin: boolean) =>
    request<any>(`/orders/${encodeURIComponent(id)}/approval`, {
      method: 'PUT',
      body: JSON.stringify({ approvedForAdmin }),
    }),
  delete: (id: string) =>
    request<any>(`/orders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};
