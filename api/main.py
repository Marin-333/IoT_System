from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect, Body
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.middleware.cors import CORSMiddleware
from database import SessionLocal, engine
import models, schemas
import json
from typing import List
from datetime import datetime
import pytz
import threading
import time
import socket
import asyncio
import ssl
models.Base.metadata.create_all(bind=engine)
app = FastAPI()

# Habilitar CORS para permitir conexiones desde cualquier origen (ESP32, navegador, etc.)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ===== MQTT CLIENT para enviar comandos al ESP32 =====
import paho.mqtt.client as mqtt_client

mqtt_broker = "571d9791f9d743af959d98055d0893c6.s1.eu.hivemq.cloud"
mqtt_port = 8883
mqtt_user = "Sneyder"
mqtt_pass = "Soyverde11"

mqtt_cli = mqtt_client.Client(mqtt_client.CallbackAPIVersion.VERSION2)
mqtt_cli.username_pw_set(mqtt_user, mqtt_pass)
mqtt_cli.tls_set(cert_reqs=ssl.CERT_NONE)
mqtt_cli.tls_insecure_set(True)

def on_mqtt_connect(client, userdata, flags, reason_code, properties):
    if reason_code == 0:
        print("Backend MQTT conectado al broker")
    else:
        print(f"Backend MQTT error de conexión: {reason_code}")

mqtt_cli.on_connect = on_mqtt_connect

try:
    mqtt_cli.connect(mqtt_broker, mqtt_port, 60)
    mqtt_cli.loop_start()
    print("MQTT cliente del backend iniciado")
except Exception as e:
    print(f"Error conectando MQTT desde backend: {e}")

# Función para verificar el estado del ESP32
async def check_esp32_status():
    global esp32_last_data_time
    
    while True:
        await asyncio.sleep(10)  # Verificar cada 10 segundos
        
        current_time = datetime.now(pytz.UTC)
        
        if esp32_last_data_time is None:
            # Nunca ha recibido datos
            esp32_connected = False
        else:
            # Verificar si ha pasado más del timeout desde el último dato
            time_diff = (current_time - esp32_last_data_time).total_seconds()
            esp32_connected = time_diff < ESP32_TIMEOUT
        
        # Broadcast del estado actual del ESP32
        await manager.broadcast(json.dumps({
            'type': 'esp32_status',
            'connected': esp32_connected
        }))

# Iniciar la tarea de verificación del ESP32
@app.on_event("startup")
async def startup_event():
    asyncio.create_task(check_esp32_status())
app.mount('/static', StaticFiles(directory='static'), name='static')
templates = Jinja2Templates(directory='templates')

class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []
    
    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
    
    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)
    
    async def broadcast(self, message: str):
        for connection in self.active_connections:
            try:
                await connection.send_text(message)
            except:
                pass

manager = ConnectionManager()

# Variable global para rastrear el estado del ESP32
esp32_last_data_time = None
ESP32_TIMEOUT = 30  # segundos para considerar desconectado

@app.get('/', response_class=HTMLResponse)
def home(request: Request):
    try:
        return templates.TemplateResponse('index.html', {"request": request})
    except Exception as e:
        print(f"Error sirviendo template: {e}")
        # Fallback: servir HTML directamente
        import os
        template_path = os.path.join('templates', 'index.html')
        if os.path.exists(template_path):
            with open(template_path, 'r', encoding='utf-8') as f:
                content = f.read()
            return HTMLResponse(content=content)
        else:
            return HTMLResponse(content="<h1>Error: Template no encontrado</h1><p>Revisa la ruta: templates/index.html</p>", status_code=500)

@app.post('/datos')
async def guardar(data: schemas.SensorData):
    db = SessionLocal()
    
    # Usar timestamp actual si no se proporciona uno
    timestamp_actual = datetime.now(pytz.UTC)
    if data.timestamp:
        # Si viene timestamp del ESP32, usarlo
        sensor_data = data.dict()
        sensor_data['timestamp'] = timestamp_actual  # Forzar timestamp del servidor para consistencia
    else:
        sensor_data = data.dict()
        sensor_data['timestamp'] = timestamp_actual
    
    nuevo = models.Sensor(**sensor_data)
    db.add(nuevo)
    db.commit()
    
    # Obtener el objeto guardado con el timestamp asignado
    db.refresh(nuevo)
    response_data = {
        'id': nuevo.id,
        'temperatura': nuevo.temperatura,
        'humedad': nuevo.humedad,
        'luz': nuevo.luz,
        'timestamp': nuevo.timestamp.isoformat()
    }
    
    db.close()
    
    # Actualizar timestamp del ESP32
    global esp32_last_data_time
    esp32_last_data_time = datetime.now(pytz.UTC)
    
    # Broadcast a todos los clientes conectados con timestamp incluido
    await manager.broadcast(json.dumps({
        'type': 'new_data',
        'data': response_data
    }))
    
    # Broadcast del estado del ESP32
    await manager.broadcast(json.dumps({
        'type': 'esp32_status',
        'connected': True
    }))
    
    return {'ok': True, 'timestamp': response_data['timestamp']}

