-- ============================================================================
-- SPI-CORE EDMS: SCRIPT UNIFICADO DE INSTALACIÓN PARA SUPABASE
-- Proyecto: Ingenieria-EDMS (https://xagmkzfkiddupwepnsvi.supabase.co)
-- Ejecutar completo en: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. TIPOS ENUMERADOS (DOMINIOS CONTROLADOS DE INGENIERÍA)
DO $$ BEGIN
    CREATE TYPE epc_phase_enum AS ENUM ('Conceptual', 'Básica', 'Detalle', 'Comisionamiento');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE doc_rev_enum AS ENUM ('Rev. A', 'Rev. B IFA', 'Rev. 0 AFC', 'As-Built');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE control_system_enum AS ENUM ('BPCS', 'SIS', 'F&G', 'MEC');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE project_role_enum AS ENUM ('admin', 'engineer', 'approver', 'commissioning', 'viewer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE ce_action_enum AS ENUM ('X', 'A', 'O', 'S');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE engineering_discipline_enum AS ENUM (
        'Procesos',
        'Mecánica',
        'Eléctrica',
        'Tuberías',
        'Civil',
        'Instrumentación y Control',
        'Seguridad Funcional'
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE doc_status_enum AS ENUM (
        'Borrador',
        'En Revisión',
        'Emitido IFR',
        'Aprobado con Comentarios',
        'Aprobado AFC',
        'As-Built'
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 2. GOBERNANZA DE PROYECTOS Y CONTROL DOCUMENTAL MULTI-DISCIPLINA (MDR)
-- ============================================================================

CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(200) NOT NULL,
    client VARCHAR(150),
    active_phase epc_phase_enum NOT NULL DEFAULT 'Detalle',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS project_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL DEFAULT uuid_generate_v4(),
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(200) DEFAULT '',
    role project_role_enum NOT NULL DEFAULT 'engineer',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, user_id)
);

CREATE TABLE IF NOT EXISTS mdr_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    doc_code VARCHAR(80) NOT NULL,
    title VARCHAR(250) NOT NULL,
    discipline engineering_discipline_enum NOT NULL DEFAULT 'Instrumentación y Control',
    phase epc_phase_enum NOT NULL,
    revision doc_rev_enum NOT NULL DEFAULT 'Rev. A',
    status doc_status_enum NOT NULL DEFAULT 'Borrador',
    responsible_name VARCHAR(150) DEFAULT '',
    planned_date DATE,
    weight_pct NUMERIC(5,2) NOT NULL DEFAULT 1.00,
    file_name VARCHAR(255),
    file_url TEXT,
    approved_by UUID,
    approved_by_name VARCHAR(150),
    approved_at TIMESTAMPTZ,
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, doc_code)
);

CREATE TABLE IF NOT EXISTS mdr_document_revisions (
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

-- ============================================================================
-- 3. DOMINIO MAESTRO: INSTRUMENT INDEX Y DATASHEETS (ISA-5.1 / ISA-20)
-- ============================================================================

CREATE TABLE IF NOT EXISTS instruments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    tag VARCHAR(40) NOT NULL,
    service VARCHAR(250) NOT NULL,
    instrument_type VARCHAR(150) NOT NULL,
    pid_ref VARCHAR(60) NOT NULL,
    line_or_equipment VARCHAR(100) DEFAULT '',
    system control_system_enum NOT NULL DEFAULT 'BPCS',
    sil_level VARCHAR(15) DEFAULT 'N/A',
    hazardous_area VARCHAR(100) NOT NULL,
    calibrated_range VARCHAR(100) NOT NULL,
    lrv NUMERIC(12,4) DEFAULT 0,
    urv NUMERIC(12,4) DEFAULT 100,
    eng_unit VARCHAR(30) DEFAULT '',
    signal_protocol VARCHAR(80) DEFAULT '4-20 mA + HART 7',
    revision doc_rev_enum NOT NULL DEFAULT 'Rev. A',
    phase epc_phase_enum NOT NULL DEFAULT 'Detalle',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, tag)
);

CREATE TABLE IF NOT EXISTS instrument_datasheets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    instrument_id UUID UNIQUE NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    doc_number VARCHAR(80) NOT NULL,
    fluid_name VARCHAR(120) DEFAULT '',
    fluid_state VARCHAR(50) DEFAULT '',
    op_pressure_min VARCHAR(50) DEFAULT '',
    op_pressure_norm VARCHAR(50) DEFAULT '',
    op_pressure_max VARCHAR(50) DEFAULT '',
    design_pressure VARCHAR(50) DEFAULT '',
    op_temp_norm VARCHAR(50) DEFAULT '',
    design_temp VARCHAR(50) DEFAULT '',
    density_viscosity VARCHAR(100) DEFAULT '',
    wetted_parts_material VARCHAR(100) DEFAULT 'AISI 316L SS',
    process_connection VARCHAR(120) DEFAULT '',
    enclosure_rating VARCHAR(100) DEFAULT 'IP66 / NEMA 4X',
    fail_action VARCHAR(100) DEFAULT '',
    accessories TEXT DEFAULT '',
    manufacturer_model VARCHAR(150) DEFAULT '',
    notes TEXT DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. DOMINIO DE CABLEADO Y DIAGRAMAS DE LAZO (ISA-5.4 & CABLE SCHEDULE)
-- ============================================================================

CREATE TABLE IF NOT EXISTS junction_boxes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    jb_tag VARCHAR(50) NOT NULL,
    location VARCHAR(150) DEFAULT '',
    hazardous_area VARCHAR(100) DEFAULT '',
    system control_system_enum NOT NULL,
    UNIQUE(project_id, jb_tag)
);

