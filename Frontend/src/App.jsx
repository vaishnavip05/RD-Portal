import React, { useEffect, useState } from 'react';
import {
  AppBar, Toolbar, Typography, Box, Button, Select, MenuItem, Drawer, List,
  ListItemButton, ListItemText, Collapse, CircularProgress, CssBaseline
} from '@mui/material';
import ExpandLess from '@mui/icons-material/ExpandLess';
import ExpandMore from '@mui/icons-material/ExpandMore';
import LogoutIcon from '@mui/icons-material/Logout';
import { getStoredUser, clearStoredUser, switchStoredRole, apiFetchDashboardAll } from './api';
import { SCOPE_TREE } from './scopeData';
import LoginPage from './components/LoginPage';
import DashboardContent from './components/DashboardContent';
import ScholarReportsPanel from './components/ScholarReportsPanel';
import AdminUsersPanel from './components/AdminUsersPanel';
import AddDataModal from './components/AddDataModal';

const DRAWER_WIDTH = 220;

function findNodeById(node, id) {
  if (node.id === id) return node;
  for (const ch of node.children || []) {
    const f = findNodeById(ch, id);
    if (f) return f;
  }
  return null;
}

function getVisibleRootNodes(user) {
  if (!user || user.scope === 'ALL') return [SCOPE_TREE];
  const gMap = { FLABS: 'group_flabs', 'E&T': 'group_ent', Management: 'group_management', 'B.Arch': 'group_sead' };
  const grpNode = findNodeById(SCOPE_TREE, gMap[user.group]);
  if (!grpNode) return [SCOPE_TREE];
  if (user.scope === 'DEPARTMENT_ONLY' && user.department) {
    const dNode = (grpNode.children || []).find((d) => d.label.toLowerCase() === user.department.toLowerCase());
    if (dNode) return [dNode];
    return [{ id: `dept_${user.department}`, label: user.department, type: 'dept', groupKey: user.group, children: [] }];
  }
  return [grpNode];
}
function getInitialNode(user) {
  return getVisibleRootNodes(user)[0] || SCOPE_TREE;
}

function getInitialNodeUnused(user) {
  if (user.role === 'chairman' || user.role === 'super_admin') return SCOPE_TREE;
  const gMap = { FLABS: 'group_flabs', 'E&T': 'group_ent', Management: 'group_management', 'B.Arch': 'group_sead' };
  const grpNode = findNodeById(SCOPE_TREE, gMap[user.group]) || SCOPE_TREE;
  if (user.scope === 'DEPARTMENT_ONLY' && user.department) {
    const dNode = (grpNode.children || []).find((d) => d.label.toLowerCase() === user.department.toLowerCase());
    if (dNode) return dNode;
  }
  return grpNode;
}

