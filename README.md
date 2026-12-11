# Sistema IoT de inventario — Administrador y Trabajador

## Funciones principales

### Administrador
- Ve el inventario y las cantidades disponibles.
- Ve todos los movimientos (entradas y salidas), con fecha, producto, cantidad y responsable.
- Recibe solicitudes de productos nuevos.
- Aprueba o rechaza cada solicitud. Al aprobar, el producto se guarda en `/products` y aparece en el inventario.
- Ve alertas cuando el stock de un producto es igual o inferior al mínimo configurado.
- Puede crear, editar y eliminar productos directamente.

### Trabajador
- Puede crear su propia cuenta desde la pantalla de inicio de sesión.
- Ve los nombres de los productos y sus cantidades disponibles.
- Puede escanear códigos y registrar entradas/salidas.
- Si encuentra un producto que no existe, puede enviar una solicitud al administrador.
- No puede aprobar solicitudes ni editar/eliminar productos del inventario.

## Archivos
- `login.html`: inicio de sesión, recuperación de contraseña y registro exclusivo de trabajadores.
- `admin.html`: panel del administrador.
- `worker.html`: panel del trabajador.
- `js/firebase-config.js`: configuración de Firebase.
- `js/login.js`: autenticación y registro.
- `js/auth-guard.js`: validación del rol.
- `js/app.js`: inventario, movimientos, solicitudes y alertas.

## Configuración de Firebase
1. En `js/firebase-config.js`, completa `apiKey` y `appId` con los datos de Firebase Console > Configuración del proyecto > General > Tus aplicaciones.
2. En Firebase Authentication, habilita Correo electrónico/contraseña.
3. Crea el usuario administrador desde Authentication > Users > Add user.
4. Copia su UID y crea `/users/UID_DEL_ADMIN` en Realtime Database con:
```json
{"name":"Administrador","email":"correo-admin@ejemplo.cl","role":"admin"}
```
Usa los datos reales. El formulario público de la web solamente crea trabajadores.

## Reglas de Realtime Database
Publica estas reglas después de crear el perfil inicial del administrador:

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "users": {
      "$uid": {
        ".read": "auth != null && (auth.uid === $uid || root.child('users').child(auth.uid).child('role').val() === 'admin')",
        ".write": "auth != null && ((auth.uid === $uid && !data.exists() && newData.child('role').val() === 'worker') || root.child('users').child(auth.uid).child('role').val() === 'admin')"
      }
    },
    "products": {
      ".read": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'admin' || root.child('users').child(auth.uid).child('role').val() === 'worker')",
      ".write": "auth != null && root.child('users').child(auth.uid).child('role').val() === 'admin'"
    },
    "movements": {
      ".read": "auth != null && root.child('users').child(auth.uid).child('role').val() === 'admin'",
      ".write": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'admin' || root.child('users').child(auth.uid).child('role').val() === 'worker')"
    },
    "pendingProducts": {
      ".read": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'admin' || root.child('users').child(auth.uid).child('role').val() === 'worker')",
      "$requestId": {
        ".write": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'admin' || (root.child('users').child(auth.uid).child('role').val() === 'worker' && !data.exists() && newData.child('requestedByUid').val() === auth.uid))"
      }
    },
    "device": {
      ".read": "auth != null",
      ".write": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'admin' || root.child('users').child(auth.uid).child('role').val() === 'worker')"
    }
  }
}
```

**Importante:** estas reglas permiten que un trabajador cree una solicitud con su propio UID, pero solo el administrador puede eliminarla o aprobarla. La lectura de solicitudes queda disponible para ambos roles para evitar duplicados y permitir seguimiento. Prueba las reglas en Firebase Emulator o en un proyecto de prueba antes de producción; el ESP8266 necesitará autenticación propia.

## Ejecución
Abre `login.html` con Live Server. Para usar la cámara desde el teléfono, la página debe estar publicada mediante HTTPS (por ejemplo, Firebase Hosting).

## Probar sin Firebase (modo local)
Si todavía no has configurado Firebase, puedes entrar y probar las funciones principales desde el mismo navegador. El modo local guarda productos, movimientos y solicitudes en `localStorage`; **no los sincroniza con Firebase ni con el ESP8266**.

- Administrador de prueba: `admin@demo.cl` / `admin123`
- Trabajador de prueba: `trabajador@demo.cl` / `worker123`

El modo local permite registrar/editar/eliminar productos (administrador), consultar inventario, enviar solicitudes de productos (trabajador), aprobar/rechazar solicitudes (administrador), registrar entradas/salidas, ver alertas y exportar el historial CSV. La pantalla muestra claramente cuándo se está usando modo local. Para sincronizar los datos entre equipos y con Firebase, completa `apiKey` y `appId`, configura Authentication y Realtime Database según los pasos anteriores.

**Nota:** las contraseñas del modo local son únicamente para pruebas en un navegador y no constituyen un sistema seguro para producción. No uses estas cuentas ni este almacenamiento local como autenticación real.
