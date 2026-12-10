-- ============================================================================
-- SPI-CORE EDMS: MIGRACIÓN 002 - MULTI-DISCIPLINA, REGLAS EPC, AUDITORÍA Y RLS
-- ============================================================================

-- 1. EXTENSIÓN MULTI-DISCIPLINA EN MDR Y CONTROL DE REVISIONES
CREATE TYPE engineering_discipline_enum AS ENUM (
    'Procesos',
    'Mecánica',
    'Eléctrica',
    'Tuberías',
    'Civil',
    'Instrumentación y Control',
    'Seguridad Funcional'
);

CREATE TYPE doc_status_enum AS ENUM (
    'Borrador',
    'En Revisión',
    'Emitido IFR',
    'Aprobado con Comentarios',
    'Aprobado AFC',
    'As-Built'
);

ALTER TABLE mdr_documents
    ADD COLUMN discipline engineering_discipline_enum NOT NULL DEFAULT 'Instrumentación y Control',
    ADD COLUMN status doc_status_enum NOT NULL DEFAULT 'Borrador',
    ADD COLUMN responsible_name VARCHAR(150),
    ADD COLUMN planned_date DATE,
    ADD COLUMN weight_pct NUMERIC(5,2) NOT NULL DEFAULT 1.00,
    ADD COLUMN notes TEXT;

CREATE TABLE mdr_document_revisions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    document_id UUID NOT NULL REFERENCES mdr_documents(id) ON DELETE CASCADE,
    revision doc_rev_enum NOT NULL,
    status doc_status_enum NOT NULL DEFAULT 'Borrador',
    file_name VARCHAR(255),
    file_url TEXT,
    change_summary TEXT,
    issued_by UUID,
    issued_by_name VARCHAR(150),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_mdr_project_phase_disc ON mdr_documents(project_id, phase, discipline);
CREATE INDEX idx_mdr_revisions_doc ON mdr_document_revisions(document_id, created_at DESC);

-- 2. TIMESTAMPS AUTOMÁTICOS PARA SINCRONIZACIÓN OFFLINE
ALTER TABLE loop_checks ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE loop_wirings ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_projects_updated_at BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_mdr_updated_at BEFORE UPDATE ON mdr_documents FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_instruments_updated_at BEFORE UPDATE ON instruments FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_datasheets_updated_at BEFORE UPDATE ON instrument_datasheets FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_loop_wirings_updated_at BEFORE UPDATE ON loop_wirings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_loop_checks_updated_at BEFORE UPDATE ON loop_checks FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. MOTOR DE VALIDACIÓN DE REGLAS DE INGENIERÍA (IEC 61511 / ±0.5%)
CREATE OR REPLACE FUNCTION validate_bpcs_sis_segregation()
RETURNS TRIGGER AS $$
DECLARE
    v_inst_system control_system_enum;
    v_jb_system control_system_enum;
BEGIN
    IF NEW.junction_box_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT system INTO v_inst_system FROM instruments WHERE id = NEW.instrument_id;
    SELECT system INTO v_jb_system FROM junction_boxes WHERE id = NEW.junction_box_id;

    IF (v_inst_system = 'SIS' AND v_jb_system <> 'SIS') OR (v_inst_system <> 'SIS' AND v_jb_system = 'SIS') THEN
        RAISE EXCEPTION 'Violación IEC 61511: No se permite mezclar instrumento % con Junction Box %', v_inst_system, v_jb_system;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validate_segregation
BEFORE INSERT OR UPDATE ON loop_wirings
FOR EACH ROW EXECUTE FUNCTION validate_bpcs_sis_segregation();

CREATE OR REPLACE FUNCTION validate_loop_check_tolerance()
RETURNS TRIGGER AS $$
DECLARE
    v_err NUMERIC(6,3) := 0;
BEGIN
    IF NEW.point_0_ma IS NOT NULL AND NEW.point_25_ma IS NOT NULL
       AND NEW.point_50_ma IS NOT NULL AND NEW.point_75_ma IS NOT NULL
       AND NEW.point_100_ma IS NOT NULL THEN
        v_err := GREATEST(
            ABS(NEW.point_0_ma - 4.000) / 16.0 * 100.0,
            ABS(NEW.point_25_ma - 8.000) / 16.0 * 100.0,
            ABS(NEW.point_50_ma - 12.000) / 16.0 * 100.0,
            ABS(NEW.point_75_ma - 16.000) / 16.0 * 100.0,
            ABS(NEW.point_100_ma - 20.000) / 16.0 * 100.0
        );
        NEW.max_error_pct := ROUND(v_err, 2);
    END IF;

    IF NEW.is_certified = TRUE THEN
        IF NOT (NEW.chk_mechanical_mounting AND NEW.chk_atex_certification AND NEW.chk_continuity_megger AND NEW.chk_tubing_leak_test) THEN
            RAISE EXCEPTION 'No se puede certificar el Loop Check sin completar las 4 inspecciones previas.';
        END IF;
        IF NEW.max_error_pct IS NULL OR NEW.max_error_pct > 0.50 THEN
            RAISE EXCEPTION 'Error máximo (%% %) excede la tolerancia permitida de ±0.50%%.', COALESCE(NEW.max_error_pct::TEXT, 'N/A');
        END IF;
        IF NEW.certified_at IS NULL THEN
            NEW.certified_at := NOW();
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validate_loop_check
BEFORE INSERT OR UPDATE ON loop_checks
FOR EACH ROW EXECUTE FUNCTION validate_loop_check_tolerance();

