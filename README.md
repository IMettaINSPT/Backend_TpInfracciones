# Sistema de Gestión de Infracciones de Tránsito Municipal

Documentación técnica y funcional integral del proyecto (Backend y Frontend) desarrollado para **Programación III — INSPT UTN (2026)**[cite: 7, 8, 9].

---

## 1. Arquitectura General y Reglas de Estilo

### Stack Tecnológico
* **Backend (`infracciones-backend`):** Node.js (v18+), Express.js, TypeScript estricto, MongoDB / MongoDB Atlas y Mongoose ODM[cite: 2, 7, 8].
* **Frontend (`FrontEnd_TpInfracciones`):** React 19, TypeScript estricto, Vite, React Router DOM v7, Material UI (MUI v7) y Axios.
* **Seguridad y Auditoría:** Autenticación mediante JSON Web Tokens (`JWT`), control de acceso dinámico basado en perfiles y permisos atómicos en base de datos (`RBAC`), y auditoría inmutable (`AuditLog`) con snapshots previos y posteriores de cada operación[cite: 2, 7, 8].
* **Testing y Calidad:**
  * **Backend:** Vitest, Supertest, `mongodb-memory-server` y `@vitest/coverage-v8`[cite: 2, 8].
  * **Frontend:** Vitest, React Testing Library y `jsdom`[cite: 8].
  * **Hooks de Git:** Husky y `lint-staged` para validación automatizada en pre-commit[cite: 2, 8].

### Convenciones de Desarrollo
* **TypeScript Estricto:** Prohibición del uso de `any` y centralización de interfaces y tipos en `src/types.ts` (tanto en cliente como en servidor)[cite: 2, 5, 9].
* **Backend:** Validación de identificadores con `isValidObjectId`, referencias foráneas tipadas con `Types.ObjectId`, respuestas HTTP semánticas (`200`, `201`, `400`, `401`, `403`, `404`, `500`), registro de errores en `logs/error.log` y trazabilidad mediante `registrarAuditoria()`[cite: 4, 5, 8].
* **Frontend:**
  * Componentes funcionales nombrados (`export function MiComponente`) manteniendo archivos compactos (<100 líneas)[cite: 5, 9].
  * Abstracción guiada por reutilización real (solo se extraen componentes a `src/components/common/` cuando se utilizan en múltiples vistas)[cite: 5, 7].
  * Flujo de datos unidireccional (datos bajan por `props` y eventos suben mediante callbacks `on...`)[cite: 5, 9].
  * Sintaxis estricta de **MUI v7** (`Grid size={{ xs: 12, sm: ... }}` y estilizado mediante `sx={{ ... }}`)[cite: 5, 9].

---

## 2. Backend (`infracciones-backend`)

### 2.1. Modelo de Datos y Entidades (Mongoose)
1. **`Permiso` y `Perfil`:** Catálogo de permisos granulares por módulo (`panel:ver`, `deuda:consultar`, `infraccion:crear`, `infraccion:ver`, `infraccion:descargo`, `infraccion:anular`, `pago:crear`, `pago:ver`, `pago:anular`, `titular:ver`, `titular:crear`, `titular:editar`, `titular:eliminar`, `vehiculo:ver`, `vehiculo:crear`, `vehiculo:editar`, `vehiculo:eliminar`, `usuarios:gestionar`, `perfiles:gestionar`, `auditoria:ver`, `faltas:gestionar`) agrupados en 3 perfiles de sistema (`Admin del Sistema`, `Administrativo`, `Inspector`) más perfiles personalizados[cite: 3, 7, 11].
2. **`User`:** Operadores del sistema con credenciales hasheadas (`bcrypt`) y referencia `perfilId: ObjectId`[cite: 2, 8].
3. **`Titular`:** Personas físicas (DNI obligatorio) o jurídicas (CUIT obligatorio), domicilio, contacto y relaciones virtuales hacia sus vehículos[cite: 2, 8].
4. **`Vehiculo`:** Dominio/patente normalizada en mayúsculas, datos técnicos (`marca`, `modelo`, `anio`), array embebido `titulares` con porcentaje de titularidad y fechas de alta/baja, estado registral (`activo` | `baja`) y subdocumento `datosBaja` para **Formulario 04**[cite: 2, 7, 8].
5. **`TipoFalta`:** Nomenclador tarifario (`codigo`, `descripcion`, `montoTarifario`, `activo`).
6. **`Infraccion`:** Acta con `numeroActa` (`ACTA-YYYY-...`), `codigoBarras` único, referencia a `vehiculo` e `inspector`, `monto` determinado desde el tarifario, `urlPago` y ciclo de vida (`pendiente`, `notificada`, `pagada`, `en descargo`, `anulada`)[cite: 2, 3, 8].
7. **`Pago`:** Comprobante (`REC-YYYY-...`), array de `infracciones` canceladas, `montoTotalAbonado`, medios digitales (`tarjeta` o `billetera_virtual`), datos del pagador y soporte para anulación con reversión automática de actas a `pendiente`[cite: 2, 8].
8. **`AuditLog`:** Registro inmutable con `entidad`, `entidadId`, `accion` (`CREACION`, `MODIFICACION`, `ELIMINACION`, `CAMBIO_ESTADO`), `usuarioId`, `datosAnteriores`, `datosNuevos`, `motivo` e `ip`[cite: 2, 8].