@app.delete('/datos')
def resetear_base_datos():
    db = SessionLocal()
    try:
        count = db.query(models.Sensor).count()
        db.query(models.Sensor).delete()
        db.commit()
        return {'ok': True, 'message': f'Se eliminaron {count} registros', 'eliminados': count}
    except Exception as e:
        db.rollback()
        return JSONResponse({'ok': False, 'error': str(e)}, status_code=500)
    finally:
        db.close()

@app.get('/datos')
def listar():
    db = SessionLocal()
    datos = db.query(models.Sensor).order_by(models.Sensor.id.desc()).limit(50).all()
    db.close()
    
    # Convertir timestamps a formato ISO para respuesta JSON
    resultado = []
    for dato in datos:
        resultado.append({
            'id': dato.id,
            'temperatura': dato.temperatura,
            'humedad': dato.humedad,
            'luz': dato.luz,
            'timestamp': dato.timestamp.isoformat()
        })
    return resultado

@app.get('/datos/latest')
def ultimo():
    db = SessionLocal()
    latest = db.query(models.Sensor).order_by(models.Sensor.id.desc()).first()
    db.close()
    
    if latest:
        return {
            'id': latest.id,
            'temperatura': latest.temperatura,
            'humedad': latest.humedad,
            'luz': latest.luz,
            'timestamp': latest.timestamp.isoformat()
        }
    return None

@app.get('/datos/timestamps')
def verificar_timestamps():
    """Endpoint para verificar los timestamps guardados"""
    db = SessionLocal()
    datos = db.query(models.Sensor).order_by(models.Sensor.id.desc()).limit(10).all()
    db.close()
    
    resultado = []
    for dato in datos:
        resultado.append({
            'id': dato.id,
            'timestamp_utc': dato.timestamp.isoformat(),
            'timestamp_local': dato.timestamp.astimezone().isoformat(),
            'temperatura': dato.temperatura,
            'humedad': dato.humedad,
            'luz': dato.luz
        })
    
    return {
        'total_registros': len(resultado),
        'datos': resultado
    }

@app.get('/datos/search')
def buscar_datos(
    fecha_inicio: str = None,
    fecha_fin: str = None,
    hora_inicio: str = None,
    hora_fin: str = None,
    limit: int = 100
):
    """
    Buscar datos con filtros de fecha y hora
    Formatos esperados:
    - fecha_inicio/fin: "YYYY-MM-DD"
    - hora_inicio/fin: "HH:MM" (24h)
    """
    from datetime import datetime, time
    import pytz
    
    db = SessionLocal()
    query = db.query(models.Sensor)
    
    try:
        # Filtro por fecha
        if fecha_inicio:
            fecha_inicio_dt = datetime.strptime(fecha_inicio, "%Y-%m-%d").date()
            query = query.filter(models.Sensor.timestamp >= datetime.combine(fecha_inicio_dt, time.min))
        
        if fecha_fin:
            fecha_fin_dt = datetime.strptime(fecha_fin, "%Y-%m-%d").date()
            query = query.filter(models.Sensor.timestamp <= datetime.combine(fecha_fin_dt, time.max))
        
        # Filtro por hora (se aplica a cada día)
        if hora_inicio:
            hora_inicio_time = datetime.strptime(hora_inicio, "%H:%M").time()
            query = query.filter(models.Sensor.timestamp >= hora_inicio_time)
        
        if hora_fin:
            hora_fin_time = datetime.strptime(hora_fin, "%H:%M").time()
            query = query.filter(models.Sensor.timestamp <= hora_fin_time)
        
        # Ordenar y limitar resultados
        datos = query.order_by(models.Sensor.timestamp.desc()).limit(limit).all()
        
        resultado = []
        for dato in datos:
            resultado.append({
                'id': dato.id,
                'temperatura': dato.temperatura,
                'humedad': dato.humedad,
                'luz': dato.luz,
                'timestamp': dato.timestamp.isoformat(),
                'fecha': dato.timestamp.strftime("%Y-%m-%d"),
                'hora': dato.timestamp.strftime("%H:%M:%S")
            })
        
        return {
            'total_registros': len(resultado),
            'filtros': {
                'fecha_inicio': fecha_inicio,
                'fecha_fin': fecha_fin,
                'hora_inicio': hora_inicio,
                'hora_fin': hora_fin,
                'limit': limit
            },
            'datos': resultado
        }
        
    except ValueError as e:
        return {"error": f"Formato de fecha/hora inválido: {str(e)}"}
    finally:
        db.close()