export default function App() {
  const [user, setUser] = useState(() => getStoredUser());
  const [section, setSection] = useState('home');
  const [selectedNode, setSelectedNode] = useState(() => getInitialNode(getStoredUser()));
  const [expanded, setExpanded] = useState({ root_all_colleges: true, campus_ramapuram: true, college_srmist: true });
  const [data, setData] = useState(null);
  const [addDataType, setAddDataType] = useState(null);

  useEffect(() => {
    if (user) {
      setSelectedNode(getInitialNode(user));
      if (user.role === 'scholar' || user.role === 'supervisor') setSection('scholar-reports');
      else if (user.role === 'super_admin') setSection('user-management');
      else setSection('home');
      apiFetchDashboardAll().then(setData).catch(console.error);
    }
  }, [user?.id, user?.role]);

  if (!user) {
    return (
      <>
        <CssBaseline />
        <LoginPage onLoginSuccess={(u) => setUser(u)} />
      </>
    );
  }

  const isScholarOrSup = user.role === 'scholar' || user.role === 'supervisor';
  const navItems = [
    { key: 'home', label: 'Overview' },
    { key: 'publications', label: 'Publications' },
    { key: 'patents', label: 'Patents' },
    { key: 'people', label: 'Research community' },
    { key: 'awards', label: 'Awards' },
    { key: 'funded', label: 'Funded projects' },
  ];
  if (['hod', 'dean', 'deputy_dean', 'rd_coordinator'].includes(user.role)) {
    navItems.push({ key: 'scholar-reports', label: 'Scholar Reports 📄' });
  }
  if (user.role === 'super_admin') {
    navItems.push({ key: 'user-management', label: 'User Management ⚙️' });
  }

  const renderTree = (node, depth = 0) => {
    const hasChildren = (node.children || []).length > 0;
    const isOpen = !!expanded[node.id];
    const isSel = selectedNode?.id === node.id;
    return (
      <React.Fragment key={node.id}>
        <ListItemButton
          selected={isSel}
          onClick={() => {
            setSelectedNode(node);
            if (hasChildren) setExpanded((p) => ({ ...p, [node.id]: !p[node.id] }));
          }}
          sx={{
            pl: 1.5 + depth * 1.2,
            py: 0.35,
            borderRadius: 1,
            mx: 0.6,
            bgcolor: isSel ? 'rgba(245, 158, 11, 0.16)' : 'transparent',
            borderLeft: isSel ? '3px solid #f59e0b' : '3px solid transparent',
            '&:hover': { bgcolor: 'rgba(255,255,255,0.08)' },
          }}
        >
          <ListItemText primary={node.label} primaryTypographyProps={{ fontSize: 10.5, fontWeight: isSel ? 700 : 500, color: isSel ? '#fbbf24' : '#e2e8f0', lineHeight: 1.25 }} />
          {isSel && <Typography variant="caption" sx={{ color: '#fbbf24', mr: 0.5, fontWeight: 700 }}>✓</Typography>}
          {hasChildren && (isOpen ? <ExpandLess fontSize="small" /> : <ExpandMore fontSize="small" />)}
        </ListItemButton>
        {hasChildren && (
          <Collapse in={isOpen} timeout="auto" unmountOnExit>
            <List component="div" disablePadding>
              {node.children.map((ch) => renderTree(ch, depth + 1))}
            </List>
          </Collapse>
        )}
      </React.Fragment>
    );
  };

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: '#f8fafc' }}>
      <CssBaseline />
      <AppBar position="fixed" sx={{ zIndex: (t) => t.zIndex.drawer + 1, bgcolor: '#0f294a' }}>
        <Toolbar sx={{ gap: 0.75, flexWrap: 'nowrap', minHeight: 50, px: 1.5, overflow: 'hidden' }}>
          <Box sx={{ bgcolor: '#fff', borderRadius: 1, px: 0.6, py: 0.25, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            <img src="/SRMGROUPFINAL-LOGO.png" alt="SRM" style={{ height: 24, display: 'block' }} />
          </Box>
          <Typography variant="body2" fontWeight={700} sx={{ mr: 0.5, whiteSpace: 'nowrap', flexShrink: 0, fontSize: 13 }}>
            SRM R&amp;D Portal
          </Typography>

          {!isScholarOrSup && (
            <Box sx={{ display: 'flex', gap: 0.25, flexWrap: 'nowrap', alignItems: 'center', border: '1px solid rgba(255,255,255,0.16)', borderRadius: 2, p: 0.3, bgcolor: 'rgba(255,255,255,0.04)', mr: 'auto' }}>
              {navItems.map((it) => {
                const active = section === it.key;
                return (
                  <Button
                    key={it.key}
                    size="small"
                    onClick={() => setSection(it.key)}
                    sx={{
                      color: active ? '#fff' : '#cbd5e1',
                      bgcolor: active ? 'rgba(255,255,255,0.18)' : 'transparent',
                      borderBottom: active ? '2px solid #f59e0b' : '2px solid transparent',
                      borderRadius: 1.5,
                      fontWeight: active ? 700 : 500,
                      textTransform: 'none',
                      whiteSpace: 'nowrap',
                      minWidth: 'auto',
                      px: 1,
                      py: 0.35,
                      fontSize: 11.5,
                      '&:hover': { bgcolor: 'rgba(255,255,255,0.12)' },
                    }}
                  >
                    {it.label}
                  </Button>
                );
              })}
            </Box>
          )}
          {isScholarOrSup && <Box sx={{ flexGrow: 1 }} />}

          <Typography variant="caption" sx={{ color: '#cbd5e1', fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0, fontSize: 11.5 }}>
            {user.name} · {user.role}
          </Typography>

          {user.roles && user.roles.length > 1 && (
            <Select
              size="small"
              value={user.role}
              onChange={(e) => {
                const updated = switchStoredRole(e.target.value);
                if (updated) setUser(updated);
              }}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', fontSize: 12, height: 32 }}
            >
              {user.roles.map((r) => (
                <MenuItem key={r.role} value={r.role}>View as: {r.role}</MenuItem>
              ))}
            </Select>
          )}

          <Button
            size="small"
            variant="outlined"
            startIcon={<LogoutIcon />}
            onClick={() => { clearStoredUser(); setUser(null); }}
            sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.35)', textTransform: 'none', whiteSpace: 'nowrap', flexShrink: 0 }}
          >
            Sign Out
          </Button>
        </Toolbar>
      </AppBar>

      {!isScholarOrSup && (
        <Drawer
          variant="permanent"
          sx={{
            width: DRAWER_WIDTH,
            flexShrink: 0,
            '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box', bgcolor: '#0b213f', color: '#e2e8f0' },
          }}
        >
          <Toolbar />
          <Box sx={{ p: 1.5, borderBottom: '1px solid rgba(255,255,255,0.1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="caption" fontWeight={700} sx={{ color: '#94a3b8' }}>INSTITUTIONAL SCOPE</Typography>
            <Button size="small" onClick={() => setSelectedNode(getInitialNode(user))} sx={{ color: '#cbd5e1', fontSize: 11, minWidth: 0, textTransform: 'none' }}>
              ↺ Reset
            </Button>
          </Box>
          <Box sx={{ px: 1.5, py: 1, bgcolor: 'rgba(255,255,255,0.05)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
            <Typography variant="caption" sx={{ color: '#fbbf24', fontWeight: 700 }}>
              🏠 {selectedNode?.label || 'ALL CAMPUSES'}
            </Typography>
          </Box>
          <List dense sx={{ '& .MuiListItemText-primary': { fontSize: '10.5px !important', lineHeight: 1.25 } }}>
            {getVisibleRootNodes(user).map((n) => renderTree(n))}
          </List>
          {user.role === 'rd_coordinator' && (
            <Box sx={{ p: 1.5, mt: 1, borderTop: '1px solid rgba(255,255,255,0.12)' }}>
              <Typography variant="caption" fontWeight={700} sx={{ color: '#94a3b8', display: 'block', mb: 1 }}>
                UPLOAD NEW DATA
              </Typography>
              {[
                { key: 'publication', label: '+ Publication' },
                { key: 'patent', label: '+ Patent' },
                { key: 'funded', label: '+ Funded Project' },
                ...(user.group === 'E&T' ? [{ key: 'consultancy', label: '+ Consultancy Project' }] : []),
                { key: 'supervisor', label: '+ Research Supervisor' },
                { key: 'scholar', label: '+ Research Scholar' },
                { key: 'award', label: '+ Research Award' },
              ].map((b) => (
                <Button
                  key={b.key}
                  fullWidth
                  size="small"
                  variant="outlined"
                  onClick={() => setAddDataType(b.key)}
                  sx={{
                    justifyContent: 'flex-start',
                    color: '#e2e8f0',
                    borderColor: 'rgba(255,255,255,0.18)',
                    mb: 0.8,
                    textTransform: 'none',
                    fontSize: 12.5,
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.08)', borderColor: '#38bdf8' },
                  }}
                >
                  {b.label}
                </Button>
              ))}
            </Box>
          )}
        </Drawer>
      )}

      <Box component="main" sx={{ flexGrow: 1, width: '100%', minWidth: 0, p: 3 }}>
        <Toolbar />
        {!data ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>
        ) : section === 'user-management' ? (
          <AdminUsersPanel supervisors={data.research_supervisors} />
        ) : section === 'scholar-reports' ? (
          <ScholarReportsPanel user={user} scholars={data.research_scholars} statuses={data.scholar_current_status} onRefreshData={() => apiFetchDashboardAll().then(setData)} />
        ) : (
          <DashboardContent
            section={section}
            setSection={setSection}
            selectedNode={selectedNode}
            onSelectScope={(id) => {
              const n = findNodeById(SCOPE_TREE, id);
              if (n) setSelectedNode(n);
            }}
            data={data}
          />
        )}
      </Box>
      <AddDataModal
        openType={addDataType}
        group={user.group || 'FLABS'}
        onClose={() => setAddDataType(null)}
        onSaved={() => apiFetchDashboardAll().then(setData)}
      />
    </Box>
  );
}