### 2.2. Reglas de Negocio Destacadas
* **Baja Registral de Automotor (Formulario 04 — `PATCH /vehiculos/:id/baja`):**
  * Exige causal, detalle y Declaración Jurada del Rubro G (`declaraSinDeudasNiGravamenes: true`)[cite: 7, 11].
  * Bloquea el trámite con `400 Bad Request` si el vehículo registra infracciones impagas (`pendiente`, `notificada` o `en descargo`)[cite: 7, 11].
  * Cierra automáticamente todas las titularidades vigentes (`fechaBajaRegistro`) y cambia el estado del rodado a `baja`[cite: 7, 11].
* **Cotitularidad y Cesión:** Valida que la suma de porcentajes entre titulares vigentes no supere el `100%`[cite: 5].
* **Panel y Estadísticas (`PanelService`):** Utiliza pipelines de agregación nativos de MongoDB (`$match`, `$group`, `$sum`, `$sort`, `$limit`) para calcular deuda exigible por patente o consolidada por titular (solo sobre vehículos activos), recaudación por medio digital y rankings de faltas y zonas críticas[cite: 7, 8].

### 2.3. Endpoints Principales de la API
* **Autenticación:** `POST /auth/login`[cite: 2, 8].
* **Usuarios y Perfiles:** `GET /users`, `POST /users`, `PATCH /users/:id/perfil`, `DELETE /users/:id`, `GET /perfiles/permisos`, `GET /perfiles`, `POST /perfiles`, `PATCH /perfiles/:id/permisos`[cite: 3, 5, 8].
* **Titulares:** `GET /titulares`, `GET /titulares/:id`, `POST /titulares`, `PUT /titulares/:id`, `DELETE /titulares/:id`, `PATCH /titulares/:id/vehiculos/:vehiculoId/baja`[cite: 8].
* **Vehículos:** `GET /vehiculos`, `GET /vehiculos/:id`, `GET /vehiculos/patente/:patente`, `POST /vehiculos`, `PUT /vehiculos/:id`, `PATCH /vehiculos/:id/baja`, `POST /vehiculos/:id/titulares`, `PUT /vehiculos/:id/titulares/cesion`[cite: 7, 8].
* **Infracciones y Nomenclador:** `GET /infracciones/tipos-falta`, `GET /infracciones/tipos-falta/admin`, `POST /infracciones/tipos-falta`, `POST /infracciones/tipos-falta/masivo`, `PUT /infracciones/tipos-falta/:id`, `POST /infracciones`, `GET /infracciones`, `GET /infracciones/:id`, `GET /infracciones/codigo/:codigo`, `PUT /infracciones/:id/descargo`, `PUT /infracciones/:id/anular`[cite: 3, 8].
* **Pagos:** `POST /pagos`, `GET /pagos`, `GET /pagos/:id`, `PUT /pagos/:id/anular`[cite: 2, 8].
* **Panel y Auditoría:** `GET /panel/deuda/patente/:patente`, `GET /panel/deuda/titular/:titularId`, `GET /panel/metricas`, `GET /audit`, `GET /audit/:entidad/:id`[cite: 2, 8].

### 2.4. Migración Inicial (Seeder) y Credenciales
Al iniciar el servidor (`npm run dev`), `ejecutarSeeder()` sincroniza de manera idempotente los permisos, perfiles, nomenclador inicial, vehículos/actas de demostración y las siguientes cuentas[cite: 2, 8]:

