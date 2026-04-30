#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <PubSubClient.h>
#include "DHT.h"

// Pines
#define DHTPIN 4
#define DHTTYPE DHT22
#define LED1 22
#define LED2 23
#define BTN 18
#define LDR 34

// Configuración WiFi - CAMBIA ESTOS VALORES
const char* ssid = "Ms";
const char* password = "marin1011";

// ===== API LOCAL =====
const char* server_url = "http://10.155.115.146:8001";  // IP del PC en la misma red

// ===== THINGSPEAK =====
const char* apiKey = "FK21AETY9TQ976O8";  
const char* thingspeak_server = "http://api.thingspeak.com/update";

// ===== MQTT =====
const char* mqtt_server = "571d9791f9d743af959d98055d0893c6.s1.eu.hivemq.cloud";
const int mqtt_port = 8883;
const char* mqtt_user = "Sneyder";
const char* mqtt_pass = "Soyverde11";

// Objetos
DHT dht(DHTPIN, DHTTYPE);
HTTPClient http;
WiFiClientSecure espClient;
PubSubClient client(espClient);

// Variables de estado
bool led1State = false;
bool led2State = false;
int lastButtonState = HIGH;

// Modos de operación
bool automaticMode = false;  // false = manual, true = automático
bool lastState = HIGH;

// Tiempos
unsigned long lastDataSend = 0;
unsigned long lastAutoCheck = 0;
unsigned long lastModeCheck = 0;
const unsigned long DATA_SEND_INTERVAL = 5000;  // Enviar datos cada 5 segundos
const unsigned long AUTO_CHECK_INTERVAL = 1000;  // Verificar cada 1 segundo
const unsigned long MODE_CHECK_INTERVAL = 10000; // Verificar modo cada 10 segundos

// Umbrales para modo automático
const float TEMP_THRESHOLD = 25.0;  // °C (actualizado de tu código)
const int LIGHT_THRESHOLD = 600;     // luz

// ===== MQTT CALLBACK =====
void callback(char* topic, byte* payload, unsigned int length) {
  String msg;

  for (int i = 0; i < length; i++) {
    msg += (char)payload[i];
  }

  Serial.print("MQTT recibido [");
  Serial.print(topic);
  Serial.print("]: ");
  Serial.println(msg);

  // Parsear comandos de LED desde el backend
  String topicStr = String(topic);
  if (topicStr == "casa/control") {
    // Formato esperado: {"led_id": 1, "estado": true}
    DynamicJsonDocument doc(256);
    DeserializationError error = deserializeJson(doc, msg);
    
    if (!error) {
      if (doc.containsKey("led_id") && doc.containsKey("estado")) {
        int ledId = doc["led_id"];
        bool estado = doc["estado"];
        Serial.printf("Comando LED desde MQTT: LED%d -> %s\n", ledId, estado ? "ON" : "OFF");
        controlLEDFromServer(ledId, estado);
      }
    } else {
      Serial.print("Error parseando JSON MQTT: ");
      Serial.println(error.c_str());
    }
  } else if (topicStr == "casa/modo") {
    // Formato esperado: {"automatic": true}
    DynamicJsonDocument doc(256);
    DeserializationError error = deserializeJson(doc, msg);
    
    if (!error) {
      if (doc.containsKey("automatic")) {
        bool newMode = doc["automatic"];
        if (newMode != automaticMode) {
          automaticMode = newMode;
          Serial.printf("Modo cambiado desde dashboard MQTT: %s\n", automaticMode ? "AUTOMÁTICO" : "MANUAL");
          
          if (!automaticMode) {
            // Al cambiar a manual, apagar LEDs
            led1State = false;
            led2State = false;
            digitalWrite(LED1, LOW);
            digitalWrite(LED2, LOW);
            Serial.println("LEDs apagados al cambiar a modo manual");
          }
        }
      }
    } else {
      Serial.print("Error parseando JSON modo MQTT: ");
      Serial.println(error.c_str());
    }
  }
}

