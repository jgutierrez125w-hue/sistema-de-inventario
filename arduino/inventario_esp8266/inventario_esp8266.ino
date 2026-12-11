#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>   // Instalar desde Biblioteca: "ArduinoJson" de Benoit Blanchon (versión 7)

// ======================================
// SISTEMA DE REGISTRO DE PRODUCTOS
// ESP8266MOD (ESP-12) + FIREBASE
// ======================================

// PINES (GPIO del ESP-12; son seguros para el arranque)
// En NodeMCU / Wemos D1 Mini: GPIO14 = D5, GPIO12 = D6, GPIO13 = D7
#define LED_ROJO 14    // D5
#define LED_VERDE 12   // D6
#define BUZZER 13      // D7

// ---------- CAMBIAR ESTOS DATOS ----------
// WIFI REAL (el ESP8266 solo funciona con redes de 2.4 GHz)
const char* WIFI_SSID     = "NOMBRE_DE_TU_WIFI";
const char* WIFI_PASSWORD = "CLAVE_DE_TU_WIFI";

// Cuenta del dispositivo creada en Firebase Authentication > Users > Add user
const char* DEVICE_EMAIL    = "dispositivo@inventario.cl";
const char* DEVICE_PASSWORD = "CLAVE_DEL_DISPOSITIVO";
// -----------------------------------------

// FIREBASE (los mismos datos de js/firebase-config.js)
const char* FIREBASE_URL = "https://escaner-d054d-default-rtdb.firebaseio.com";
const char* API_KEY      = "AIzaSyA7SNZQFy03KmmOnzVT99WAayng81DXlo0";

// TIEMPOS
unsigned long ultimaConsulta = 0;
const unsigned long intervalo = 1500;                       // 1.5 s entre consultas
unsigned long tokenObtenido = 0;
const unsigned long duracionToken = 50UL * 60UL * 1000UL;   // el token dura 60 min; se renueva a los 50

String idToken = "";
String ultimoEvento = "";
bool primeraLectura = true;   // para no reaccionar al evento antiguo al encender

// ======================================
// LEDS Y BUZZER
// ======================================

void apagarTodo() {
  digitalWrite(LED_ROJO, LOW);
  digitalWrite(LED_VERDE, LOW);
  noTone(BUZZER);
}

void titulo(const char* linea1, const char* linea2) {
  Serial.println("----------------------");
  Serial.println(linea1);
  Serial.println(linea2);
  Serial.println("----------------------");
}

void productoExistente() {
  apagarTodo();
  digitalWrite(LED_VERDE, HIGH);
  tone(BUZZER, 1500, 180);
  titulo("PRODUCTO EXISTENTE", "Encontrado en el inventario");
}

void productoNuevo() {
  apagarTodo();
  digitalWrite(LED_ROJO, HIGH);
  titulo("PRODUCTO NUEVO", "No registrado, necesita aprobacion");
  for (int i = 0; i < 3; i++) {
    tone(BUZZER, 2000, 150);
    delay(250);
  }
  noTone(BUZZER);
}

void productoRegistrado() {
  apagarTodo();
  digitalWrite(LED_VERDE, HIGH);
  tone(BUZZER, 1200, 300);
  titulo("PRODUCTO REGISTRADO", "Guardado en el inventario");
}

void entradaRegistrada() {
  apagarTodo();
  digitalWrite(LED_VERDE, HIGH);
  tone(BUZZER, 1500, 120);
  titulo("ENTRADA REGISTRADA", "Stock aumentado");
}

void salidaRegistrada() {
  apagarTodo();
  digitalWrite(LED_VERDE, HIGH);
  for (int i = 0; i < 2; i++) {
    tone(BUZZER, 1000, 100);
    delay(180);
  }
  noTone(BUZZER);
  titulo("SALIDA REGISTRADA", "Stock disminuido");
}

// ======================================
// WIFI
// ======================================

void conectarWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;

  Serial.println("Conectando a WiFi...");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  int intentos = 0;
  while (WiFi.status() != WL_CONNECTED && intentos < 30) {
    delay(500);
    Serial.print(".");
    intentos++;
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("WIFI CONECTADO - IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("ERROR DE CONEXION WIFI");
  }
}

// ======================================
// INICIAR SESION EN FIREBASE AUTHENTICATION
// (las reglas no permiten leer la base de datos sin sesion)
// ======================================