-- 4. AUDITORÍA EXTENDIDA (TABLAS CON project_id Y TABLAS HIJAS POR instrument_id)
CREATE OR REPLACE FUNCTION log_engineering_changes()
RETURNS TRIGGER AS $$
DECLARE
    v_project_id UUID;
    v_record_id UUID;
    v_old JSONB;
    v_new JSONB;
BEGIN
    v_old := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;
    v_new := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
    v_record_id := COALESCE((v_new->>'id')::UUID, (v_old->>'id')::UUID);

    IF (v_new ? 'project_id') OR (v_old ? 'project_id') THEN
        v_project_id := COALESCE((v_new->>'project_id')::UUID, (v_old->>'project_id')::UUID);
    ELSIF (v_new ? 'instrument_id') OR (v_old ? 'instrument_id') THEN
        SELECT project_id INTO v_project_id
        FROM instruments
        WHERE id = COALESCE((v_new->>'instrument_id')::UUID, (v_old->>'instrument_id')::UUID);
    END IF;

    INSERT INTO audit_logs (project_id, table_name, record_id, action, changed_by, old_data, new_data)
    VALUES (v_project_id, TG_TABLE_NAME, v_record_id, TG_OP, auth.uid(), v_old, v_new);

    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trg_audit_instruments AFTER INSERT OR UPDATE OR DELETE ON instruments FOR EACH ROW EXECUTE FUNCTION log_engineering_changes();
CREATE TRIGGER trg_audit_mdr AFTER INSERT OR UPDATE OR DELETE ON mdr_documents FOR EACH ROW EXECUTE FUNCTION log_engineering_changes();
CREATE TRIGGER trg_audit_datasheets AFTER INSERT OR UPDATE OR DELETE ON instrument_datasheets FOR EACH ROW EXECUTE FUNCTION log_engineering_changes();
CREATE TRIGGER trg_audit_loop_wirings AFTER INSERT OR UPDATE OR DELETE ON loop_wirings FOR EACH ROW EXECUTE FUNCTION log_engineering_changes();
CREATE TRIGGER trg_audit_loop_checks AFTER INSERT OR UPDATE OR DELETE ON loop_checks FOR EACH ROW EXECUTE FUNCTION log_engineering_changes();
CREATE TRIGGER trg_audit_ce_causes AFTER INSERT OR UPDATE OR DELETE ON ce_causes FOR EACH ROW EXECUTE FUNCTION log_engineering_changes();
CREATE TRIGGER trg_audit_ce_effects AFTER INSERT OR UPDATE OR DELETE ON ce_effects FOR EACH ROW EXECUTE FUNCTION log_engineering_changes();

-- 5. FUNCIÓN HELPER RBAC Y POLÍTICAS RLS COMPLETAS
CREATE OR REPLACE FUNCTION has_project_role(p_project_id UUID, p_roles project_role_enum[])
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM project_members pm
        WHERE pm.project_id = p_project_id
          AND pm.user_id = auth.uid()
          AND pm.role = ANY(p_roles)
    );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Promoción controlada a As-Built al certificar Loop Check (alineado a matriz RBAC)
CREATE OR REPLACE FUNCTION certify_loop_check(p_instrument_id UUID)
RETURNS VOID AS $$
DECLARE
    v_project_id UUID;
BEGIN
    SELECT project_id INTO v_project_id FROM instruments WHERE id = p_instrument_id;
    IF NOT has_project_role(v_project_id, ARRAY['admin', 'approver', 'commissioning']::project_role_enum[]) THEN
        RAISE EXCEPTION 'Sin permisos para certificar Loop Check.';
    END IF;

    UPDATE loop_checks
    SET is_certified = TRUE, certified_at = NOW()
    WHERE instrument_id = p_instrument_id;

    UPDATE instruments
    SET revision = 'As-Built', phase = 'Comisionamiento'
    WHERE id = p_instrument_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Activar RLS en todas las tablas
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE mdr_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE mdr_document_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE instrument_datasheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE junction_boxes ENABLE ROW LEVEL SECURITY;
ALTER TABLE cables ENABLE ROW LEVEL SECURITY;
ALTER TABLE loop_wirings ENABLE ROW LEVEL SECURITY;
ALTER TABLE ce_causes ENABLE ROW LEVEL SECURITY;
ALTER TABLE ce_effects ENABLE ROW LEVEL SECURITY;
ALTER TABLE ce_intersections ENABLE ROW LEVEL SECURITY;
ALTER TABLE loop_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Políticas Projects & Members
CREATE POLICY "projects_select_member" ON projects FOR SELECT
USING (has_project_role(id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));

CREATE POLICY "projects_update_admin" ON projects FOR UPDATE
USING (has_project_role(id, ARRAY['admin','approver']::project_role_enum[]));