// ===== WIFI =====
void connectWiFi() {
  Serial.print("Conectando WiFi...");
  WiFi.begin(ssid, password);

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    Serial.print(".");
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWiFi conectado!");
    Serial.print("IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\nError al conectar WiFi - reiniciando...");
    delay(5000);
    ESP.restart();
  }
}

// ===== MQTT =====
void reconnect() {
  while (!client.connected()) {
    Serial.print("Conectando MQTT...");

    if (client.connect("ESP32Client", mqtt_user, mqtt_pass)) {
      Serial.println("Conectado!");
      client.subscribe("casa/control");
      client.subscribe("casa/modo");
    } else {
      Serial.print("Error rc=");
      Serial.println(client.state());
      delay(3000);
    }
  }
}

// ===== THINGSPEAK =====
void enviarThingSpeak(float temp, float hum, int luz) {
  HTTPClient http;

  String url = String(thingspeak_server) + "?api_key=" + apiKey;
  url += "&field1=" + String(temp);
  url += "&field2=" + String(hum);
  url += "&field3=" + String(luz);

  http.begin(url);
  int code = http.GET();

  if (code == 200) {
    Serial.println("✅ ThingSpeak OK");
  } else {
    Serial.println("❌ Error ThingSpeak");
  }

  http.end();
}

// ===== BOTÓN → MODO AUTOMÁTICO =====
void manejarBoton() {
  bool currentState = digitalRead(BTN);

  if (lastState == HIGH && currentState == LOW) {
    automaticMode = !automaticMode;

    if (automaticMode) {
      Serial.println("🟢 MODO AUTOMÁTICO ACTIVADO (botón físico)");
    } else {
      Serial.println("🔴 MODO AUTOMÁTICO DESACTIVADO (botón físico)");
      digitalWrite(LED1, LOW);
      digitalWrite(LED2, LOW);
    }

    // Notificar al backend vía HTTP
    notifyModeChange(automaticMode);
    
    // También notificar por MQTT
    client.publish("casa/modo", automaticMode ? "AUTO_ON" : "AUTO_OFF");
  }

  lastState = currentState;
}

void setup() {
  Serial.begin(115200);
  Serial.println("Iniciando Sistema IoT...");
  
  // Configurar pines
  pinMode(LED1, OUTPUT);
  pinMode(LED2, OUTPUT);
  pinMode(BTN, INPUT_PULLUP);
  pinMode(LDR, INPUT);
  
  // Inicializar LEDs apagados
  digitalWrite(LED1, LOW);
  digitalWrite(LED2, LOW);
  
  // Inicializar sensor DHT
  dht.begin();
  
  // Conectar WiFi
  connectWiFi();
  
  // Configurar MQTT
  espClient.setInsecure();
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(callback);
}

void loop() {
  // MQTT
  if (!client.connected()) reconnect();
  client.loop();

  // Botón modo automático
  manejarBoton();

  // ===== ENVÍO CADA 5s =====
  if (millis() - lastDataSend >= DATA_SEND_INTERVAL) {
    lastDataSend = millis();

    float temp = dht.readTemperature();
    float hum = dht.readHumidity();
    int luz = analogRead(LDR);

    if (!isnan(temp) && !isnan(hum)) {

      Serial.println("\n📊 DATOS:");
      Serial.print("Temp: "); Serial.println(temp);
      Serial.print("Hum: "); Serial.println(hum);
      Serial.print("Luz: "); Serial.println(luz);

      // ===== SOLO SI MODO AUTOMÁTICO =====
      if (automaticMode) {

        if (temp > TEMP_THRESHOLD) digitalWrite(LED1, HIGH);
        else digitalWrite(LED1, LOW);

        if (luz < LIGHT_THRESHOLD) digitalWrite(LED2, HIGH);
        else digitalWrite(LED2, LOW);

      }

      // ===== ENVIAR A API LOCAL =====
      sendSensorDataToLocalAPI(temp, hum, luz);

      // ===== MQTT =====
      String json = "{";
      json += "\"temp\":" + String(temp) + ",";
      json += "\"hum\":" + String(hum) + ",";
      json += "\"luz\":" + String(luz);
      json += "}";

      client.publish("casa/sensores", json.c_str());
      Serial.println("📡 MQTT enviado");

      // ===== THINGSPEAK =====
      enviarThingSpeak(temp, hum, luz);
    }
  }

  // Verificar modo desde el servidor cada 10 segundos
  if (millis() - lastModeCheck >= MODE_CHECK_INTERVAL) {
    checkModeFromServer();
    lastModeCheck = millis();
  }
  
  delay(100);
}