@app.get('/datos/estadisticas')
def obtener_estadisticas(
    fecha_inicio: str = None,
    fecha_fin: str = None
):
    """Obtener estadísticas de los datos filtrados por fecha"""
    from datetime import datetime, time
    import statistics
    
    db = SessionLocal()
    query = db.query(models.Sensor)
    
    try:
        # Aplicar filtros de fecha si se proporcionan
        if fecha_inicio:
            fecha_inicio_dt = datetime.strptime(fecha_inicio, "%Y-%m-%d").date()
            query = query.filter(models.Sensor.timestamp >= datetime.combine(fecha_inicio_dt, time.min))
        
        if fecha_fin:
            fecha_fin_dt = datetime.strptime(fecha_fin, "%Y-%m-%d").date()
            query = query.filter(models.Sensor.timestamp <= datetime.combine(fecha_fin_dt, time.max))
        
        datos = query.all()
        
        if not datos:
            return {"message": "No hay datos para el período especificado"}
        
        # Calcular estadísticas
        temperaturas = [d.temperatura for d in datos]
        humedades = [d.humedad for d in datos]
        luces = [d.luz for d in datos]
        
        stats = {
            'periodo': {
                'fecha_inicio': fecha_inicio,
                'fecha_fin': fecha_fin,
                'total_registros': len(datos)
            },
            'temperatura': {
                'promedio': round(statistics.mean(temperaturas), 2),
                'min': round(min(temperaturas), 2),
                'max': round(max(temperaturas), 2),
                'mediana': round(statistics.median(temperaturas), 2)
            },
            'humedad': {
                'promedio': round(statistics.mean(humedades), 2),
                'min': round(min(humedades), 2),
                'max': round(max(humedades), 2),
                'mediana': round(statistics.median(humedades), 2)
            },
            'luz': {
                'promedio': round(statistics.mean(luces), 2),
                'min': round(min(luces), 2),
                'max': round(max(luces), 2),
                'mediana': round(statistics.median(luces), 2)
            }
        }
        
        return stats
        
    except ValueError as e:
        return {"error": f"Formato de fecha inválido: {str(e)}"}
    finally:
        db.close()

@app.post('/led/{led_id}')
async def controlar_led(led_id: int, estado: bool = Body(..., embed=True)):
    # Solo permitir control de LEDs si estamos en modo manual
    global current_mode
    if current_mode:
        return JSONResponse({"error": "No se pueden controlar LEDs en modo automático", "mode": "automatic"}, status_code=400)
    
    print(f"LED controlado: LED{led_id} -> {'ON' if estado else 'OFF'} (modo manual)")
    
    # Broadcast el estado del LED a todos los clientes WebSocket (navegador)
    await manager.broadcast(json.dumps({
        'type': 'led_state',
        'led_id': led_id,
        'estado': estado
    }))
    
    # Enviar comando al ESP32 vía MQTT
    mqtt_payload = json.dumps({"led_id": led_id, "estado": estado})
    try:
        mqtt_cli.publish("casa/control", mqtt_payload)
        print(f"MQTT enviado: casa/control -> {mqtt_payload}")
    except Exception as e:
        print(f"Error enviando MQTT: {e}")
    
    return {'led_id': led_id, 'estado': estado, 'mode': 'manual'}

# Variable global para almacenar el modo actual
current_mode = False  # False = manual, True = automático

@app.post('/mode')
async def cambiar_modo(automatic: bool = Body(..., embed=True)):
    global current_mode
    current_mode = automatic
    
    print(f"Modo cambiado: {'AUTOMÁTICO' if automatic else 'MANUAL'}")
    
    # Broadcast el cambio de modo a todos los clientes WebSocket (navegador)
    await manager.broadcast(json.dumps({
        'type': 'mode_change',
        'automatic': automatic
    }))
    
    # Notificar al ESP32 vía MQTT
    mqtt_payload = json.dumps({"automatic": automatic})
    try:
        mqtt_cli.publish("casa/modo", mqtt_payload)
        print(f"MQTT modo enviado: casa/modo -> {mqtt_payload}")
    except Exception as e:
        print(f"Error enviando MQTT modo: {e}")
    
    return {'automatic': automatic, 'message': 'Modo actualizado'}

@app.post('/mode/from-esp32')
async def cambiar_modo_esp32(automatic: bool = Body(..., embed=True)):
    """Endpoint para que el ESP32 notifique cambios de modo"""
    global current_mode
    current_mode = automatic
    
    # Broadcast el cambio de modo a todos los clientes
    await manager.broadcast(json.dumps({
        'type': 'mode_change',
        'automatic': automatic,
        'source': 'esp32'
    }))
    
    return {'automatic': automatic, 'message': 'Modo actualizado desde ESP32'}

@app.get('/mode')
def obtener_modo():
    global current_mode
    return {
        'automatic': current_mode, 
        'mode': 'automatic' if current_mode else 'manual'
    }

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)

def run_server():
    """Función para ejecutar el servidor de forma simple"""
    import subprocess
    import sys
    import os
    
    print("Iniciando servidor IoT Dashboard...")
    print("Accede a http://localhost:8001")
    print("Para detener: Ctrl+C")
    print("-" * 50)
    
    try:
        # Usar python -m uvicorn para evitar problemas de PATH
        cmd = [sys.executable, "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8001"]
        subprocess.run(cmd, check=True)
    except KeyboardInterrupt:
        print("\nServidor detenido")
    except subprocess.CalledProcessError as e:
        print(f"Error al iniciar servidor: {e}")
    except Exception as e:
        print(f"Error inesperado: {e}")

if __name__ == "__main__":
    run_server()