CREATE TABLE IF NOT EXISTS cables (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    cable_tag VARCHAR(60) NOT NULL,
    cable_spec VARCHAR(120) NOT NULL,
    from_location VARCHAR(100) NOT NULL,
    to_location VARCHAR(100) NOT NULL,
    estimated_length_m NUMERIC(8,2) DEFAULT 0,
    UNIQUE(project_id, cable_tag)
);

CREATE TABLE IF NOT EXISTS loop_wirings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    instrument_id UUID UNIQUE NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    field_cable_id UUID REFERENCES cables(id) ON DELETE SET NULL,
    junction_box_id UUID REFERENCES junction_boxes(id) ON DELETE SET NULL,
    jb_terminals VARCHAR(50) DEFAULT '',
    multicore_cable_id UUID REFERENCES cables(id) ON DELETE SET NULL,
    marshalling_cabinet VARCHAR(80) DEFAULT '',
    barrier_model VARCHAR(100) DEFAULT '',
    controller_cabinet VARCHAR(80) DEFAULT '',
    io_card_channel VARCHAR(80) DEFAULT '',
    plc_tag_address VARCHAR(80) DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. DOMINIO DE SEGURIDAD FUNCIONAL: MATRIZ CAUSA-EFECTO (IEC 61511)
-- ============================================================================

CREATE TABLE IF NOT EXISTS ce_causes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    instrument_id UUID REFERENCES instruments(id) ON DELETE SET NULL,
    cause_tag VARCHAR(50) NOT NULL,
    description VARCHAR(250) NOT NULL,
    trip_setpoint VARCHAR(80) DEFAULT '',
    sil_rating VARCHAR(15) DEFAULT 'SIL-2',
    row_order INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS ce_effects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    instrument_id UUID REFERENCES instruments(id) ON DELETE SET NULL,
    effect_tag VARCHAR(50) NOT NULL,
    description VARCHAR(250) NOT NULL,
    safe_state VARCHAR(100) DEFAULT '',
    col_order INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS ce_intersections (
    cause_id UUID NOT NULL REFERENCES ce_causes(id) ON DELETE CASCADE,
    effect_id UUID NOT NULL REFERENCES ce_effects(id) ON DELETE CASCADE,
    action ce_action_enum NOT NULL,
    PRIMARY KEY (cause_id, effect_id)
);

-- ============================================================================
-- 6. DOMINIO DE COMISIONAMIENTO (LOOP CHECK) Y AUDITORÍA EPC
-- ============================================================================

CREATE TABLE IF NOT EXISTS loop_checks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    instrument_id UUID UNIQUE NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    chk_mechanical_mounting BOOLEAN NOT NULL DEFAULT FALSE,
    chk_atex_certification BOOLEAN NOT NULL DEFAULT FALSE,
    chk_continuity_megger BOOLEAN NOT NULL DEFAULT FALSE,
    chk_tubing_leak_test BOOLEAN NOT NULL DEFAULT FALSE,
    point_0_ma NUMERIC(6,3),
    point_25_ma NUMERIC(6,3),
    point_50_ma NUMERIC(6,3),
    point_75_ma NUMERIC(6,3),
    point_100_ma NUMERIC(6,3),
    max_error_pct NUMERIC(5,2),
    test_equipment VARCHAR(120) DEFAULT '',
    engineer_name VARCHAR(150) DEFAULT '',
    signature_url TEXT,
    is_certified BOOLEAN NOT NULL DEFAULT FALSE,
    certified_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID,
    table_name VARCHAR(60) NOT NULL,
    record_id TEXT NOT NULL,
    record_label VARCHAR(150) DEFAULT '',
    action VARCHAR(20) NOT NULL,
    changed_by UUID,
    changed_by_name VARCHAR(150) DEFAULT 'Sistema',
    changed_by_role project_role_enum DEFAULT 'engineer',
    old_data JSONB,
    new_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. ÍNDICES Y TRIGGERS DE INGENIERÍA (SEGREGACIÓN IEC 61511 + TOLERANCIA ±0.5%)
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_mdr_project_phase_disc ON mdr_documents(project_id, phase, discipline);
CREATE INDEX IF NOT EXISTS idx_mdr_revisions_doc ON mdr_document_revisions(document_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_instruments_project_system ON instruments(project_id, system);
CREATE INDEX IF NOT EXISTS idx_instruments_rev ON instruments(revision);
CREATE INDEX IF NOT EXISTS idx_audit_logs_record ON audit_logs(record_id, created_at DESC);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_projects_updated_at ON projects;
CREATE TRIGGER trg_projects_updated_at BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_mdr_updated_at ON mdr_documents;
CREATE TRIGGER trg_mdr_updated_at BEFORE UPDATE ON mdr_documents FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_instruments_updated_at ON instruments;
CREATE TRIGGER trg_instruments_updated_at BEFORE UPDATE ON instruments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_datasheets_updated_at ON instrument_datasheets;
CREATE TRIGGER trg_datasheets_updated_at BEFORE UPDATE ON instrument_datasheets FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_loop_wirings_updated_at ON loop_wirings;
CREATE TRIGGER trg_loop_wirings_updated_at BEFORE UPDATE ON loop_wirings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_loop_checks_updated_at ON loop_checks;
CREATE TRIGGER trg_loop_checks_updated_at BEFORE UPDATE ON loop_checks FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Validación IEC 61511: Segregación física BPCS vs SIS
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

DROP TRIGGER IF EXISTS trg_validate_segregation ON loop_wirings;
CREATE TRIGGER trg_validate_segregation
BEFORE INSERT OR UPDATE ON loop_wirings
FOR EACH ROW EXECUTE FUNCTION validate_bpcs_sis_segregation();

-- Validación Loop Check (±0.50% sobre span 16 mA)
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
            RAISE EXCEPTION 'No se puede certificar sin completar las 4 inspecciones previas.';
        END IF;
        IF NEW.max_error_pct IS NULL OR NEW.max_error_pct > 0.50 THEN
            RAISE EXCEPTION 'Error máximo (%) excede la tolerancia permitida de ±0.50%%.', COALESCE(NEW.max_error_pct::TEXT, 'N/A');
        END IF;
        IF NEW.certified_at IS NULL THEN
            NEW.certified_at := NOW();
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_loop_check ON loop_checks;
CREATE TRIGGER trg_validate_loop_check
BEFORE INSERT OR UPDATE ON loop_checks
FOR EACH ROW EXECUTE FUNCTION validate_loop_check_tolerance();

-- ============================================================================
-- 8. POLÍTICAS RLS (HABILITADAS EN TODAS LAS TABLAS)
-- Nota: Política de arranque rápido habilitada para probar el aplicativo
-- inmediatamente con el simulador RBAC. Al activar Supabase Auth en producción,
-- reemplaza las políticas "mvp_*" por las de `supabase/migrations/002_edms_enhancements.sql`.
-- ============================================================================

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'projects','project_members','mdr_documents','mdr_document_revisions',
        'instruments','instrument_datasheets','junction_boxes','cables',
        'loop_wirings','ce_causes','ce_effects','ce_intersections',
        'loop_checks','audit_logs'
    ] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
        EXECUTE format('DROP POLICY IF EXISTS "mvp_full_access_%s" ON %I;', t, t);
        EXECUTE format('CREATE POLICY "mvp_full_access_%s" ON %I FOR ALL USING (true) WITH CHECK (true);', t, t);
    END LOOP;