void sendSensorDataToLocalAPI(float temp, float hum, int luz) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi no conectado - no se pueden enviar datos a API local");
    return;
  }
  
  // Obtener tiempo actual del ESP32
  unsigned long currentTime = millis();
  
  // Convertir valor LDR a lux (aproximado)
  float lightLux = map(luz, 0, 4095, 0, 1000);
  
  // Crear JSON con timestamp del ESP32
  DynamicJsonDocument doc(512);
  doc["temperatura"] = temp;
  doc["humedad"] = hum;
  doc["luz"] = lightLux;
  doc["esp32_time"] = currentTime;
  doc["device_id"] = "ESP32_01";
  
  String jsonString;
  serializeJson(doc, jsonString);
  
  // Enviar datos a API local
  String url = String(server_url) + "/datos";
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("User-Agent", "ESP32-IoT-Device");
  http.setTimeout(15000); // Timeout de 15 segundos
  
  Serial.println("📡 Enviando a API local...");
  Serial.println("URL: " + url);
  Serial.println("JSON: " + jsonString);
  
  // Intentar POST primero
  int httpResponseCode = http.POST(jsonString);
  
  // Si POST falla, intentar con GET simple
  if (httpResponseCode <= 0) {
    Serial.println("❌ POST falló, intentando GET simple...");
    http.end();
    http.begin(String(server_url) + "/datos");
    httpResponseCode = http.GET();
  }
  
  if (httpResponseCode > 0) {
    Serial.print("✅ API local OK - Código: ");
    Serial.println(httpResponseCode);
    String response = http.getString();
    Serial.println("Respuesta servidor: " + response);
  } else {
    Serial.print("❌ Error enviando datos: ");
    Serial.println(httpResponseCode);
    Serial.println("Error: " + http.errorToString(httpResponseCode));
    
    // Debug adicional: mostrar IP del ESP32
    Serial.print("IP ESP32: ");
    Serial.println(WiFi.localIP());
    Serial.print("Gateway: ");
    Serial.println(WiFi.gatewayIP());
  }
  
  http.end();
  
  // Mostrar datos en consola con timestamp
  Serial.printf("[%lu ms] T: %.1f°C, H: %.1f%%, L: %.0flux\n", 
                currentTime, temp, hum, lightLux);
}



void notifyLEDChange(int ledId, bool state) {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }
  
  String url = String(server_url) + "/led/" + String(ledId) + "?estado=" + String(state ? "true" : "false");
  http.begin(url);
  
  int httpResponseCode = http.POST("");
  
  if (httpResponseCode > 0) {
    Serial.print("Estado LED notificado - Código: ");
    Serial.println(httpResponseCode);
  } else {
    Serial.print("Error notificando LED: ");
    Serial.println(httpResponseCode);
  }
  
  http.end();
}

