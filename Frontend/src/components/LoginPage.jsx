import React, { useState } from 'react';
import {
  Box, Card, CardActionArea, CardContent, Typography, Chip, Grid,
  TextField, Button, Alert, Container, Paper
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import SchoolIcon from '@mui/icons-material/School';
import LocalHospitalIcon from '@mui/icons-material/LocalHospital';
import SettingsIcon from '@mui/icons-material/Settings';
import BusinessCenterIcon from '@mui/icons-material/BusinessCenter';
import ExploreIcon from '@mui/icons-material/Explore';
import { apiLogin, setStoredUser } from '../api';

export default function LoginPage({ onLoginSuccess }) {
  const [step, setStep] = useState('college'); // 'college' | 'faculty' | 'login'
  const [college, setCollege] = useState('');
  const [group, setGroup] = useState('');
  const [title, setTitle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const selectCollege = (col) => {
    setCollege(col);
    setError('');
    if (col === 'SRMIST') {
      setStep('faculty');
    } else if (col === 'SRMDC') {
      setGroup('SRMDC');
      setTitle('SRM Dental College');
      setStep('login');
    } else {
      setGroup('EEC');
      setTitle('Easwari Engineering College');
      setStep('login');
    }
  };

  const selectFaculty = (grp, lbl) => {
    setGroup(grp);
    setTitle(lbl);
    setError('');
    setStep('login');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiLogin(email.trim(), password, group);
      setStoredUser(data.user, data.token);
      onLoginSuccess(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#f8fafc', py: 2.5, px: 2, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <Chip
        label="SECURE INSTITUTIONAL GATEWAY"
        size="small"
        sx={{ bgcolor: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe', fontWeight: 700, mb: 1.5, fontSize: '0.7rem', height: 22 }}
      />
      <Box sx={{ textAlign: 'center', maxWidth: 640, mb: 2.5 }}>
        <img src="/SRMGROUPFINAL-LOGO.png" alt="SRM Group" style={{ height: 36, marginBottom: 8 }} />
        <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em', mb: 0.5, fontSize: '1.5rem' }}>
          {step === 'college' ? 'Select Your Institution' : step === 'faculty' ? 'Select Your Institutional Faculty' : 'SRM R&D Portal Sign In'}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {step === 'college'
            ? 'Please choose your institution to proceed to the SRM R&D Portal login.'
            : step === 'faculty'
            ? 'Please choose the institutional faculty unit to which your department belongs.'
            : 'Sign in with your institutional email credentials.'}
        </Typography>
      </Box>

      {step === 'college' && (
        <Container maxWidth="lg">
          <Grid container spacing={2} sx={{ justifyContent: 'center' }}>
            {[
              { key: 'SRMIST', tag: 'SRMIST', title: 'SRM Institute of Science and Technology', desc: 'FLABS, Engineering & Technology, Management, and SEAD (Ramapuram Campus)', footer: 'Continue to SRMIST Faculties', color: '#1e40af', icon: <AccountBalanceIcon /> },
              { key: 'EEC', tag: 'EEC', title: 'Easwari Engineering College', desc: 'Easwari Engineering College R&D Portal & Departments', footer: 'Sign In to EEC', color: '#0f766e', icon: <SchoolIcon /> },
              { key: 'SRMDC', tag: 'SRMDC', title: 'SRM Dental College', desc: 'SRM Dental College R&D Portal & Departments', footer: 'Sign In to SRM Dental College', color: '#be123c', icon: <LocalHospitalIcon /> },
            ].map((c) => (
              <Grid size={{ xs: 12, md: 4 }} key={c.key}>
                <Card sx={{ height: '100%', borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 1 }}>
                  <CardActionArea onClick={() => selectCollege(c.key)} sx={{ height: '100%', p: 0.75, display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'space-between' }}>
                    <CardContent>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
                        <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: c.color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {c.icon}
                        </Box>
                        <Chip label={c.tag} size="small" sx={{ fontWeight: 700 }} />
                      </Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0f172a', mb: 0.5, fontSize: '0.95rem' }}>{c.title}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.78rem', lineHeight: 1.4, display: 'block' }}>{c.desc}</Typography>
                    </CardContent>
                    <Box sx={{ px: 2, pb: 1.5, pt: 1.5, borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#1e293b' }}>{c.footer}</Typography>
                      <ArrowForwardIcon fontSize="small" />
                    </Box>
                  </CardActionArea>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Container>
      )}

      {step === 'faculty' && (
        <Container maxWidth="md">
          <Button startIcon={<ArrowBackIcon />} onClick={() => setStep('college')} sx={{ mb: 2, fontWeight: 600 }}>
            Back to Institution Selection
          </Button>
          <Grid container spacing={3}>
            {[
              { key: 'FLABS', tag: 'FLABS', title: 'Faculty of Liberal Arts and Business Studies (FLABS)', desc: 'Liberal Arts, Sciences, Computer Applications, Commerce, Media & Business Studies', color: '#3b5bdb', icon: <SchoolIcon /> },
              { key: 'E&T', tag: 'E&T', title: 'Faculty of Engineering & Technology', desc: 'Computing, Electronics, Mechanical, Civil, Biomedical & Sciences', color: '#6741d9', icon: <SettingsIcon /> },
              { key: 'Management', tag: 'MANAGEMENT', title: 'Faculty of Management', desc: 'Business Administration, Executive Leadership & Management Studies', color: '#099268', icon: <BusinessCenterIcon /> },
              { key: 'SEAD', tag: 'SEAD', title: 'SEAD (School of Environment, Architecture & Design)', desc: 'School of Environment, Architecture, Interior Design & Urban Planning', color: '#d97706', icon: <ExploreIcon /> },
            ].map((f) => (
              <Grid size={{ xs: 12, sm: 6 }} key={f.key}>
                <Card sx={{ height: '100%', borderRadius: 3, border: '1px solid #e2e8f0', boxShadow: 1 }}>
                  <CardActionArea onClick={() => selectFaculty(f.key, f.title)} sx={{ height: '100%', p: 0.75, display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'space-between' }}>
                    <CardContent>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
                        <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: f.color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {f.icon}
                        </Box>
                        <Chip label={f.tag} size="small" sx={{ fontWeight: 700 }} />
                      </Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0f172a', mb: 0.5, fontSize: '0.95rem' }}>{f.title}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.78rem', lineHeight: 1.4, display: 'block' }}>{f.desc}</Typography>
                    </CardContent>
                    <Box sx={{ px: 2, pb: 1.5, pt: 1.5, borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#1e293b' }}>Sign In as {f.tag}</Typography>
                      <ArrowForwardIcon fontSize="small" />
                    </Box>
                  </CardActionArea>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Container>
      )}

      {step === 'login' && (
        <Paper sx={{ p: 2.5, maxWidth: 360, width: '100%', borderRadius: 3, border: '1px solid #e2e8f0' }} elevation={2}>
          <Button
            startIcon={<ArrowBackIcon sx={{ fontSize: 15 }} />}
            onClick={() => setStep(college === 'SRMIST' ? 'faculty' : 'college')}
            sx={{ mb: 1.5, fontWeight: 600, fontSize: '0.8rem', color: '#475569', textTransform: 'none', px: 0.5, minWidth: 'auto' }}
          >
            Back
          </Button>
          <Box sx={{ mb: 2 }}>
            <Chip
              label={group}
              size="small"
              sx={{ bgcolor: '#eef2ff', color: '#1e40af', fontWeight: 700, fontSize: '0.7rem', height: 22, mb: 1 }}
            />
            <Typography sx={{ fontWeight: 800, color: '#0f172a', fontSize: '1.1rem', lineHeight: 1.3, mb: 0.5 }}>
              {title}
            </Typography>
            <Typography color="text.secondary" sx={{ fontSize: '0.76rem' }}>
              Enter your institutional email ID and password.
            </Typography>
          </Box>
          {error && <Alert severity="error" sx={{ mb: 2, fontSize: '0.78rem' }}>{error}</Alert>}
          <form onSubmit={handleSubmit}>
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: '#334155', mb: 0.5 }}>
              Official Email ID
            </Typography>
            <TextField
              fullWidth
              size="small"
              placeholder="e.g. name@srmist.edu.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              sx={{
                mb: 1.5,
                '& .MuiOutlinedInput-root': {
                  bgcolor: '#eff6ff',
                  fontSize: '0.82rem',
                  borderRadius: 1.5,
                },
              }}
            />
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: '#334155', mb: 0.5 }}>
              Password
            </Typography>
            <TextField
              fullWidth
              size="small"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              sx={{
                mb: 2,
                '& .MuiOutlinedInput-root': {
                  bgcolor: '#eff6ff',
                  fontSize: '0.82rem',
                  borderRadius: 1.5,
                },
              }}
            />
            <Button
              fullWidth
              type="submit"
              variant="contained"
              size="medium"
              disabled={loading}
              sx={{ bgcolor: '#1e3a8a', py: 0.9, fontWeight: 600, fontSize: '0.85rem', textTransform: 'none', borderRadius: 1.5 }}
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>
        </Paper>
      )}
    </Box>
  );
}
