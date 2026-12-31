import React, { useEffect, useState } from 'react';
import {
  Box, Paper, TextField, Select, MenuItem, FormControl, InputLabel, Button,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TablePagination, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions, Checkbox, FormControlLabel,
  Grid, Typography, Alert
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { apiAdminListUsers, apiAdminCreateUser, apiAdminUpdateUser, apiAdminDeleteUser } from '../api';
import { samePerson } from '../nameUtils';

const ALL_ROLES = [
  { key: 'scholar', label: 'Scholar' },
  { key: 'supervisor', label: 'Research Supervisor' },
  { key: 'hod', label: 'HOD' },
  { key: 'rd_coordinator', label: 'R&D Coordinator' },
  { key: 'deputy_dean', label: 'Deputy Dean' },
  { key: 'dean', label: 'Dean' },
  { key: 'chairman', label: 'Chairman' },
  { key: 'super_admin', label: 'Super Admin' },
];
const GROUPS = ['FLABS', 'E&T', 'Management', 'B.Arch', 'EEC', 'SRMDC', 'ALL'];

export default function AdminUsersPanel({ supervisors = [], scholars = [], onRefreshData }) {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [filterGroup, setFilterGroup] = useState('');
  const [filterRole, setFilterRole] = useState('');
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [err, setErr] = useState('');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [empOrReg, setEmpOrReg] = useState('');
  const [group, setGroup] = useState('FLABS');
  const [dept, setDept] = useState('');
  const [roles, setRoles] = useState([]);
  const [supName, setSupName] = useState('');
  const [schMode, setSchMode] = useState('Full-time');
  const [schYear, setSchYear] = useState(2026);
  const [schRecId, setSchRecId] = useState(null);
  const [primaryRole, setPrimaryRole] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [userPassword, setUserPassword] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(50);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [panelErr, setPanelErr] = useState('');

  const load = async () => {
    try {
      const data = await apiAdminListUsers();
      setUsers(data);
    } catch (ex) {
      setPanelErr(ex.message || 'Failed to load users.');
    }
  };

  useEffect(() => { load(); }, []);
  useEffect(() => { setPage(0); }, [search, filterGroup, filterRole]);

  const filtered = users.filter((u) => {
    if (filterGroup && u.institution_group !== filterGroup) return false;
    const rList = (u.roles || []).map((r) => r.role);
    if (filterRole && !rList.includes(filterRole)) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = [u.full_name, u.email, u.employee_id, u.register_number, u.department].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleOpenAdd = () => {
    setEditId(null);
    setFullName(''); setEmail(''); setEmpOrReg(''); setGroup('FLABS'); setDept('');
    setRoles([]); setPrimaryRole(''); setIsActive(true); setUserPassword(''); setSupName(''); setSchMode('Full-time'); setSchYear(2026); setSchRecId(null); setErr('');
    setOpen(true);
  };

  const handleOpenEdit = (u) => {
    const uGroup = u.institution_group || 'FLABS';
    const rec = scholars.find(
      (s) =>
        (u.scholar_record_id && s.id === u.scholar_record_id) ||
        (u.register_number && s.register_number && String(s.register_number).trim().toUpperCase() === String(u.register_number).trim().toUpperCase())
    );
    const matchingSup = rec?.supervisor_name
      ? supervisors.find((sp) => (uGroup === 'ALL' || sp.business_unit === uGroup) && samePerson(sp.supervisor_name, rec.supervisor_name))
      : null;

    const uRoles = (u.roles || []).map((r) => r.role);
    const prim = (u.roles || []).find((r) => r.is_primary)?.role || uRoles[0] || '';
    setEditId(u.id);
    setFullName(u.full_name || '');
    setEmail(u.email || '');
    setEmpOrReg(u.employee_id || u.register_number || '');
    setGroup(uGroup);
    setDept(u.department || '');
    setRoles(uRoles);
    setPrimaryRole(prim);
    setIsActive(u.is_active !== false);
    setUserPassword('');
    setSupName(matchingSup ? matchingSup.supervisor_name : (rec?.supervisor_name || ''));
    setSchMode(rec?.category || 'Full-time');
    setSchYear(rec?.year_of_enrollment || rec?.year || 2026);
    setSchRecId(u.scholar_record_id || rec?.id || null);
    setErr('');
    setOpen(true);
  };

  const toggleRole = (rk) => {
    setRoles((prev) => {
      const next = prev.includes(rk) ? prev.filter((x) => x !== rk) : [...prev, rk];
      setPrimaryRole((curr) => (next.includes(curr) ? curr : (next[0] || '')));
      return next;
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (roles.length === 0) { setErr('Select at least one role.'); return; }
    const orderedRoles = primaryRole && roles.includes(primaryRole)
      ? [primaryRole, ...roles.filter((r) => r !== primaryRole)]
      : roles;
    try {
      const payload = {
        full_name: fullName,
        email: email || null,
        employee_or_reg: empOrReg || null,
        institution_group: group,
        department: dept || null,
        roles: orderedRoles,
        is_active: isActive,
        password: userPassword.trim() || undefined,
        supervisor_name: supName || null,
        scholar_mode: schMode,
        scholar_year: Number(schYear) || 2026,
        scholar_record_id: schRecId || null,
      };
      if (editId) {
        await apiAdminUpdateUser(editId, payload);
      } else {
        await apiAdminCreateUser(payload);
      }
      setOpen(false);
      await load();
      if (onRefreshData) onRefreshData();
    } catch (ex) {
      setErr(ex.message);
    }
  };

  const handleDelete = (u) => {
    setDeleteTarget(u);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setPanelErr('');
    try {
      await apiAdminDeleteUser(deleteTarget.id);
      setDeleteTarget(null);
      await load();
    } catch (ex) {
      setDeleteTarget(null);
      setPanelErr(ex.message || 'Failed to delete user.');
    }
  };

  const groupSups = supervisors.filter((s) => group === 'ALL' || s.business_unit === group);

  return (
    <Box>
      {panelErr && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setPanelErr('')}>{panelErr}</Alert>}
      <Paper sx={{ p: 2, mb: 2, display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', justifyContent: 'space-between' }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
          <TextField size="small" label="Search name, email, ID, dept" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ minWidth: 240 }} />
          <FormControl size="small" sx={{ minWidth: 140 }}>
            <InputLabel>Group</InputLabel>
            <Select value={filterGroup} label="Group" onChange={(e) => setFilterGroup(e.target.value)}>
              <MenuItem value="">All Groups</MenuItem>
              {GROUPS.map((g) => <MenuItem key={g} value={g}>{g}</MenuItem>)}
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 160 }}>
            <InputLabel>Role</InputLabel>
            <Select value={filterRole} label="Role" onChange={(e) => setFilterRole(e.target.value)}>
              <MenuItem value="">All Roles</MenuItem>
              {ALL_ROLES.map((r) => <MenuItem key={r.key} value={r.key}>{r.label}</MenuItem>)}
            </Select>
          </FormControl>
          <Typography variant="body2" color="text.secondary" fontWeight={600}>
            Showing {filtered.length} of {users.length} users
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={handleOpenAdd} sx={{ bgcolor: '#1e3a8a' }}>
          Add User
        </Button>
      </Paper>

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead sx={{ bgcolor: '#f8fafc' }}>
            <TableRow>
              <TableCell><b>Full Name</b></TableCell>
              <TableCell><b>Email</b></TableCell>
              <TableCell><b>Emp ID / Reg No</b></TableCell>
              <TableCell><b>Group</b></TableCell>
              <TableCell><b>Department</b></TableCell>
              <TableCell><b>Roles</b></TableCell>
              <TableCell><b>Actions</b></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {(rowsPerPage > 0 ? filtered.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage) : filtered).map((u) => (
              <TableRow key={u.id} hover>
                <TableCell sx={{ fontWeight: 600 }}>
                  {u.full_name}
                  {u.is_active === false && <Chip label="Inactive" size="small" color="error" variant="outlined" sx={{ ml: 1, height: 18, fontSize: '0.68rem' }} />}
                </TableCell>
                <TableCell>{u.email || '—'}</TableCell>
                <TableCell>{u.employee_id || u.register_number || '—'}</TableCell>
                <TableCell>{u.institution_group}</TableCell>
                <TableCell>{u.department || '—'}</TableCell>
                <TableCell>
                  {(u.roles || []).map((r, i) => (
                    <Chip key={i} label={r.role} size="small" sx={{ mr: 0.5, mb: 0.5, bgcolor: '#eef2ff', color: '#3730a3', fontWeight: 600 }} />
                  ))}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  <Button size="small" onClick={() => handleOpenEdit(u)} sx={{ mr: 0.5 }}>Edit</Button>
                  <Button size="small" color="error" onClick={() => handleDelete(u)}>Delete</Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <TablePagination
          component="div"
          count={filtered.length}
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

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle fontWeight={700}>{editId ? 'Edit User & Roles' : 'Add New User'}</DialogTitle>
        <form onSubmit={handleSave}>
          <DialogContent dividers>
            {err && <Alert severity="error" sx={{ mb: 2 }}>{err}</Alert>}
            <TextField fullWidth size="small" label="Full Name *" value={fullName} onChange={(e) => setFullName(e.target.value)} required sx={{ mb: 2 }} />
            <TextField fullWidth size="small" label="Official Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} sx={{ mb: 2 }} />
            <Grid container spacing={2} sx={{ mb: 2 }}>
              <Grid size={6}><TextField fullWidth size="small" label="Employee ID / Reg No" value={empOrReg} onChange={(e) => setEmpOrReg(e.target.value)} /></Grid>
              <Grid size={6}>
                <FormControl fullWidth size="small">
                  <InputLabel>Group *</InputLabel>
                  <Select value={group} label="Group *" onChange={(e) => setGroup(e.target.value)}>
                    {GROUPS.map((g) => <MenuItem key={g} value={g}>{g}</MenuItem>)}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
            <TextField fullWidth size="small" label="Department" value={dept} onChange={(e) => setDept(e.target.value)} sx={{ mb: 2 }} />
            <Grid container spacing={2} sx={{ mb: 2, alignItems: 'center' }}>
              <Grid size={7}>
                <TextField
                  fullWidth
                  size="small"
                  type="password"
                  label={editId ? 'Reset Password (optional)' : 'Initial Password (default: 123456)'}
                  value={userPassword}
                  onChange={(e) => setUserPassword(e.target.value)}
                />
              </Grid>
              <Grid size={5}>
                <FormControlLabel
                  control={<Checkbox size="small" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />}
                  label="Active Account"
                />
              </Grid>
            </Grid>
            <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>Assigned Roles *</Typography>
            <Grid container spacing={1} sx={{ mb: 2 }}>
              {ALL_ROLES.map((r) => (
                <Grid size={6} key={r.key}>
                  <FormControlLabel
                    control={<Checkbox size="small" checked={roles.includes(r.key)} onChange={() => toggleRole(r.key)} />}
                    label={r.label}
                  />
                </Grid>
              ))}
            </Grid>
            {roles.length > 1 && (
              <FormControl fullWidth size="small" sx={{ mb: 2 }}>
                <InputLabel>Primary Role</InputLabel>
                <Select value={primaryRole || roles[0]} label="Primary Role" onChange={(e) => setPrimaryRole(e.target.value)}>
                  {roles.map((rk) => (
                    <MenuItem key={rk} value={rk}>{ALL_ROLES.find((a) => a.key === rk)?.label || rk}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}
            {roles.includes('scholar') && (
              <Paper variant="outlined" sx={{ p: 2, bgcolor: '#f8fafc' }}>
                <Typography variant="caption" fontWeight={700} color="primary">SCHOLAR → SUPERVISOR MAPPING</Typography>
                <FormControl fullWidth size="small" sx={{ mt: 1, mb: 1.5 }}>
                  <InputLabel>Assigned Supervisor</InputLabel>
                  <Select value={supName} label="Assigned Supervisor" onChange={(e) => setSupName(e.target.value)}>
                    <MenuItem value="">-- Select Supervisor --</MenuItem>
                    {groupSups.map((s) => <MenuItem key={s.id} value={s.supervisor_name}>{s.supervisor_name} ({s.department})</MenuItem>)}
                  </Select>
                </FormControl>
                <Grid container spacing={2}>
                  <Grid size={6}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Mode</InputLabel>
                      <Select value={schMode} label="Mode" onChange={(e) => setSchMode(e.target.value)}>
                        <MenuItem value="Full-time">Full-time</MenuItem>
                        <MenuItem value="Part-time Internal">Part-time Internal</MenuItem>
                        <MenuItem value="Part-time External">Part-time External</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid size={6}><TextField fullWidth size="small" type="number" label="Joining Year" value={schYear} onChange={(e) => setSchYear(e.target.value)} /></Grid>
                </Grid>
              </Paper>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" sx={{ bgcolor: '#1e3a8a' }}>Save User</Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle fontWeight={700}>Confirm Delete</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2">
            Are you sure you want to delete user <b>{deleteTarget?.full_name}</b>?
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={confirmDelete}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
