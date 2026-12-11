-- ============================================================================
-- SPI-CORE EDMS: PASO 4 PRODUCCIÓN — INFORMES PERIÓDICOS DE AVANCE Y TRAZABILIDAD
-- Proyecto: Ingenieria-EDMS (https://xagmkzfkiddupwepnsvi.supabase.co)
-- Ejecutar en: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.periodic_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    report_code VARCHAR(80) NOT NULL,
    periodicity VARCHAR(20) NOT NULL
        CHECK (periodicity IN ('Semanal', 'Quincenal', 'Mensual', 'Personalizado')),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    phase_scope VARCHAR(40) NOT NULL DEFAULT 'Todas',
    discipline_scope VARCHAR(80) NOT NULL DEFAULT 'Todas',
    weighted_progress_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
    total_docs INT NOT NULL DEFAULT 0,
    afc_asbuilt_docs INT NOT NULL DEFAULT 0,
    changes_count INT NOT NULL DEFAULT 0,
    executive_notes TEXT DEFAULT '',
    generated_by_name VARCHAR(150) NOT NULL,
    generated_by_role project_role_enum NOT NULL DEFAULT 'engineer',
    snapshot_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_periodic_reports_proj
    ON public.periodic_reports(project_id, created_at DESC);

ALTER TABLE public.periodic_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "periodic_reports_select" ON public.periodic_reports;
DROP POLICY IF EXISTS "periodic_reports_insert" ON public.periodic_reports;
DROP POLICY IF EXISTS "periodic_reports_delete" ON public.periodic_reports;

CREATE POLICY "periodic_reports_select" ON public.periodic_reports
FOR SELECT TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));

CREATE POLICY "periodic_reports_insert" ON public.periodic_reports
FOR INSERT TO authenticated
WITH CHECK (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning']::project_role_enum[]));

CREATE POLICY "periodic_reports_delete" ON public.periodic_reports
FOR DELETE TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[]));

-- Corte histórico semilla de ejemplo para el proyecto Separador Trifásico V-101
INSERT INTO public.periodic_reports (
    id, project_id, report_code, periodicity, period_start, period_end,
    phase_scope, discipline_scope, weighted_progress_pct, total_docs,
    afc_asbuilt_docs, changes_count, executive_notes, generated_by_name,
    generated_by_role, created_at
) VALUES
(
    'f1000001-0000-4000-8000-000000000001',
    '11111111-1111-4111-8111-111111111101',
    'INF-PRJ-RUB-V101-MEN-01',
    'Mensual',
    '2026-07-01',
    '2026-07-31',
    'Todas',
    'Todas',
    68.00,
    12,
    6,
    4,
    'Cierre de ingeniería básica y emisión a Rev. B IFA del Instrument Index e Isométricos AFC.',
    'Ing. Ricardo Duarte (Líder I&C)',
    'approver',
    '2026-07-31T18:00:00Z'
)
ON CONFLICT DO NOTHING;
