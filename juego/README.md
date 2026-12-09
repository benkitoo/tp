# Brinco 🟩

Un juego de plataformas para iPhone, hecho con HTML5 Canvas + JavaScript y empaquetado como app nativa con [Capacitor](https://capacitorjs.com).

- 5 niveles con temas distintos: día, atardecer, cueva, campo de pinchos y la cima de noche.
- Monedas, enemigos que se pueden pisar, pinchos, resortes, puntos de control y meta.
- Controles táctiles: mitad izquierda de la pantalla para moverse y mitad derecha para saltar. Mantener apretado salta más alto.
- 3 estrellas por nivel: terminarlo, juntar todas las monedas y no caerse ninguna vez.
- El progreso se guarda en el dispositivo, sin servidor ni cuentas.
- Vibración nativa en iPhone (`@capacitor/haptics`) y sonidos sintetizados, sin archivos de audio.

## Estructura

```
juego/
├── www/                  ← el juego (esto es lo que vas a editar)
│   ├── index.html
│   ├── style.css
│   ├── game.js           ← motor: física, enemigos, dibujo, pantallas
│   └── levels.js         ← niveles en ASCII (fácil de editar)
├── assets/               ← ícono 1024×1024 y pantalla de carga
├── ios/                  ← proyecto de Xcode generado por Capacitor
├── tools/verificar-niveles.js
├── capacitor.config.json
└── package.json
```

## Probarlo en la compu (cualquier sistema)

```bash
cd juego
npm run dev          # abre http://localhost:8080
```

Controles con teclado: ← → (o A/D) para moverse, Espacio/↑/W para saltar y P/Esc para pausar.

También lo podés abrir desde el celular, conectado a la misma red Wi-Fi, en `http://IP-DE-TU-COMPU:8080`.

## Editar niveles

Cada nivel en `www/levels.js` es una grilla de 14 filas:

| Carácter | Qué es |
|:-:|:-|
| `#` | tierra |
| `=` | ladrillo |
| `-` | plataforma que se atraviesa desde abajo |
| `^` | pinchos |
| `o` | moneda |
| `E` | enemigo |
| `B` | resorte |
| `C` | punto de control |
| `P` | inicio del jugador |
| `F` | meta |

Después de editar un nivel, corré `npm run verificar`. Un "bot" usa la misma física del juego para comprobar que se pueda llegar a la meta.

## Publicarlo en la App Store

### Qué necesitás

1. **Una Mac con Xcode** (gratis en la Mac App Store). Para compilar apps de iOS no hay forma de evitar la Mac.
2. **Node.js 24 o más nuevo**, porque Capacitor 9 lo pide.
3. **Una cuenta de Apple Developer Program**: USD 99 por año, en <https://developer.apple.com/programs/>. Para probar en tu propio iPhone alcanza con un Apple ID gratis, pero para publicar necesitás la cuenta paga.

### Pasos

1. **Instalar y sincronizar:**
   ```bash
   cd juego
   npm install
   npm run ios        # copia www/ al proyecto iOS y abre Xcode
   ```
2. **Cambiar el identificador de la app.** Está configurado como `com.benkitoo.brinco`, pero tiene que ser único en todo el mundo: cambialo en `capacitor.config.json` y en Xcode (target *App* → *Signing & Capabilities* → *Bundle Identifier*).
3. **Firmar.** En *Signing & Capabilities*, marcá *Automatically manage signing* y elegí tu *Team*.
4. **Probar en tu iPhone.** Conectalo por cable, elegilo arriba en Xcode y apretá ▶. La primera vez tenés que confiar en el desarrollador desde *Ajustes → General → VPN y gestión de dispositivos*.
5. **Crear la app en App Store Connect** (<https://appstoreconnect.apple.com>): *Apps* → ➕ → *Nueva app*, con el mismo Bundle ID.
6. **Subir el build.** En Xcode, elegí *Any iOS Device (arm64)*, después *Product → Archive* y, cuando termine, *Distribute App → App Store Connect → Upload*.
7. **TestFlight (opcional, recomendado):** te deja invitar amigos para que lo prueben antes del lanzamiento.
8. **Completar la ficha** en App Store Connect:
   - Capturas de pantalla de iPhone 6.9" (por ejemplo, desde el simulador del iPhone 16 Pro Max con ⌘S).
   - Descripción, palabras clave, categoría *Juegos → Plataformas* y clasificación por edad (4+).
   - **URL de política de privacidad.** Es obligatoria aunque el juego no junte datos; alcanza con una página simple que diga "Brinco no recopila datos personales".
   - En *Privacidad de la app*, respondé "No se recopilan datos".
9. **Enviar a revisión.** Apple suele responder en uno o dos días.

### Ya configurado en el proyecto iOS

- Solo modo apaisado, sin barra de estado y a pantalla completa (`Info.plist`).
- Solo iPhone (`TARGETED_DEVICE_FAMILY = 1`), así no te piden capturas de iPad. En iPad igual funciona en modo compatibilidad.
- `ITSAppUsesNonExemptEncryption = false`, para que no te pregunten por cifrado en cada build.
- Ícono y pantalla de carga generados desde `assets/`. Si los cambiás, corré `npm run icons`.

### Cada vez que cambies el juego

```bash
npm run sync         # copia www/ al proyecto de Xcode
```

En Xcode, subí *Build* (por ejemplo 1 → 2) antes de cada nuevo *Archive*.
