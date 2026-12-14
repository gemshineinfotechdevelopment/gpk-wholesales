import { useState, useEffect, type FC, type ChangeEvent } from 'react';
import {
  Box,
  Typography,
  Button,
  InputBase,
  Paper,
  CircularProgress,
} from '@mui/material';
import DomainOutlinedIcon from '@mui/icons-material/DomainOutlined';
import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import { CompaniesApi } from '../services/api';

interface AddCompanyPageProps {
  editingCompany?: any | null;
  onCancel?: () => void;
  onSubmitSuccess?: () => void;
  onNavigateCompanies?: () => void;
}

export const AddCompanyPage: FC<AddCompanyPageProps> = ({
  editingCompany,
  onCancel,
  onSubmitSuccess,
  onNavigateCompanies,
}) => {
  const isEditing = Boolean(editingCompany && (editingCompany._id || editingCompany.id));
  const [formData, setFormData] = useState({
    companyName: '',
    phone: '',
    gstNumber: '',
    registeredAddress: '',
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (editingCompany) {
      setFormData({
        companyName: editingCompany.name || '',
        phone: editingCompany.phone || '',
        gstNumber:
          editingCompany.gstin && editingCompany.gstin !== 'N/A'
            ? editingCompany.gstin
            : '',
        registeredAddress: editingCompany.address || '',
      });
    } else {
      setFormData({
        companyName: '',
        phone: '',
        gstNumber: '',
        registeredAddress: '',
      });
    }
  }, [editingCompany]);

  const handleChange = (field: string) => (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    let val = e.target.value;
    if (field === 'phone') {
      val = val.replace(/\D/g, '').slice(0, 10);
    } else if (field === 'gstNumber') {
      val = val.toUpperCase();
    }
    setFormData((prev) => ({
      ...prev,
      [field]: val,
    }));
  };

  const handleSubmit = async () => {
    if (!formData.companyName.trim() || !formData.registeredAddress.trim()) {
      alert('Please fill in required fields (Company Name and Registered Address)');
      return;
    }

    const cleanPhone = formData.phone.replace(/\D/g, '').slice(0, 10);
    if (formData.phone.trim().length > 0 && cleanPhone.length !== 10) {
      alert('Phone number must be exactly 10 digits.');
      return;
    }

    try {
      setLoading(true);
      const cleanGstin = formData.gstNumber.trim().toUpperCase();
      if (isEditing) {
        const id = editingCompany._id || editingCompany.id;
        await CompaniesApi.update(id, {
          name: formData.companyName.trim(),
          phone: cleanPhone,
          gstin: cleanGstin || 'N/A',
          address: formData.registeredAddress.trim(),
          avatarLetter: formData.companyName.trim().charAt(0).toUpperCase(),
        });
      } else {
        await CompaniesApi.create({
          name: formData.companyName.trim(),
          phone: cleanPhone,
          gstin: cleanGstin || 'N/A',
          address: formData.registeredAddress.trim(),
          avatarLetter: formData.companyName.trim().charAt(0).toUpperCase(),
          avatarBg: '#BAE6FD',
          avatarColor: '#1D4ED8',
        });
      }
      if (onSubmitSuccess) {
        onSubmitSuccess();
      }
    } catch (err: any) {
      console.error(isEditing ? 'Failed to update company:' : 'Failed to create company:', err);
      alert(err?.message || `Error ${isEditing ? 'updating' : 'creating'} company. Please check your backend connection.`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        width: '100%',
        px: { xs: 2, sm: 3, md: 4 },
        py: { xs: 2.5, md: 3 },
        boxSizing: 'border-box',
      }}
    >
      {/* Breadcrumbs Header */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          mb: 2.5,
        }}
      >
        <DomainOutlinedIcon sx={{ fontSize: 18, color: '#64748B' }} />
        <Typography
          onClick={onNavigateCompanies}
          sx={{
            fontSize: '13.5px',
            fontWeight: 600,
            color: '#64748B',
            cursor: 'pointer',
            '&:hover': { color: '#1D4ED8' },
          }}
        >
          Companies
        </Typography>
        <Typography
          sx={{
            fontSize: '13.5px',
            color: '#94A3B8',
            userSelect: 'none',
          }}
        >
          ›
        </Typography>
        <Typography
          sx={{
            fontSize: '13.5px',
            fontWeight: 700,
            color: '#1D4ED8',
          }}
        >
          {isEditing ? `Edit Company - ${editingCompany?.name || ''}` : 'Add New Company'}
        </Typography>
      </Box>

      {/* Main Form Card */}
      <Paper
        elevation={0}
        sx={{
          width: '100%',
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          border: '1px solid #EEF2F6',
          boxShadow: '0 1px 3px 0 rgba(15, 23, 42, 0.03), 0 1px 2px -1px rgba(15, 23, 42, 0.03)',
          p: { xs: 2.5, sm: 3.5, md: 4 },
          boxSizing: 'border-box',
        }}
      >
        <Box component="form" noValidate autoComplete="off">
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
              gap: 2.5,
            }}
          >
            {/* Company Name Field */}
            <Box>
              <Typography
                sx={{
                  fontSize: '13px',
                  fontWeight: 700,
                  color: '#1E293B',
                  mb: 1,
                  letterSpacing: '-0.01em',
                }}
              >
                Company Legal Name *
              </Typography>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  px: 1.5,
                  height: '42px',
                  transition: 'all 0.15s ease',
                  '&:focus-within': {
                    borderColor: '#1D4ED8',
                    backgroundColor: '#FFFFFF',
                    boxShadow: '0 0 0 3px rgba(37, 99, 235, 0.1)',
                  },
                }}
              >
                <InputBase
                  fullWidth
                  placeholder="e.g. Acme Fireworks Pvt Ltd"
                  value={formData.companyName}
                  onChange={handleChange('companyName')}
                  sx={{
                    fontSize: '13.5px',
                    fontWeight: 500,
                    color: '#0F172A',
                    '& input::placeholder': {
                      color: '#94A3B8',
                      opacity: 1,
                    },
                  }}
                />
              </Box>
            </Box>

            {/* Phone Number Field (Optional) */}
            <Box>
              <Typography
                sx={{
                  fontSize: '13px',
                  fontWeight: 700,
                  color: '#1E293B',
                  mb: 1,
                  letterSpacing: '-0.01em',
                }}
              >
                Phone Number (Optional)
              </Typography>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  px: 1.5,
                  height: '42px',
                  transition: 'all 0.15s ease',
                  '&:focus-within': {
                    borderColor: '#1D4ED8',
                    backgroundColor: '#FFFFFF',
                    boxShadow: '0 0 0 3px rgba(37, 99, 235, 0.1)',
                  },
                }}
              >
                <InputBase
                  fullWidth
                  placeholder="e.g. 9876543210"
                  inputProps={{ maxLength: 10, inputMode: 'numeric' }}
                  value={formData.phone}
                  onChange={handleChange('phone')}
                  sx={{
                    fontSize: '13.5px',
                    fontWeight: 500,
                    color: '#0F172A',
                    '& input::placeholder': {
                      color: '#94A3B8',
                      opacity: 1,
                    },
                  }}
                />
              </Box>
            </Box>

            {/* GST Number Field */}
            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
              <Typography
                sx={{
                  fontSize: '13px',
                  fontWeight: 700,
                  color: '#1E293B',
                  mb: 1,
                  letterSpacing: '-0.01em',
                }}
              >
                GSTIN / Tax Registration Number
              </Typography>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  px: 1.5,
                  height: '42px',
                  transition: 'all 0.15s ease',
                  '&:focus-within': {
                    borderColor: '#1D4ED8',
                    backgroundColor: '#FFFFFF',
                    boxShadow: '0 0 0 3px rgba(37, 99, 235, 0.1)',
                  },
                }}
              >
                <InputBase
                  fullWidth
                  placeholder="e.g. 33AADCS5678Q1Z4"
                  inputProps={{ maxLength: 15, style: { textTransform: 'uppercase' } }}
                  value={formData.gstNumber}
                  onChange={handleChange('gstNumber')}
                  sx={{
                    fontSize: '13.5px',
                    fontWeight: 500,
                    color: '#0F172A',
                    '& input::placeholder': {
                      color: '#94A3B8',
                      opacity: 1,
                    },
                  }}
                />
              </Box>
            </Box>

            {/* Registered Address Field */}
            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
              <Typography
                sx={{
                  fontSize: '13px',
                  fontWeight: 700,
                  color: '#1E293B',
                  mb: 1,
                  letterSpacing: '-0.01em',
                }}
              >
                Registered Office Address *
              </Typography>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  px: 1.5,
                  height: '42px',
                  transition: 'all 0.15s ease',
                  '&:focus-within': {
                    borderColor: '#1D4ED8',
                    backgroundColor: '#FFFFFF',
                    boxShadow: '0 0 0 3px rgba(37, 99, 235, 0.1)',
                  },
                }}
              >
                <InputBase
                  fullWidth
                  placeholder="e.g. 124 Industrial Area, Phase 1, Sivakasi, Tamil Nadu"
                  value={formData.registeredAddress}
                  onChange={handleChange('registeredAddress')}
                  sx={{
                    fontSize: '13.5px',
                    fontWeight: 500,
                    color: '#0F172A',
                    '& input::placeholder': {
                      color: '#94A3B8',
                      opacity: 1,
                    },
                  }}
                />
              </Box>
            </Box>
          </Box>

          {/* Action Buttons */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 1.5,
              mt: 4,
              pt: 3,
              borderTop: '1px solid #EEF2F6',
            }}
          >
            <Button
              variant="outlined"
              onClick={onCancel}
              disabled={loading}
              sx={{
                height: '40px',
                px: 2.5,
                borderRadius: '8px',
                fontSize: '13.5px',
                fontWeight: 600,
                color: '#64748B',
                borderColor: '#E2E8F0',
                textTransform: 'none',
                '&:hover': {
                  borderColor: '#CBD5E1',
                  backgroundColor: '#F8FAFC',
                },
              }}
            >
              Cancel
            </Button>

            <Button
              variant="contained"
              disableElevation
              onClick={handleSubmit}
              disabled={loading}
              startIcon={
                loading ? (
                  <CircularProgress size={16} color="inherit" />
                ) : isEditing ? (
                  <SaveRoundedIcon sx={{ fontSize: 18 }} />
                ) : (
                  <AddCircleOutlineRoundedIcon sx={{ fontSize: 18 }} />
                )
              }
              sx={{
                height: '40px',
                px: 3,
                borderRadius: '8px',
                fontSize: '13.5px',
                fontWeight: 700,
                backgroundColor: isEditing ? '#0284C7' : '#1D4ED8',
                color: '#FFFFFF',
                textTransform: 'none',
                '&:hover': {
                  background: isEditing
                    ? '#0369A1'
                    : 'linear-gradient(135deg, #172554 0%, #1D4ED8 55%, #0284C7 100%)',
                },
              }}
            >
              {loading
                ? isEditing
                  ? 'Updating...'
                  : 'Creating...'
                : isEditing
                  ? 'Update Company'
                  : 'Register Company'}
            </Button>
          </Box>
        </Box>
      </Paper>
    </Box>
  );
};
