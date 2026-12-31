import React, { useState } from 'react';
import {
  Box, Paper, Typography, Button, TextField, Select, MenuItem, Grid,
  Table, TableBody, TableCell, TableHead, TableRow, IconButton, Divider, Chip, Alert
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CloseIcon from '@mui/icons-material/Close';
import AddIcon from '@mui/icons-material/Add';

export default function MonthlyReportForm({ user, scholarRecord, initialReport, onBack, onSave }) {
  const rd = (initialReport && initialReport.report_data) || {};
  const [monthYear, setMonthYear] = useState(initialReport?.month_year || 'December 2026');
  const [period, setPeriod] = useState(initialReport?.period || '14/11/2026 to 13/12/2026');

  // A. Scholar Details
  const [expansion, setExpansion] = useState(rd.expansion || '');
  const [regDate, setRegDate] = useState(rd.regDate || '2026-08-01');
  const [phdTitle, setPhdTitle] = useState(rd.phdTitle || 'Ph.D. Advanced Research');
  const [fundedYn, setFundedYn] = useState(rd.fundedYn || 'NO');
  const [fundedDetails, setFundedDetails] = useState(rd.fundedDetails || 'None');

  // B. Course Work & Publication Details
  const [cwAllotted, setCwAllotted] = useState(rd.cwAllotted ?? 4);
  const [cwCompleted, setCwCompleted] = useState(rd.cwCompleted ?? 0);
  const [vivaYn, setVivaYn] = useState(rd.vivaYn || 'NO');
  const [vivaDate, setVivaDate] = useState(rd.vivaDate || '');
  const [scopusId, setScopusId] = useState(rd.scopusId || '');
  const [orcidId, setOrcidId] = useState(rd.orcidId || '');
  const [scopusLinked, setScopusLinked] = useState(rd.scopusLinked || 'YES');
  const [confPubsCount, setConfPubsCount] = useState(rd.confPubsCount ?? 0);
  const [jScopus, setJScopus] = useState(rd.jScopus ?? 0);
  const [jWos, setJWos] = useState(rd.jWos ?? 0);
  const [jSci, setJSci] = useState(rd.jSci ?? 0);
  const [jOthers, setJOthers] = useState(rd.jOthers ?? 0);
  const [nonIndexed, setNonIndexed] = useState(rd.nonIndexed ?? 0);
  const [thesisDate, setThesisDate] = useState(rd.thesisDate || '');

  // C. Fellowship Details & Work Progress
  const [fellowshipAmt, setFellowshipAmt] = useState(rd.fellowshipAmt || '31,000');
  const [fellowshipFrom, setFellowshipFrom] = useState(rd.fellowshipFrom || 'December 2026');
  const [fellowshipRevised, setFellowshipRevised] = useState(rd.fellowshipRevised || 'NO');
  const [revisedAmt, setRevisedAmt] = useState(rd.revisedAmt || '');
  const [researchProgress, setResearchProgress] = useState(rd.researchProgress || 'Conducted literature survey and experimental analysis for current research objectives.');
  const [academicWorkloadText, setAcademicWorkloadText] = useState(rd.academicWorkloadText || 'Assisted in undergraduate laboratory practical sessions.');
  const [specificOutcomes, setSpecificOutcomes] = useState(rd.specificOutcomes || 'Drafted research manuscript / conference paper.');

  // Sub-tables
  const [workloadRows, setWorkloadRows] = useState(rd.workloadRows || [{ year: '2026', course: 'Core Department Course', branch: 'B.Tech / Sem V', type: 'Lab', role: 'Assistant', hrs: '4' }]);
  const [confRows, setConfRows] = useState(rd.confRows || []);
  const [journalRows, setJournalRows] = useState(rd.journalRows || []);
  const [patentRows, setPatentRows] = useState(rd.patentRows || []);
  const [dailyRows, setDailyRows] = useState(rd.dailyRows || [
    { date: '14/12/2026', desc: 'Literature review & experimental setup', remarks: 'Completed' },
    { date: '15/12/2026', desc: 'Sample preparation and data collection', remarks: 'In Progress' },
  ]);

  const [proofError, setProofError] = useState('');

  // Helper for 1 MB PDF upload per row in (B), (C), (D)
  const handleRowProofUpload = (rows, setRows, idx, file) => {
    if (!file) return;
    if (file.type && file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setProofError('Only PDF files are allowed for proof certificates.');
      return;
    }
    if (file.size > 1024 * 1024) {
      setProofError('PDF must be under 1 MB.');
      return;
    }
    setProofError('');
    const reader = new FileReader();
    reader.onload = () => {
      const copy = [...rows];
      copy[idx] = { ...copy[idx], proofName: file.name, proofDataUrl: reader.result };
      setRows(copy);
    };
    reader.readAsDataURL(file);
  };

  const renderProofCell = (r, idx, rows, setRows) => (
    <Button size="small" variant="outlined" component="label" sx={{ whiteSpace: 'nowrap', textTransform: 'none', fontSize: 12 }}>
      {r.proofName ? `📄 ${r.proofName.slice(0, 14)}` : '📁 Upload Proof'}
      <input type="file" accept="application/pdf" hidden onChange={(e) => handleRowProofUpload(rows, setRows, idx, e.target.files?.[0])} />
    </Button>
  );

  const buildPayload = (status) => ({
    id: initialReport?.id,
    report_type: 'MONTHLY',
    scholar_id: user.registerNumber || user.id,
    scholar_name: user.name,
    register_number: user.registerNumber || scholarRecord.register_number || '',
    supervisor_name: scholarRecord.supervisor_name || '',
    department: user.department || scholarRecord.department || '',
    business_unit: user.group || scholarRecord.business_unit || 'FLABS',
    month_year: monthYear,
    period,
    status,
    report_data: {
      expansion, regDate, phdTitle, fundedYn, fundedDetails,
      cwAllotted, cwCompleted, vivaYn, vivaDate, scopusId, orcidId, scopusLinked,
      confPubsCount, jScopus, jWos, jSci, jOthers, nonIndexed, thesisDate,
      fellowshipAmt, fellowshipFrom, fellowshipRevised, revisedAmt,
      researchProgress, academicWorkloadText, specificOutcomes,
      workloadRows, confRows, journalRows, patentRows, dailyRows,
    },
  });

  const SectionBar = ({ title }) => (
    <Box sx={{ bgcolor: '#0284c7', color: '#fff', px: 2, py: 1, fontWeight: 700, fontSize: 13.5, borderRadius: '6px 6px 0 0', mt: 2.5 }}>
      {title}
    </Box>
  );

  const DarkBar = ({ title, onAdd }) => (
    <Box sx={{ bgcolor: '#0f294a', color: '#fff', px: 2, py: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderRadius: '6px 6px 0 0', mt: 2.5 }}>
      <Typography variant="body2" fontWeight={700}>{title}</Typography>
      <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={onAdd} sx={{ bgcolor: '#0284c7', textTransform: 'none', py: 0.2 }}>
        Add
      </Button>
    </Box>
  );

  return (
    <Box sx={{ maxWidth: 1050, mx: 'auto', pb: 5 }}>
      <Paper elevation={0} sx={{ p: 1.5, mb: 2, border: '1px solid #e2e8f0', borderRadius: 2, display: 'flex', alignItems: 'center', gap: 2 }}>
        <Button startIcon={<ArrowBackIcon />} variant="outlined" size="small" onClick={onBack}>Back to Dashboard</Button>
        <Typography variant="body2">Editing: <b>{monthYear}</b></Typography>
        <Chip label={initialReport?.status || 'Draft (Not Submitted)'} size="small" />
      </Paper>

      {proofError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setProofError('')}>
          {proofError}
        </Alert>
      )}

      <Paper elevation={0} sx={{ p: 3.5, border: '1px solid #e2e8f0', borderRadius: 3 }}>
        <Box sx={{ textAlign: 'center', mb: 2 }}>
          <Typography variant="h6" fontWeight={800} color="#0f172a">SRM INSTITUTE OF SCIENCE AND TECHNOLOGY</Typography>
          <Typography variant="body2" color="primary" fontWeight={600}>Ramapuram Campus · Research &amp; Development</Typography>
          <Chip label="MONTHLY REPORT CUM FELLOWSHIP CLAIM FORM FOR FULL-TIME RESEARCH SCHOLARS" sx={{ mt: 1, mb: 2, fontWeight: 700, bgcolor: '#eff6ff', color: '#1e3a8a' }} />
          <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, flexWrap: 'wrap' }}>
            <TextField size="small" label="Month of" value={monthYear} onChange={(e) => setMonthYear(e.target.value)} />
            <TextField size="small" label="Period" value={period} onChange={(e) => setPeriod(e.target.value)} sx={{ minWidth: 230 }} />
          </Box>
        </Box>

        {/* A. SCHOLAR DETAILS */}
        <SectionBar title="A. SCHOLAR DETAILS" />
        <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
          <TableBody>
            <TableRow><TableCell sx={{ width: '38%', fontWeight: 600 }}>1. Name of Research Scholar</TableCell><TableCell><b>{user.name}</b></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>2. Expansion of Initial</TableCell><TableCell><TextField fullWidth size="small" value={expansion} onChange={(e) => setExpansion(e.target.value)} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>3. Date of PhD Registration</TableCell><TableCell><TextField size="small" type="date" value={regDate} onChange={(e) => setRegDate(e.target.value)} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>4. Name of Supervisor</TableCell><TableCell><b>{scholarRecord.supervisor_name || '—'}</b></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>5. Department</TableCell><TableCell><b>{user.department || scholarRecord.department || '—'}</b></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>6. Title of PhD Work</TableCell><TableCell><TextField fullWidth size="small" multiline rows={2} value={phdTitle} onChange={(e) => setPhdTitle(e.target.value)} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>7. Funded Project / JRF / SRF?</TableCell><TableCell><Select size="small" value={fundedYn} onChange={(e) => setFundedYn(e.target.value)}><MenuItem value="NO">NO</MenuItem><MenuItem value="YES">YES</MenuItem></Select></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>7A. If YES — Funding Agency / Project Title</TableCell><TableCell><TextField fullWidth size="small" value={fundedDetails} onChange={(e) => setFundedDetails(e.target.value)} /></TableCell></TableRow>
          </TableBody>
        </Table>

        {/* B. COURSE WORK & PUBLICATION DETAILS */}
        <SectionBar title="B. COURSE WORK & PUBLICATION DETAILS" />
        <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
          <TableBody>
            <TableRow><TableCell sx={{ width: '38%', fontWeight: 600 }}>8. Coursework Allotted</TableCell><TableCell><TextField size="small" type="number" value={cwAllotted} onChange={(e) => setCwAllotted(e.target.value)} sx={{ width: 100 }} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>9. Coursework Completed</TableCell><TableCell><TextField size="small" type="number" value={cwCompleted} onChange={(e) => setCwCompleted(e.target.value)} sx={{ width: 100 }} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>10. Comprehensive Viva Completed?</TableCell><TableCell sx={{ display: 'flex', gap: 1.5 }}><Select size="small" value={vivaYn} onChange={(e) => setVivaYn(e.target.value)}><MenuItem value="NO">NO</MenuItem><MenuItem value="YES">YES</MenuItem></Select><TextField size="small" placeholder="Date (e.g. 12/08/2026)" value={vivaDate} onChange={(e) => setVivaDate(e.target.value)} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>11. Scopus ID</TableCell><TableCell><TextField size="small" value={scopusId} onChange={(e) => setScopusId(e.target.value)} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>12. ORCID ID</TableCell><TableCell><TextField size="small" value={orcidId} onChange={(e) => setOrcidId(e.target.value)} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>13. Scopus linked to ORCID?</TableCell><TableCell><Select size="small" value={scopusLinked} onChange={(e) => setScopusLinked(e.target.value)}><MenuItem value="YES">YES</MenuItem><MenuItem value="NO">NO</MenuItem></Select></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>14. Conference Publications</TableCell><TableCell><TextField size="small" type="number" value={confPubsCount} onChange={(e) => setConfPubsCount(e.target.value)} sx={{ width: 100 }} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>15. Journal Pubs (Scopus / WoS / SCI / Others)</TableCell><TableCell sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <TextField size="small" label="Scopus" type="number" value={jScopus} onChange={(e) => setJScopus(e.target.value)} sx={{ width: 85 }} />
              <TextField size="small" label="WoS" type="number" value={jWos} onChange={(e) => setJWos(e.target.value)} sx={{ width: 85 }} />
              <TextField size="small" label="SCI" type="number" value={jSci} onChange={(e) => setJSci(e.target.value)} sx={{ width: 85 }} />
              <TextField size="small" label="Others" type="number" value={jOthers} onChange={(e) => setJOthers(e.target.value)} sx={{ width: 85 }} />
            </TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>16. Non-Indexed Pubs</TableCell><TableCell><TextField size="small" type="number" value={nonIndexed} onChange={(e) => setNonIndexed(e.target.value)} sx={{ width: 100 }} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>17. Probable Thesis Submission Month/Year</TableCell><TableCell><TextField size="small" value={thesisDate} onChange={(e) => setThesisDate(e.target.value)} /></TableCell></TableRow>
          </TableBody>
        </Table>

        {/* C. FELLOWSHIP DETAILS & WORK PROGRESS */}
        <SectionBar title="C. FELLOWSHIP DETAILS & WORK PROGRESS" />
        <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
          <TableBody>
            <TableRow><TableCell sx={{ width: '38%', fontWeight: 600 }}>18. Fellowship per Month (Rs.)</TableCell><TableCell><TextField size="small" value={fellowshipAmt} onChange={(e) => setFellowshipAmt(e.target.value)} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>19. Fellowship Received From (Month &amp; Year)</TableCell><TableCell><TextField size="small" value={fellowshipFrom} onChange={(e) => setFellowshipFrom(e.target.value)} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>20. Was Fellowship Revised?</TableCell><TableCell sx={{ display: 'flex', gap: 1.5 }}><Select size="small" value={fellowshipRevised} onChange={(e) => setFellowshipRevised(e.target.value)}><MenuItem value="NO">NO</MenuItem><MenuItem value="YES">YES</MenuItem></Select><TextField size="small" placeholder="Revised Amount" value={revisedAmt} onChange={(e) => setRevisedAmt(e.target.value)} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>21A. Research Progress</TableCell><TableCell><TextField fullWidth size="small" multiline rows={2} value={researchProgress} onChange={(e) => setResearchProgress(e.target.value)} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>21B. Academic Workload</TableCell><TableCell><TextField fullWidth size="small" multiline rows={2} value={academicWorkloadText} onChange={(e) => setAcademicWorkloadText(e.target.value)} /></TableCell></TableRow>
            <TableRow><TableCell sx={{ fontWeight: 600 }}>22. Specific Outcomes (Publications / Patents)</TableCell><TableCell><TextField fullWidth size="small" multiline rows={2} value={specificOutcomes} onChange={(e) => setSpecificOutcomes(e.target.value)} /></TableCell></TableRow>
          </TableBody>
        </Table>

        {/* (A) ACADEMIC WORK LOAD */}
        <DarkBar title="(A) Academic Work Load for Current Semester" onAdd={() => setWorkloadRows([...workloadRows, { year: '2026', course: '', branch: '', type: 'Lab', role: 'Assistant', hrs: '' }])} />
        <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
          <TableHead><TableRow><TableCell>S.NO</TableCell><TableCell>YEAR</TableCell><TableCell>COURSE HANDLED</TableCell><TableCell>BRANCH/SEM/SEC</TableCell><TableCell>THEORY/LAB</TableCell><TableCell>ROLE</TableCell><TableCell>HRS/WK</TableCell><TableCell /></TableRow></TableHead>
          <TableBody>
            {workloadRows.map((r, i) => (
              <TableRow key={i}>
                <TableCell>{i + 1}</TableCell>
                <TableCell><TextField size="small" value={r.year} onChange={(e) => { const c = [...workloadRows]; c[i].year = e.target.value; setWorkloadRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.course} onChange={(e) => { const c = [...workloadRows]; c[i].course = e.target.value; setWorkloadRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.branch} onChange={(e) => { const c = [...workloadRows]; c[i].branch = e.target.value; setWorkloadRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.type} onChange={(e) => { const c = [...workloadRows]; c[i].type = e.target.value; setWorkloadRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.role} onChange={(e) => { const c = [...workloadRows]; c[i].role = e.target.value; setWorkloadRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.hrs} onChange={(e) => { const c = [...workloadRows]; c[i].hrs = e.target.value; setWorkloadRows(c); }} /></TableCell>
                <TableCell><IconButton size="small" color="error" onClick={() => setWorkloadRows(workloadRows.filter((_, idx) => idx !== i))}><CloseIcon fontSize="small" /></IconButton></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {/* (B) CONFERENCE PUBLICATIONS */}
        <DarkBar title="(B) Conference Publications after PhD Registration" onAdd={() => setConfRows([...confRows, { title: '', authors: '', conf: '', org: '', pub: '', my: '', proof: '' }])} />
        <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
          <TableHead><TableRow><TableCell>S.NO</TableCell><TableCell>TITLE OF PAPER</TableCell><TableCell>AUTHORS</TableCell><TableCell>CONFERENCE NAME</TableCell><TableCell>ORGANIZED BY</TableCell><TableCell>PUBLISHER/ISBN</TableCell><TableCell>MONTH &amp; YEAR</TableCell><TableCell>PROOF CERTIFICATE</TableCell><TableCell /></TableRow></TableHead>
          <TableBody>
            {confRows.map((r, i) => (
              <TableRow key={i}>
                <TableCell>{i + 1}</TableCell>
                <TableCell><TextField size="small" value={r.title} onChange={(e) => { const c = [...confRows]; c[i].title = e.target.value; setConfRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.authors} onChange={(e) => { const c = [...confRows]; c[i].authors = e.target.value; setConfRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.conf} onChange={(e) => { const c = [...confRows]; c[i].conf = e.target.value; setConfRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.org} onChange={(e) => { const c = [...confRows]; c[i].org = e.target.value; setConfRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.pub} onChange={(e) => { const c = [...confRows]; c[i].pub = e.target.value; setConfRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.my} onChange={(e) => { const c = [...confRows]; c[i].my = e.target.value; setConfRows(c); }} /></TableCell>
                <TableCell>{renderProofCell(r, i, confRows, setConfRows)}</TableCell>
                <TableCell><IconButton size="small" color="error" onClick={() => setConfRows(confRows.filter((_, idx) => idx !== i))}><CloseIcon fontSize="small" /></IconButton></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {/* (C) JOURNAL PUBLICATIONS */}
        <DarkBar title="(C) Journal Publications after PhD Registration" onAdd={() => setJournalRows([...journalRows, { title: '', authors: '', journal: '', indexed: '', quartile: '', issn: '', status: '', proof: '' }])} />
        <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
          <TableHead><TableRow><TableCell>S.NO</TableCell><TableCell>TITLE</TableCell><TableCell>AUTHORS</TableCell><TableCell>JOURNAL DETAILS</TableCell><TableCell>INDEXED IN</TableCell><TableCell>QUARTILE</TableCell><TableCell>ISSN / DATE</TableCell><TableCell>STATUS</TableCell><TableCell>PROOF CERTIFICATE</TableCell><TableCell /></TableRow></TableHead>
          <TableBody>
            {journalRows.map((r, i) => (
              <TableRow key={i}>
                <TableCell>{i + 1}</TableCell>
                <TableCell><TextField size="small" value={r.title} onChange={(e) => { const c = [...journalRows]; c[i].title = e.target.value; setJournalRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.authors} onChange={(e) => { const c = [...journalRows]; c[i].authors = e.target.value; setJournalRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.journal} onChange={(e) => { const c = [...journalRows]; c[i].journal = e.target.value; setJournalRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.indexed} onChange={(e) => { const c = [...journalRows]; c[i].indexed = e.target.value; setJournalRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.quartile} onChange={(e) => { const c = [...journalRows]; c[i].quartile = e.target.value; setJournalRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.issn} onChange={(e) => { const c = [...journalRows]; c[i].issn = e.target.value; setJournalRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.status} onChange={(e) => { const c = [...journalRows]; c[i].status = e.target.value; setJournalRows(c); }} /></TableCell>
                <TableCell>{renderProofCell(r, i, journalRows, setJournalRows)}</TableCell>
                <TableCell><IconButton size="small" color="error" onClick={() => setJournalRows(journalRows.filter((_, idx) => idx !== i))}><CloseIcon fontSize="small" /></IconButton></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {/* (D) PATENT PUBLICATIONS */}
        <DarkBar title="(D) Patent Publications after PhD Registration" onAdd={() => setPatentRows([...patentRows, { title: '', inventor: '', applicant: '', appNo: '', my: '', status: '', proof: '' }])} />
        <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
          <TableHead><TableRow><TableCell>S.NO</TableCell><TableCell>TITLE OF PAPER/PATENT</TableCell><TableCell>INVENTOR NAME</TableCell><TableCell>APPLICANT NAME</TableCell><TableCell>APP. NO</TableCell><TableCell>MONTH &amp; YEAR</TableCell><TableCell>STATUS</TableCell><TableCell>PROOF CERTIFICATE</TableCell><TableCell /></TableRow></TableHead>
          <TableBody>
            {patentRows.map((r, i) => (
              <TableRow key={i}>
                <TableCell>{i + 1}</TableCell>
                <TableCell><TextField size="small" value={r.title} onChange={(e) => { const c = [...patentRows]; c[i].title = e.target.value; setPatentRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.inventor} onChange={(e) => { const c = [...patentRows]; c[i].inventor = e.target.value; setPatentRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.applicant} onChange={(e) => { const c = [...patentRows]; c[i].applicant = e.target.value; setPatentRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.appNo} onChange={(e) => { const c = [...patentRows]; c[i].appNo = e.target.value; setPatentRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.my} onChange={(e) => { const c = [...patentRows]; c[i].my = e.target.value; setPatentRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.status} onChange={(e) => { const c = [...patentRows]; c[i].status = e.target.value; setPatentRows(c); }} /></TableCell>
                <TableCell>{renderProofCell(r, i, patentRows, setPatentRows)}</TableCell>
                <TableCell><IconButton size="small" color="error" onClick={() => setPatentRows(patentRows.filter((_, idx) => idx !== i))}><CloseIcon fontSize="small" /></IconButton></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {/* DAILY WORK REPORT LOG */}
        <DarkBar title="Daily Work Report Log for the Month" onAdd={() => setDailyRows([...dailyRows, { date: '', desc: '', remarks: '' }])} />
        <Table size="small" sx={{ border: '1px solid #e2e8f0' }}>
          <TableHead><TableRow><TableCell>S.NO</TableCell><TableCell>DATE</TableCell><TableCell>DESCRIPTION OF WORK &amp; RESULTS ACHIEVED</TableCell><TableCell>REMARKS</TableCell><TableCell /></TableRow></TableHead>
          <TableBody>
            {dailyRows.map((r, i) => (
              <TableRow key={i}>
                <TableCell>{i + 1}</TableCell>
                <TableCell><TextField size="small" value={r.date} onChange={(e) => { const c = [...dailyRows]; c[i].date = e.target.value; setDailyRows(c); }} /></TableCell>
                <TableCell><TextField fullWidth size="small" value={r.desc} onChange={(e) => { const c = [...dailyRows]; c[i].desc = e.target.value; setDailyRows(c); }} /></TableCell>
                <TableCell><TextField size="small" value={r.remarks} onChange={(e) => { const c = [...dailyRows]; c[i].remarks = e.target.value; setDailyRows(c); }} /></TableCell>
                <TableCell><IconButton size="small" color="error" onClick={() => setDailyRows(dailyRows.filter((_, idx) => idx !== i))}><CloseIcon fontSize="small" /></IconButton></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <Divider sx={{ my: 3 }} />
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1.5 }}>
          <Button variant="outlined" onClick={() => onSave(buildPayload('DRAFT'))}>Save Draft</Button>
          <Button variant="contained" onClick={() => onSave(buildPayload('SUBMITTED_TO_SUPERVISOR'))} sx={{ bgcolor: '#0284c7' }}>
            Submit to Supervisor
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}