END $$;

-- ============================================================================
-- 9. DATOS SEMILLA REALISTAS: SEPARADOR TRIFÁSICO V-101 (CAMPO RUBIALES)
-- ============================================================================

INSERT INTO projects (id, code, name, client, active_phase) VALUES
('11111111-1111-4111-8111-111111111101', 'PRJ-RUB-V101', 'Separador Trifásico V-101 — Campo Rubiales', 'Ecopetrol S.A. / Gerencia Rubiales', 'Detalle'),
('22222222-2222-4222-8222-222222222202', 'PRJ-CUS-K201', 'Estación Compresora de Gas K-201 — Cusiana', 'Operadora Llanos Norte', 'Básica')
ON CONFLICT (code) DO NOTHING;

INSERT INTO project_members (id, project_id, user_id, full_name, email, role) VALUES
('a0000001-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111101', 'b0000001-0000-4000-8000-000000000001', 'Ing. Carlos Mendoza', 'c.mendoza@spicore-epc.com', 'admin'),
('a0000002-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111101', 'b0000002-0000-4000-8000-000000000002', 'Ing. Laura Velásquez', 'l.velasquez@spicore-epc.com', 'engineer'),
('a0000003-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111101', 'b0000003-0000-4000-8000-000000000003', 'Ing. Ricardo Duarte (Líder I&C)', 'r.duarte@ecopetrol-cliente.com', 'approver'),
('a0000004-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111101', 'b0000004-0000-4000-8000-000000000004', 'Téc. Andrés Rojas (Campo)', 'a.rojas@spicore-field.com', 'commissioning'),
('a0000005-0000-4000-8000-000000000005', '11111111-1111-4111-8111-111111111101', 'b0000005-0000-4000-8000-000000000005', 'Auditoría QA/QC Cliente', 'qaqc@ecopetrol-cliente.com', 'viewer')
ON CONFLICT DO NOTHING;