| Perfil / Rol | Email | Contraseña |
| :--- | :--- | :--- |
| **Admin del Sistema** | `admin@infracciones.gob.ar` | `Admin123!` |
| **Administrativo** | `operador@infracciones.gob.ar` | `Admin123!` |
| **Inspector** | `inspector@infracciones.gob.ar` | `Admin123!` |

*(Nota: En entornos de prueba con `SEED_ADMIN_PASSWORD`, respetar la clave definida en `.env.development` / `.env.test`)[cite: 2].*

---

## 3. Frontend (`FrontEnd_TpInfracciones`)

### 3.1. Estructura de Carpetas (`src/`)
```text
src/
├── components/
│   ├── common/         # Piezas reutilizables (EncabezadoPagina, EstadoCarga, CampoDetalle, FilaResumenMonto, KpiCard, BuscadorTitularCampo)
│   ├── faltas/         # Gestión del nomenclador e importador Excel (TiposFaltaTabla, TipoFaltaModal, ImportarFaltasExcelModal)
│   ├── infracciones/   # Actas, código de barras y talón QR de pago online (TalonPagoOnline)
│   ├── pagos/          # Selector de actas y visualización de tarjeta frente/dorso
│   ├── panel/          # Gráficos y tarjetas del tablero de control
│   ├── perfiles/       # Matriz de permisos por módulo (SelectorPermisosModulo, PerfilModal)
│   ├── reportes/       # Consultas de deuda por patente y por titular
│   ├── titulares/      # Formularios de alta/edición de titulares integrados en Vehículos
│   └── vehiculos/      # Ficha técnica, cotitularidad, cesión y Formulario 04 (VehiculoInfoCard, SolicitudBaja04Modal)
├── configs/            # Tema global de Material UI (theme.ts)
├── hooks/              # Custom hooks (useAuth, useFetch, usePaginacion, useInfraccionDetalle, useVehiculoDetalle, usePagoDetalle)
├── routes/             # Vistas principales por ruta (Panel, InfraccionesList, NuevaInfraccion, InfraccionDetalle, PagosList, NuevoPago, PagoDetalle, VehiculosList, VehiculoDetalle, TiposFaltaList, Reportes, UsuariosList, PerfilesList, Login, HomeRedirect)
├── services/           # Clientes Axios tipados por dominio
└── utils/              # Formateadores (moneda, fecha, titulares), manejo de errores HTTP y exportación PDF (jsPDF, JsBarcode, html2pdf.js)
### 3.2. Funcionalidades Clave de la Interfaz
* **Control de Rutas y Menú Dinámico:** `RequireAuth` y `RequirePermission` protegen cada ruta; `Layout.tsx` filtra dinámicamente los ítems de navegación según los permisos del usuario y `HomeRedirect` redirige a la pantalla inicial correspondiente a cada perfil[cite: 3, 5, 9].
* **Talón de Pago Online con QR (`TalonPagoOnline.tsx`):** Renderiza un código QR SVG clicable (`qrcode.react`) apuntando al enlace de pago del acta junto con las insignias de medios habilitados (**Mercado Pago**, **Tarjetas Crédito/Débito** y **MODO**), integrable en pantalla y en la exportación PDF[cite: 3, 9].
* **Nomenclador y Carga Masiva por Excel (`/tipos-falta`):** Permite editar tarifas/descripciones, crear nuevas faltas e importar lotes desde archivos `.xlsx` mediante `xlsx` (SheetJS) con vista previa validada antes de confirmar contra el backend[cite: 3].
* **Gestión Unificada de Vehículos y Titulares (`/vehiculos`):** Centraliza en la ficha del rodado la administración de cotitulares (porcentajes y cesiones) y la baja registral mediante Formulario 04[cite: 5, 6].

---

## 4. Puesta en Marcha y Testing

### Backend (`infracciones-backend`)
* `cd infracciones-backend`
* `npm install`
* `npm run dev` — Inicia en `http://localhost:4000` y ejecuta el seeder
* `npm test` — Ejecuta tests de integración (Vitest + `mongodb-memory-server`)
* `npm run test:coverage` — Genera reporte de cobertura V8 (+75% statements)
* `npm run check` — Validación estricta de TypeScript[cite: 2, 4]

### Frontend (`FrontEnd_TpInfracciones`)
* `cd FrontEnd_TpInfracciones`
* `npm install`
* `npm run dev` — Inicia en `http://localhost:5173`
* `npm test` — Ejecuta tests de componentes (Vitest + React Testing Library)
* `npm run test:coverage` — Genera reporte de cobertura
* `npm run build` — Compila y valida tipos para producción[cite: 2, 4, 8]