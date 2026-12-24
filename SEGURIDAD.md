# 5. Seguridad

La seguridad está en la base de datos, no en la pantalla. Esconder un botón no protege nada: cada tabla tiene reglas (en Supabase, «RLS») que deciden qué filas puede leer o cambiar cada persona.

## Quién puede hacer qué

| | Visitante sin cuenta | Usuario con cuenta | Tareas automáticas |
|---|---|---|---|
| Colección pública, con el nombre exacto | Ver | Ver | Ver |
| Colección privada ajena | No | No | Ver |
| Sus propias cartas | — | Ver y cambiar | Ver y dar por comprobada una carta especial |
| Precios e historial | Ver los de una colección pública | Ver los suyos y los de una colección pública | Ver y cambiar |
| Lista de usuarios | No | No | Ver |
| Emails | No | Solo el suyo | Ver, para copias y avisos |
| Lo que se pagó y los sellados (`compras` y `sellados`) | No | Solo lo suyo | Ver y cambiar |
| Lista de deseos (`deseos`) | No | Solo la suya | Ver y escribir el precio |
| Foto de perfil (`avatares`) | La de una colección pública | La suya, y la de una colección pública | Ver y cambiar |

Las contraseñas no las ve nadie: las gestiona Supabase.

En la web, un visitante solo tiene Inicio y Colección. Quitarle Catálogo y Perfil es una cuestión de pantalla: lo que protege los datos son las reglas de la tabla.

## Cuentas

- Se entra con email y contraseña, y hay que confirmar el email.
- Las contraseñas nuevas piden al menos 8 caracteres en la web.
- **Recuperar la contraseña:** Supabase manda un enlace al email de la cuenta. La web nunca dice si un email tiene cuenta. Al cambiarla, se cierran las sesiones abiertas en otros dispositivos.
- **Eliminar la cuenta:** lo hace la función `borrar-cuenta` de Supabase, no el navegador. Comprueba la sesión y otra vez la contraseña, y solo puede borrar la cuenta de quien lo pide. Los datos siguen hasta 30 días en las copias cifradas.
- Por decisión de Carles, no hay prueba «no soy un robot» (CAPTCHA).

## Claves

- `config.js` lleva la clave **pública**. Está a la vista a propósito y no da más permisos que las reglas de la base de datos.
- Las claves **secretas** se saltan esas reglas. Solo van en los secretos de GitHub y Supabase: nunca en el código, en un documento ni en el chat.
- Si una clave secreta se ve donde no debe, se cambia por otra. Borrar el mensaje no basta.

## Qué se protege además

- Todo va por HTTPS (conexión cifrada).
- Solo se muestran imágenes de cartas de los orígenes permitidos en `IMG_OK`. Al consultar una carta que no se tiene, también de `cardtrader.com`, con la dirección montada por la web (nunca con datos de un usuario).
- El texto que llega de fuera se limpia antes de mostrarlo, para que no pueda ejecutarse como código.
- El bot solo obedece al chat de Carles.
- Hay una copia diaria cifrada, que se guarda 30 días.
- La auditoría intenta cada día hacer, sin cuenta, cosas que deben estar prohibidas.

## Normas para cualquier cambio

1. Una tabla nueva nace cerrada: primero sus reglas y después sus datos.
2. Se comprueba con tres miradas: sin cuenta, con otra cuenta y con la cuenta dueña.
3. Nada privado se guarda dentro de `cards`: esa parte se ve en las colecciones públicas.
4. Este repositorio es público. Aquí no se escriben claves, emails, datos de usuarios ni fallos sin arreglar; un fallo se cuenta a Carles en privado.
