import React, { useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, Grid,
  TextField, Select, MenuItem, Typography, Alert, Box
} from '@mui/material';
import { FLABS_DEPTS, ENT_DEPTS, MGMT_DEPTS } from '../scopeData';
import { apiCreatePublication, apiCreatePatent, apiCreateFunded, apiCreateSupervisor, apiCreateScholar, apiCreateAward, apiCreateConsultancy } from '../api';

function LabeledField({ label, required, children }) {
  return (
    <Box>
      <Typography variant="caption" sx={{ fontWeight: 700, color: '#334155', display: 'block', mb: 0.5 }}>
        {label} {required && <span style={{ color: '#dc2626' }}>*</span>}
      </Typography>
      {children}
    </Box>
  );
}

export default function AddDataModal({ openType, group, onClose, onSaved }) {
  const depts = group === 'E&T' ? ENT_DEPTS : group === 'Management' ? MGMT_DEPTS : FLABS_DEPTS;
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  // Common
  const [dept, setDept] = useState('');
  const [year, setYear] = useState(2026);

  // Publication fields
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [pubDate, setPubDate] = useState('');
  const [indexing, setIndexing] = useState('Scopus');
  const [quartile, setQuartile] = useState('');
  const [impactFactor, setImpactFactor] = useState('');
  const [doi, setDoi] = useState('');
  const [pubLink, setPubLink] = useState('');
  const [publisher, setPublisher] = useState('');
  const [issn, setIssn] = useState('');
  const [isbn, setIsbn] = useState('');
  const [scopusAuthorId, setScopusAuthorId] = useState('');
  const [totalAuthors, setTotalAuthors] = useState('');
  const [claimingAuthor, setClaimingAuthor] = useState('');
  const [authorPos, setAuthorPos] = useState('');
  const [srmAffil, setSrmAffil] = useState('');
  const [nonSrmAffil, setNonSrmAffil] = useState('');
  const [claimingScopusId, setClaimingScopusId] = useState('');
  const [scopusProof, setScopusProof] = useState('');
  const [volume, setVolume] = useState('');
  const [issue, setIssue] = useState('');
  const [articleNo, setArticleNo] = useState('');
  const [pageStart, setPageStart] = useState('');
  const [pageEnd, setPageEnd] = useState('');
  const [pageCount, setPageCount] = useState('');
  const [docType, setDocType] = useState('');
  const [openAccess, setOpenAccess] = useState('');
  const [authorAffil, setAuthorAffil] = useState('');
  const [proofLink, setProofLink] = useState('');

  // Patent fields
  const [patTitle, setPatTitle] = useState('');
  const [applicantName, setApplicantName] = useState('');
  const [inventors, setInventors] = useState('');
  const [inventorType, setInventorType] = useState('');
  const [patentAuthority, setPatentAuthority] = useState('');
  const [patCategory, setPatCategory] = useState('Utility');
  const [patStatus, setPatStatus] = useState('Filed');
  const [filingDate, setFilingDate] = useState('');
  const [publishedDate, setPublishedDate] = useState('');
  const [grantedDate, setGrantedDate] = useState('');
  const [commercialization, setCommercialization] = useState('No');

  // Funded Project fields
  const [projTitle, setProjTitle] = useState('');
  const [pi, setPi] = useState('');
  const [coPi, setCoPi] = useState('');
  const [agency, setAgency] = useState('');
  const [amount, setAmount] = useState('');
  const [duration, setDuration] = useState('');
  const [projStatus, setProjStatus] = useState('Submitted');
  const [scheme, setScheme] = useState('');
  const [letterRef, setLetterRef] = useState('');
  const [appDate, setAppDate] = useState('');
  const [sanctionDate, setSanctionDate] = useState('');
  const [fundClaimed, setFundClaimed] = useState('');
  const [extActivities, setExtActivities] = useState('');
  const [remarks, setRemarks] = useState('');

  // Supervisor fields
  const [supEmpId, setSupEmpId] = useState('');
  const [supName, setSupName] = useState('');
  const [supDesig, setSupDesig] = useState('');
  const [supMaxCap, setSupMaxCap] = useState('');
  const [supCurCount, setSupCurCount] = useState('');
  const [supVacancies, setSupVacancies] = useState('');
  const [supPhdYear, setSupPhdYear] = useState('');
  const [supDiscipline, setSupDiscipline] = useState('');
  const [supArea, setSupArea] = useState('');

  // Scholar fields
  const [schRegNo, setSchRegNo] = useState('');
  const [schAppNo, setSchAppNo] = useState('');
  const [schName, setSchName] = useState('');
  const [schProg, setSchProg] = useState('Ph.D');
  const [schSupName, setSchSupName] = useState('');
  const [schEnrollYear, setSchEnrollYear] = useState(2026);
  const [schJoinDate, setSchJoinDate] = useState('');
  const [schCategory, setSchCategory] = useState('Full-time');
  const [schArea, setSchArea] = useState('');
  const [schStatus, setSchStatus] = useState('Ongoing');

  // Award fields
  const [awardId, setAwardId] = useState('');
  const [facultyName, setFacultyName] = useState('');
  const [awardName, setAwardName] = useState('');
  const [awardOrg, setAwardOrg] = useState('');
  const [awardCat, setAwardCat] = useState('State');

  // Consultancy fields
  const [conTitle, setConTitle] = useState('');
  const [conFacName, setConFacName] = useState('');
  const [conFacDesig, setConFacDesig] = useState('');
  const [conFacErp, setConFacErp] = useState('');
  const [conClient, setConClient] = useState('');
  const [conAgency, setConAgency] = useState('');
  const [conAmount, setConAmount] = useState('');
  const [conStart, setConStart] = useState('');
  const [conEnd, setConEnd] = useState('');
  const [conFacShare, setConFacShare] = useState('');
  const [conInstShare, setConInstShare] = useState('');
  const [conStatus, setConStatus] = useState('');

  if (!openType) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    setSaving(true);
    try {
      if (openType === 'publication') {
        await apiCreatePublication({
          business_unit: group, department: dept, year: Number(year),
          paper_title: title, author, publication_date: pubDate, indexing_type: indexing,
          quartile, impact_factor: impactFactor, doi, publication_link: pubLink, publisher, issn,
          raw_data: {
            isbn, scopusAuthorId, totalAuthors, claimingAuthor, authorPos, srmAffil,
            nonSrmAffil, claimingScopusId, scopusProof, volume, issue, articleNo,
            pageStart, pageEnd, pageCount, docType, openAccess, authorAffil, proofLink,
          },
        });
      } else if (openType === 'patent') {
        await apiCreatePatent({
          business_unit: group, department: dept, year: Number(year),
          patent_title: patTitle, applicant_name: applicantName, inventors,
          patent_category: patCategory, patent_status: patStatus,
          patent_filing_date: filingDate, patent_published_date: publishedDate,
          granted_date: grantedDate, status_of_commercialization: commercialization, proof_link: proofLink,
          raw_data: { inventorType, patentAuthority },
        });
      } else if (openType === 'funded') {
        await apiCreateFunded({
          business_unit: group, department: dept, year: Number(year),
          project_title: projTitle, principal_investigator: pi, co_investigators: coPi,
          funding_agency: agency, amount, duration, status: projStatus, scheme,
          raw_data: { letterRef, appDate, sanctionDate, fundClaimed, extActivities, remarks },
        });
      } else if (openType === 'supervisor') {
        await apiCreateSupervisor({
          business_unit: group, department: dept, year: Number(year),
          employee_id: supEmpId, supervisor_name: supName, year_of_phd: supPhdYear,
          discipline: supDiscipline, research_area: supArea, proof_link: proofLink,
          raw_data: {
            Designation: supDesig,
            'Maximum Scholar Capacity': Number(supMaxCap) || 8,
            currentCount: Number(supCurCount) || 0,
            vacancies: Number(supVacancies) || 0,
          },
        });
      } else if (openType === 'scholar') {
        await apiCreateScholar({
          business_unit: group, department: dept, year: Number(schEnrollYear),
          register_number: schRegNo, application_number: schAppNo, scholar_name: schName,
          programme: schProg, supervisor_name: schSupName, year_of_enrollment: Number(schEnrollYear),
          category: schCategory, research_area: schArea, status: schStatus, proof_link: proofLink,
          raw_data: { joiningDate: schJoinDate },
        });
      } else if (openType === 'award') {
        await apiCreateAward({
          business_unit: group, department: dept, year: Number(year),
          award_id: awardId, faculty_name: facultyName, award_name: awardName,
          awarding_org: awardOrg, award_category: awardCat, proof_link: proofLink,
        });
      } else if (openType === 'consultancy') {
        await apiCreateConsultancy({
          business_unit: group, department: dept, year: Number(year),
          project_title: conTitle, faculty_name: conFacName, faculty_designation: conFacDesig,
          faculty_erp_id: conFacErp, client_name: conClient, funding_agency: conAgency,
          amount: conAmount, start_date: conStart, end_date: conEnd, status: conStatus || 'Ongoing',
          raw_data: { facultyShare: conFacShare, instituteShare: conInstShare, remarks },
        });
      }
      onSaved();
      onClose();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSaving(false);
    }
  };

  const titleMap = {
    publication: 'Add Publication',
    patent: 'Add Patent',
    funded: 'Add Funded Project',
    supervisor: 'Add Research Supervisor',
    scholar: 'Add Research Scholar',
    award: 'Add Research Award',
    consultancy: 'Add Consultancy Project',
  };

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 800 }}>
        {titleMap[openType]}
        <Typography variant="caption" display="block" color="text.secondary">
          Group: <b>{group}</b> | <span style={{ color: '#dc2626' }}>* Required fields</span>
        </Typography>
      </DialogTitle>
      <form onSubmit={handleSubmit}>
        <DialogContent dividers>
          {err && <Alert severity="error" sx={{ mb: 2 }}>{err}</Alert>}
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <LabeledField label="Department" required>
                <Select fullWidth size="small" displayEmpty required value={dept} onChange={(e) => setDept(e.target.value)}>
                  <MenuItem value="">Select Department...</MenuItem>
                  {depts.map((d) => <MenuItem key={d} value={d}>{d}</MenuItem>)}
                </Select>
              </LabeledField>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <LabeledField label="Year" required>
                <Select fullWidth size="small" required value={year} onChange={(e) => setYear(e.target.value)}>
                  {[2024, 2025, 2026].map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
                </Select>
              </LabeledField>
            </Grid>

            {openType === 'publication' && (
              <>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Paper Title" required><TextField fullWidth size="small" required placeholder="Paper Title" value={title} onChange={(e) => setTitle(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Author" required><TextField fullWidth size="small" required placeholder="Author" value={author} onChange={(e) => setAuthor(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Publication Date"><TextField fullWidth size="small" type="date" value={pubDate} onChange={(e) => setPubDate(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <LabeledField label="Indexing Type">
                    <Select fullWidth size="small" value={indexing} onChange={(e) => setIndexing(e.target.value)}>
                      {['Scopus', 'SCI', 'WoS', 'UGC Care', 'Other'].map((x) => <MenuItem key={x} value={x}>{x}</MenuItem>)}
                    </Select>
                  </LabeledField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <LabeledField label="Quartile">
                    <Select fullWidth size="small" displayEmpty value={quartile} onChange={(e) => setQuartile(e.target.value)}>
                      <MenuItem value="">Select option...</MenuItem>
                      {['Q1', 'Q2', 'Q3', 'Q4'].map((q) => <MenuItem key={q} value={q}>{q}</MenuItem>)}
                    </Select>
                  </LabeledField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Impact Factor"><TextField fullWidth size="small" placeholder="Impact Factor" value={impactFactor} onChange={(e) => setImpactFactor(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="DOI" required><TextField fullWidth size="small" required placeholder="DOI" value={doi} onChange={(e) => setDoi(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Publication Link"><TextField fullWidth size="small" placeholder="Paste link or drive URL..." value={pubLink} onChange={(e) => setPubLink(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Publisher" required><TextField fullWidth size="small" required placeholder="Publisher" value={publisher} onChange={(e) => setPublisher(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="ISSN" required><TextField fullWidth size="small" required placeholder="ISSN" value={issn} onChange={(e) => setIssn(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="ISBN"><TextField fullWidth size="small" placeholder="ISBN" value={isbn} onChange={(e) => setIsbn(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Author ID / Scopus Author ID"><TextField fullWidth size="small" placeholder="Author ID / Scopus Author ID" value={scopusAuthorId} onChange={(e) => setScopusAuthorId(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Total Number of Authors"><TextField fullWidth size="small" placeholder="Total Number of Authors" value={totalAuthors} onChange={(e) => setTotalAuthors(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="SRM Claiming Author Name"><TextField fullWidth size="small" placeholder="SRM Claiming Author Name" value={claimingAuthor} onChange={(e) => setClaimingAuthor(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="SRM Author Position in the Paper"><TextField fullWidth size="small" placeholder="SRM Author Position in the Paper" value={authorPos} onChange={(e) => setAuthorPos(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="SRM Author Affiliation"><TextField fullWidth size="small" placeholder="SRM Author Affiliation" value={srmAffil} onChange={(e) => setSrmAffil(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Non-SRM Authors' Affiliations"><TextField fullWidth size="small" placeholder="Non-SRM Authors' Affiliations" value={nonSrmAffil} onChange={(e) => setNonSrmAffil(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Claiming Author Scopus ID"><TextField fullWidth size="small" placeholder="Claiming Author Scopus ID" value={claimingScopusId} onChange={(e) => setClaimingScopusId(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Scopus Proof – Upload/Link"><TextField fullWidth size="small" placeholder="Paste link or drive URL..." value={scopusProof} onChange={(e) => setScopusProof(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Volume"><TextField fullWidth size="small" placeholder="Volume" value={volume} onChange={(e) => setVolume(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Issue"><TextField fullWidth size="small" placeholder="Issue" value={issue} onChange={(e) => setIssue(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Article Number"><TextField fullWidth size="small" placeholder="Article Number" value={articleNo} onChange={(e) => setArticleNo(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Page Start"><TextField fullWidth size="small" placeholder="Page Start" value={pageStart} onChange={(e) => setPageStart(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Page End"><TextField fullWidth size="small" placeholder="Page End" value={pageEnd} onChange={(e) => setPageEnd(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Page Count"><TextField fullWidth size="small" placeholder="Page Count" value={pageCount} onChange={(e) => setPageCount(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Document Type"><TextField fullWidth size="small" placeholder="Document Type" value={docType} onChange={(e) => setDocType(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Open Access"><TextField fullWidth size="small" placeholder="Open Access" value={openAccess} onChange={(e) => setOpenAccess(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Author Affiliations"><TextField fullWidth size="small" placeholder="Author Affiliations" value={authorAffil} onChange={(e) => setAuthorAffil(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Proof / Drive Link"><TextField fullWidth size="small" placeholder="Paste link or drive URL..." value={proofLink} onChange={(e) => setProofLink(e.target.value)} /></LabeledField></Grid>
              </>
            )}

            {openType === 'patent' && (
              <>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Patent Title" required><TextField fullWidth size="small" required placeholder="Patent Title" value={patTitle} onChange={(e) => setPatTitle(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Applicant Name" required><TextField fullWidth size="small" required placeholder="Applicant Name" value={applicantName} onChange={(e) => setApplicantName(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Inventor(s)" required><TextField fullWidth size="small" required placeholder="Inventor(s)" value={inventors} onChange={(e) => setInventors(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Inventor Type"><TextField fullWidth size="small" placeholder="Inventor Type" value={inventorType} onChange={(e) => setInventorType(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Patent Authority"><TextField fullWidth size="small" placeholder="Patent Authority" value={patentAuthority} onChange={(e) => setPatentAuthority(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <LabeledField label="Patent Category" required>
                    <Select fullWidth size="small" value={patCategory} onChange={(e) => setPatCategory(e.target.value)}>
                      {['Utility', 'Design', 'Copyright'].map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                    </Select>
                  </LabeledField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <LabeledField label="Patent Status" required>
                    <Select fullWidth size="small" value={patStatus} onChange={(e) => setPatStatus(e.target.value)}>
                      {['Filed', 'Published', 'Granted'].map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                    </Select>
                  </LabeledField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Patent Filing Date" required><TextField fullWidth size="small" required type="date" value={filingDate} onChange={(e) => setFilingDate(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Patent Published Date"><TextField fullWidth size="small" type="date" value={publishedDate} onChange={(e) => setPublishedDate(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Granted Date"><TextField fullWidth size="small" type="date" value={grantedDate} onChange={(e) => setGrantedDate(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <LabeledField label="Status of Commercialization" required>
                    <Select fullWidth size="small" value={commercialization} onChange={(e) => setCommercialization(e.target.value)}>
                      {['No', 'Yes'].map((x) => <MenuItem key={x} value={x}>{x}</MenuItem>)}
                    </Select>
                  </LabeledField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Proof / Document Link"><TextField fullWidth size="small" placeholder="Paste link or drive URL..." value={proofLink} onChange={(e) => setProofLink(e.target.value)} /></LabeledField></Grid>
              </>
            )}

            {openType === 'consultancy' && (
              <>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Project / Consultancy Title" required><TextField fullWidth size="small" required placeholder="Project / Consultancy Title" value={conTitle} onChange={(e) => setConTitle(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Faculty Name" required><TextField fullWidth size="small" required placeholder="Faculty Name" value={conFacName} onChange={(e) => setConFacName(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Faculty Designation" required><TextField fullWidth size="small" required placeholder="Faculty Designation" value={conFacDesig} onChange={(e) => setConFacDesig(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Faculty ERP ID" required><TextField fullWidth size="small" required placeholder="Faculty ERP ID" value={conFacErp} onChange={(e) => setConFacErp(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Client Name" required><TextField fullWidth size="small" required placeholder="Client Name" value={conClient} onChange={(e) => setConClient(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Funding / Consultancy Agency" required><TextField fullWidth size="small" required placeholder="Funding / Consultancy Agency" value={conAgency} onChange={(e) => setConAgency(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Amount of Consultancy" required><TextField fullWidth size="small" required placeholder="Amount of Consultancy" value={conAmount} onChange={(e) => setConAmount(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Start Date" required><TextField fullWidth size="small" required type="date" value={conStart} onChange={(e) => setConStart(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="End Date" required><TextField fullWidth size="small" required type="date" value={conEnd} onChange={(e) => setConEnd(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Faculty Share (80%)" required><TextField fullWidth size="small" required placeholder="Faculty Share (80%)" value={conFacShare} onChange={(e) => setConFacShare(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Institute Share (20%)" required><TextField fullWidth size="small" required placeholder="Institute Share (20%)" value={conInstShare} onChange={(e) => setConInstShare(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Status" required><TextField fullWidth size="small" required placeholder="Status" value={conStatus} onChange={(e) => setConStatus(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Remarks"><TextField fullWidth size="small" placeholder="Remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></LabeledField></Grid>
              </>
            )}

            {openType === 'funded' && (
              <>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Project Title" required><TextField fullWidth size="small" required placeholder="Project Title" value={projTitle} onChange={(e) => setProjTitle(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Principal Investigator" required><TextField fullWidth size="small" required placeholder="Principal Investigator" value={pi} onChange={(e) => setPi(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Co-Principal Investigator / Co-Investigator"><TextField fullWidth size="small" placeholder="Co-Principal Investigator / Co-Investigator" value={coPi} onChange={(e) => setCoPi(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Funding Agency" required><TextField fullWidth size="small" required placeholder="Funding Agency" value={agency} onChange={(e) => setAgency(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Amount" required><TextField fullWidth size="small" required placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Duration / Period"><TextField fullWidth size="small" placeholder="Duration / Period" value={duration} onChange={(e) => setDuration(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <LabeledField label="Status" required>
                    <Select fullWidth size="small" value={projStatus} onChange={(e) => setProjStatus(e.target.value)}>
                      {['Submitted', 'Sanctioned', 'Ongoing', 'Completed'].map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                    </Select>
                  </LabeledField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Scheme"><TextField fullWidth size="small" placeholder="Scheme" value={scheme} onChange={(e) => setScheme(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Letter Reference Number"><TextField fullWidth size="small" placeholder="Letter Reference Number" value={letterRef} onChange={(e) => setLetterRef(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Date of Application"><TextField fullWidth size="small" type="date" value={appDate} onChange={(e) => setAppDate(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Date of Sanction"><TextField fullWidth size="small" type="date" value={sanctionDate} onChange={(e) => setSanctionDate(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Amount of Fund Claimed"><TextField fullWidth size="small" placeholder="Amount of Fund Claimed" value={fundClaimed} onChange={(e) => setFundClaimed(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Extended Activities"><TextField fullWidth size="small" placeholder="Extended Activities" value={extActivities} onChange={(e) => setExtActivities(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Remarks"><TextField fullWidth size="small" placeholder="Remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></LabeledField></Grid>
              </>
            )}

            {openType === 'supervisor' && (
              <>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Employee ID" required><TextField fullWidth size="small" required placeholder="Employee ID" value={supEmpId} onChange={(e) => setSupEmpId(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Supervisor Name" required><TextField fullWidth size="small" required placeholder="Supervisor Name" value={supName} onChange={(e) => setSupName(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Designation"><TextField fullWidth size="small" placeholder="e.g. Professor, Associate Professor..." value={supDesig} onChange={(e) => setSupDesig(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Maximum Scholar Capacity"><TextField fullWidth size="small" placeholder="Maximum Scholar Capacity" value={supMaxCap} onChange={(e) => setSupMaxCap(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Current Scholar Count"><TextField fullWidth size="small" placeholder="Current Scholar Count" value={supCurCount} onChange={(e) => setSupCurCount(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Available Vacancies"><TextField fullWidth size="small" placeholder="Available Vacancies" value={supVacancies} onChange={(e) => setSupVacancies(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Year of PhD" required><TextField fullWidth size="small" required placeholder="Year of PhD" value={supPhdYear} onChange={(e) => setSupPhdYear(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Discipline" required><TextField fullWidth size="small" required placeholder="Discipline" value={supDiscipline} onChange={(e) => setSupDiscipline(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Research Area" required><TextField fullWidth size="small" required placeholder="Research Area" value={supArea} onChange={(e) => setSupArea(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Proof Link / Upload" required><TextField fullWidth size="small" required placeholder="Paste link or drive URL..." value={proofLink} onChange={(e) => setProofLink(e.target.value)} /></LabeledField></Grid>
              </>
            )}

            {openType === 'scholar' && (
              <>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Register Number" required><TextField fullWidth size="small" required placeholder="Register Number" value={schRegNo} onChange={(e) => setSchRegNo(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Application Number" required><TextField fullWidth size="small" required placeholder="Application Number" value={schAppNo} onChange={(e) => setSchAppNo(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Scholar Name" required><TextField fullWidth size="small" required placeholder="Scholar Name" value={schName} onChange={(e) => setSchName(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Programme" required><TextField fullWidth size="small" required placeholder="Programme" value={schProg} onChange={(e) => setSchProg(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Supervisor Name" required><TextField fullWidth size="small" required placeholder="Supervisor Name" value={schSupName} onChange={(e) => setSchSupName(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <LabeledField label="Year of Enrollment" required>
                    <Select fullWidth size="small" value={schEnrollYear} onChange={(e) => setSchEnrollYear(e.target.value)}>
                      {[2024, 2025, 2026].map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
                    </Select>
                  </LabeledField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Joining Date" required><TextField fullWidth size="small" required type="date" value={schJoinDate} onChange={(e) => setSchJoinDate(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <LabeledField label="Category" required>
                    <Select fullWidth size="small" value={schCategory} onChange={(e) => setSchCategory(e.target.value)}>
                      {['Full-time', 'Part-time Internal', 'Part-time External'].map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                    </Select>
                  </LabeledField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Research Area" required><TextField fullWidth size="small" required placeholder="Research Area" value={schArea} onChange={(e) => setSchArea(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <LabeledField label="Status" required>
                    <Select fullWidth size="small" value={schStatus} onChange={(e) => setSchStatus(e.target.value)}>
                      {['Ongoing', 'Completed', 'Submitted'].map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                    </Select>
                  </LabeledField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Proof Link / Upload" required><TextField fullWidth size="small" required placeholder="Paste link or drive URL..." value={proofLink} onChange={(e) => setProofLink(e.target.value)} /></LabeledField></Grid>
              </>
            )}

            {openType === 'award' && (
              <>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Award ID" required><TextField fullWidth size="small" required placeholder="Award ID" value={awardId} onChange={(e) => setAwardId(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Faculty Name" required><TextField fullWidth size="small" required placeholder="Faculty Name" value={facultyName} onChange={(e) => setFacultyName(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Award Name" required><TextField fullWidth size="small" required placeholder="Award Name" value={awardName} onChange={(e) => setAwardName(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Awarding Organization" required><TextField fullWidth size="small" required placeholder="Awarding Organization" value={awardOrg} onChange={(e) => setAwardOrg(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <LabeledField label="Award Category" required>
                    <Select fullWidth size="small" value={awardCat} onChange={(e) => setAwardCat(e.target.value)}>
                      {['State', 'National', 'International'].map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                    </Select>
                  </LabeledField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Proof / Document Link"><TextField fullWidth size="small" placeholder="Paste link or drive URL..." value={proofLink} onChange={(e) => setProofLink(e.target.value)} /></LabeledField></Grid>
              </>
            )}

            {openType === 'consultancy' && (
              <>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Project / Consultancy Title" required><TextField fullWidth size="small" required placeholder="Project / Consultancy Title" value={conTitle} onChange={(e) => setConTitle(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Faculty Name" required><TextField fullWidth size="small" required placeholder="Faculty Name" value={conFacName} onChange={(e) => setConFacName(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Faculty Designation" required><TextField fullWidth size="small" required placeholder="Faculty Designation" value={conFacDesig} onChange={(e) => setConFacDesig(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Faculty ERP ID" required><TextField fullWidth size="small" required placeholder="Faculty ERP ID" value={conFacErp} onChange={(e) => setConFacErp(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Client Name" required><TextField fullWidth size="small" required placeholder="Client Name" value={conClient} onChange={(e) => setConClient(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Funding / Consultancy Agency" required><TextField fullWidth size="small" required placeholder="Funding / Consultancy Agency" value={conAgency} onChange={(e) => setConAgency(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Amount of Consultancy" required><TextField fullWidth size="small" required placeholder="Amount of Consultancy" value={conAmount} onChange={(e) => setConAmount(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Start Date" required><TextField fullWidth size="small" required type="date" value={conStart} onChange={(e) => setConStart(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="End Date" required><TextField fullWidth size="small" required type="date" value={conEnd} onChange={(e) => setConEnd(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Faculty Share (80%)" required><TextField fullWidth size="small" required placeholder="Faculty Share (80%)" value={conFacShare} onChange={(e) => setConFacShare(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Institute Share (20%)" required><TextField fullWidth size="small" required placeholder="Institute Share (20%)" value={conInstShare} onChange={(e) => setConInstShare(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Status" required><TextField fullWidth size="small" required placeholder="Status" value={conStatus} onChange={(e) => setConStatus(e.target.value)} /></LabeledField></Grid>
                <Grid size={{ xs: 12, sm: 6 }}><LabeledField label="Remarks"><TextField fullWidth size="small" placeholder="Remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></LabeledField></Grid>
              </>
            )}
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onClose} variant="outlined">Cancel</Button>
          <Button type="submit" variant="contained" disabled={saving} sx={{ bgcolor: '#0284c7' }}>
            {saving ? 'Saving...' : 'Submit'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
