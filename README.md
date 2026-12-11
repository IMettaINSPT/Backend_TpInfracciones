# Sistema de Gestión de Infracciones de Tránsito Municipal — Backend

API REST para la administración, labrado, descargo, auditoría y cobro online de infracciones de tránsito municipales (**Programación III — INSPT UTN 2026**).

---

## Lenguajes y Tecnologías Utilizadas

* **Lenguaje:** TypeScript (sobre Node.js v18+)
* **Framework y Servidor:** Express.js
* **Base de Datos:** MongoDB / MongoDB Atlas (Mongoose ODM)
* **Seguridad y Autenticación:** JSON Web Tokens (`JWT`) y `bcrypt`
* **Testing:** Vitest, Supertest y `mongodb-memory-server`

---

## Requisitos Previos

* **Node.js** v18.0 o superior (incluye `npm`).
* **Conexión a Internet** para conectarse al clúster en **MongoDB Atlas**.

---

## Instalación y Puesta en Marcha

1. Ingresar a la carpeta del backend e instalar las dependencias:
   ```bash
   cd infracciones-backend
   npm install
   ```

2. **Variables de entorno:** El repositorio incluye los archivos `.env.development` y `.env.test` ya configurados (`PORT=4000`, `MONGO_URL`, `JWT_SECRET`, `FRONTEND_URL=http://localhost:5173` y credenciales semilla), por lo que no es necesario crearlos manualmente.

3. Iniciar el servidor en modo desarrollo (ejecuta automáticamente el seeder inicial):
   ```bash
   npm run dev
   ```
   El servidor quedará operativo en `http://localhost:4000`.

---

## Comandos Disponibles

* `npm run dev` — Inicia el servidor en modo desarrollo y sincroniza los datos iniciales.
* `npm test` — Ejecuta la suite de tests de integración con Vitest y `mongodb-memory-server`.
* `npm run test:coverage` — Ejecuta los tests y genera el reporte de cobertura.
* `npm run check` — Verifica la compilación de TypeScript.

---

## Documentación de la API

En la carpeta `test/` (o raíz del proyecto) se incluye el archivo **`postman_collection.json`** listo para importar en Postman o Insomnia con todos los endpoints, verbos HTTP (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`), códigos de estado y captura automática del token JWT al iniciar sesión.

---

## Credenciales Iniciales de Acceso (Seeder)

Al iniciar el servidor por primera vez, se generan automáticamente las siguientes cuentas de prueba:

| Perfil / Rol | Email | Contraseña |
| :--- | :--- | :--- |
| **Admin del Sistema** | `admin@infracciones.gob.ar` | `Admin123!` |
| **Administrativo** | `operador@infracciones.gob.ar` | `Admin123!` |
| **Inspector** | `inspector@infracciones.gob.ar` | `Admin123!` |