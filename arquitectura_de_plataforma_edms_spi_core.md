# Arquitectura de Plataforma: SPI-Core EDMS
**Sistema de Gestión Documental e Ingeniería Basada en Datos (Data-Centric Engineering)**

---

## 1. Visión Arquitectónica General

A diferencia de un gestor documental tradicional basado en archivos sueltos (Excel/PDF), **SPI-Core EDMS** adopta una arquitectura **Data-Centric** (similar a Hexagon SmartPlant Instrumentation o AVEVA Engineering). En este modelo, **el dato técnico (Tag y sus atributos) es la fuente única de verdad**, y los documentos (Datasheets, Diagramas de Lazo, Matrices C&E, Protocolos de Loop Check) son vistas o reportes generados dinámicamente a partir de la base de datos relacional.

```
+-----------------------------------------------------------------------------------+
|                            CAPA DE PRESENTACIÓN (FRONTEND)                        |
|  React / Next.js + Tailwind CSS + Renderizado SVG (ISA-5.4) + Exportador PDF/CSV  |
+-----------------------------------------+-----------------------------------------+
                                          | HTTPS / REST & WebSockets (Realtime)
+-----------------------------------------v-----------------------------------------+
|                         CAPA DE API, SEGURIDAD Y LÓGICA                           |
|  Supabase / Node.js Backend                                                       |
|  • Autenticación JWT & Control de Acceso Basado en Roles (RBAC EPC)               |
|  • Row-Level Security (RLS): Bloqueo de edición en revisiones AFC / As-Built      |
|  • Motor de Validación: Tolerancias Loop Check (±0.5%) y Segregación BPCS vs SIS  |
+-----------------------------------------+-----------------------------------------+
                                          | SQL / Transacciones ACID
+-----------------------------------------v-----------------------------------------+
|                       CAPA DE PERSISTENCIA (POSTGRESQL 15+)                       |
|  • Proyectos y Fases EPC         • Instrument Index (Maestro de Tags)             |
|  • Especificaciones (ISA-20)     • Cableado y Lazos (ISA-5.4)                     |
|  • Matriz Causa-Efecto (SIS)     • Protocolos de Comisionamiento y Audit Trail    |
+-----------------------------------------------------------------------------------+
```

---

## 2. Stack Tecnológico Recomendado (Escalable y Costo Cero Inicial)

1. **Frontend (SPA / PWA):**
   * **Framework:** Next.js (React) o Vite + TypeScript (evolucionando el prototipo HTML/JS actual).
   * **Capacidades Offline (Campo):** Service Workers + IndexedDB para que los técnicos de comisionamiento ejecuten *Loop Checks* en planta sin cobertura Wi-Fi/4G y sincronicen al regresar a sala de control.
   * **Generación de Entregables:** `@react-pdf/renderer` o `Puppeteer` para compilar el *Dossier* completo en PDF, y `SheetJS (xlsx)` para exportar tablas de variables de PLC (TIA Portal).

2. **Backend & Base de Datos (BaaS):**
   * **Base de Datos:** PostgreSQL 15+ (alojado en **Supabase** o **Neon**).
   * **Autenticación y Seguridad:** Supabase Auth con políticas **RLS (Row-Level Security)** a nivel de fila en PostgreSQL.
   * **Storage (Almacenamiento de Planos):** Buckets S3 privados para almacenar planos P&ID en PDF/SVG, certificados de calibración de equipos patrón y firmas digitales en PNG.

---

## 3. Modelo de Datos y Relación entre Entidades (ERD)

La base de datos se organiza en **5 dominios funcionales**:

1. **Dominio de Gobernanza y Proyectos (`projects`, `project_members`, `mdr_documents`):**
   * Gestiona múltiples proyectos EPC (ej. *Separador V-101*, *Estación K-201*), los usuarios asignados y el Registro Maestro de Entregables (MDR) con su flujo de revisión (`Rev. A` $\rightarrow$ `Rev. B IFA` $\rightarrow$ `Rev. 0 AFC` $\rightarrow$ `As-Built`).
2. **Dominio Maestro de Instrumentación (`instruments`, `instrument_datasheets`):**
   * `instruments` es la tabla central. Cada fila representa un Tag único dentro de un proyecto (`UNIQUE(project_id, tag)`).
   * `instrument_datasheets` mantiene una relación `1:1` con `instruments` para almacenar los parámetros detallados bajo norma **ISA-20** (condiciones de proceso, materiales NACE, conexiones, certificaciones Ex).
3. **Dominio de Cableado y Lazos (`junction_boxes`, `cables`, `loop_wirings`):**
   * Permite modelar la topología física desde campo hasta sala de control (**ISA-5.4**), generando automáticamente el *Cable Schedule* (metrado de cables) y los diagramas de borneras.
4. **Dominio de Seguridad Funcional (`ce_causes`, `ce_effects`, `ce_intersections`):**
   * Normaliza la **Matriz Causa-Efecto** vinculando las causas y efectos directamente a los `instrument_id` reales del proyecto (evitando errores de transcripción en la lógica SIS/ESD).
5. **Dominio de Comisionamiento y Auditoría (`loop_checks`, `audit_logs`):**
   * `loop_checks` almacena las inspecciones previas, los 5 puntos de calibración (`0%, 25%, 50%, 75%, 100%`), el cálculo automático de error y la firma digital del ingeniero.
   * `audit_logs` se alimenta mediante un **Trigger nativo en PostgreSQL** que registra cada cambio de valor en ingeniería (quién cambió qué parámetro, valor anterior y valor nuevo).

---

## 4. Matriz de Control de Acceso por Roles (RBAC EPC)

| Módulo / Acción | Ingeniero Diseño (`engineer`) | Líder / Cliente (`approver`) | Técnico Campo (`commissioning`) | Lector (`viewer`) |
| :--- | :---: | :---: | :---: | :---: |
| Crear / Editar Tags en `Rev. A` y `Rev. B` | Sí | Sí | No | No |
| Editar Tags aprobados en `Rev. 0 AFC` | No (Bloqueado) | Sí (Crea nueva Rev.) | No | No |
| Promover documentos a `Rev. 0 AFC` | No | Sí | No | No |
| Editar Matriz Causa-Efecto (`SIS`) | Sí (Rev. A/B) | Sí | No | No |
| Ejecutar *Loop Check* y firmar `As-Built` | No | Sí | Sí | No |
| Exportar CSV / PDF / Tabla PLC | Sí | Sí | Sí | Sí |