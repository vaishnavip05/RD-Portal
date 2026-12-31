import React, { useState } from 'react';
import {
  Box, Paper, Typography, Button, TextField, Grid,
  Table, TableBody, TableCell, TableHead, TableRow, IconButton, Chip, TableContainer
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CloseIcon from '@mui/icons-material/Close';
import AddIcon from '@mui/icons-material/Add';

const DEFAULT_DAILY_ROWS = [
  { date: '14/11/2026', desc: 'Literature study & research work', remarks: '' },
  { date: '', desc: '', remarks: '' },
  { date: '', desc: '', remarks: '' },
  { date: '', desc: 'Saturday', remarks: 'Holiday' },
  { date: '', desc: 'Sunday', remarks: 'Holiday' },
  { date: '', desc: 'Leave', remarks: 'OD' },
  { date: '', desc: 'Government Holiday', remarks: 'Holiday' },
  { date: '', desc: 'Leave', remarks: 'CL' },
  { date: '', desc: '', remarks: '' },
  { date: '13/12/2026', desc: 'Progress review and data compilation', remarks: '' },
];

export default function DailyReportForm({ user, scholarRecord = {}, initialReport, onBack, onSave }) {
  const rd = (initialReport && initialReport.report_data) || {};
  const defaultSupervisor = initialReport?.supervisor_name || scholarRecord.supervisor_name || '';
  const defaultDept = initialReport?.department || user.department || scholarRecord.department || '';

  const [monthYear, setMonthYear] = useState(initialReport?.month_year || 'December 2026');
  const [period, setPeriod] = useState(initialReport?.period || '14/11/2026 to 13/12/2026');

  // Scholar & Supervisor Details
  const [scholarName, setScholarName] = useState(initialReport?.scholar_name || user.name || '');
  const [supervisorName, setSupervisorName] = useState(defaultSupervisor);
  const [department, setDepartment] = useState(defaultDept);
  const [institution, setInstitution] = useState(rd.institution || 'SRM Institute of Science & Technology, Ramapuram');
  const [joiningDate, setJoiningDate] = useState(rd.joiningDate || '');
  const [reportingPerson, setReportingPerson] = useState(rd.reportingPerson || defaultSupervisor);
  const [rangeFrom, setRangeFrom] = useState(rd.rangeFrom || '');
  const [rangeTo, setRangeTo] = useState(rd.rangeTo || '');
  const [phdTitle, setPhdTitle] = useState(rd.phdTitle || 'Ph.D. Advanced Research');

  // Daily Work Report Log
  const [dailyRows, setDailyRows] = useState(
    Array.isArray(rd.dailyRows) && rd.dailyRows.length > 0
      ? rd.dailyRows.map((row) => ({ ...row }))
      : DEFAULT_DAILY_ROWS.map((row) => ({ ...row }))
  );

  const updateRow = (idx, field, val) => {
    const copy = [...dailyRows];
    copy[idx] = { ...copy[idx], [field]: val };
    setDailyRows(copy);
  };

  const buildPayload = (status) => ({
    id: initialReport?.id,
    report_type: 'DAILY',
    scholar_id: user.registerNumber || user.id,
    scholar_name: scholarName.trim() || user.name,
    register_number: user.registerNumber || scholarRecord.register_number || '',
    supervisor_name: supervisorName.trim() || defaultSupervisor,
    department: department.trim() || defaultDept,
    business_unit: user.group || scholarRecord.business_unit || 'FLABS',
    month_year: monthYear,
    period,
    status,
    report_data: {
      ...rd,
      institution,
      joiningDate,
      reportingPerson,
      rangeFrom,
      rangeTo,
      phdTitle,
      dailyRows,
    },
  });

  return (
    <Box sx={{ maxWidth: 1050, mx: 'auto', pb: 5 }}>
      <Paper elevation={0} sx={{ p: 1.5, mb: 2, border: '1px solid #e2e8f0', borderRadius: 2, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Button startIcon={<ArrowBackIcon />} variant="outlined" size="small" onClick={onBack}>
          Back to Dashboard
        </Button>
        <Typography variant="body2">Editing: <b>{monthYear}</b></Typography>
        <Chip
          label={initialReport?.status || 'Draft (Not Submitted)'}
          size="small"
          color={initialReport?.status === 'VERIFIED' ? 'success' : initialReport?.status === 'SUBMITTED_TO_SUPERVISOR' ? 'warning' : 'default'}
        />
      </Paper>

      <Paper elevation={0} sx={{ p: 3.5, border: '1px solid #e2e8f0', borderRadius: 3 }}>
        <Box sx={{ textAlign: 'center', mb: 2.5, pb: 2, borderBottom: '2px solid #0284c7' }}>
          <Typography variant="h6" fontWeight={800} color="#0f172a">
            SRM INSTITUTE OF SCIENCE AND TECHNOLOGY
          </Typography>
          <Typography variant="body2" sx={{ color: '#0284c7', fontWeight: 700, mb: 1 }}>
            Faculty of Engineering &amp; Technology / Liberal Arts and Sciences
          </Typography>
          <Chip
            label="DAILY REPORT — RESEARCH SCHOLAR ATTENDANCE & WORK LOG"
            sx={{ fontWeight: 700, bgcolor: '#eff6ff', color: '#0f172a', border: '1px solid #bfdbfe', px: 1, mb: 2 }}
          />
          <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="body2" fontWeight={700}>For the month of:</Typography>
              <TextField size="small" value={monthYear} onChange={(e) => setMonthYear(e.target.value)} sx={{ width: 170 }} />
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="body2" fontWeight={700}>Period:</Typography>
              <TextField size="small" value={period} onChange={(e) => setPeriod(e.target.value)} sx={{ width: 220 }} />
            </Box>
          </Box>
        </Box>

        {/* SCHOLAR & SUPERVISOR DETAILS */}
        <Box sx={{ bgcolor: '#0284c7', color: '#fff', px: 2, py: 1, fontWeight: 700, fontSize: 13.5, borderRadius: '6px 6px 0 0' }}>
          SCHOLAR &amp; SUPERVISOR DETAILS
        </Box>
        <Table size="small" sx={{ border: '1px solid #e2e8f0', mb: 3 }}>
          <TableBody>
            <TableRow>
              <TableCell sx={{ width: '36%', fontWeight: 700, color: '#1e3a5f' }}>Name of the Scholar</TableCell>
              <TableCell><TextField fullWidth size="small" value={scholarName} onChange={(e) => setScholarName(e.target.value)} slotProps={{ input: { sx: { fontWeight: 700 } } }} /></TableCell>
            </TableRow>
            <TableRow>
              <TableCell sx={{ fontWeight: 700, color: '#1e3a5f' }}>Name of the Supervisor</TableCell>
              <TableCell><TextField fullWidth size="small" value={supervisorName} onChange={(e) => setSupervisorName(e.target.value)} slotProps={{ input: { sx: { fontWeight: 700 } } }} /></TableCell>
            </TableRow>
            <TableRow>
              <TableCell sx={{ fontWeight: 700, color: '#1e3a5f' }}>Name of the Department</TableCell>
              <TableCell><TextField fullWidth size="small" value={department} onChange={(e) => setDepartment(e.target.value)} /></TableCell>
            </TableRow>
            <TableRow>
              <TableCell sx={{ fontWeight: 700, color: '#1e3a5f' }}>Name of the Institution</TableCell>
              <TableCell><TextField fullWidth size="small" value={institution} onChange={(e) => setInstitution(e.target.value)} /></TableCell>
            </TableRow>
            <TableRow>
              <TableCell sx={{ fontWeight: 700, color: '#1e3a5f' }}>Date of Joining</TableCell>
              <TableCell><TextField size="small" type="date" value={joiningDate} onChange={(e) => setJoiningDate(e.target.value)} /></TableCell>
            </TableRow>
            <TableRow>
              <TableCell sx={{ fontWeight: 700, color: '#1e3a5f' }}>Reporting person</TableCell>
              <TableCell><TextField fullWidth size="small" value={reportingPerson} onChange={(e) => setReportingPerson(e.target.value)} /></TableCell>
            </TableRow>
            <TableRow>
              <TableCell sx={{ fontWeight: 700, color: '#1e3a5f' }}>Daily report Date Range</TableCell>
              <TableCell>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                  <Typography variant="body2" color="text.secondary">From:</Typography>
                  <TextField size="small" type="date" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} />
                  <Typography variant="body2" color="text.secondary">To:</Typography>
                  <TextField size="small" type="date" value={rangeTo} onChange={(e) => setRangeTo(e.target.value)} />
                </Box>
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell sx={{ fontWeight: 700, color: '#1e3a5f' }}>Title of the PhD work</TableCell>
              <TableCell><TextField fullWidth size="small" multiline rows={2} value={phdTitle} onChange={(e) => setPhdTitle(e.target.value)} /></TableCell>
            </TableRow>
          </TableBody>
        </Table>

        {/* DAILY WORK REPORT LOG */}
        <Box sx={{ bgcolor: '#0f294a', color: '#fff', px: 2, py: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderRadius: '6px 6px 0 0' }}>
          <Typography variant="body2" fontWeight={700}>Daily Work Report Log for the Month</Typography>
          <Button
            size="small"
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setDailyRows([...dailyRows, { date: '', desc: '', remarks: '' }])}
            sx={{ bgcolor: '#0284c7', textTransform: 'none', py: 0.25 }}
          >
            Add
          </Button>
        </Box>
        <TableContainer sx={{ border: '1px solid #e2e8f0', mb: 3 }}>
          <Table size="small">
            <TableHead sx={{ bgcolor: '#f8fafc' }}>
              <TableRow>
                <TableCell sx={{ width: 60 }}><b>S.NO</b></TableCell>
                <TableCell sx={{ width: 145 }}><b>DATE</b></TableCell>
                <TableCell><b>DESCRIPTION OF WORK &amp; RESULTS ACHIEVED</b></TableCell>
                <TableCell sx={{ width: 180 }}><b>REMARKS</b></TableCell>
                <TableCell sx={{ width: 48 }} />
              </TableRow>
            </TableHead>
            <TableBody>
              {dailyRows.map((r, i) => (
                <TableRow key={i}>
                  <TableCell>{i + 1}.</TableCell>
                  <TableCell>
                    <TextField
                      size="small"
                      placeholder="DD/MM/YYYY"
                      value={r.date || ''}
                      onChange={(e) => updateRow(i, 'date', e.target.value)}
                    />
                  </TableCell>
                  <TableCell>
                    <TextField
                      fullWidth
                      size="small"
                      value={r.desc || ''}
                      onChange={(e) => updateRow(i, 'desc', e.target.value)}
                    />
                  </TableCell>
                  <TableCell>
                    <TextField
                      fullWidth
                      size="small"
                      value={r.remarks || ''}
                      onChange={(e) => updateRow(i, 'remarks', e.target.value)}
                    />
                  </TableCell>
                  <TableCell>
                    <IconButton size="small" color="error" onClick={() => setDailyRows(dailyRows.filter((_, idx) => idx !== i))}>
                      <CloseIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>

        {/* DECLARATION & VERIFICATION INFORMATION */}
        <Paper variant="outlined" sx={{ p: 2.5, mb: 3, borderRadius: 2, bgcolor: '#f8fafc' }}>
          <Typography variant="subtitle2" fontWeight={700} color="#0f172a" sx={{ mb: 1 }}>
            Declaration &amp; Verification Information
          </Typography>
          <Typography variant="body2" sx={{ fontStyle: 'italic', color: '#475569', mb: 2 }}>
            &ldquo;I have personally monitored the activities of the scholar. I will take responsibility if any discrepancy is found.&rdquo;
          </Typography>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Paper variant="outlined" sx={{ p: 2, borderStyle: 'dashed', borderColor: '#cbd5e1', bgcolor: '#fff' }}>
                <Typography variant="caption" fontWeight={700} color="#0f172a" display="block" sx={{ mb: 0.5 }}>
                  Scholar Signature Placement
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Scholar Name: [ <b>{scholarName || user.name}</b> ]
                </Typography>
              </Paper>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Paper variant="outlined" sx={{ p: 2, borderStyle: 'dashed', borderColor: '#cbd5e1', bgcolor: '#fff' }}>
                <Typography variant="caption" fontWeight={700} color="#0f172a" display="block" sx={{ mb: 0.5 }}>
                  Supervisor Verification Placement
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Review signature and verification endorsement will be rendered dynamically after supervisor review.
                </Typography>
              </Paper>
            </Grid>
          </Grid>
        </Paper>

        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1.5, flexWrap: 'wrap' }}>
          <Button variant="outlined" onClick={() => onSave(buildPayload('DRAFT'))}>Save Draft</Button>
          <Button variant="contained" onClick={() => onSave(buildPayload('SUBMITTED_TO_SUPERVISOR'))} sx={{ bgcolor: '#0284c7' }}>
            Submit to Supervisor
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}
