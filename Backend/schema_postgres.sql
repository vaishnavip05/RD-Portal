CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS public.publications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_unit TEXT NOT NULL,
    department TEXT NOT NULL,
    year INTEGER NOT NULL,
    paper_title TEXT NOT NULL,
    author TEXT,
    publication_date TEXT,
    indexing_type TEXT DEFAULT 'Scopus',
    quartile TEXT,
    impact_factor TEXT,
    doi TEXT,
    publication_link TEXT,
    publisher TEXT,
    issn TEXT,
    raw_data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.patents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_unit TEXT NOT NULL,
    department TEXT NOT NULL,
    year INTEGER NOT NULL,
    patent_title TEXT NOT NULL,
    applicant_name TEXT,
    inventors TEXT,
    patent_category TEXT DEFAULT 'Utility',
    patent_status TEXT DEFAULT 'Published',
    patent_filing_date TEXT,
    patent_published_date TEXT,
    granted_date TEXT,
    status_of_commercialization TEXT DEFAULT 'No',
    proof_link TEXT,
    raw_data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.funded_projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_unit TEXT NOT NULL,
    department TEXT NOT NULL,
    year INTEGER NOT NULL,
    project_title TEXT NOT NULL,
    principal_investigator TEXT,
    co_investigators TEXT,
    funding_agency TEXT,
    amount TEXT,
    duration TEXT,
    status TEXT DEFAULT 'Sanctioned',
    scheme TEXT,
    raw_data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.consultancy_projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_unit TEXT NOT NULL,
    department TEXT NOT NULL,
    year INTEGER NOT NULL,
    project_title TEXT NOT NULL,
    faculty_name TEXT,
    faculty_designation TEXT,
    faculty_erp_id TEXT,
    client_name TEXT,
    funding_agency TEXT,
    amount TEXT,
    start_date TEXT,
    end_date TEXT,
    status TEXT DEFAULT 'Ongoing',
    raw_data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.research_supervisors (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_unit TEXT NOT NULL,
    department TEXT NOT NULL,
    year INTEGER NOT NULL,
    employee_id TEXT,
    supervisor_name TEXT NOT NULL,
    year_of_phd TEXT,
    discipline TEXT,
    research_area TEXT,
    proof_link TEXT,
    raw_data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.research_scholars (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_unit TEXT NOT NULL,
    department TEXT NOT NULL,
    year INTEGER NOT NULL,
    register_number TEXT,
    application_number TEXT,
    scholar_name TEXT NOT NULL,
    programme TEXT DEFAULT 'Ph.D',
    supervisor_name TEXT,
    year_of_enrollment INTEGER,
    category TEXT DEFAULT 'Full-time',
    research_area TEXT,
    status TEXT DEFAULT 'Ongoing',
    proof_link TEXT,
    raw_data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.scholar_current_status (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_unit TEXT,
    department TEXT,
    scholar_name TEXT,
    register_number TEXT,
    supervisor_name TEXT,
    current_status TEXT,
    raw_data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.research_awards (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_unit TEXT NOT NULL,
    department TEXT NOT NULL,
    year INTEGER NOT NULL,
    award_id TEXT,
    faculty_name TEXT NOT NULL,
    award_name TEXT NOT NULL,
    awarding_org TEXT,
    award_category TEXT DEFAULT 'State',
    proof_link TEXT,
    raw_data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.faculty_counts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_unit TEXT NOT NULL,
    department TEXT NOT NULL,
    year INTEGER NOT NULL,
    faculty_count INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(business_unit, department, year)
);

CREATE TABLE IF NOT EXISTS public.monthly_reports (
    id TEXT PRIMARY KEY,
    report_type TEXT DEFAULT 'MONTHLY',
    scholar_id TEXT NOT NULL,
    scholar_name TEXT NOT NULL,
    register_number TEXT,
    supervisor_id TEXT,
    supervisor_name TEXT,
    department TEXT,
    business_unit TEXT DEFAULT 'E&T',
    group_name TEXT,
    month_year TEXT,
    period TEXT,
    status TEXT DEFAULT 'DRAFT',
    report_data JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    submitted_at TIMESTAMPTZ,
    verified_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.portal_users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    auth_user_id UUID UNIQUE,
    user_code TEXT UNIQUE,
    full_name TEXT NOT NULL,
    email TEXT UNIQUE,
    employee_id TEXT,
    register_number TEXT UNIQUE,
    institution_group TEXT NOT NULL,
    department TEXT,
    supervisor_record_id UUID REFERENCES public.research_supervisors(id) ON DELETE SET NULL,
    scholar_record_id UUID REFERENCES public.research_scholars(id) ON DELETE SET NULL,
    password_hash TEXT DEFAULT '123456',
    must_change_password BOOLEAN NOT NULL DEFAULT true,
    token_version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.portal_user_roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.portal_users(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    institution_group TEXT NOT NULL,
    department TEXT,
    is_primary BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(user_id, role, institution_group, department)
);

CREATE INDEX IF NOT EXISTS idx_monthly_reports_scope_status
    ON public.monthly_reports (business_unit, department, status);

CREATE INDEX IF NOT EXISTS idx_publications_bu_year
    ON public.publications (business_unit, year);