void checkAutomaticMode() {
  // Leer sensores actuales
  float temperature = dht.readTemperature();
  int lightValue = analogRead(LDR);
  float lightLux = map(lightValue, 0, 4095, 0, 1000);
  
  // Verificar si las lecturas son válidas
  if (isnan(temperature)) {
    Serial.println("Error leyendo sensor DHT en modo automático");
    return;
  }
  
  // Regla para LED1: encender si temperatura > 25°C
  bool newLed1State = temperature > TEMP_THRESHOLD;
  if (newLed1State != led1State) {
    led1State = newLed1State;
    digitalWrite(LED1, led1State ? HIGH : LOW);
    Serial.printf("[AUTO] LED1: %s (temp: %.1f°C > %.1f°C)\n", 
                  led1State ? "ON" : "OFF", temperature, TEMP_THRESHOLD);
    notifyLEDChange(1, led1State);
  }
  
  // Regla para LED2: encender si luz < 600
  bool newLed2State = lightLux < LIGHT_THRESHOLD;
  if (newLed2State != led2State) {
    led2State = newLed2State;
    digitalWrite(LED2, led2State ? HIGH : LOW);
    Serial.printf("[AUTO] LED2: %s (luz: %.0f < %d)\n", 
                  led2State ? "ON" : "OFF", lightLux, LIGHT_THRESHOLD);
    notifyLEDChange(2, led2State);
  }
}

void notifyModeChange(bool isAutomatic) {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }
  
  String url = String(server_url) + "/mode/from-esp32";
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  
  String payload = "{\"automatic\":" + String(isAutomatic ? "true" : "false") + "}";
  
  int httpResponseCode = http.POST(payload);
  
  if (httpResponseCode > 0) {
    Serial.print("Modo notificado - Código: ");
    Serial.println(httpResponseCode);
  } else {
    Serial.print("Error notificando modo: ");
    Serial.println(httpResponseCode);
  }
  
  http.end();
}

void checkModeFromServer() {
    if (WiFi.status() != WL_CONNECTED) {
        return;
    }
    
    String url = String(server_url) + "/mode";
    http.begin(url);
    http.setTimeout(10000); // Timeout de 10 segundos
    
    Serial.print("Verificando modo desde servidor: ");
    Serial.println(url);
    
    int httpResponseCode = http.GET();
  
    if (httpResponseCode > 0) {
        if (httpResponseCode == HTTP_CODE_OK) {
            String payload = http.getString();
            // Parsear JSON para obtener el modo
            // Formato esperado: {"automatic": true, "mode": "automatic"}
            
            int automaticIndex = payload.indexOf("\"automatic\":");
            if (automaticIndex >= 0) {
                int valueStart = payload.indexOf(":", automaticIndex) + 1;
                String value = payload.substring(valueStart, payload.indexOf(",", valueStart));
                value.trim();
                
                bool serverMode = (value == "true");
                if (serverMode != automaticMode) {
                    Serial.printf("Modo cambiado desde servidor: %s\n", serverMode ? "AUTOMÁTICO" : "MANUAL");
                    automaticMode = serverMode;
                    
                    if (!automaticMode) {
                        // Al cambiar a manual, apagar LEDs
                        led1State = false;
                        led2State = false;
                        digitalWrite(LED1, LOW);
                        digitalWrite(LED2, LOW);
                        Serial.println("LEDs apagados al cambiar a modo manual");
                    }
                }
            }
        }
    } else {
        Serial.print("Error verificando modo: ");
        Serial.println(httpResponseCode);
    }
  
    http.end();
}

void controlLEDFromServer(int ledId, bool state) {
    // Controlar LED solo si estamos en modo manual
    if (!automaticMode) {
        Serial.printf("Control LED %d desde servidor (modo manual): %s\n", ledId, state ? "ON" : "OFF");
        
        if (ledId == 1) {
            led1State = state;
            digitalWrite(LED1, state ? HIGH : LOW);
        } else if (ledId == 2) {
            led2State = state;
            digitalWrite(LED2, state ? HIGH : LOW);
        }
        
        // Notificar cambio al servidor
        notifyLEDChange(ledId, state);
    } else {
        Serial.printf("Ignorando control LED %d - modo automático activo\n", ledId);
    }
}