INSERT INTO mdr_documents (id, project_id, doc_code, title, discipline, phase, revision, status, responsible_name, planned_date, weight_pct, file_name, approved_by_name, approved_at, notes) VALUES
('d0000001-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111101', 'RUB-100-PRO-001', 'Bases de Diseño de Proceso y Balance de Masa V-101', 'Procesos', 'Conceptual', 'Rev. 0 AFC', 'Aprobado AFC', 'Ing. Diana Castro', '2026-02-15', 8, 'RUB-100-PRO-001_Rev0_AFC.pdf', 'Ing. Ricardo Duarte (Líder I&C)', '2026-02-14T15:20:00Z', 'Crudo pesado 12.5 API y corte de agua 85%.'),
('d0000002-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111101', 'RUB-100-PRO-002', 'Diagrama de Flujo de Proceso (PFD) — Separación Primaria', 'Procesos', 'Conceptual', 'As-Built', 'As-Built', 'Ing. Diana Castro', '2026-02-28', 6, 'RUB-100-PRO-002_AsBuilt.pdf', 'Ing. Ricardo Duarte (Líder I&C)', '2026-03-01T11:00:00Z', ''),
('d0000003-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111101', 'RUB-100-PID-001', 'P&ID Separador Trifásico V-101 — Hoja 1 de 2', 'Procesos', 'Básica', 'Rev. 0 AFC', 'Aprobado AFC', 'Ing. Diana Castro', '2026-04-10', 12, 'PID-100-01_Rev0_AFC.pdf', 'Ing. Ricardo Duarte (Líder I&C)', '2026-04-09T17:10:00Z', 'Documento rector de Tags ISA-5.1.'),
('d0000004-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111101', 'RUB-100-MEC-001', 'Hoja de Datos Mecánica Recipiente a Presión V-101 (ASME VIII)', 'Mecánica', 'Básica', 'Rev. 0 AFC', 'Aprobado AFC', 'Ing. Jorge Morales', '2026-04-20', 10, 'RUB-100-MEC-001_Rev0.pdf', 'Ing. Ricardo Duarte (Líder I&C)', '2026-04-19T14:00:00Z', ''),
('d0000005-0000-4000-8000-000000000005', '11111111-1111-4111-8111-111111111101', 'RUB-100-SEG-001', 'Estudio HAZOP & Clasificación SIL (IEC 61511) — Unidad V-101', 'Seguridad Funcional', 'Básica', 'Rev. 0 AFC', 'Aprobado AFC', 'Ing. Patricia Gómez (CFSE)', '2026-05-05', 10, 'RUB-100-SEG-001_SIL_Rev0.pdf', 'Ing. Ricardo Duarte (Líder I&C)', '2026-05-04T16:45:00Z', ''),
('d0000006-0000-4000-8000-000000000006', '11111111-1111-4111-8111-111111111101', 'RUB-100-ELE-001', 'Plano de Clasificación de Áreas Peligrosas (IEC 60079-10-1)', 'Eléctrica', 'Básica', 'Rev. B IFA', 'Emitido IFR', 'Ing. Felipe Pardo', '2026-05-18', 8, 'RUB-100-ELE-001_RevB_IFA.pdf', NULL, NULL, ''),
('d0000007-0000-4000-8000-000000000007', '11111111-1111-4111-8111-111111111101', 'RUB-100-INS-001', 'Índice Maestro de Instrumentos (Instrument Index ISA-5.1)', 'Instrumentación y Control', 'Detalle', 'Rev. B IFA', 'Emitido IFR', 'Ing. Laura Velásquez', '2026-07-15', 10, 'Generado dinámicamente desde SPI-Core DB', NULL, NULL, 'Sincronizado con tabla instruments.'),
('d0000008-0000-4000-8000-000000000008', '11111111-1111-4111-8111-111111111101', 'RUB-100-INS-002', 'Paquete de Hojas de Datos de Instrumentación (ISA-20)', 'Instrumentación y Control', 'Detalle', 'Rev. B IFA', 'En Revisión', 'Ing. Laura Velásquez', '2026-08-01', 8, 'DS-100-ALL_RevB.pdf', NULL, NULL, ''),
('d0000009-0000-4000-8000-000000000009', '11111111-1111-4111-8111-111111111101', 'RUB-100-INS-003', 'Diagramas de Lazo (ISA-5.4) y Cable Schedule Segregado BPCS/SIS', 'Instrumentación y Control', 'Detalle', 'Rev. A', 'Borrador', 'Ing. Laura Velásquez', '2026-08-25', 8, 'Generado dinámicamente (SVG ISA-5.4)', NULL, NULL, ''),
('d0000010-0000-4000-8000-000000000010', '11111111-1111-4111-8111-111111111101', 'RUB-100-TUB-001', 'Isométricos de Tubería y Arreglo General de Boquillas V-101', 'Tuberías', 'Detalle', 'Rev. 0 AFC', 'Aprobado AFC', 'Ing. Camilo Herrera', '2026-07-30', 7, 'RUB-100-TUB-001_ISO_Rev0.pdf', 'Ing. Ricardo Duarte (Líder I&C)', '2026-07-29T18:00:00Z', ''),
('d0000011-0000-4000-8000-000000000011', '11111111-1111-4111-8111-111111111101', 'RUB-100-CIV-001', 'Memoria de Cálculo y Planos de Cimentación Pedestales V-101', 'Civil', 'Detalle', 'Rev. 0 AFC', 'Aprobado AFC', 'Ing. Sofía Rincón', '2026-07-20', 5, 'RUB-100-CIV-001_Rev0.pdf', 'Ing. Ricardo Duarte (Líder I&C)', '2026-07-19T14:20:00Z', ''),
('d0000012-0000-4000-8000-000000000012', '11111111-1111-4111-8111-111111111101', 'RUB-100-COM-001', 'Dossier de Protocolos de Loop Check y Certificación As-Built', 'Instrumentación y Control', 'Comisionamiento', 'Rev. A', 'En Revisión', 'Téc. Andrés Rojas (Campo)', '2026-12-20', 8, 'Generado desde Módulo Comisionamiento', NULL, NULL, ''),
('d0000020-0000-4000-8000-000000000020', '22222222-2222-4222-8222-222222222202', 'CUS-200-PRO-001', 'Filosofía de Operación y Control Compresores K-201A/B', 'Procesos', 'Básica', 'Rev. B IFA', 'Emitido IFR', 'Ing. Carlos Mendoza', '2026-12-30', 25, 'CUS-200-PRO-001_RevB.pdf', NULL, NULL, '')
ON CONFLICT (project_id, doc_code) DO NOTHING;

INSERT INTO mdr_document_revisions (id, document_id, revision, status, file_name, change_summary, issued_by_name, created_at) VALUES
('e0000001-0000-4000-8000-000000000001', 'd0000003-0000-4000-8000-000000000003', 'Rev. A', 'En Revisión', 'PID-100-01_RevA.pdf', 'Emisión inicial para revisión interdisciplinaria.', 'Ing. Diana Castro', '2026-03-05T09:00:00Z'),
('e0000002-0000-4000-8000-000000000002', 'd0000003-0000-4000-8000-000000000003', 'Rev. B IFA', 'Emitido IFR', 'PID-100-01_RevB_IFA.pdf', 'Incorporación comentarios HAZOP (votación 2oo3 LZT-104A/B/C).', 'Ing. Diana Castro', '2026-03-26T14:30:00Z'),
('e0000003-0000-4000-8000-000000000003', 'd0000003-0000-4000-8000-000000000003', 'Rev. 0 AFC', 'Aprobado AFC', 'PID-100-01_Rev0_AFC.pdf', 'Aprobado para construcción sin comentarios pendientes.', 'Ing. Ricardo Duarte (Líder I&C)', '2026-04-09T17:10:00Z')
ON CONFLICT DO NOTHING;

