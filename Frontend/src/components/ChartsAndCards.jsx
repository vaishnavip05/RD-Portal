import React from 'react';
import { Box, Typography, Paper } from '@mui/material';

export function KpiCard({ label, value, note, accentColor = '#0284c7', onClick }) {
  return (
    <Paper
      onClick={onClick}
      elevation={0}
      sx={{
        p: 1.5,
        borderRadius: 2,
        border: '1px solid #e2e8f0',
        borderTop: `3px solid ${accentColor}`,
        bgcolor: '#fff',
        cursor: onClick ? 'pointer' : 'default',
        transition: 'transform 0.15s, box-shadow 0.15s',
        '&:hover': onClick ? { transform: 'translateY(-2px)', boxShadow: '0 8px 20px -6px rgba(15,23,42,0.12)' } : {},
      }}
    >
      <Typography variant="caption" sx={{ fontWeight: 700, fontSize: 10.5, color: '#64748b', letterSpacing: '0.04em', textTransform: 'uppercase', display: 'block' }}>
        {label}
      </Typography>
      <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f294a', my: 0.4 }}>
        {value}
      </Typography>
      <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 500, fontSize: 11 }}>
        {note} {onClick ? '· View details →' : ''}
      </Typography>
    </Paper>
  );
}

export function TrendBarChart({ title, subtitle = 'Performance across 2024–2026', data = [], barColor = '#0ea5e9' }) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  return (
    <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2.5, border: '1px solid #e2e8f0', bgcolor: '#fff', height: '100%' }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0f294a', borderLeft: '3px solid #0f294a', pl: 1.2 }}>
        {title}
      </Typography>
      {subtitle && (
        <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mb: 2, pl: 1.5 }}>
          {subtitle}
        </Typography>
      )}
      <Box sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-around', height: 170, pt: 3, borderBottom: '1px solid #e2e8f0' }}>
        {data.map((d) => {
          const h = Math.max(12, Math.round((d.value / maxVal) * 120));
          return (
            <Box key={d.year} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '28%' }}>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#334155', mb: 0.6 }}>{d.value}</Typography>
              <Box sx={{ width: '100%', maxWidth: 72, height: h, bgcolor: barColor, borderRadius: '6px 6px 0 0', transition: 'height 0.3s' }} />
            </Box>
          );
        })}
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-around', pt: 1 }}>
        {data.map((d) => (
          <Typography key={d.year} variant="body2" sx={{ color: '#64748b', fontWeight: 600 }}>{d.year}</Typography>
        ))}
      </Box>
    </Paper>
  );
}

export function DeptComparisonChart({ title = 'Department Comparison', subtitle = 'Ranked performance for selected year', items = [], barColor = '#10b981' }) {
  const maxVal = Math.max(1, ...items.map((x) => x.value));
  return (
    <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2.5, border: '1px solid #e2e8f0', bgcolor: '#fff', height: '100%' }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0f294a', borderLeft: '3px solid #0f294a', pl: 1.2 }}>
        {title}
      </Typography>
      <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mb: 2, pl: 1.5 }}>
        {subtitle}
      </Typography>
      {items.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>No department records for this filter.</Typography>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.2, maxHeight: 280, overflowY: 'auto', pr: 1 }}>
          {items.map((it) => {
            const pct = Math.max(4, Math.round((it.value / maxVal) * 100));
            return (
              <Box key={it.label} sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Typography variant="body2" sx={{ width: 180, flexShrink: 0, textAlign: 'right', color: '#334155', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {it.label}
                </Typography>
                <Box sx={{ flexGrow: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Box sx={{ width: `${pct}%`, height: 18, bgcolor: barColor, borderRadius: 1 }} />
                  <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>{it.value}</Typography>
                </Box>
              </Box>
            );
          })}
        </Box>
      )}
    </Paper>
  );
}
