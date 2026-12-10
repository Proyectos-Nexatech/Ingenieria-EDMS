# SPI-Core EDMS — Plataforma Web Responsive de Gestión Documental e Ingeniería Data-Centric

Aplicativo web responsive (**Next.js 15 App Router + TypeScript + Tailwind CSS + Supabase**) para gestión documental multi-disciplina por fases EPC e ingeniería de instrumentación, automatización y control basada en datos (**ISA-5.1, ISA-20, ISA-5.4, IEC 61511, IEC 60079**).

## Módulos Incluidos

1. **Dashboard EPC & Fases (`/`)**: Avance ponderado del MDR por fase (`Conceptual`, `Básica`, `Detalle`, `Comisionamiento`) y por disciplina, distribución de Tags (`BPCS`, `SIS`, `F&G`, `MEC`), monitor de cumplimiento IEC 61511 / ±0.5% y actividad reciente.
2. **MDR Multi-Disciplina (`/mdr`)**: Gestión documental para Procesos, Mecánica, Eléctrica, Tuberías, Civil, Instrumentación y Control y Seguridad Funcional; carga/descarga de archivos reales en bucket privado de Supabase Storage con URLs firmadas, historial de revisiones (`Rev. A → Rev. B IFA → Rev. 0 AFC → As-Built`) y exportación Excel.
3. **Instrument Index ISA-5.1 (`/instruments`) & Datasheets ISA-20 (`/instruments/[id]`)**: Maestro de Tags con bloqueo automático en `Rev. 0 AFC` / `As-Built`, ficha 360° imprimible a PDF, exportación Excel y **Tabla de Variables PLC (TIA Portal)**.
4. **Cableado, Cable Schedule & Diagramas de Lazo ISA-5.4 (`/loops`)**: Cajas de empalme (JBs), Cable Schedule con metrado automático, **renderizador SVG interactivo** descargable y validador en vivo + trigger PostgreSQL de segregación física **BPCS vs SIS**.
5. **Matriz Causa-Efecto SIS (`/cause-effect`)**: Lógica funcional IEC 61511 vinculada a Tags reales (`X`, `A`, `O`, `S`) y exportación Excel.
6. **Comisionamiento Loop Check (`/commissioning`)**: Interfaz *mobile-first* con 4 verificaciones previas, calibración 5 puntos (4–20 mA) con tolerancia estricta `±0.5%`, firma digital táctil subida como PNG a Supabase Storage y certificación a `As-Built`.
7. **Auditoría & Gobernanza RBAC (`/audit`)**: Historial inmutable (`old_data` vs `new_data`) y gestión de miembros y roles EPC (`admin`, `engineer`, `approver`, `commissioning`, `viewer`).

## Configuración de Supabase (BD + Auth + Storage)

Ejecuta los scripts SQL en orden dentro de **Supabase → SQL Editor**:
1. `supabase/setup_completo_supabase.sql` — Esquema de 14 tablas, triggers IEC 61511 y ±0.5%, y proyecto semilla **Separador Trifásico V-101**.
2. `supabase/003_strict_auth_rls.sql` — Políticas RLS estrictas por rol EPC, auto-vinculación de miembros invitados y RPC `certify_loop_check()`.
3. `supabase/004_storage_buckets_rls.sql` — Buckets privados `edms-documents` y `edms-signatures` con políticas RLS por proyecto.

## Ejecución Local

```bash
npm install
cp .env.example .env.local
# Configura NEXT_PUBLIC_DATA_MODE=supabase, NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev
```

## Despliegue en Vercel / Netlify

Conecta este repositorio en Vercel o Netlify y agrega las siguientes variables de entorno:
- `NEXT_PUBLIC_DATA_MODE=supabase`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
