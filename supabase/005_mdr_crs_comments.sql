-- ============================================================================
-- SPI-CORE EDMS: PASO 3 PRODUCCIÓN — HOJA DE COMENTARIOS CRS (SQUAD CHECK MDR)
-- Proyecto: Ingenieria-EDMS (https://xagmkzfkiddupwepnsvi.supabase.co)
-- Ejecutar en: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.mdr_comments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES public.mdr_documents(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    revision doc_rev_enum NOT NULL DEFAULT 'Rev. B IFA',
    comment_no INT NOT NULL DEFAULT 1,
    section_ref VARCHAR(120) DEFAULT '',
    severity VARCHAR(20) NOT NULL DEFAULT 'Mayor'
        CHECK (severity IN ('Crítico', 'Mayor', 'Menor', 'Informativo')),
    comment_text TEXT NOT NULL,
    author_name VARCHAR(150) NOT NULL,
    author_role project_role_enum NOT NULL DEFAULT 'approver',
    contractor_response TEXT DEFAULT '',
    responded_by_name VARCHAR(150),
    responded_at TIMESTAMPTZ,
    status VARCHAR(25) NOT NULL DEFAULT 'Abierto'
        CHECK (status IN ('Abierto', 'Respondido', 'Cerrado', 'Rechazado')),
    closed_by_name VARCHAR(150),
    closed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mdr_comments_doc ON public.mdr_comments(document_id, comment_no ASC);
CREATE INDEX IF NOT EXISTS idx_mdr_comments_proj ON public.mdr_comments(project_id, status);

DROP TRIGGER IF EXISTS trg_mdr_comments_updated_at ON public.mdr_comments;
CREATE TRIGGER trg_mdr_comments_updated_at
BEFORE UPDATE ON public.mdr_comments
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- RLS estricto por rol EPC
ALTER TABLE public.mdr_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mdr_comments_select" ON public.mdr_comments;
DROP POLICY IF EXISTS "mdr_comments_insert" ON public.mdr_comments;
DROP POLICY IF EXISTS "mdr_comments_update" ON public.mdr_comments;
DROP POLICY IF EXISTS "mdr_comments_delete" ON public.mdr_comments;

CREATE POLICY "mdr_comments_select" ON public.mdr_comments
FOR SELECT TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));

CREATE POLICY "mdr_comments_insert" ON public.mdr_comments
FOR INSERT TO authenticated
WITH CHECK (public.has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning']::project_role_enum[]));

CREATE POLICY "mdr_comments_update" ON public.mdr_comments
FOR UPDATE TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','engineer','approver']::project_role_enum[]))
WITH CHECK (public.has_project_role(project_id, ARRAY['admin','engineer','approver']::project_role_enum[]));

CREATE POLICY "mdr_comments_delete" ON public.mdr_comments
FOR DELETE TO authenticated
USING (public.has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[]));

-- Comentarios CRS semilla de ejemplo en el proyecto Separador Trifásico V-101
INSERT INTO public.mdr_comments (
    id, document_id, project_id, revision, comment_no, section_ref, severity,
    comment_text, author_name, author_role, contractor_response, responded_by_name,
    responded_at, status
) VALUES
(
    'c1000001-0000-4000-8000-000000000001',
    'd0000006-0000-4000-8000-000000000006',
    '11111111-1111-4111-8111-111111111101',
    'Rev. B IFA',
    1,
    'Plano Zona Norte / Boquilla N4',
    'Mayor',
    'Verificar radio de extensión Zona 1 alrededor del venteo de emergencia del separador V-101 según IEC 60079-10-1 tabla D.1.',
    'Ing. Ricardo Duarte (Líder I&C)',
    'approver',
    'Se amplió el radio de Zona 1 a 3.0 m alrededor del venteo PSV-101 y se actualizó nota 4 del plano.',
    'Ing. Felipe Pardo',
    '2026-05-16T10:30:00Z',
    'Respondido'
),
(
    'c1000002-0000-4000-8000-000000000002',
    'd0000007-0000-4000-8000-000000000007',
    '11111111-1111-4111-8111-111111111101',
    'Rev. B IFA',
    1,
    'Tag LZT-104A / Columna SIL',
    'Crítico',
    'Confirmar certificación FMEDA IEC 61508 para transmisor radar de onda guiada en servicio SIL-2 (votación 2oo3).',
    'Ing. Patricia Gómez (CFSE)',
    'approver',
    '',
    NULL,
    NULL,
    'Abierto'
)
ON CONFLICT DO NOTHING;