CREATE POLICY "members_select_same_project" ON project_members FOR SELECT
USING (has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));

CREATE POLICY "members_manage_admin" ON project_members FOR ALL
USING (has_project_role(project_id, ARRAY['admin']::project_role_enum[]));

-- Políticas MDR
CREATE POLICY "mdr_select" ON mdr_documents FOR SELECT
USING (has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));

CREATE POLICY "mdr_insert" ON mdr_documents FOR INSERT
WITH CHECK (has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]) AND revision IN ('Rev. A', 'Rev. B IFA'));

CREATE POLICY "mdr_update_rbac" ON mdr_documents FOR UPDATE
USING (
    has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[])
    OR (has_project_role(project_id, ARRAY['engineer']::project_role_enum[]) AND revision IN ('Rev. A', 'Rev. B IFA'))
);

CREATE POLICY "mdr_revisions_select" ON mdr_document_revisions FOR SELECT
USING (EXISTS (SELECT 1 FROM mdr_documents d WHERE d.id = document_id AND has_project_role(d.project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[])));

-- Políticas Instruments (RBAC estricto: commissioning no edita tags directamente)
CREATE POLICY "instruments_select" ON instruments FOR SELECT
USING (has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));

CREATE POLICY "instruments_insert" ON instruments FOR INSERT
WITH CHECK (has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]) AND revision IN ('Rev. A', 'Rev. B IFA'));

CREATE POLICY "instruments_update_rbac" ON instruments FOR UPDATE
USING (
    has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[])
    OR (has_project_role(project_id, ARRAY['engineer']::project_role_enum[]) AND revision IN ('Rev. A', 'Rev. B IFA'))
);

CREATE POLICY "instruments_delete_admin" ON instruments FOR DELETE
USING (has_project_role(project_id, ARRAY['admin','approver']::project_role_enum[]));

-- Políticas Datasheets, Cableado, C&E, Loop Checks y Audit Logs
CREATE POLICY "datasheets_select" ON instrument_datasheets FOR SELECT
USING (EXISTS (SELECT 1 FROM instruments i WHERE i.id = instrument_id AND has_project_role(i.project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[])));

CREATE POLICY "datasheets_write" ON instrument_datasheets FOR ALL
USING (EXISTS (
    SELECT 1 FROM instruments i WHERE i.id = instrument_id AND (
        has_project_role(i.project_id, ARRAY['admin','approver']::project_role_enum[])
        OR (has_project_role(i.project_id, ARRAY['engineer']::project_role_enum[]) AND i.revision IN ('Rev. A', 'Rev. B IFA'))
    )
));

CREATE POLICY "jb_select" ON junction_boxes FOR SELECT USING (has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));
CREATE POLICY "jb_write" ON junction_boxes FOR ALL USING (has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]));

CREATE POLICY "cables_select" ON cables FOR SELECT USING (has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));
CREATE POLICY "cables_write" ON cables FOR ALL USING (has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]));

CREATE POLICY "loop_wirings_select" ON loop_wirings FOR SELECT
USING (EXISTS (SELECT 1 FROM instruments i WHERE i.id = instrument_id AND has_project_role(i.project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[])));
CREATE POLICY "loop_wirings_write" ON loop_wirings FOR ALL
USING (EXISTS (SELECT 1 FROM instruments i WHERE i.id = instrument_id AND has_project_role(i.project_id, ARRAY['admin','approver','engineer']::project_role_enum[])));

CREATE POLICY "ce_causes_select" ON ce_causes FOR SELECT USING (has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));
CREATE POLICY "ce_causes_write" ON ce_causes FOR ALL USING (has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]));

CREATE POLICY "ce_effects_select" ON ce_effects FOR SELECT USING (has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));
CREATE POLICY "ce_effects_write" ON ce_effects FOR ALL USING (has_project_role(project_id, ARRAY['admin','approver','engineer']::project_role_enum[]));

CREATE POLICY "ce_intersections_select" ON ce_intersections FOR SELECT
USING (EXISTS (SELECT 1 FROM ce_causes c WHERE c.id = cause_id AND has_project_role(c.project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[])));
CREATE POLICY "ce_intersections_write" ON ce_intersections FOR ALL
USING (EXISTS (SELECT 1 FROM ce_causes c WHERE c.id = cause_id AND has_project_role(c.project_id, ARRAY['admin','approver','engineer']::project_role_enum[])));

CREATE POLICY "loop_checks_select" ON loop_checks FOR SELECT
USING (EXISTS (SELECT 1 FROM instruments i WHERE i.id = instrument_id AND has_project_role(i.project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[])));
CREATE POLICY "loop_checks_write" ON loop_checks FOR ALL
USING (EXISTS (SELECT 1 FROM instruments i WHERE i.id = instrument_id AND has_project_role(i.project_id, ARRAY['admin','approver','commissioning']::project_role_enum[])));

CREATE POLICY "audit_logs_select" ON audit_logs FOR SELECT
USING (has_project_role(project_id, ARRAY['admin','engineer','approver','commissioning','viewer']::project_role_enum[]));