INSERT INTO instruments (id, project_id, tag, service, instrument_type, pid_ref, line_or_equipment, system, sil_level, hazardous_area, calibrated_range, lrv, urv, eng_unit, signal_protocol, revision, phase) VALUES
('10000001-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111101', 'PIT-101A', 'Presión de Operación Separador Trifásico V-101', 'Transmisor Presión Manométrica', 'PID-100-01', 'Separador V-101 / Boquilla N4', 'BPCS', 'N/A', 'Zona 1, Ex ia IIC T4', '0 - 25 bar g', 0, 25, 'bar g', '4-20 mA + HART 7', 'Rev. 0 AFC', 'Detalle'),
('10000002-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111101', 'PIT-101B', 'Disparo Muy Alta Presión Separador V-101 (PAHH)', 'Transmisor Presión Seguridad SIL-2', 'PID-100-01', 'Separador V-101 / Boquilla N5', 'SIS', 'SIL-2', 'Zona 1, Ex ia IIC T4', '0 - 30 bar g', 0, 30, 'bar g', '4-20 mA + HART 7', 'Rev. 0 AFC', 'Detalle'),
('10000003-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111101', 'LIT-104', 'Control Nivel Interfase Crudo/Agua V-101', 'Transmisor Nivel Radar Onda Guiada (GWR)', 'PID-100-01', 'Separador V-101 / Bridle B1', 'BPCS', 'N/A', 'Zona 1, Ex d IIC T4', '0 - 1800 mm', 0, 1800, 'mm', '4-20 mA + HART 7', 'Rev. 0 AFC', 'Detalle'),
('10000004-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111101', 'LZT-104A', 'Nivel Seguridad Muy Alto/Bajo V-101 (Canal A - 2oo3)', 'Transmisor Nivel Radar Onda Guiada SIL-2', 'PID-100-01', 'Separador V-101 / Bridle B2', 'SIS', 'SIL-2', 'Zona 1, Ex ia IIC T4', '0 - 1800 mm', 0, 1800, 'mm', '4-20 mA + HART 7', 'Rev. B IFA', 'Detalle'),
('10000005-0000-4000-8000-000000000005', '11111111-1111-4111-8111-111111111101', 'TIT-102', 'Temperatura Entrada Crudo a Separador V-101', 'Transmisor Temperatura RTD Pt100 + Termopozo', 'PID-100-01', 'Línea 10"-P-101-A1A', 'BPCS', 'N/A', 'Zona 1, Ex ia IIC T4', '0 - 150 °C', 0, 150, '°C', '4-20 mA + HART 7', 'Rev. A', 'Detalle'),
('10000006-0000-4000-8000-000000000006', '11111111-1111-4111-8111-111111111101', 'FIT-105', 'Medición Flujo Salida Gas Separador V-101', 'Medidor Másico Coriolis / Placa Orificio DP', 'PID-100-01', 'Línea 6"-G-105-A1A', 'BPCS', 'N/A', 'Zona 1, Ex d IIC T4', '0 - 15 MMSCFD', 0, 15, 'MMSCFD', '4-20 mA + HART 7', 'Rev. B IFA', 'Detalle'),
('10000007-0000-4000-8000-000000000007', '11111111-1111-4111-8111-111111111101', 'XV-101', 'Válvula de Corte Emergencia (ESD) Entrada Crudo V-101', 'Válvula Bola Trunnion + Actuador Neumático SR', 'PID-100-01', 'Línea 10"-P-101-A1A', 'SIS', 'SIL-2', 'Zona 1, Ex d IIC T4', '0 - 100 % (On/Off)', 0, 100, '%', '24 VDC Solenoide + ZSC/ZSO', 'Rev. 0 AFC', 'Comisionamiento'),
('10000008-0000-4000-8000-000000000008', '11111111-1111-4111-8111-111111111101', 'PV-101', 'Válvula Control Presión Salida Gas a Tea/Proceso', 'Válvula Globo Control + Posicionador Inteligente', 'PID-100-01', 'Línea 6"-G-105-A1A', 'BPCS', 'N/A', 'Zona 1, Ex ia IIC T4', '0 - 100 %', 0, 100, '%', '4-20 mA + HART 7', 'As-Built', 'Comisionamiento'),
('10000009-0000-4000-8000-000000000009', '11111111-1111-4111-8111-111111111101', 'BDV-101', 'Válvula Despresurización de Emergencia a Tea (Blowdown)', 'Válvula Bola + Actuador Fail-Open + PST', 'PID-100-01', 'Línea 4"-BD-101-A1A', 'SIS', 'SIL-2', 'Zona 1, Ex d IIC T4', '0 - 100 % (On/Off)', 0, 100, '%', '24 VDC Solenoide + ZSC/ZSO', 'Rev. 0 AFC', 'Detalle'),
('10000010-0000-4000-8000-000000000010', '11111111-1111-4111-8111-111111111101', 'GD-108', 'Detector de Gas Combustible (LEL) Plataforma V-101', 'Detector Gas Infrarrojo (IR) Punto Fijo', 'PID-100-01', 'Skid Separador V-101 — Nivel 1', 'F&G', 'SIL-2', 'Zona 1, Ex d IIC T4', '0 - 100 %LEL', 0, 100, '%LEL', '4-20 mA + HART 7', 'Rev. 0 AFC', 'Comisionamiento'),
('10000020-0000-4000-8000-000000000020', '22222222-2222-4222-8222-222222222202', 'PIT-201', 'Presión Descarga Compresor K-201A', 'Transmisor Presión Manométrica', 'PID-200-01', 'Línea 8"-G-201', 'BPCS', 'N/A', 'Zona 1, Ex ia IIC T4', '0 - 80 bar g', 0, 80, 'bar g', '4-20 mA + HART 7', 'Rev. A', 'Básica')
ON CONFLICT (project_id, tag) DO NOTHING;

