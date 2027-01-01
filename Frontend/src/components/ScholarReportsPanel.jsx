import React, { useEffect, useState } from 'react';
import {
  Box, Paper, Typography, Button, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Chip, Alert, Grid, Tabs, Tab, TextField, Dialog,
  DialogTitle, DialogContent, DialogActions, Select, MenuItem, FormControl, InputLabel
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import VisibilityIcon from '@mui/icons-material/Visibility';
import { apiFetchReports, apiSaveReport, apiUpdateScholarStatus, apiSupCreateScholar, apiSupUpdateScholar, apiSupDeleteScholar } from '../api';
import { normName, samePerson, getCategoryChipSx } from '../nameUtils';
import { FLABS_DEPTS, ENT_DEPTS, MGMT_DEPTS } from '../scopeData';
import MonthlyReportForm from './MonthlyReportForm';
import DailyReportForm from './DailyReportForm';

const isDailyReport = (r) => (r?.report_type || 'MONTHLY').toUpperCase() === 'DAILY';

const NEXT_STATUS = {
  supervisor: { from: 'SUBMITTED_TO_SUPERVISOR', to: 'SUPERVISOR_APPROVED', label: 'Approve & Forward to HOD', roleTitle: 'Research Supervisor' },
  hod: { from: 'SUPERVISOR_APPROVED', to: 'HOD_APPROVED', label: 'Approve & Forward to Deputy Dean', roleTitle: 'Head of Department' },
  deputy_dean: { from: 'HOD_APPROVED', to: 'DEPUTY_DEAN_APPROVED', label: 'Approve & Forward to Dean', roleTitle: 'Deputy Dean Research' },
  dean: { from: 'DEPUTY_DEAN_APPROVED', to: 'VERIFIED', label: 'Verify & Final Approve', roleTitle: 'Dean' },
};

function getActionRule(role, report) {
  // Daily reports stop at Supervisor verification (skips HOD / Deputy Dean / Dean).
  if (isDailyReport(report)) {
    if (role === 'supervisor') {
      return {
        from: 'SUBMITTED_TO_SUPERVISOR',
        to: 'VERIFIED',
        label: 'Verify & Approve Daily Report',
        roleTitle: 'Research Supervisor',
      };
    }
    return null;
  }
  // Temporary rule: until FLABS Dean is appointed, FLABS Deputy Dean gives final VERIFIED approval.
  if (role === 'deputy_dean' && report?.business_unit === 'FLABS') {
    return {
      from: report.status === 'DEPUTY_DEAN_APPROVED' ? 'DEPUTY_DEAN_APPROVED' : 'HOD_APPROVED',
      to: 'VERIFIED',
      label: 'Verify & Final Approve',
      roleTitle: 'Deputy Dean Research',
    };
  }
  return NEXT_STATUS[role];
}

export default function ScholarReportsPanel({ user, scholars = [], statuses = [], onRefreshData }) {
  const [reports, setReports] = useState([]);
  const [tab, setTab] = useState(0);
  const [editingReport, setEditingReport] = useState(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [creatingNewDaily, setCreatingNewDaily] = useState(false);
  const [reviewReport, setReviewReport] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [statusEdits, setStatusEdits] = useState({});
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [schErr, setSchErr] = useState('');
  const [schModalOpen, setSchModalOpen] = useState(false);
  const [editSchId, setEditSchId] = useState(null);
  const [schNameF, setSchNameF] = useState('');
  const [schRegF, setSchRegF] = useState('');
  const [schDeptF, setSchDeptF] = useState('');
  const [schCatF, setSchCatF] = useState('Full-time');
  const [schYearF, setSchYearF] = useState(2026);
  const [schStatF, setSchStatF] = useState('Ongoing');
  const [deleteScholarTarget, setDeleteScholarTarget] = useState(null);

  const load = async () => {
    try {
      const data = await apiFetchReports();
      setReports(data);
    } catch (ex) {
      setErrMsg(ex.message || 'Failed to load reports.');
    }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    setReviewReport(null);
    setEditingReport(null);
    setCreatingNew(false);
    setCreatingNewDaily(false);
    setRemarks('');
    setErrMsg('');
  }, [user.role]);

  const statusMap = {};
  statuses.forEach((st) => {
    if (st.register_number) statusMap[String(st.register_number).trim().toUpperCase()] = st.current_status;
    if (st.scholar_name) statusMap[normName(st.scholar_name)] = st.current_status;
  });
  const getSt = (sc) => {
    if (statusEdits[sc.id] !== undefined) return statusEdits[sc.id];
    const reg = sc.register_number ? String(sc.register_number).trim().toUpperCase() : '';
    return (reg && statusMap[reg]) || statusMap[normName(sc.scholar_name)] || sc.status || 'Ongoing';
  };

  const myScholarRecord = scholars.find((s) => s.id === user.scholarRecordId || normName(s.scholar_name) === normName(user.name)) || {};
  const myAssignedScholars = user.role === 'supervisor'
    ? scholars.filter((s) => samePerson(s.supervisor_name, user.name))
    : [];

  const handleSaveScholarStatus = async (sc) => {
    setErrMsg('');
    const newVal = getSt(sc);
    try {
      await apiUpdateScholarStatus({
        register_number: sc.register_number || null,
        scholar_name: sc.scholar_name,
        supervisor_name: sc.supervisor_name || user.name,
        department: sc.department,
        business_unit: sc.business_unit,
        current_status: newVal,
      });
      if (onRefreshData) onRefreshData();
      setMsg(`Updated status for ${sc.scholar_name} to "${newVal}".`);
    } catch (ex) {
      setErrMsg(ex.message || 'Failed to update scholar status.');
    }
  };

  const openAddScholar = () => {
    setEditSchId(null);
    setSchErr('');
    setSchNameF(''); setSchRegF(''); setSchDeptF(user.department || '');
    setSchCatF('Full-time'); setSchYearF(2026); setSchStatF('Ongoing');
    setSchModalOpen(true);
  };

  const openEditScholar = (sc) => {
    setEditSchId(sc.id);
    setSchErr('');
    setSchNameF(sc.scholar_name || '');
    setSchRegF(sc.register_number || '');
    setSchDeptF(sc.department || user.department || '');
    setSchCatF(sc.category || 'Full-time');
    setSchYearF(sc.year_of_enrollment || sc.year || 2026);
    setSchStatF(getSt(sc));
    setSchModalOpen(true);
  };

  const handleSaveSupScholar = async (e) => {
    e.preventDefault();
    setSchErr('');
    setErrMsg('');
    const payload = {
      scholar_name: schNameF.trim(),
      register_number: schRegF.trim() || null,
      department: schDeptF.trim(),
      business_unit: user.group || 'FLABS',
      supervisor_name: user.name,
      category: schCatF,
      year_of_enrollment: Number(schYearF) || 2026,
      current_status: schStatF.trim() || 'Ongoing',
    };
    try {
      if (editSchId) {
        await apiSupUpdateScholar(editSchId, payload);
        setMsg(`Updated scholar "${payload.scholar_name}" across all tables.`);
      } else {
        await apiSupCreateScholar(payload);
        setMsg(`Added scholar "${payload.scholar_name}".`);
      }
      setSchModalOpen(false);
      if (onRefreshData) onRefreshData();
    } catch (ex) {
      setSchErr(ex.message || 'Failed to save scholar.');
    }
  };

  const handleDeleteSupScholar = (sc) => {
    setDeleteScholarTarget(sc);
  };

  const confirmDeleteSupScholar = async () => {
    if (!deleteScholarTarget) return;
    const sc = deleteScholarTarget;
    setErrMsg('');
    try {
      await apiSupDeleteScholar(sc.id);
      setDeleteScholarTarget(null);
      setMsg(`Deleted scholar "${sc.scholar_name}".`);
      if (onRefreshData) onRefreshData();
    } catch (ex) {
      setDeleteScholarTarget(null);
      setErrMsg(ex.message || 'Failed to delete scholar.');
    }
  };

  const handleSaveForm = async (payload) => {
    setErrMsg('');
    const trail = (payload.report_data?.auditTrail || []);
    const isDaily = isDailyReport(payload);
    if (payload.status === 'SUBMITTED_TO_SUPERVISOR') {
      trail.push({
        roleTitle: 'Research Scholar',
        actor: user.name,
        action: isDaily ? 'Submitted Daily Report — Attendance & Work Log' : 'Submitted Monthly Report cum Fellowship Claim Form',
        remarks: 'Submitted for Supervisor Review',
        transition: 'DRAFT → SUBMITTED_TO_SUPERVISOR',
        at: new Date().toLocaleString(),
      });
    }
    payload.report_data = { ...(payload.report_data || {}), auditTrail: trail };
    try {
      await apiSaveReport(payload);
      setCreatingNew(false);
      setCreatingNewDaily(false);
      setEditingReport(null);
      setMsg(
        payload.status === 'DRAFT'
          ? 'Draft saved!'
          : isDaily
          ? 'Daily report submitted to Supervisor!'
          : 'Monthly report submitted to Supervisor!'
      );
      await load();
    } catch (ex) {
      setErrMsg(ex.message || 'Failed to save report.');
    }
  };

  const openPdf = (dataUrl) => {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:application/pdf;base64,')) return;
    try {
      const [meta, b64] = dataUrl.split(',');
      const mime = (meta.match(/data:([^;]+)/) || [])[1] || 'application/pdf';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: mime });
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      return;
    } catch {
      // Fallback below
    }
    const win = window.open('', '_blank');
    if (win) {
      win.opener = null;
      win.document.write(`<iframe src="${escHtml(dataUrl)}" style="width:100%;height:100%;border:none;"></iframe>`);
      win.document.close();
    }
  };

  const escHtml = (val) =>
    String(val ?? '—')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const generateOfficialPdf = (r) => {
    const rd = r.report_data || {};
    const trail = rd.auditTrail || [];
    const renderHtmlTable = (title, headers, rows, mapper) => {
      if (!rows || rows.length === 0) return '';
      const head = headers.map((h) => `<th>${escHtml(h)}</th>`).join('');
      const body = rows
        .map((row, idx) => `<tr><td>${idx + 1}</td>${mapper(row).map((c) => `<td>${escHtml(c || '—')}</td>`).join('')}</tr>`)
        .join('');
      return `<div class="bar">${escHtml(title)}</div><table><thead><tr><th>S.No</th>${head}</tr></thead><tbody>${body}</tbody></table>`;
    };
    const win = window.open('', '_blank');
    if (!win) return;
    win.opener = null;
    if (isDailyReport(r)) {
      win.document.write(`
        <html><head><title>Daily Report - ${escHtml(r.scholar_name)}</title>
        <style>body{font-family:Arial,sans-serif;padding:28px;color:#0f172a} h2{margin:0} table{width:100%;border-collapse:collapse;margin:12px 0} td,th{border:1px solid #cbd5e1;padding:7px;font-size:12px;text-align:left} th{background:#f8fafc} .bar{background:#0284c7;color:#fff;padding:6px 10px;font-weight:700;font-size:13px;margin-top:14px} .trail{border-left:3px solid #0284c7;padding:8px 12px;margin:8px 0;background:#f8fafc;font-size:12px} .decl{border:1px solid #cbd5e1;padding:12px;margin-top:14px;background:#f8fafc;font-size:12px}</style>
        </head><body>
        <center><h2>SRM INSTITUTE OF SCIENCE AND TECHNOLOGY</h2><p><b>DAILY REPORT — RESEARCH SCHOLAR ATTENDANCE &amp; WORK LOG</b><br/>For the month of: <b>${escHtml(r.month_year)}</b> | Period: <b>${escHtml(r.period || '—')}</b> | Status: <b>${escHtml(r.status)}</b></p></center>
        <div class="bar">SCHOLAR &amp; SUPERVISOR DETAILS</div>
        <table>
          <tr><td style="width:35%"><b>Name of the Scholar</b></td><td>${escHtml(r.scholar_name)}</td></tr>
          <tr><td><b>Name of the Supervisor</b></td><td>${escHtml(r.supervisor_name || '—')}</td></tr>
          <tr><td><b>Name of the Department</b></td><td>${escHtml(r.department || '—')}</td></tr>
          <tr><td><b>Name of the Institution</b></td><td>${escHtml(rd.institution || 'SRM Institute of Science & Technology, Ramapuram')}</td></tr>
          <tr><td><b>Date of Joining</b></td><td>${escHtml(rd.joiningDate || '—')}</td></tr>
          <tr><td><b>Reporting person</b></td><td>${escHtml(rd.reportingPerson || r.supervisor_name || '—')}</td></tr>
          <tr><td><b>Daily report Date Range</b></td><td>From: ${escHtml(rd.rangeFrom || '—')} &nbsp; To: ${escHtml(rd.rangeTo || '—')}</td></tr>
          <tr><td><b>Title of the PhD work</b></td><td>${escHtml(rd.phdTitle || '—')}</td></tr>
        </table>
        ${renderHtmlTable('Daily Work Report Log for the Month', ['Date', 'Description of Work & Results Achieved', 'Remarks'], rd.dailyRows, (x) => [x.date, x.desc, x.remarks])}
        <div class="decl"><b>Declaration &amp; Verification Information</b><br/><i>"I have personally monitored the activities of the scholar. I will take responsibility if any discrepancy is found."</i><br/><br/>Scholar: <b>${escHtml(r.scholar_name)}</b> &nbsp;&nbsp;|&nbsp;&nbsp; Supervisor: <b>${escHtml(r.supervisor_name || '—')}</b></div>
        <div class="bar">APPROVAL &amp; AUDIT TRAIL</div>
        ${trail.map((t) => `<div class="trail"><b>${escHtml(t.roleTitle)} — ${escHtml(t.actor)}</b><br/>${escHtml(t.action)} · Remarks: <i>${escHtml(t.remarks || '—')}</i><br/><small>${escHtml(t.at)} | ${escHtml(t.transition)}</small></div>`).join('')}
        <script>window.print();</script></body></html>
      `);
      win.document.close();
      return;
    }
    win.document.write(`
      <html><head><title>Monthly Report - ${escHtml(r.scholar_name)}</title>
      <style>body{font-family:Arial,sans-serif;padding:28px;color:#0f172a} h2{margin:0} table{width:100%;border-collapse:collapse;margin:12px 0} td,th{border:1px solid #cbd5e1;padding:7px;font-size:12px;text-align:left} th{background:#f8fafc} .bar{background:#0284c7;color:#fff;padding:6px 10px;font-weight:700;font-size:13px;margin-top:14px} .trail{border-left:3px solid #0284c7;padding:8px 12px;margin:8px 0;background:#f8fafc;font-size:12px}</style>
      </head><body>
      <center><h2>SRM INSTITUTE OF SCIENCE AND TECHNOLOGY</h2><p>Monthly Report Cum Fellowship Claim Form — <b>${escHtml(r.month_year)}</b> (${escHtml(r.period || '')}) | Status: <b>${escHtml(r.status)}</b></p></center>
      <div class="bar">A. SCHOLAR DETAILS</div>
      <table>
        <tr><td style="width:22%"><b>Scholar Name</b></td><td style="width:28%">${escHtml(r.scholar_name)}</td><td style="width:22%"><b>Register No</b></td><td style="width:28%">${escHtml(r.register_number || '—')}</td></tr>
        <tr><td><b>Expansion of Initial</b></td><td>${escHtml(rd.expansion || '—')}</td><td><b>Date of PhD Registration</b></td><td>${escHtml(rd.regDate || '—')}</td></tr>
        <tr><td><b>Supervisor</b></td><td>${escHtml(r.supervisor_name || '—')}</td><td><b>Department</b></td><td>${escHtml(r.department || '—')}</td></tr>
        <tr><td><b>PhD Title</b></td><td colspan="3">${escHtml(rd.phdTitle || '—')}</td></tr>
        <tr><td><b>Funded Project / JRF / SRF?</b></td><td>${escHtml(rd.fundedYn || 'NO')}</td><td><b>Funding Agency / Project Title</b></td><td>${escHtml(rd.fundedDetails || '—')}</td></tr>
      </table>
      <div class="bar">B. COURSE WORK &amp; PUBLICATION DETAILS</div>
      <table>
        <tr><td style="width:25%"><b>Coursework Allotted</b></td><td style="width:25%">${escHtml(rd.cwAllotted ?? 4)}</td><td style="width:25%"><b>Coursework Completed</b></td><td style="width:25%">${escHtml(rd.cwCompleted ?? 0)}</td></tr>
        <tr><td><b>Comprehensive Viva Completed?</b></td><td>${escHtml(rd.vivaYn || 'NO')}</td><td><b>Viva Date</b></td><td>${escHtml(rd.vivaDate || '—')}</td></tr>
        <tr><td><b>Scopus ID</b></td><td>${escHtml(rd.scopusId || '—')}</td><td><b>ORCID ID</b></td><td>${escHtml(rd.orcidId || '—')}</td></tr>
        <tr><td><b>Scopus linked to ORCID?</b></td><td>${escHtml(rd.scopusLinked || 'YES')}</td><td><b>Conference Publications</b></td><td>${escHtml(rd.confPubsCount ?? 0)}</td></tr>
        <tr><td><b>Journal Pubs (Scopus / WoS / SCI / Others)</b></td><td colspan="3">Scopus: <b>${escHtml(rd.jScopus ?? 0)}</b> &nbsp;|&nbsp; WoS: <b>${escHtml(rd.jWos ?? 0)}</b> &nbsp;|&nbsp; SCI: <b>${escHtml(rd.jSci ?? 0)}</b> &nbsp;|&nbsp; Others: <b>${escHtml(rd.jOthers ?? 0)}</b></td></tr>
        <tr><td><b>Non-Indexed Pubs</b></td><td>${escHtml(rd.nonIndexed ?? 0)}</td><td><b>Probable Thesis Submission</b></td><td>${escHtml(rd.thesisDate || '—')}</td></tr>
      </table>
      <div class="bar">C. FELLOWSHIP &amp; WORK PROGRESS</div>
      <table>
        <tr><td style="width:30%"><b>Fellowship per Month</b></td><td>Rs. ${escHtml(rd.fellowshipAmt || '31,000')}</td></tr>
        <tr><td><b>Fellowship Received From</b></td><td>${escHtml(rd.fellowshipFrom || '—')}</td></tr>
        <tr><td><b>Was Fellowship Revised?</b></td><td>${escHtml(rd.fellowshipRevised || 'NO')}${rd.revisedAmt ? ` (${escHtml(rd.revisedAmt)})` : ''}</td></tr>
        <tr><td><b>Research Progress</b></td><td>${escHtml(rd.researchProgress || '—')}</td></tr>
        <tr><td><b>Academic Workload</b></td><td>${escHtml(rd.academicWorkloadText || '—')}</td></tr>
        <tr><td><b>Specific Outcomes</b></td><td>${escHtml(rd.specificOutcomes || '—')}</td></tr>
      </table>
      ${renderHtmlTable('(A) Academic Work Load for Current Semester', ['Year', 'Course Handled', 'Branch/Sem/Sec', 'Theory/Lab', 'Role', 'Hrs/Wk'], rd.workloadRows, (x) => [x.year, x.course, x.branch, x.type, x.role, x.hrs])}
      ${renderHtmlTable('(B) Conference Publications after PhD Registration', ['Title', 'Authors', 'Conference', 'Organized By', 'Publisher/ISBN', 'Month & Year', 'Proof'], rd.confRows, (x) => [x.title, x.authors, x.conf, x.org, x.pub, x.my, x.proofName || (x.proofDataUrl ? 'PDF Attached' : '—')])}
      ${renderHtmlTable('(C) Journal Publications after PhD Registration', ['Title', 'Authors', 'Journal Details', 'Indexed In', 'Quartile', 'ISSN / Date', 'Status', 'Proof'], rd.journalRows, (x) => [x.title, x.authors, x.journal, x.indexed, x.quartile, x.issn, x.status, x.proofName || (x.proofDataUrl ? 'PDF Attached' : '—')])}
      ${renderHtmlTable('(D) Patent Publications after PhD Registration', ['Title', 'Inventor', 'Applicant', 'App. No', 'Month & Year', 'Status', 'Proof'], rd.patentRows, (x) => [x.title, x.inventor, x.applicant, x.appNo, x.my, x.status, x.proofName || (x.proofDataUrl ? 'PDF Attached' : '—')])}
      ${renderHtmlTable('Daily Work Report Log for the Month', ['Date', 'Description of Work & Results Achieved', 'Remarks'], rd.dailyRows, (x) => [x.date, x.desc, x.remarks])}
      <div class="bar">APPROVAL &amp; AUDIT TRAIL</div>
      ${trail.map((t) => `<div class="trail"><b>${escHtml(t.roleTitle)} — ${escHtml(t.actor)}</b><br/>${escHtml(t.action)} · Remarks: <i>${escHtml(t.remarks || '—')}</i><br/><small>${escHtml(t.at)} | ${escHtml(t.transition)}</small></div>`).join('')}
      <script>window.print();</script></body></html>
    `);
    win.document.close();
  };

  if (creatingNewDaily || (editingReport && isDailyReport(editingReport))) {
    return (
      <Box>
        {errMsg && <Alert severity="error" sx={{ maxWidth: 1050, mx: 'auto', mb: 2 }} onClose={() => setErrMsg('')}>{errMsg}</Alert>}
        <DailyReportForm
          user={user}
          scholarRecord={myScholarRecord}
          initialReport={editingReport}
          onBack={() => { setErrMsg(''); setCreatingNewDaily(false); setEditingReport(null); }}
          onSave={handleSaveForm}
        />
      </Box>
    );
  }

  if (creatingNew || editingReport) {
    return (
      <Box>
        {errMsg && <Alert severity="error" sx={{ maxWidth: 1050, mx: 'auto', mb: 2 }} onClose={() => setErrMsg('')}>{errMsg}</Alert>}
        <MonthlyReportForm
          user={user}
          scholarRecord={myScholarRecord}
          initialReport={editingReport}
          onBack={() => { setErrMsg(''); setCreatingNew(false); setEditingReport(null); }}
          onSave={handleSaveForm}
        />
      </Box>
    );
  }

  // FULL-PAGE REVIEW VIEW (Supervisor / HOD / Deputy Dean / Dean / Scholar View Report)
  if (reviewReport) {
    const rd = reviewReport.report_data || {};
    const actionRule = getActionRule(user.role, reviewReport);
    const canAct = actionRule && reviewReport.status === actionRule.from;
    const trail = rd.auditTrail || [];
    const allProofs = [
      ...(rd.confRows || []).filter((x) => x.proofDataUrl).map((x) => ({ label: `Conf: ${x.title}`, url: x.proofDataUrl })),
      ...(rd.journalRows || []).filter((x) => x.proofDataUrl).map((x) => ({ label: `Journal: ${x.title}`, url: x.proofDataUrl })),
      ...(rd.patentRows || []).filter((x) => x.proofDataUrl).map((x) => ({ label: `Patent: ${x.title}`, url: x.proofDataUrl })),
    ];

    const handleDecision = async (nextSt, actionDesc) => {
      setErrMsg('');
      const newTrail = [
        ...trail,
        {
          roleTitle: actionRule.roleTitle,
          actor: user.name,
          action: actionDesc,
          remarks: remarks || 'Approved',
          transition: `${reviewReport.status} → ${nextSt}`,
          at: new Date().toLocaleString(),
        },
      ];
      try {
        await apiSaveReport({ ...reviewReport, status: nextSt, report_data: { ...rd, auditTrail: newTrail } });
        await load();
        setReviewReport(null);
        setRemarks('');
        setMsg(`Report updated to ${nextSt}.`);
      } catch (ex) {
        setErrMsg(ex.message || 'Failed to update report status.');
      }
    };

    const Bar = ({ t }) => <Box sx={{ bgcolor: '#0284c7', color: '#fff', px: 2, py: 0.8, fontWeight: 700, fontSize: 13, mt: 2 }}>{t}</Box>;
    const Dark = ({ t }) => <Box sx={{ bgcolor: '#0f294a', color: '#fff', px: 2, py: 0.8, fontWeight: 700, fontSize: 13, mt: 2 }}>{t}</Box>;

    return (
      <Box sx={{ maxWidth: 1050, mx: 'auto', pb: 5 }}>
        {errMsg && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setErrMsg('')}>{errMsg}</Alert>}
        <Paper elevation={0} sx={{ p: 1.5, mb: 2, border: '1px solid #e2e8f0', borderRadius: 2, display: 'flex', alignItems: 'center', gap: 2 }}>
          <Button startIcon={<ArrowBackIcon />} variant="outlined" size="small" onClick={() => { setErrMsg(''); setReviewReport(null); }}>Back</Button>
          <Typography variant="body2"><b>{reviewReport.scholar_name}</b> — {reviewReport.month_year}</Typography>
          <Chip label={reviewReport.status} size="small" color={reviewReport.status === 'VERIFIED' ? 'success' : 'warning'} />
          {reviewReport.status === 'VERIFIED' && (
            <Button size="small" variant="contained" color="success" startIcon={<PictureAsPdfIcon />} onClick={() => generateOfficialPdf(reviewReport)} sx={{ ml: 'auto' }}>
              Generate PDF
            </Button>
          )}
        </Paper>

        {canAct && (
          <Paper elevation={0} sx={{ p: 2.5, mb: 2, border: '1px solid #e2e8f0', borderRadius: 2 }}>
            <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>{actionRule.roleTitle} Remarks / Recommendation:</Typography>
            <TextField fullWidth multiline rows={2} placeholder="Enter verification remarks and recommendations..." value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </Paper>
        )}

        <Paper elevation={0} sx={{ p: 3, border: '1px solid #e2e8f0', borderRadius: 2.5 }}>
          <Box sx={{ textAlign: 'center', mb: 2 }}>
            <Typography variant="h6" fontWeight={800}>SRM INSTITUTE OF SCIENCE AND TECHNOLOGY</Typography>
            <Chip
              label={
                isDailyReport(reviewReport)
                  ? `DAILY REPORT — RESEARCH SCHOLAR ATTENDANCE & WORK LOG — ${reviewReport.month_year}`
                  : `MONTHLY REPORT CUM FELLOWSHIP CLAIM FORM — ${reviewReport.month_year}`
              }
              sx={{ mt: 1, fontWeight: 700, bgcolor: '#eff6ff', color: '#1e3a8a' }}
            />
            <Typography variant="body2" component="div" sx={{ mt: 1 }}>Period: <b>{reviewReport.period}</b> | Status: <Chip label={reviewReport.status} size="small" /></Typography>
          </Box>

          {isDailyReport(reviewReport) ? (
            <>
              <Bar t="SCHOLAR & SUPERVISOR DETAILS" />
              <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
                <TableBody>
                  <TableRow><TableCell sx={{ width: '35%', fontWeight: 600 }}>Name of the Scholar</TableCell><TableCell><b>{reviewReport.scholar_name}</b></TableCell></TableRow>
                  <TableRow><TableCell sx={{ fontWeight: 600 }}>Name of the Supervisor</TableCell><TableCell><b>{reviewReport.supervisor_name || '—'}</b></TableCell></TableRow>
                  <TableRow><TableCell sx={{ fontWeight: 600 }}>Name of the Department</TableCell><TableCell>{reviewReport.department || '—'}</TableCell></TableRow>
                  <TableRow><TableCell sx={{ fontWeight: 600 }}>Name of the Institution</TableCell><TableCell>{rd.institution || 'SRM Institute of Science & Technology, Ramapuram'}</TableCell></TableRow>
                  <TableRow><TableCell sx={{ fontWeight: 600 }}>Date of Joining</TableCell><TableCell>{rd.joiningDate || '—'}</TableCell></TableRow>
                  <TableRow><TableCell sx={{ fontWeight: 600 }}>Reporting person</TableCell><TableCell>{rd.reportingPerson || reviewReport.supervisor_name || '—'}</TableCell></TableRow>
                  <TableRow><TableCell sx={{ fontWeight: 600 }}>Daily report Date Range</TableCell><TableCell>From: <b>{rd.rangeFrom || '—'}</b> &nbsp; To: <b>{rd.rangeTo || '—'}</b></TableCell></TableRow>
                  <TableRow><TableCell sx={{ fontWeight: 600 }}>Title of the PhD work</TableCell><TableCell>{rd.phdTitle || '—'}</TableCell></TableRow>
                </TableBody>
              </Table>

              <Dark t="Daily Work Report Log for the Month" />
              <TableContainer sx={{ border: '1px solid #e2e8f0' }}>
                <Table size="small">
                  <TableHead sx={{ bgcolor: '#f8fafc' }}>
                    <TableRow>
                      <TableCell><b>S.NO</b></TableCell><TableCell><b>DATE</b></TableCell>
                      <TableCell><b>DESCRIPTION OF WORK &amp; RESULTS ACHIEVED</b></TableCell><TableCell><b>REMARKS</b></TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(rd.dailyRows || []).length === 0 ? (
                      <TableRow><TableCell colSpan={4} align="center" sx={{ color: 'text.secondary' }}>No daily log entries.</TableCell></TableRow>
                    ) : (rd.dailyRows || []).map((dl, i) => (
                      <TableRow key={i}>
                        <TableCell>{i + 1}</TableCell><TableCell>{dl.date || '—'}</TableCell>
                        <TableCell>{dl.desc || '—'}</TableCell><TableCell>{dl.remarks || '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              <Paper variant="outlined" sx={{ p: 2, mt: 2, bgcolor: '#f8fafc' }}>
                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 0.5 }}>Declaration &amp; Verification Information</Typography>
                <Typography variant="body2" sx={{ fontStyle: 'italic', color: '#475569' }}>
                  &ldquo;I have personally monitored the activities of the scholar. I will take responsibility if any discrepancy is found.&rdquo;
                </Typography>
              </Paper>
            </>
          ) : (
            <>
          <Bar t="A. SCHOLAR DETAILS" />
          <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
            <TableBody>
              <TableRow><TableCell sx={{ width: '35%', fontWeight: 600 }}>1. Name of Research Scholar</TableCell><TableCell>{reviewReport.scholar_name}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>2. Expansion of Initial</TableCell><TableCell>{rd.expansion || '—'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>3. Date of PhD Registration</TableCell><TableCell>{rd.regDate || '—'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>4. Supervisor</TableCell><TableCell>{reviewReport.supervisor_name || '—'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>5. Department</TableCell><TableCell>{reviewReport.department || '—'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>6. Title of PhD Work</TableCell><TableCell>{rd.phdTitle || '—'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>7. Funded Project / JRF / SRF?</TableCell><TableCell>{rd.fundedYn || 'NO'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>7A. Funding Agency / Project Title</TableCell><TableCell>{rd.fundedDetails || '—'}</TableCell></TableRow>
            </TableBody>
          </Table>

          <Bar t="B. COURSEWORK & PUBLICATION DETAILS" />
          <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
            <TableBody>
              <TableRow><TableCell sx={{ width: '35%', fontWeight: 600 }}>8. Coursework Allotted / Completed</TableCell><TableCell>{rd.cwAllotted ?? 4} / {rd.cwCompleted ?? 0}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>10. Comprehensive Viva Completed?</TableCell><TableCell>{rd.vivaYn || 'NO'}{rd.vivaDate ? ` (${rd.vivaDate})` : ''}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>11. Scopus ID / ORCID ID</TableCell><TableCell>{rd.scopusId || '—'} / {rd.orcidId || '—'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>13. Scopus linked to ORCID?</TableCell><TableCell>{rd.scopusLinked || 'YES'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>14. Conference Publications</TableCell><TableCell>{rd.confPubsCount ?? 0}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>15. Journal Pubs (Scopus/WoS/SCI/Others)</TableCell><TableCell>{rd.jScopus ?? 0} / {rd.jWos ?? 0} / {rd.jSci ?? 0} / {rd.jOthers ?? 0}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>16. Non-Indexed Pubs</TableCell><TableCell>{rd.nonIndexed ?? 0}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>17. Probable Thesis Submission Month/Year</TableCell><TableCell>{rd.thesisDate || '—'}</TableCell></TableRow>
            </TableBody>
          </Table>

          <Bar t="C. FELLOWSHIP DETAILS & WORK PROGRESS" />
          <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
            <TableBody>
              <TableRow><TableCell sx={{ width: '35%', fontWeight: 600 }}>18. Fellowship per Month</TableCell><TableCell>₹{rd.fellowshipAmt || '31,000'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>19. Fellowship Received From</TableCell><TableCell>{rd.fellowshipFrom || '—'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>20. Was Fellowship Revised?</TableCell><TableCell>{rd.fellowshipRevised || 'NO'}{rd.revisedAmt ? ` (${rd.revisedAmt})` : ''}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>21A. Research Progress</TableCell><TableCell>{rd.researchProgress || rd.work_summary || '—'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>21B. Academic Workload</TableCell><TableCell>{rd.academicWorkloadText || '—'}</TableCell></TableRow>
              <TableRow><TableCell sx={{ fontWeight: 600 }}>22. Specific Outcomes</TableCell><TableCell>{rd.specificOutcomes || '—'}</TableCell></TableRow>
            </TableBody>
          </Table>

          <Dark t="(A) Academic Work Load for Current Semester" />
          <TableContainer sx={{ border: '1px solid #e2e8f0' }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: '#f8fafc' }}>
                <TableRow>
                  <TableCell><b>S.NO</b></TableCell><TableCell><b>YEAR</b></TableCell><TableCell><b>COURSE HANDLED</b></TableCell>
                  <TableCell><b>BRANCH/SEM/SEC</b></TableCell><TableCell><b>THEORY/LAB</b></TableCell><TableCell><b>ROLE</b></TableCell><TableCell><b>HRS/WK</b></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(rd.workloadRows || []).length === 0 ? (
                  <TableRow><TableCell colSpan={7} align="center" sx={{ color: 'text.secondary' }}>No academic workload entries.</TableCell></TableRow>
                ) : (rd.workloadRows || []).map((w, i) => (
                  <TableRow key={i}>
                    <TableCell>{i + 1}</TableCell><TableCell>{w.year || '—'}</TableCell><TableCell>{w.course || '—'}</TableCell>
                    <TableCell>{w.branch || '—'}</TableCell><TableCell>{w.type || '—'}</TableCell><TableCell>{w.role || '—'}</TableCell><TableCell>{w.hrs || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <Dark t="(B) Conference Publications after PhD Registration" />
          <TableContainer sx={{ border: '1px solid #e2e8f0' }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: '#f8fafc' }}>
                <TableRow>
                  <TableCell><b>S.NO</b></TableCell><TableCell><b>TITLE</b></TableCell><TableCell><b>AUTHORS</b></TableCell>
                  <TableCell><b>CONFERENCE</b></TableCell><TableCell><b>ORGANIZED BY</b></TableCell><TableCell><b>PUBLISHER/ISBN</b></TableCell>
                  <TableCell><b>MONTH &amp; YEAR</b></TableCell><TableCell><b>PROOF</b></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(rd.confRows || []).length === 0 ? (
                  <TableRow><TableCell colSpan={8} align="center" sx={{ color: 'text.secondary' }}>No conference publication entries.</TableCell></TableRow>
                ) : (rd.confRows || []).map((c, i) => (
                  <TableRow key={i}>
                    <TableCell>{i + 1}</TableCell><TableCell>{c.title || '—'}</TableCell><TableCell>{c.authors || '—'}</TableCell>
                    <TableCell>{c.conf || '—'}</TableCell><TableCell>{c.org || '—'}</TableCell><TableCell>{c.pub || '—'}</TableCell>
                    <TableCell>{c.my || '—'}</TableCell>
                    <TableCell>{c.proofDataUrl ? <Button size="small" variant="outlined" startIcon={<PictureAsPdfIcon />} onClick={() => openPdf(c.proofDataUrl)}>View PDF</Button> : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <Dark t="(C) Journal Publications after PhD Registration" />
          <TableContainer sx={{ border: '1px solid #e2e8f0' }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: '#f8fafc' }}>
                <TableRow>
                  <TableCell><b>S.NO</b></TableCell><TableCell><b>TITLE</b></TableCell><TableCell><b>AUTHORS</b></TableCell>
                  <TableCell><b>JOURNAL DETAILS</b></TableCell><TableCell><b>INDEXED IN</b></TableCell><TableCell><b>QUARTILE</b></TableCell>
                  <TableCell><b>ISSN / DATE</b></TableCell><TableCell><b>STATUS</b></TableCell><TableCell><b>PROOF</b></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(rd.journalRows || []).length === 0 ? (
                  <TableRow><TableCell colSpan={9} align="center" sx={{ color: 'text.secondary' }}>No journal publication entries.</TableCell></TableRow>
                ) : (rd.journalRows || []).map((j, i) => (
                  <TableRow key={i}>
                    <TableCell>{i + 1}</TableCell><TableCell>{j.title || '—'}</TableCell><TableCell>{j.authors || '—'}</TableCell>
                    <TableCell>{j.journal || '—'}</TableCell><TableCell>{j.indexed || '—'}</TableCell><TableCell>{j.quartile || '—'}</TableCell>
                    <TableCell>{j.issn || '—'}</TableCell><TableCell>{j.status || '—'}</TableCell>
                    <TableCell>{j.proofDataUrl ? <Button size="small" variant="outlined" startIcon={<PictureAsPdfIcon />} onClick={() => openPdf(j.proofDataUrl)}>View PDF</Button> : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <Dark t="(D) Patent Publications after PhD Registration" />
          <TableContainer sx={{ border: '1px solid #e2e8f0' }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: '#f8fafc' }}>
                <TableRow>
                  <TableCell><b>S.NO</b></TableCell><TableCell><b>TITLE</b></TableCell><TableCell><b>INVENTOR</b></TableCell>
                  <TableCell><b>APPLICANT</b></TableCell><TableCell><b>APP. NO</b></TableCell><TableCell><b>MONTH &amp; YEAR</b></TableCell>
                  <TableCell><b>STATUS</b></TableCell><TableCell><b>PROOF</b></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(rd.patentRows || []).length === 0 ? (
                  <TableRow><TableCell colSpan={8} align="center" sx={{ color: 'text.secondary' }}>No patent entries.</TableCell></TableRow>
                ) : (rd.patentRows || []).map((pt, i) => (
                  <TableRow key={i}>
                    <TableCell>{i + 1}</TableCell><TableCell>{pt.title || '—'}</TableCell><TableCell>{pt.inventor || '—'}</TableCell>
                    <TableCell>{pt.applicant || '—'}</TableCell><TableCell>{pt.appNo || '—'}</TableCell><TableCell>{pt.my || '—'}</TableCell>
                    <TableCell>{pt.status || '—'}</TableCell>
                    <TableCell>{pt.proofDataUrl ? <Button size="small" variant="outlined" startIcon={<PictureAsPdfIcon />} onClick={() => openPdf(pt.proofDataUrl)}>View PDF</Button> : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <Dark t="Daily Work Report Log for the Month" />
          <TableContainer sx={{ border: '1px solid #e2e8f0' }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: '#f8fafc' }}>
                <TableRow>
                  <TableCell><b>S.NO</b></TableCell><TableCell><b>DATE</b></TableCell>
                  <TableCell><b>DESCRIPTION OF WORK &amp; RESULTS ACHIEVED</b></TableCell><TableCell><b>REMARKS</b></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(rd.dailyRows || []).length === 0 ? (
                  <TableRow><TableCell colSpan={4} align="center" sx={{ color: 'text.secondary' }}>No daily log entries.</TableCell></TableRow>
                ) : (rd.dailyRows || []).map((dl, i) => (
                  <TableRow key={i}>
                    <TableCell>{i + 1}</TableCell><TableCell>{dl.date || '—'}</TableCell>
                    <TableCell>{dl.desc || '—'}</TableCell><TableCell>{dl.remarks || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          {!isDailyReport(reviewReport) && allProofs.length > 0 && (
            <Box sx={{ mt: 2 }}>
              <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>Uploaded Proof Certificates (PDF)</Typography>
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                {allProofs.map((p, i) => (
                  <Button key={i} size="small" variant="outlined" startIcon={<PictureAsPdfIcon />} onClick={() => openPdf(p.url)}>{p.label}</Button>
                ))}
              </Box>
            </Box>
          )}
            </>
          )}

          <Dark t="Approval & Audit Trail" />
          <Box sx={{ border: '1px solid #e2e8f0', p: 1.5 }}>
            {trail.length === 0 ? (
              <Typography variant="body2" color="text.secondary">Submitted for review.</Typography>
            ) : trail.map((t, i) => (
              <Paper key={i} variant="outlined" sx={{ p: 1.5, mb: 1, borderLeft: '4px solid #0284c7', bgcolor: '#f8fafc' }}>
                <Typography variant="subtitle2" fontWeight={700}>{t.roleTitle} — {t.actor}</Typography>
                <Typography variant="body2">{t.action} · Remarks: <i>{t.remarks}</i></Typography>
                <Typography variant="caption" color="text.secondary">{t.at} | {t.transition}</Typography>
              </Paper>
            ))}
          </Box>

          {canAct && (
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1.5, mt: 3 }}>
              <Button variant="contained" color="success" startIcon={<CheckIcon />} onClick={() => handleDecision(actionRule.to, actionRule.label)}>
                {actionRule.label}
              </Button>
              <Button variant="contained" color="error" startIcon={<CloseIcon />} onClick={() => handleDecision('RETURNED_TO_SCHOLAR', 'Returned to Scholar')}>
                Reject &amp; Return
              </Button>
            </Box>
          )}
        </Paper>
      </Box>
    );
  }

  const visibleReports = reports.filter((r) => {
    const isDaily = (r.report_type || 'MONTHLY').toUpperCase() !== 'MONTHLY';
    if (tab === 0 && isDaily) return false;
    if (tab === 1 && !isDaily) return false;
    if (user.role === 'scholar') return r.scholar_name === user.name || (Boolean(user.registerNumber) && r.register_number === user.registerNumber);
    if (user.role === 'supervisor') return samePerson(r.supervisor_name, user.name);
    if (isDaily) return false;
    if (user.role === 'hod') {
      if (user.group === 'E&T' && user.department === 'CHEM' && (user.email || '').toLowerCase() === 'helenp@srmist.edu.in') {
        return false;
      }
      return r.business_unit === user.group && (!user.department || r.department === user.department);
    }
    if (['dean', 'deputy_dean', 'rd_coordinator'].includes(user.role)) return r.business_unit === user.group;
    return true;
  });

  const latestVerified = user.role === 'scholar'
    ? reports.find((r) => (r.scholar_name === user.name || (Boolean(user.registerNumber) && r.register_number === user.registerNumber)) && r.status === 'VERIFIED' && (tab === 1 ? isDailyReport(r) : !isDailyReport(r)))
    : null;
  const hasVerifiedDaily = user.role === 'scholar'
    && reports.some((r) => (r.scholar_name === user.name || (Boolean(user.registerNumber) && r.register_number === user.registerNumber)) && r.status === 'VERIFIED' && isDailyReport(r));
  const supDeptOptions = user.group === 'E&T' ? ENT_DEPTS : user.group === 'Management' ? MGMT_DEPTS : user.group === 'B.Arch' ? ['Architecture'] : FLABS_DEPTS;
  const effectiveSupDepts = schDeptF && !supDeptOptions.includes(schDeptF) ? [schDeptF, ...supDeptOptions] : supDeptOptions;

  return (
    <Box>
      {user.role === 'scholar' && latestVerified && (
        <Paper elevation={0} sx={{ p: 2, mb: 2.5, bgcolor: '#f0fdf4', border: '1px solid #86efac', borderRadius: 2.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
          <Box>
            <Chip
              label={isDailyReport(latestVerified) ? '🎉 DAILY REPORT VERIFIED' : '🎉 FELLOWSHIP CLAIM VERIFIED'}
              size="small"
              sx={{ bgcolor: '#dcfce7', color: '#166534', fontWeight: 700, mb: 0.5 }}
            />
            <Typography variant="subtitle1" fontWeight={700} color="#14532d">
              Your {isDailyReport(latestVerified) ? 'Daily Report' : 'Monthly Report'} for {latestVerified.month_year} has been verified and approved.
            </Typography>
            <Typography variant="caption" color="#166534">
              {isDailyReport(latestVerified) ? 'Status: VERIFIED BY SUPERVISOR' : 'Status: VERIFIED & APPROVED FOR DISBURSEMENT'}
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button variant="outlined" size="small" onClick={() => setReviewReport(latestVerified)}>View Report</Button>
            <Button variant="contained" size="small" color="success" startIcon={<PictureAsPdfIcon />} onClick={() => generateOfficialPdf(latestVerified)}>
              Generate PDF
            </Button>
          </Box>
        </Paper>
      )}

      {user.role === 'scholar' && (
        <Paper elevation={0} sx={{ p: 3, mb: 2.5, borderRadius: 2.5, border: '1px solid #e2e8f0', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 2 }}>
          <Box>
            <Chip
              label={`${myScholarRecord.category || 'Full-time'} PhD Research Scholar`}
              size="small"
              sx={{ ...getCategoryChipSx(myScholarRecord.category), mb: 1 }}
            />
            <Typography variant="h5" fontWeight={800} color="#0f294a">{user.name}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Reg No: <b>{user.registerNumber || myScholarRecord.register_number || '—'}</b> · Dept: <b>{user.department || myScholarRecord.department || '—'}</b> · Supervisor: <b>{myScholarRecord.supervisor_name || '—'}</b>
            </Typography>
            <Chip label={`CURRENT STATUS: ${getSt(myScholarRecord)}`} size="small" sx={{ bgcolor: '#dcfce7', color: '#166534', fontWeight: 700 }} />
          </Box>
          <Paper variant="outlined" sx={{ p: 2, minWidth: 240, bgcolor: '#f8fafc' }}>
            <Typography variant="caption" fontWeight={700} color="text.secondary">REGISTRATION &amp; FUNDING</Typography>
            <Typography variant="body2" sx={{ mt: 0.5 }}>Enrolled: <b>{myScholarRecord.year_of_enrollment || myScholarRecord.year || '2026'}</b></Typography>
            <Typography variant="body2">Fellowship: <b style={{ color: '#059669' }}>₹31,000/month</b></Typography>
          </Paper>
        </Paper>
      )}

      {user.role === 'supervisor' && (
        <>
          <Paper elevation={0} sx={{ p: 3, mb: 2.5, borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
            <Chip label="Research Supervisor Dashboard" size="small" sx={{ bgcolor: '#dcfce7', color: '#166534', fontWeight: 700, mb: 1 }} />
            <Typography variant="h5" fontWeight={800} color="#0f294a">{user.name}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              Department: <b>{user.department || '—'}</b> · Assigned Scholars: <b>{myAssignedScholars.length}</b>
            </Typography>
            <Alert severity="success" sx={{ py: 0.2 }}>Supervisor Scope: You can only see and approve reports from your assigned scholars.</Alert>
          </Paper>

          <Paper elevation={0} sx={{ p: 2.5, mb: 3, borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
              <Typography variant="subtitle1" fontWeight={700}>Assigned Research Scholars</Typography>
              <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={openAddScholar} sx={{ bgcolor: '#0284c7' }}>
                Add Scholar
              </Button>
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead sx={{ bgcolor: '#f8fafc' }}>
                  <TableRow>
                    <TableCell><b>S.NO</b></TableCell>
                    <TableCell><b>SCHOLAR NAME</b></TableCell>
                    <TableCell><b>DEPARTMENT</b></TableCell>
                    <TableCell><b>CATEGORY</b></TableCell>
                    <TableCell><b>ENROLL YEAR</b></TableCell>
                    <TableCell><b>REG. NO</b></TableCell>
                    <TableCell><b>CURRENT STATUS</b></TableCell>
                    <TableCell><b>ACTIONS</b></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {myAssignedScholars.length === 0 ? (
                    <TableRow><TableCell colSpan={8} align="center">No scholars assigned.</TableCell></TableRow>
                  ) : myAssignedScholars.map((sc, i) => (
                    <TableRow key={sc.id} hover>
                      <TableCell>{i + 1}</TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>{sc.scholar_name}</TableCell>
                      <TableCell>{sc.department}</TableCell>
                      <TableCell><Chip label={sc.category || 'Full-time'} size="small" sx={getCategoryChipSx(sc.category)} /></TableCell>
                      <TableCell>{sc.year_of_enrollment || sc.year || '—'}</TableCell>
                      <TableCell>{sc.register_number || '—'}</TableCell>
                      <TableCell>
                        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                          <TextField
                            size="small"
                            value={getSt(sc)}
                            onChange={(e) => setStatusEdits({ ...statusEdits, [sc.id]: e.target.value })}
                            sx={{ minWidth: 200 }}
                          />
                          <Button size="small" variant="contained" onClick={() => handleSaveScholarStatus(sc)} sx={{ bgcolor: '#0284c7' }}>
                            Save
                          </Button>
                        </Box>
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Button size="small" onClick={() => openEditScholar(sc)} sx={{ mr: 0.5 }}>Edit</Button>
                        <Button size="small" color="error" onClick={() => handleDeleteSupScholar(sc)}>Delete</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>

          <Dialog open={schModalOpen} onClose={() => setSchModalOpen(false)} maxWidth="sm" fullWidth>
            <DialogTitle fontWeight={700}>{editSchId ? 'Edit Scholar Details' : 'Add New Scholar'}</DialogTitle>
            <form onSubmit={handleSaveSupScholar}>
              <DialogContent dividers>
                {schErr && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setSchErr('')}>{schErr}</Alert>}
                <TextField fullWidth size="small" label="Scholar Name *" required value={schNameF} onChange={(e) => setSchNameF(e.target.value)} sx={{ mb: 2 }} />
                <TextField fullWidth size="small" label="Registration Number" value={schRegF} onChange={(e) => setSchRegF(e.target.value)} sx={{ mb: 2 }} />
                <FormControl fullWidth size="small" required sx={{ mb: 2 }}>
                  <InputLabel>Department *</InputLabel>
                  <Select value={schDeptF} label="Department *" onChange={(e) => setSchDeptF(e.target.value)}>
                    {effectiveSupDepts.map((d) => <MenuItem key={d} value={d}>{d}</MenuItem>)}
                  </Select>
                </FormControl>
                <Grid container spacing={2} sx={{ mb: 2 }}>
                  <Grid size={6}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Category</InputLabel>
                      <Select value={schCatF} label="Category" onChange={(e) => setSchCatF(e.target.value)}>
                        <MenuItem value="Full-time">Full-time</MenuItem>
                        <MenuItem value="Part-time Internal">Part-time Internal</MenuItem>
                        <MenuItem value="Part-time External">Part-time External</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid size={6}><TextField fullWidth size="small" type="number" label="Year of Enrollment" value={schYearF} onChange={(e) => setSchYearF(e.target.value)} /></Grid>
                </Grid>
                <TextField fullWidth size="small" label="Current Status" value={schStatF} onChange={(e) => setSchStatF(e.target.value)} />
              </DialogContent>
              <DialogActions>
                <Button onClick={() => setSchModalOpen(false)}>Cancel</Button>
                <Button type="submit" variant="contained" sx={{ bgcolor: '#0284c7' }}>Save</Button>
              </DialogActions>
            </form>
          </Dialog>

          <Dialog open={Boolean(deleteScholarTarget)} onClose={() => setDeleteScholarTarget(null)} maxWidth="xs" fullWidth>
            <DialogTitle fontWeight={700}>Confirm Delete</DialogTitle>
            <DialogContent dividers>
              <Typography variant="body2">
                Are you sure you want to delete scholar <b>{deleteScholarTarget?.scholar_name}</b>? This removes them from all tables.
              </Typography>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setDeleteScholarTarget(null)}>Cancel</Button>
              <Button variant="contained" color="error" onClick={confirmDeleteSupScholar}>Delete</Button>
            </DialogActions>
          </Dialog>
        </>
      )}

      {errMsg && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setErrMsg('')}>{errMsg}</Alert>}
      {msg && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMsg('')}>{msg}</Alert>}

      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab label="Monthly Claim Form Submissions" />
          <Tab
            label={
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                <span>Daily Reports</span>
                {hasVerifiedDaily && <Chip label="Verified" size="small" color="success" sx={{ height: 18, fontSize: '0.68rem', fontWeight: 700 }} />}
              </Box>
            }
          />
        </Tabs>
        {user.role === 'scholar' && (
          tab === 0 ? (
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreatingNew(true)} sx={{ bgcolor: '#0284c7' }}>
              Create Monthly Report
            </Button>
          ) : (
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreatingNewDaily(true)} sx={{ bgcolor: '#0284c7' }}>
              Create Daily Report
            </Button>
          )
        )}
      </Box>

      <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 2.5 }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: '#f8fafc' }}>
            <TableRow>
              <TableCell><b>SCHOLAR NAME</b></TableCell>
              <TableCell><b>DEPARTMENT</b></TableCell>
              <TableCell><b>MONTH &amp; YEAR</b></TableCell>
              <TableCell><b>STATUS</b></TableCell>
              <TableCell><b>ACTION</b></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {visibleReports.length === 0 ? (
              <TableRow><TableCell colSpan={5} align="center" sx={{ py: 4, color: 'text.secondary' }}>No reports found for your scope.</TableCell></TableRow>
            ) : visibleReports.map((r) => {
              const rowRule = getActionRule(user.role, r);
              const isPendingForMe = rowRule && r.status === rowRule.from;
              return (
                <TableRow key={r.id} hover>
                  <TableCell sx={{ fontWeight: 600 }}>{r.scholar_name}</TableCell>
                  <TableCell>{r.department || '—'}</TableCell>
                  <TableCell>{r.month_year || '—'}</TableCell>
                  <TableCell><Chip label={r.status} size="small" color={r.status === 'VERIFIED' ? 'success' : isPendingForMe ? 'warning' : 'primary'} variant="outlined" /></TableCell>
                  <TableCell>
                    <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'nowrap' }}>
                      <Button
                        size="small"
                        variant={isPendingForMe ? 'contained' : 'outlined'}
                        startIcon={<VisibilityIcon />}
                        onClick={() => { setReviewReport(r); setRemarks(''); }}
                        sx={isPendingForMe ? { bgcolor: '#0284c7' } : {}}
                      >
                        {isPendingForMe ? 'Review & Approve' : 'View Report'}
                      </Button>
                      {user.role === 'scholar' && (r.status === 'DRAFT' || r.status === 'RETURNED_TO_SCHOLAR') && (
                        <Button size="small" variant="contained" onClick={() => setEditingReport(r)}>Edit</Button>
                      )}
                      {r.status === 'VERIFIED' && (
                        <Button size="small" color="success" variant="outlined" startIcon={<PictureAsPdfIcon />} onClick={() => generateOfficialPdf(r)}>
                          PDF
                        </Button>
                      )}
                    </Box>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