bool iniciarSesionFirebase() {
  WiFiClientSecure cliente;
  cliente.setInsecure();   // sin verificar certificado (aceptable para el prototipo)
  HTTPClient https;

  String url = String("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=") + API_KEY;
  if (!https.begin(cliente, url)) {
    Serial.println("ERROR INICIANDO CONEXION DE LOGIN");
    return false;
  }
  https.addHeader("Content-Type", "application/json");
  https.setTimeout(8000);

  String cuerpo = String("{\"email\":\"") + DEVICE_EMAIL + "\",\"password\":\"" + DEVICE_PASSWORD + "\",\"returnSecureToken\":true}";
  int respuesta = https.POST(cuerpo);

  bool ok = false;
  if (respuesta == HTTP_CODE_OK) {
    JsonDocument filtro;
    filtro["idToken"] = true;   // solo se guarda el token para ahorrar memoria
    JsonDocument doc;
    String contenido = https.getString();
    DeserializationError error = deserializeJson(doc, contenido, DeserializationOption::Filter(filtro));
    if (!error && doc["idToken"].is<const char*>()) {
      idToken = doc["idToken"].as<String>();
      tokenObtenido = millis();
      ok = true;
      Serial.println("SESION DE FIREBASE INICIADA");
    } else {
      Serial.println("ERROR LEYENDO TOKEN");
    }
  } else {
    Serial.print("ERROR DE LOGIN EN FIREBASE: ");
    Serial.println(respuesta);
    Serial.println(https.getString());   // muestra el motivo (ej.: INVALID_LOGIN_CREDENTIALS)
  }
  https.end();
  return ok;
}

// ======================================
// CONSULTAR EVENTO EN FIREBASE
// ======================================

void consultarFirebase() {
  if (WiFi.status() != WL_CONNECTED) {
    conectarWiFi();
    return;
  }

  // Inicia sesión si no hay token o si está por vencer
  if (idToken.length() == 0 || millis() - tokenObtenido > duracionToken) {
    if (!iniciarSesionFirebase()) return;
  }

  WiFiClientSecure cliente;
  cliente.setInsecure();
  HTTPClient https;

  String url = String(FIREBASE_URL) + "/device/event.json?auth=" + idToken;
  if (!https.begin(cliente, url)) {
    Serial.println("ERROR INICIANDO FIREBASE");
    return;
  }
  https.setTimeout(5000);

  int respuesta = https.GET();

  if (respuesta == HTTP_CODE_OK) {
    String contenido = https.getString();
    JsonDocument documento;
    DeserializationError error = deserializeJson(documento, contenido);

    if (!error && !documento.isNull()) {
      String id     = documento["id"] | "";
      String estado = documento["status"] | "";
      String codigo = documento["code"] | "";
      String nombre = documento["name"] | "";

      if (primeraLectura) {
        // Al encender solo se memoriza el último evento, sin hacer sonar nada
        ultimoEvento = id;
        primeraLectura = false;
        Serial.println("Esperando eventos nuevos...");
      } else if (id.length() > 0 && id != ultimoEvento) {
        ultimoEvento = id;

        Serial.println();
        Serial.println("NUEVO EVENTO RECIBIDO");
        Serial.print("Codigo: ");   Serial.println(codigo);
        Serial.print("Producto: "); Serial.println(nombre);

        if (estado == "EXISTING")        productoExistente();
        else if (estado == "NEW")        productoNuevo();
        else if (estado == "REGISTERED") productoRegistrado();
        else if (estado == "ENTRADA")    entradaRegistrada();
        else if (estado == "SALIDA")     salidaRegistrada();
        else                             Serial.println("ESTADO DESCONOCIDO");
      }
    } else if (error) {
      Serial.print("ERROR JSON: ");
      Serial.println(error.c_str());
    } else {
      primeraLectura = false;   // todavía no hay eventos en /device/event
    }
  } else if (respuesta == 401) {
    Serial.println("SIN PERMISO (401): se renovara la sesion");
    idToken = "";   // fuerza un nuevo login en la siguiente consulta
  } else {
    Serial.print("ERROR FIREBASE: ");
    Serial.println(respuesta);
  }

  https.end();
}

// ======================================
// CONFIGURACION INICIAL
// ======================================

void setup() {
  Serial.begin(115200);

  pinMode(LED_ROJO, OUTPUT);
  pinMode(LED_VERDE, OUTPUT);
  pinMode(BUZZER, OUTPUT);
  apagarTodo();

  Serial.println();
  Serial.println("============================");
  Serial.println(" SISTEMA DE PRODUCTOS");
  Serial.println(" ESP8266 + FIREBASE");
  Serial.println("============================");

  conectarWiFi();
  if (WiFi.status() == WL_CONNECTED) iniciarSesionFirebase();
}

// ======================================
// PROGRAMA PRINCIPAL
// ======================================

void loop() {
  if (millis() - ultimaConsulta >= intervalo) {
    ultimaConsulta = millis();
    consultarFirebase();
  }
}