INSERT INTO instrument_datasheets (id, instrument_id, doc_number, fluid_name, fluid_state, op_pressure_min, op_pressure_norm, op_pressure_max, design_pressure, op_temp_norm, design_temp, density_viscosity, wetted_parts_material, process_connection, enclosure_rating, fail_action, accessories, manufacturer_model, notes) VALUES
('20000001-0000-4000-8000-000000000001', '10000001-0000-4000-8000-000000000001', 'DS-100-PIT-101A', 'Gas Asociado / Crudo Pesado', 'Gas / Bifásico', '8.5 bar g', '14.2 bar g', '19.5 bar g', '28.0 bar g', '68 °C', '110 °C', '16.4 kg/m³ / 0.014 cP', 'AISI 316L SS (NACE MR0175)', 'Brida 2" ANSI 300# RF + Manifold 2V', 'IP66 / NEMA 4X', 'Upscale (> 21.5 mA)', 'Display LCD local, soporte tubo 2"', 'Emerson Rosemount 3051S2TG3A2E11A1A', 'Calibración certificada 5 puntos.'),
('20000002-0000-4000-8000-000000000002', '10000002-0000-4000-8000-000000000002', 'DS-100-PIT-101B', 'Gas Asociado / Crudo Pesado', 'Gas', '8.5 bar g', '14.2 bar g', '19.5 bar g', '28.0 bar g', '68 °C', '110 °C', '16.4 kg/m³ / 0.014 cP', 'Hastelloy C-276 (NACE MR0175)', 'Brida 2" ANSI 300# RF', 'IP66 / NEMA 4X (SIL-2)', 'Upscale (> 21.5 mA) — Disparo Seguro', 'Certificado FMEDA, precinto seguridad', 'Emerson Rosemount 3051S Safety Certified', 'Disparo PAHH ajustado a 22.0 bar g.'),
('20000003-0000-4000-8000-000000000003', '10000003-0000-4000-8000-000000000003', 'DS-100-LIT-104', 'Crudo Pesado / Agua Producción', 'Líquido (Interfase)', '8.5 bar g', '14.2 bar g', '19.5 bar g', '28.0 bar g', '72 °C', '110 °C', '982 kg/m³ / 180 cP', 'AISI 316L SS / PTFE', 'Brida 3" ANSI 300# RF', 'IP66 / NEMA 4X', 'Upscale', 'Sonda coaxial 1900 mm, cámara externa', 'Endress+Hauser Levelflex FMP51', 'Constante dieléctrica crudo 2.4 / agua 78.'),
('20000007-0000-4000-8000-000000000007', '10000007-0000-4000-8000-000000000007', 'DS-100-XV-101', 'Crudo Pesado Trifásico', 'Bifásico', '10 bar g', '15.5 bar g', '21 bar g', '28.0 bar g', '74 °C', '110 °C', '975 kg/m³ / 210 cP', 'ASTM A216 WCB / Bola 316SS ENP', 'Brida 10" ANSI 300# RF', 'IP67 / SIL-2', 'Fail Close (FC) — Resorte (< 8 s)', 'Solenoide ASCO 327 Redundante, PST', 'Cameron T31 Trunnion + Bettis G-Series', 'Prueba PST cada 90 días.'),
('20000008-0000-4000-8000-000000000008', '10000008-0000-4000-8000-000000000008', 'DS-100-PV-101', 'Gas Asociado', 'Gas', '8.5 bar g', '14.2 bar g', '19.5 bar g', '28.0 bar g', '65 °C', '110 °C', '16.4 kg/m³ / 0.014 cP', 'ASTM A216 WCB / Trim 316SS', 'Brida 6" ANSI 300# RF', 'IP66 / NEMA 4X', 'Fail Open (FO)', 'Posicionador Fisher DVC6200 HART', 'Fisher Easy-e ED 6" + Actuador 667', 'Cv requerido 142 / seleccionado 210.')
ON CONFLICT (instrument_id) DO NOTHING;

INSERT INTO junction_boxes (id, project_id, jb_tag, location, hazardous_area, system) VALUES
('30000001-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111101', 'JB-101-BPCS', 'Estructura Norte V-101 — Columna C2', 'Zona 1, Ex e IIC T6', 'BPCS'),
('30000002-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111101', 'JB-101-SIS', 'Estructura Sur V-101 — Columna C4 (Segregada)', 'Zona 1, Ex e IIC T6', 'SIS'),
('30000003-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111101', 'JB-101-FG', 'Acceso Plataforma V-101 — Columna C1', 'Zona 1, Ex e IIC T6', 'F&G')
ON CONFLICT (project_id, jb_tag) DO NOTHING;

INSERT INTO cables (id, project_id, cable_tag, cable_spec, from_location, to_location, estimated_length_m) VALUES
('40000001-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111101', 'CBL-101-A01', '1x2x1.5 mm² Instrumentación Apantallado Armado (Azul Ex i)', 'PIT-101A', 'JB-101-BPCS', 18.5),
('40000002-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111101', 'CBL-101-A02', '1x2x1.5 mm² Instrumentación Apantallado Armado (Azul Ex i)', 'LIT-104', 'JB-101-BPCS', 22.0),
('40000003-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111101', 'CBL-101-A03', '1x2x1.5 mm² Instrumentación Apantallado Armado (Azul Ex i)', 'PV-101', 'JB-101-BPCS', 26.0),
('40000004-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111101', 'CBL-101-S01', '1x2x1.5 mm² Resistente al Fuego IEC 60331 (Naranja SIS)', 'PIT-101B', 'JB-101-SIS', 21.0),
('40000005-0000-4000-8000-000000000005', '11111111-1111-4111-8111-111111111101', 'CBL-101-S02', '1x2x1.5 mm² Resistente al Fuego IEC 60331 (Naranja SIS)', 'XV-101', 'JB-101-SIS', 19.5),
('40000006-0000-4000-8000-000000000006', '11111111-1111-4111-8111-111111111101', 'MC-101-BPCS-01', '12x2x1.0 mm² Multipar Instrumentación Armado (BPCS)', 'JB-101-BPCS', 'MC-BPCS-01 (Sala Control)', 145.0),
('40000007-0000-4000-8000-000000000007', '11111111-1111-4111-8111-111111111101', 'MC-101-SIS-01', '8x2x1.5 mm² Multipar Resistente al Fuego IEC 60331 (SIS)', 'JB-101-SIS', 'MC-SIS-01 (Sala Control)', 152.0)
ON CONFLICT (project_id, cable_tag) DO NOTHING;

