import React, { useState, useMemo, useEffect } from 'react';
import {
  Box, Grid, Card, CardContent, CardActionArea, Typography, Chip, Paper,
  FormControl, InputLabel, Select, MenuItem, TextField, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TablePagination, Button, Link
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { getDeptOrderIndex } from '../scopeData';
import { normName, samePerson, getCategoryChipSx } from '../nameUtils';
import { KpiCard, TrendBarChart, DeptComparisonChart } from './ChartsAndCards';

function desigRank(d) {
  const s = (d || '').toLowerCase();
  if (s.startsWith('professor') || s === 'prof') return 1;
  if (s.includes('associate')) return 2;
  if (s.includes('assistant')) return 3;
  return 4;
}

function mcaPinnedRank(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('dhilipan')) return 1;
  if (n.includes('kalaiselvi')) return 2;
  if (n.includes('agusthiyar')) return 3;
  if (n.includes('umarani')) return 4;
  return 99;
}

export default function DashboardContent({ section, setSection, selectedNode, onSelectScope, data }) {
  const [year, setYear] = useState(2026);
  const [search, setSearch] = useState('');
  const [selectedSupervisor, setSelectedSupervisor] = useState(null);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(50);
  const [fundedView, setFundedView] = useState('funded');

  const groupKey = selectedNode?.type === 'group' ? selectedNode.key : selectedNode?.type === 'dept' ? selectedNode.groupKey : null;
  const deptName = selectedNode?.type === 'dept' ? selectedNode.label : null;

  useEffect(() => {
    setPage(0);
  }, [section, year, groupKey, deptName, search, fundedView]);

  useEffect(() => {
    setFundedView('funded');
    setSelectedSupervisor(null);
    setSearch('');
  }, [section, groupKey, deptName]);

  const filterByScope = (arr, targetYear = year, isCumulative = false) => {
    return (arr || []).filter((r) => {
      const ry = parseInt(r.year, 10) || 2024;
      if (isCumulative ? ry > targetYear : ry !== targetYear) return false;
      if (groupKey && r.business_unit !== groupKey) return false;
      if (deptName && (r.department || '').toLowerCase() !== deptName.toLowerCase()) return false;
      return true;
    });
  };

  const pubs = useMemo(() => filterByScope(data.publications), [data.publications, year, groupKey, deptName]);
  const patents = useMemo(() => filterByScope(data.patents), [data.patents, year, groupKey, deptName]);
  const funded = useMemo(() => filterByScope(data.funded_projects), [data.funded_projects, year, groupKey, deptName]);
  const consultancy = useMemo(() => filterByScope(data.consultancy_projects), [data.consultancy_projects, year, groupKey, deptName]);
  const awards = useMemo(() => filterByScope(data.research_awards), [data.research_awards, year, groupKey, deptName]);
  const facultyRows = useMemo(() => filterByScope(data.faculty_counts), [data.faculty_counts, year, groupKey, deptName]);
  const supervisors = useMemo(() => filterByScope(data.research_supervisors, year, true), [data.research_supervisors, year, groupKey, deptName]);
  const scholars = useMemo(() => filterByScope(data.research_scholars, year, true), [data.research_scholars, year, groupKey, deptName]);

  const totalFaculty = useMemo(() => facultyRows.reduce((s, r) => s + (Number(r.faculty_count) || 0), 0), [facultyRows]);
  const grantedPatents = useMemo(() => patents.filter((p) => (p.patent_status || '').toLowerCase().includes('grant')).length, [patents]);
  const publishedPatents = useMemo(() => patents.filter((p) => (p.patent_status || '').toLowerCase().includes('publish')).length, [patents]);

  const statusMap = useMemo(() => {
    const m = {};
    (data.scholar_current_status || []).forEach((st) => {
      if (st.register_number) m[String(st.register_number).trim().toUpperCase()] = st.current_status;
      if (st.scholar_name) m[normName(st.scholar_name)] = st.current_status;
    });
    return m;
  }, [data.scholar_current_status]);

  const getScholarStatus = (sc) => {
    const reg = sc.register_number ? String(sc.register_number).trim().toUpperCase() : '';
    return (reg && statusMap[reg]) || statusMap[normName(sc.scholar_name)] || sc.status || 'Ongoing';
  };

  const makeTrend = (arr, isCumulative = false) =>
    [2024, 2025, 2026].map((y) => ({ year: y, value: filterByScope(arr, y, isCumulative).length }));

  const makeDeptComparison = (arr) => {
    const counts = {};
    arr.forEach((r) => {
      const d = r.department || 'Other';
      counts[d] = (counts[d] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  };

  const currentNodeId = selectedNode?.id || 'root_all_colleges';

  // Empty-state placeholder for institutions without uploaded datasets (applies across ALL tabs)
  if (currentNodeId === 'college_dental' || currentNodeId === 'college_eec' || currentNodeId === 'campus_trichy') {
    const backTarget = currentNodeId === 'campus_trichy' ? 'root_all_colleges' : 'campus_ramapuram';
    const backLabel = currentNodeId === 'campus_trichy' ? 'Back to ALL CAMPUSES' : 'Back to SRM Ramapuram';
    return (
      <Box>
        <Button
          variant="outlined"
          size="small"
          startIcon={<ArrowBackIcon />}
          onClick={() => { setSection('home'); onSelectScope(backTarget); }}
          sx={{ mb: 2, fontWeight: 600 }}
        >
          {backLabel}
        </Button>
        <Paper sx={{ p: 4, borderRadius: 3, textAlign: 'center', border: '1px solid #e2e8f0' }}>
          <Typography variant="h5" fontWeight={800} gutterBottom>{selectedNode?.label}</Typography>
          <Typography variant="body2" color="text.secondary">Research dataset for this institution will appear here once uploaded.</Typography>
        </Paper>
      </Box>
    );
  }

  // ALL CAMPUSES / CAMPUS / COLLEGE hierarchy drill-down
  if (!groupKey && !deptName && section === 'home') {
    const nodeId = currentNodeId;

    if (nodeId === 'campus_ramapuram') {
      return (
        <Box>
          <Button variant="outlined" size="small" startIcon={<ArrowBackIcon />} onClick={() => onSelectScope('root_all_colleges')} sx={{ mb: 2, fontWeight: 600 }}>
            Back to ALL CAMPUSES
          </Button>
          <Paper sx={{ p: 2.25, mb: 2, bgcolor: '#0b213f', color: '#fff', borderRadius: 2.5 }}>
            <Typography variant="overline" sx={{ color: '#38bdf8', fontWeight: 700, letterSpacing: '0.08em', fontSize: '0.68rem' }}>
              SRM RAMAPURAM CAMPUS SELECTION
            </Typography>
            <Typography variant="h5" fontWeight={800} sx={{ mt: 0.25, mb: 0.5, fontSize: '1.35rem' }}>SRM Ramapuram</Typography>
            <Typography variant="body2" sx={{ color: '#cbd5e1', fontSize: '0.78rem' }}>
              Select a campus, college, or faculty below to view details and research dashboards.
            </Typography>
          </Paper>
          <Grid container spacing={1.75}>
            {[
              { id: 'college_srmist', title: 'SRM Institute of Science and Technology', badge: '4 Faculties / Groups', desc: 'FLABS, E&T, B.Arch, Management', icon: '🎓' },
              { id: 'college_dental', title: 'SRM Dental College', badge: 'Dental Sciences', desc: 'SRM Dental College research data', icon: '🦷' },
              { id: 'college_eec', title: 'Easwari Engineering College', badge: 'Engineering College', desc: 'Easwari Engineering College research data', icon: '⚙️' },
            ].map((c) => (
              <Grid size={{ xs: 12, md: 4 }} key={c.id}>
                <Card sx={{ height: '100%', borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
                  <CardActionArea onClick={() => onSelectScope(c.id)} sx={{ height: '100%', p: 0.75 }}>
                    <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                        <Typography sx={{ fontSize: '1.15rem' }}>{c.icon}</Typography>
                        <Chip label={c.badge} size="small" sx={{ bgcolor: '#e0f2fe', color: '#0369a1', fontWeight: 600, fontSize: '0.68rem', height: 22 }} />
                      </Box>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a', mb: 0.5, lineHeight: 1.3 }}>{c.title}</Typography>
                      <Typography color="text.secondary" sx={{ mb: 1.25, fontSize: '0.76rem', lineHeight: 1.4 }}>{c.desc}</Typography>
                      <Typography color="primary" sx={{ fontWeight: 700, fontSize: '0.76rem' }}>Select Scope →</Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Box>
      );
    }

    if (nodeId === 'college_srmist') {
      return (
        <Box>
          <Button variant="outlined" size="small" startIcon={<ArrowBackIcon />} onClick={() => onSelectScope('campus_ramapuram')} sx={{ mb: 2, fontWeight: 600 }}>
            Back to SRM Ramapuram
          </Button>
          <Paper sx={{ p: 2.25, mb: 2, bgcolor: '#0b213f', color: '#fff', borderRadius: 2.5 }}>
            <Typography variant="overline" sx={{ color: '#38bdf8', fontWeight: 700, letterSpacing: '0.08em', fontSize: '0.68rem' }}>
              SRM INSTITUTE OF SCIENCE AND TECHNOLOGY FACULTIES
            </Typography>
            <Typography variant="h5" fontWeight={800} sx={{ mt: 0.25, mb: 0.5, fontSize: '1.35rem' }}>SRM Institute of Science and Technology</Typography>
            <Typography variant="body2" sx={{ color: '#cbd5e1', fontSize: '0.78rem' }}>
              Select a campus, college, or faculty below to view details and research dashboards.
            </Typography>
          </Paper>
          <Grid container spacing={1.75}>
            {[
              { id: 'group_ent', title: 'E&T', badge: 'Active Dashboard · 17 Depts', desc: 'Engineering & Technology research metrics, publications & patents', icon: '⚡' },
              { id: 'group_flabs', title: 'FLABS', badge: 'Active Dashboard · 16 Depts', desc: 'Faculty of Liberal Arts & Business Studies research metrics', icon: '🔬' },
              { id: 'group_management', title: 'Management', badge: 'Active Dashboard · BBA & MBA', desc: 'Faculty of Management research metrics, BBA & MBA datasets', icon: '📊' },
              { id: 'group_sead', title: 'B.Arch', badge: 'Architecture', desc: 'School of Environment, Architecture & Design', icon: '🏛️' },
            ].map((g) => (
              <Grid size={{ xs: 12, md: 4 }} key={g.id}>
                <Card sx={{ height: '100%', borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
                  <CardActionArea onClick={() => onSelectScope(g.id)} sx={{ height: '100%', p: 0.75 }}>
                    <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                        <Typography sx={{ fontSize: '1.15rem' }}>{g.icon}</Typography>
                        <Chip label={g.badge} size="small" sx={{ bgcolor: '#dcfce7', color: '#166534', fontWeight: 600, fontSize: '0.68rem', height: 22 }} />
                      </Box>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a', mb: 0.5, lineHeight: 1.3 }}>{g.title}</Typography>
                      <Typography color="text.secondary" sx={{ mb: 1.25, fontSize: '0.76rem', lineHeight: 1.4 }}>{g.desc}</Typography>
                      <Typography color="primary" sx={{ fontWeight: 700, fontSize: '0.76rem' }}>Select Scope →</Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Box>
      );
    }

    return (
      <Box>
        <Paper sx={{ p: 2.25, mb: 2, bgcolor: '#0b213f', color: '#fff', borderRadius: 2.5 }}>
          <Typography variant="overline" sx={{ color: '#94a3b8', fontWeight: 700, letterSpacing: '0.08em', fontSize: '0.68rem' }}>
            INSTITUTIONAL HIERARCHY OVERVIEW
          </Typography>
          <Typography variant="h5" fontWeight={800} sx={{ mt: 0.25, mb: 0.5, fontSize: '1.35rem' }}>ALL CAMPUSES</Typography>
          <Typography variant="body2" sx={{ color: '#cbd5e1', fontSize: '0.78rem' }}>
            Select a campus, college, or faculty below to view details and research dashboards.
          </Typography>
        </Paper>
        <Grid container spacing={1.75} sx={{ mb: 2 }}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Card sx={{ borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
              <CardActionArea onClick={() => onSelectScope('campus_ramapuram')} sx={{ p: 0.75 }}>
                <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                    <Typography sx={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>🏫 SRM Ramapuram</Typography>
                    <Chip label="Primary Campus · 3 Colleges" size="small" sx={{ bgcolor: '#e0f2fe', color: '#0369a1', fontWeight: 600, fontSize: '0.68rem', height: 22 }} />
                  </Box>
                  <Typography color="text.secondary" sx={{ mb: 1.25, fontSize: '0.76rem', lineHeight: 1.4 }}>
                    SRM Institute of Science and Technology, SRM Dental College, Easwari Engineering College
                  </Typography>
                  <Typography color="primary" sx={{ fontWeight: 700, fontSize: '0.76rem' }}>Select Scope →</Typography>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Card sx={{ borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
              <CardActionArea onClick={() => onSelectScope('campus_trichy')} sx={{ p: 0.75 }}>
                <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                    <Typography sx={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>🏫 SRM Trichy</Typography>
                    <Chip label="Select to explore" size="small" variant="outlined" sx={{ fontSize: '0.68rem', height: 22 }} />
                  </Box>
                  <Typography color="text.secondary" sx={{ mb: 1.25, fontSize: '0.76rem', lineHeight: 1.4 }}>
                    Click to open details &amp; sub-nodes
                  </Typography>
                  <Typography color="primary" sx={{ fontWeight: 700, fontSize: '0.76rem' }}>Select Scope →</Typography>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        </Grid>
      </Box>
    );
  }

  // Empty-state placeholder for B.Arch / SEAD when no dataset has been uploaded yet
  if (groupKey === 'B.Arch') {
    const hasAnyBArch = [
      data.publications, data.patents, data.funded_projects, data.consultancy_projects,
      data.research_awards, data.research_supervisors, data.research_scholars, data.faculty_counts,
    ].some((arr) => (arr || []).some((r) => r.business_unit === 'B.Arch'));
    if (!hasAnyBArch) {
      return (
        <Box>
          <Button variant="outlined" size="small" startIcon={<ArrowBackIcon />} onClick={() => onSelectScope('college_srmist')} sx={{ mb: 2, fontWeight: 600 }}>
            Back to SRM Institute of Science and Technology
          </Button>
          <Paper sx={{ p: 4, borderRadius: 3, textAlign: 'center', border: '1px solid #e2e8f0' }}>
            <Typography variant="h5" fontWeight={800} gutterBottom>{selectedNode?.label || 'SEAD (B.Arch)'}</Typography>
            <Typography variant="body2" color="text.secondary">Research dataset for this institution will appear here once uploaded.</Typography>
          </Paper>
        </Box>
      );
    }
  }

  // Supervisor Detail Drill-down (7 clean columns)
  if (section === 'people' && selectedSupervisor) {
    const assigned = scholars.filter((sc) => samePerson(sc.supervisor_name, selectedSupervisor.supervisor_name));
    const raw = selectedSupervisor.raw_data || {};
    const maxCap = raw['Maximum Scholar Capacity'] || raw.max_capacity || 8;
    const avail = Math.max(0, Number(maxCap) - assigned.length);

    return (
      <Box>
        <Button startIcon={<ArrowBackIcon />} onClick={() => setSelectedSupervisor(null)} sx={{ mb: 2, fontWeight: 600 }}>
          Back to Research Community
        </Button>
        <Paper elevation={0} sx={{ p: 3, mb: 3, borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
          <Typography variant="h5" fontWeight={800} color="#0f294a">{selectedSupervisor.supervisor_name}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {selectedSupervisor.department} · {selectedSupervisor.business_unit} · Emp ID: {selectedSupervisor.employee_id || '—'}
          </Typography>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4 }}><Paper variant="outlined" sx={{ p: 2, bgcolor: '#f0fdf4' }}><Typography variant="caption">Maximum Scholar Capacity</Typography><Typography variant="h5" fontWeight={800}>{maxCap}</Typography></Paper></Grid>
            <Grid size={{ xs: 12, sm: 4 }}><Paper variant="outlined" sx={{ p: 2, bgcolor: '#eff6ff' }}><Typography variant="caption">Current Scholar Count</Typography><Typography variant="h5" fontWeight={800}>{assigned.length}</Typography></Paper></Grid>
            <Grid size={{ xs: 12, sm: 4 }}><Paper variant="outlined" sx={{ p: 2, bgcolor: '#fffbeb' }}><Typography variant="caption">Available Vacancies</Typography><Typography variant="h5" fontWeight={800}>{avail}</Typography></Paper></Grid>
          </Grid>
        </Paper>

        <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 2.5 }}>
          <Table size="small">
            <TableHead sx={{ bgcolor: '#f8fafc' }}>
              <TableRow>
                <TableCell><b>S.No</b></TableCell>
                <TableCell><b>Scholar Name</b></TableCell>
                <TableCell><b>Registration Number</b></TableCell>
                <TableCell><b>Department</b></TableCell>
                <TableCell><b>Status (FT/PT)</b></TableCell>
                <TableCell><b>Joining Year</b></TableCell>
                <TableCell><b>Research Status</b></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {assigned.length === 0 ? (
                <TableRow><TableCell colSpan={7} align="center" sx={{ py: 3 }}>No research scholars currently assigned.</TableCell></TableRow>
              ) : assigned.map((sc, i) => (
                <TableRow key={sc.id} hover>
                  <TableCell>{i + 1}</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>{sc.scholar_name}</TableCell>
                  <TableCell>{sc.register_number || '—'}</TableCell>
                  <TableCell>{sc.department}</TableCell>
                  <TableCell><Chip label={sc.category || 'Full-time'} size="small" sx={getCategoryChipSx(sc.category)} /></TableCell>
                  <TableCell>{sc.year_of_enrollment || sc.year || '—'}</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>{getScholarStatus(sc)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>
    );
  }

  const pageHeaderMap = {
    home: { title: `${deptName || groupKey || 'Research Index'} · Research Dashboard`, intro: `Viewing research performance for ${deptName || groupKey || 'all departments'}. Publications, Patents, Funded Projects, Consultancy, and Research Community dataset.` },
    publications: { title: 'Scopus publications', intro: 'Scopus-indexed publications (filtered by selected department scope).' },
    patents: { title: 'Patents', intro: 'Patent filings, published patents, and granted patents (filtered by selected department scope).' },
    people: { title: 'Research community', intro: 'Research supervisors, scholar capacities, and enrolled PhD scholars.' },
    awards: { title: 'Research awards', intro: 'Faculty research recognitions and honors.' },
    funded: { title: 'Funded projects', intro: 'Sponsored research projects and industry consultancy.' },
  };
  const hdrInfo = pageHeaderMap[section] || pageHeaderMap.home;

  const PageHeader = () => (
    <Box sx={{ mb: 2 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5 }}>
        <Box>
          <Typography variant="caption" sx={{ color: '#b45309', fontWeight: 700, letterSpacing: '0.06em' }}>
            — INSTITUTIONAL RESEARCH PERFORMANCE
          </Typography>
          <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f294a', mt: 0.2 }}>
            {hdrInfo.title}
          </Typography>
        </Box>
        <Chip label="2024–2026" size="small" sx={{ bgcolor: '#eff6ff', color: '#1e40af', fontWeight: 700, border: '1px solid #bfdbfe' }} />
      </Box>
      <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px solid #e2e8f0', bgcolor: '#fff' }}>
        <Typography variant="caption" sx={{ color: '#b45309', fontWeight: 700, letterSpacing: '0.05em' }}>
          — RESEARCH PERFORMANCE · 2024–2026
        </Typography>
        <Typography variant="body2" sx={{ color: '#334155', mt: 0.4 }}>
          {hdrInfo.intro}
        </Typography>
      </Paper>
    </Box>
  );

  const FilterBar = (showSearch = true) => (
    <Box>
      <PageHeader />
      <Paper elevation={0} sx={{ p: 1.5, mb: 2.5, borderRadius: 2, border: '1px solid #e2e8f0', display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
        <Typography variant="body2" fontWeight={600} color="#334155">Filter by year</Typography>
        <FormControl size="small" sx={{ minWidth: 100 }}>
          <Select value={year} onChange={(e) => setYear(Number(e.target.value))} sx={{ bgcolor: '#1e40af', color: '#fff', fontWeight: 700, '& .MuiSvgIcon-root': { color: '#fff' } }}>
            {[2024, 2025, 2026].map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
          </Select>
        </FormControl>
        {showSearch && (
          <TextField size="small" placeholder={`Search ${section}...`} value={search} onChange={(e) => setSearch(e.target.value)} sx={{ flexGrow: 1, minWidth: 220 }} />
        )}
      </Paper>
    </Box>
  );

  // OVERVIEW SECTION
  if (section === 'home') {
    const kpis = [
      { label: 'TOTAL FACULTY', val: totalFaculty, note: 'Faculty members', color: '#eab308', go: null },
      { label: 'PUBLICATIONS', val: pubs.length, note: 'Scopus publications', color: '#10b981', go: 'publications' },
      { label: 'PATENT RECORDS', val: patents.length, note: 'Patents filed / recorded', color: '#0284c7', go: 'patents' },
      { label: 'GRANTED PATENTS', val: grantedPatents, note: 'Granted status', color: '#eab308', go: 'patents' },
      { label: 'PUBLISHED PATENTS', val: publishedPatents, note: 'Published status', color: '#10b981', go: 'patents' },
      { label: 'RESEARCH AWARDS', val: awards.length, note: 'Faculty recognitions', color: '#0284c7', go: 'awards' },
      { label: 'RESEARCH SUPERVISORS', val: supervisors.length, note: 'Research guides', color: '#eab308', go: 'people' },
      { label: 'RESEARCH SCHOLARS', val: scholars.length, note: 'Registered scholars', color: '#10b981', go: 'people' },
      { label: 'FUNDED PROJECTS', val: funded.length, note: 'Projects awarded', color: '#0284c7', go: 'funded' },
      ...(!groupKey || groupKey === 'E&T'
        ? [{ label: 'CONSULTANCY PROJECTS', val: consultancy.length, note: 'Industry consultancy', color: '#10b981', go: 'funded' }]
        : []),
    ];
    return (
      <Box>
        {FilterBar(false)}
        <Grid container spacing={2} sx={{ mb: 3 }}>
          {kpis.map((k) => (
            <Grid size={{ xs: 12, sm: 6, md: 2.4 }} key={k.label}>
              <KpiCard label={k.label} value={k.val} note={k.note} accentColor={k.color} onClick={k.go ? () => setSection(k.go) : undefined} />
            </Grid>
          ))}
        </Grid>

        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, md: 6 }}><TrendBarChart title="Publications (3-Year Trend)" data={makeTrend(data.publications)} barColor="#0ea5e9" /></Grid>
          <Grid size={{ xs: 12, md: 6 }}><TrendBarChart title="Patents (3-Year Trend)" data={makeTrend(data.patents)} barColor="#10b981" /></Grid>
          <Grid size={{ xs: 12, md: 6 }}><TrendBarChart title="Funded Projects (3-Year Trend)" data={makeTrend(data.funded_projects)} barColor="#f59e0b" /></Grid>
          <Grid size={{ xs: 12, md: 6 }}><TrendBarChart title="Research Awards (3-Year Trend)" data={makeTrend(data.research_awards)} barColor="#8b5cf6" /></Grid>
        </Grid>
      </Box>
    );
  }

  const sortByDept = (arr) => [...arr].sort((a, b) => getDeptOrderIndex(groupKey || a.business_unit, a.department) - getDeptOrderIndex(groupKey || b.business_unit, b.department));

  // RESEARCH COMMUNITY
  if (section === 'people') {
    const ftCount = scholars.filter((s) => (s.category || '').toLowerCase().includes('full')).length;
    const ptIntCount = scholars.filter((s) => {
      const c = (s.category || '').toLowerCase();
      return c.includes('part') && c.includes('internal');
    }).length;
    const ptExtCount = scholars.filter((s) => {
      const c = (s.category || '').toLowerCase();
      return c.includes('part') && !c.includes('internal');
    }).length;
    const getDesig = (s) => {
      const raw = s.raw_data || {};
      return raw.designation || raw.Designation || raw.designation_name || raw.Position || s.discipline || '—';
    };
    const sortedSups = [...supervisors].sort((a, b) => {
      const dd = getDeptOrderIndex(groupKey || a.business_unit, a.department) - getDeptOrderIndex(groupKey || b.business_unit, b.department);
      if (dd !== 0) return dd;
      if ((a.department || '').toLowerCase().includes('mca') && (b.department || '').toLowerCase().includes('mca')) {
        const pa = mcaPinnedRank(a.supervisor_name);
        const pb = mcaPinnedRank(b.supervisor_name);
        if (pa !== pb) return pa - pb;
      }
      const ra = desigRank(getDesig(a));
      const rb = desigRank(getDesig(b));
      if (ra !== rb) return ra - rb;
      return (a.supervisor_name || '').localeCompare(b.supervisor_name || '');
    }).filter((s) => !search || (s.supervisor_name + ' ' + s.department).toLowerCase().includes(search.toLowerCase()));

    return (
      <Box>
        {FilterBar(true)}
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6, md: 2.4 }}><KpiCard label="TOTAL SCHOLARS" value={scholars.length} note={`Cumulative (2024–${year})`} accentColor="#eab308" /></Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2.4 }}><KpiCard label="FULL-TIME SCHOLARS" value={ftCount} note={`Full-time mode · 2024–${year}`} accentColor="#10b981" /></Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2.4 }}><KpiCard label="PART-TIME INTERNAL SCHOLARS" value={ptIntCount} note={`PT Internal · 2024–${year}`} accentColor="#0284c7" /></Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2.4 }}><KpiCard label="PART-TIME EXTERNAL SCHOLARS" value={ptExtCount} note={`PT External · 2024–${year}`} accentColor="#eab308" /></Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2.4 }}><KpiCard label="RESEARCH SUPERVISORS" value={supervisors.length} note={`Active guides · 2024–${year}`} accentColor="#10b981" /></Grid>
        </Grid>

        <Grid container spacing={2.5} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, md: 5 }}><TrendBarChart title="3-Year Trend (Scholars)" data={makeTrend(data.research_scholars, true)} barColor="#0ea5e9" /></Grid>
          <Grid size={{ xs: 12, md: 7 }}><DeptComparisonChart items={makeDeptComparison(scholars)} barColor="#10b981" /></Grid>
        </Grid>

        <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 2.5 }}>
          <Table size="small">
            <TableHead sx={{ bgcolor: '#f8fafc' }}>
              <TableRow>
                <TableCell><b>SUPERVISOR NAME</b></TableCell>
                <TableCell><b>DEPARTMENT</b></TableCell>
                <TableCell><b>DESIGNATION</b></TableCell>
                <TableCell align="center"><b>MAX CAPACITY</b></TableCell>
                <TableCell align="center"><b>CURRENT SCHOLARS</b></TableCell>
                <TableCell align="center"><b>VACANCIES</b></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {sortedSups.map((s) => {
                const cnt = scholars.filter((sc) => samePerson(sc.supervisor_name, s.supervisor_name)).length;
                const raw = s.raw_data || {};
                const maxCap = Number(raw['Maximum Scholar Capacity'] || raw.max_capacity || 8);
                const avail = Math.max(0, maxCap - cnt);
                return (
                  <TableRow key={s.id} hover>
                    <TableCell>
                      <Link component="button" fontWeight={700} underline="hover" onClick={() => setSelectedSupervisor(s)}>
                        {s.supervisor_name} ↗
                      </Link>
                    </TableCell>
                    <TableCell>{s.department}</TableCell>
                    <TableCell>{getDesig(s)}</TableCell>
                    <TableCell align="center">{maxCap}</TableCell>
                    <TableCell align="center"><b>{cnt}</b></TableCell>
                    <TableCell align="center"><Typography color="primary" fontWeight={700}>{avail}</Typography></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>
    );
  }

  // PUBLICATIONS / PATENTS / AWARDS / FUNDED PROJECTS
  const otherPatents = Math.max(0, patents.length - grantedPatents - publishedPatents);
  const secCfg = {
    publications: {
      arr: pubs,
      rawAll: data.publications,
      kpis: [
        ['PUBLICATIONS', pubs.length, 'Year total', '#eab308'],
        ['JOURNALS', new Set(pubs.map((p) => p.publisher || p.journal).filter(Boolean)).size, 'Represented publishers', '#10b981'],
      ],
    },
    patents: {
      arr: patents,
      rawAll: data.patents,
      kpis: [
        ['PATENT RECORDS', patents.length, 'Year total', '#eab308'],
        ['GRANTED PATENTS', grantedPatents, 'Granted', '#10b981'],
        ['PUBLISHED PATENTS', publishedPatents, 'Published', '#0284c7'],
        ['OTHER / FILED', otherPatents, 'Other status', '#eab308'],
      ],
    },
    awards: {
      arr: awards,
      rawAll: data.research_awards,
      kpis: [
        ['RESEARCH AWARDS', awards.length, 'Award records', '#eab308'],
        ['AWARD RECIPIENTS', new Set(awards.map((a) => a.faculty_name)).size, 'Faculty recognised', '#10b981'],
      ],
    },
    funded: {
      arr: fundedView === 'consultancy' ? consultancy : funded,
      rawAll: fundedView === 'consultancy' ? data.consultancy_projects : data.funded_projects,
      kpis: [
        [
          'FUNDED PROJECTS',
          funded.length,
          fundedView === 'funded' ? 'Sanctioned projects (Viewing)' : 'Sanctioned projects',
          '#eab308',
          () => setFundedView('funded'),
        ],
        [
          'CONSULTANCY PROJECTS',
          consultancy.length,
          fundedView === 'consultancy' ? 'Industry consultancy (Viewing)' : 'Industry consultancy',
          '#10b981',
          () => setFundedView('consultancy'),
        ],
      ],
    },
  }[section];

  const isConsultancyTable = section === 'funded' && fundedView === 'consultancy';
  const activeRows = sortByDept(secCfg.arr).filter((r) => !search || JSON.stringify(r).toLowerCase().includes(search.toLowerCase()));
  const kpiColMd = 12 / secCfg.kpis.length;

  return (
    <Box>
      {FilterBar(true)}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {secCfg.kpis.map((k) => (
          <Grid size={{ xs: 12, sm: 6, md: kpiColMd }} key={k[0]}>
            <KpiCard label={k[0]} value={k[1]} note={k[2]} accentColor={k[3]} onClick={k[4]} />
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, md: 5 }}><TrendBarChart title={isConsultancyTable ? 'Consultancy (3-Year Trend)' : '3-Year Trend'} data={makeTrend(secCfg.rawAll)} barColor="#0ea5e9" /></Grid>
        <Grid size={{ xs: 12, md: 7 }}><DeptComparisonChart items={makeDeptComparison(secCfg.arr)} barColor="#10b981" /></Grid>
      </Grid>

      <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 2.5 }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: '#f8fafc' }}>
            {isConsultancyTable ? (
              <TableRow>
                <TableCell><b>YEAR</b></TableCell>
                <TableCell><b>DEPARTMENT</b></TableCell>
                <TableCell><b>PROJECT TITLE</b></TableCell>
                <TableCell><b>FACULTY</b></TableCell>
                <TableCell><b>CLIENT / AGENCY</b></TableCell>
                <TableCell><b>AMOUNT</b></TableCell>
                <TableCell><b>STATUS</b></TableCell>
              </TableRow>
            ) : (
              <TableRow>
                <TableCell><b>YEAR</b></TableCell>
                <TableCell><b>DEPARTMENT</b></TableCell>
                <TableCell><b>TITLE / NAME</b></TableCell>
                <TableCell><b>AUTHOR / PI / FACULTY</b></TableCell>
                <TableCell><b>DETAILS</b></TableCell>
              </TableRow>
            )}
          </TableHead>
          <TableBody>
            {(rowsPerPage > 0
              ? activeRows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
              : activeRows
            ).map((r) => isConsultancyTable ? (
              <TableRow key={r.id} hover>
                <TableCell>{r.year}</TableCell>
                <TableCell>{r.department}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{r.project_title}</TableCell>
                <TableCell>{r.faculty_name || '—'}</TableCell>
                <TableCell>{r.client_name || r.funding_agency || '—'}</TableCell>
                <TableCell>{r.amount || '—'}</TableCell>
                <TableCell>{r.status || '—'}</TableCell>
              </TableRow>
            ) : (
              <TableRow key={r.id} hover>
                <TableCell>{r.year}</TableCell>
                <TableCell>{r.department}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{r.paper_title || r.patent_title || r.project_title || r.award_name}</TableCell>
                <TableCell>{r.author || r.inventors || r.principal_investigator || r.faculty_name || '—'}</TableCell>
                <TableCell>{r.indexing_type || r.patent_status || r.funding_agency || r.awarding_org || '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <TablePagination
          component="div"
          count={activeRows.length}
          page={page}
          onPageChange={(_, newPage) => setPage(newPage)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(parseInt(e.target.value, 10));
            setPage(0);
          }}
          rowsPerPageOptions={[25, 50, 100, { label: 'All', value: -1 }]}
        />
      </TableContainer>
    </Box>
  );
}
