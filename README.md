# 🌐 Sistema IoT Completo con Dashboard Profesional

Un sistema completo de monitoreo y control IoT con frontend moderno, actualización en tiempo real y control de dispositivos.

## 📋 Características

- **Dashboard Profesional**: Interfaz moderna y responsive con diseño oscuro
- **Actualización en Tiempo Real**: WebSocket para datos instantáneos
- **Control de LEDs**: Enciende/apaga LEDs desde el dashboard
- **Gráficos Interactivos**: Visualización histórica con Chart.js
- **Tabla de Datos**: Registro completo con timestamps
- **Sensores**: Temperatura, humedad y luz ambiental
- **Control por Botón**: Control físico desde el ESP32

## 🚀 Instalación y Configuración

### 1. Configurar ESP32

Edita `esp32/esp32_iot.ino` con tus credenciales:

```cpp
const char* ssid = "TU_WIFI";           // Tu nombre de red WiFi
const char* password = "TU_CLAVE";      // Tu contraseña WiFi
const char* server_url = "http://IP_PC:8000";  // IP de tu computadora
```

Instala las librerías necesarias en Arduino IDE:

- DHT sensor library
- ArduinoJson
- HTTPClient (incluida en ESP32 core)

### 2. Backend FastAPI

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0
```

### 3. Acceder al Dashboard

Abre tu navegador en: `http://localhost:8000`

## 🏗️ Arquitectura del Sistema

### Backend (FastAPI)

- **FastAPI**: Framework web moderno y rápido
- **WebSocket**: Comunicación bidireccional en tiempo real
- **SQLAlchemy**: Base de datos SQLite
- **Jinja2**: Templates HTML

### Frontend

- **HTML5/CSS3**: Diseño moderno con CSS Grid y Flexbox
- **JavaScript Vanilla**: Sin dependencias pesadas
- **Chart.js**: Gráficos interactivos
- **Font Awesome**: Iconos profesionales

### Hardware (ESP32)

- **DHT22**: Sensor de temperatura y humedad
- **LDR**: Sensor de luz
- **LEDs x2**: Salidas digitales controlables
- **Botón**: Entrada digital con pull-up

## 📡 Endpoints API

### Sensores

- `POST /datos` - Recibir datos del ESP32
- `GET /datos` - Obtener historial completo
- `GET /datos/latest` - Última lectura

### Control de LEDs

- `POST /led/{led_id}?estado=true/false` - Controlar LED

### WebSocket

- `WS /ws` - Conexión para actualización en tiempo real

## 🎛️ Funcionalidades del Dashboard

### Tarjetas de Sensores

- Visualización en tiempo real
- Timestamp de última actualización
- Animaciones y efectos hover

### Panel de Control

- Botones para encender/apagar LEDs
- Indicadores visuales de estado
- Sincronización con hardware

### Gráficos Históricos

- Múltiples sensores en un gráfico
- Ejes duales para diferentes escalas
- Actualización automática

### Tabla de Datos

- Historial completo de lecturas
- Formato de fecha local
- Scroll automático

## 🔧 Configuración Adicional

### Base de Datos

El sistema usa SQLite automáticamente. Los datos se guardan en `backend/sensores.db`.

### Red WiFi

Asegúrate de que el ESP32 y tu computadora estén en la misma red para comunicación local.

### Firewall

Verifica que el puerto 8000 no esté bloqueado por tu firewall.

## 📱 Uso del Sistema

1. **Iniciar el Backend**: Ejecuta el servidor FastAPI
2. **Conectar ESP32**: Enciende el dispositivo con el código cargado
3. **Abrir Dashboard**: Navega a `http://localhost:8000`
4. **Monitorear**: Observa los datos en tiempo real
5. **Controlar**: Usa los botones para controlar LEDs
6. **Historial**: Revisa gráficos y tabla de datos

## 🛠️ Troubleshooting

### Problemas Comunes

- **WiFi no conecta**: Verifica credenciales y alcance
- **Datos no llegan**: Confirma IP del servidor
- **WebSocket desconectado**: Revisa conexión de red

### Debug Serial

El ESP32 envía información detallada por el monitor serie a 115200 baudios.

## 📄 Licencia

Proyecto educativo de código abierto.