INSERT INTO loop_wirings (id, instrument_id, field_cable_id, junction_box_id, jb_terminals, multicore_cable_id, marshalling_cabinet, barrier_model, controller_cabinet, io_card_channel, plc_tag_address) VALUES
('50000001-0000-4000-8000-000000000001', '10000001-0000-4000-8000-000000000001', '40000001-0000-4000-8000-000000000001', '30000001-0000-4000-8000-000000000001', 'TB1: 1(+) / 2(-) / 3(SH)', '40000006-0000-4000-8000-000000000006', 'MC-BPCS-01', 'MTL5541 Aislador Galvánico Ex ia', 'CP-DCS-01 (S7-1500H)', 'DCS-AI-01 / Ch 01', '%IW100'),
('50000002-0000-4000-8000-000000000002', '10000002-0000-4000-8000-000000000002', '40000004-0000-4000-8000-000000000004', '30000002-0000-4000-8000-000000000002', 'TB-SIS-1: 1(+) / 2(-) / 3(SH)', '40000007-0000-4000-8000-000000000007', 'MC-SIS-01', 'Pepperl+Fuchs HiC2025 SIL-2', 'CP-SIS-01 (Triconex / S7-1500F)', 'SIS-AI-01 / Ch 01', '%IW200'),
('50000003-0000-4000-8000-000000000003', '10000003-0000-4000-8000-000000000003', '40000002-0000-4000-8000-000000000002', '30000001-0000-4000-8000-000000000001', 'TB1: 4(+) / 5(-) / 6(SH)', '40000006-0000-4000-8000-000000000006', 'MC-BPCS-01', 'MTL5541 Aislador Galvánico Ex ia', 'CP-DCS-01 (S7-1500H)', 'DCS-AI-01 / Ch 02', '%IW102'),
('50000004-0000-4000-8000-000000000004', '10000007-0000-4000-8000-000000000007', '40000005-0000-4000-8000-000000000005', '30000002-0000-4000-8000-000000000002', 'TB-SIS-2: 1(+) / 2(-) / 3(SH)', '40000007-0000-4000-8000-000000000007', 'MC-SIS-01', 'Pepperl+Fuchs HiC2871 Solenoid Driver SIL-3', 'CP-SIS-01 (Triconex / S7-1500F)', 'SIS-DO-01 / Ch 01', '%Q20.0'),
('50000005-0000-4000-8000-000000000005', '10000008-0000-4000-8000-000000000008', '40000003-0000-4000-8000-000000000003', '30000001-0000-4000-8000-000000000001', 'TB1: 7(+) / 8(-) / 9(SH)', '40000006-0000-4000-8000-000000000006', 'MC-BPCS-01', 'MTL5546Y Driver Posicionador HART', 'CP-DCS-01 (S7-1500H)', 'DCS-AO-01 / Ch 01', '%QW110')
ON CONFLICT (instrument_id) DO NOTHING;

INSERT INTO ce_causes (id, project_id, instrument_id, cause_tag, description, trip_setpoint, sil_rating, row_order) VALUES
('60000001-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111101', '10000002-0000-4000-8000-000000000002', 'PAHH-101B', 'Muy Alta Presión Separador V-101', '22.0 bar g (1oo1)', 'SIL-2', 1),
('60000002-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111101', '10000004-0000-4000-8000-000000000004', 'LAHH-104', 'Muy Alto Nivel Líquido Separador V-101', '1650 mm (2oo3)', 'SIL-2', 2),
('60000003-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111101', '10000004-0000-4000-8000-000000000004', 'LALL-104', 'Muy Bajo Nivel Interfase (Riesgo Gas Blow-By)', '250 mm (2oo3)', 'SIL-2', 3),
('60000004-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111101', '10000010-0000-4000-8000-000000000010', 'GD-108 (HH)', 'Gas Combustible Confirmado Plataforma V-101', '40 %LEL (2ooN)', 'SIL-2', 4),
('60000005-0000-4000-8000-000000000005', '11111111-1111-4111-8111-111111111101', NULL, 'HS-ESD-101', 'Pulsador de Paro de Emergencia Local / CCR', 'Acción Manual', 'SIL-3', 5)
ON CONFLICT DO NOTHING;

INSERT INTO ce_effects (id, project_id, instrument_id, effect_tag, description, safe_state, col_order) VALUES
('70000001-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111101', '10000007-0000-4000-8000-000000000007', 'XV-101', 'Válvula ESD Entrada Crudo V-101', 'Cierre Total (FC)', 1),
('70000002-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111101', '10000009-0000-4000-8000-000000000009', 'BDV-101', 'Válvula Despresurización a Tea', 'Apertura Total (FO)', 2),
('70000003-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111101', '10000008-0000-4000-8000-000000000008', 'PV-101', 'Válvula Control Presión Gas', 'Apertura Segura (FO)', 3),
('70000004-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111101', NULL, 'P-101A/B', 'Bombas de Transferencia de Crudo', 'Paro de Motor', 4),
('70000005-0000-4000-8000-000000000005', '11111111-1111-4111-8111-111111111101', NULL, 'ALM-CCR', 'Alarma Crítica & Baliza Sala de Control', 'Activación Sonora/Visual', 5)
ON CONFLICT DO NOTHING;

INSERT INTO ce_intersections (cause_id, effect_id, action) VALUES
('60000001-0000-4000-8000-000000000001', '70000001-0000-4000-8000-000000000001', 'X'),
('60000001-0000-4000-8000-000000000001', '70000002-0000-4000-8000-000000000002', 'O'),
('60000001-0000-4000-8000-000000000001', '70000003-0000-4000-8000-000000000003', 'O'),
('60000001-0000-4000-8000-000000000001', '70000005-0000-4000-8000-000000000005', 'A'),
('60000002-0000-4000-8000-000000000002', '70000001-0000-4000-8000-000000000001', 'X'),
('60000002-0000-4000-8000-000000000002', '70000005-0000-4000-8000-000000000005', 'A'),
('60000003-0000-4000-8000-000000000003', '70000001-0000-4000-8000-000000000001', 'X'),
('60000003-0000-4000-8000-000000000003', '70000004-0000-4000-8000-000000000004', 'S'),
('60000003-0000-4000-8000-000000000003', '70000005-0000-4000-8000-000000000005', 'A'),
('60000004-0000-4000-8000-000000000004', '70000001-0000-4000-8000-000000000001', 'X'),
('60000004-0000-4000-8000-000000000004', '70000002-0000-4000-8000-000000000002', 'O'),
('60000004-0000-4000-8000-000000000004', '70000004-0000-4000-8000-000000000004', 'S'),
('60000004-0000-4000-8000-000000000004', '70000005-0000-4000-8000-000000000005', 'A'),
('60000005-0000-4000-8000-000000000005', '70000001-0000-4000-8000-000000000001', 'X'),
('60000005-0000-4000-8000-000000000005', '70000002-0000-4000-8000-000000000002', 'O'),
('60000005-0000-4000-8000-000000000005', '70000004-0000-4000-8000-000000000004', 'S'),
('60000005-0000-4000-8000-000000000005', '70000005-0000-4000-8000-000000000005', 'A')
ON CONFLICT DO NOTHING;

INSERT INTO loop_checks (id, instrument_id, chk_mechanical_mounting, chk_atex_certification, chk_continuity_megger, chk_tubing_leak_test, point_0_ma, point_25_ma, point_50_ma, point_75_ma, point_100_ma, test_equipment, engineer_name, signature_url, is_certified, certified_at) VALUES
('80000001-0000-4000-8000-000000000001', '10000008-0000-4000-8000-000000000008', TRUE, TRUE, TRUE, TRUE, 4.010, 8.020, 11.980, 16.030, 19.990, 'Fluke 754 Documenting Calibrator (Cert. #CAL-2026-089)', 'Téc. Andrés Rojas (Campo)', 'data:image/svg+xml;utf8,<svg xmlns=''http://www.w3.org/2000/svg'' width=''220'' height=''60''><path d=''M12 42 Q 45 10, 72 36 T 135 28 T 195 34'' stroke=''%230f172a'' stroke-width=''2.5'' fill=''none'' stroke-linecap=''round''/></svg>', TRUE, '2026-11-28T15:00:00Z'),
('80000002-0000-4000-8000-000000000002', '10000001-0000-4000-8000-000000000001', TRUE, TRUE, TRUE, FALSE, 4.020, 8.010, 12.040, 15.970, 20.030, 'Fluke 754 Documenting Calibrator (Cert. #CAL-2026-089)', 'Téc. Andrés Rojas (Campo)', NULL, FALSE, NULL),
('80000003-0000-4000-8000-000000000003', '10000002-0000-4000-8000-000000000002', TRUE, TRUE, TRUE, TRUE, 4.000, 8.050, 12.140, 16.020, 20.010, 'Beamex MC6 (Cert. #CAL-2026-114)', 'Téc. Andrés Rojas (Campo)', NULL, FALSE, NULL)
ON CONFLICT (instrument_id) DO NOTHING;

INSERT INTO audit_logs (id, project_id, table_name, record_id, record_label, action, changed_by_name, changed_by_role, old_data, new_data, created_at) VALUES
('90000001-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111101', 'mdr_documents', 'd0000003-0000-4000-8000-000000000003', 'RUB-100-PID-001', 'UPDATE', 'Ing. Ricardo Duarte (Líder I&C)', 'approver', '{"revision":"Rev. B IFA","status":"Emitido IFR"}'::jsonb, '{"revision":"Rev. 0 AFC","status":"Aprobado AFC"}'::jsonb, '2026-04-09T17:10:00Z'),
('90000002-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111101', 'instruments', '10000002-0000-4000-8000-000000000002', 'PIT-101B', 'UPDATE', 'Ing. Ricardo Duarte (Líder I&C)', 'approver', '{"revision":"Rev. B IFA","calibrated_range":"0 - 25 bar g"}'::jsonb, '{"revision":"Rev. 0 AFC","calibrated_range":"0 - 30 bar g"}'::jsonb, '2026-08-05T14:20:00Z'),
('90000003-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111101', 'loop_checks', '80000001-0000-4000-8000-000000000001', 'PV-101', 'UPDATE', 'Téc. Andrés Rojas (Campo)', 'commissioning', '{"is_certified":false}'::jsonb, '{"is_certified":true,"max_error_pct":0.19,"promoted_to":"As-Built"}'::jsonb, '2026-11-28T15:00:00Z')
ON CONFLICT DO NOTHING;
