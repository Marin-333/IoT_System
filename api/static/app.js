// Estado global
let ws = null;
let sensorChart = null;
let ledStates = { 1: false, 2: false };
let automaticMode = false;

// Inicialización
document.addEventListener('DOMContentLoaded', function() {
    // Inicializar estado del ESP32 como desconectado
    updateESP32Status(false);
    
    initWebSocket();
    initChart();
    loadInitialData();
    setupEventListeners();
});

// WebSocket para actualización en tiempo real
function initWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    
    ws = new WebSocket(wsUrl);
    
    ws.onopen = function() {
        console.log('WebSocket conectado');
        updateConnectionStatus(true);
    };
    
    ws.onmessage = function(event) {
        const data = JSON.parse(event.data);
        handleWebSocketMessage(data);
    };
    
    ws.onclose = function() {
        console.log('WebSocket desconectado');
        updateConnectionStatus(false);
        // Reintentar conexión después de 3 segundos
        setTimeout(initWebSocket, 3000);
    };
    
    ws.onerror = function(error) {
        console.error('Error WebSocket:', error);
        updateConnectionStatus(false);
    };
}

// Manejar mensajes WebSocket
function handleWebSocketMessage(data) {
    switch(data.type) {
        case 'new_data':
            updateSensorCards(data.data);
            updateChart(data.data);
            updateTable(data.data);
            break;
        case 'led_state':
            updateLEDState(data.led_id, data.estado);
            break;
        case 'mode_change':
            updateMode(data.automatic);
            break;
        case 'esp32_status':
            updateESP32Status(data.connected);
            break;
    }
}

// Actualizar estado de conexión
function updateConnectionStatus(connected) {
    const statusDot = document.getElementById('connectionStatus');
    const statusText = document.getElementById('statusText');
    
    if (connected) {
        statusDot.classList.add('connected');
        statusText.textContent = 'Conectado';
    } else {
        statusDot.classList.remove('connected');
        statusText.textContent = 'Desconectado';
    }
}

// Actualizar estado del ESP32
function updateESP32Status(connected) {
    const esp32StatusDot = document.getElementById('esp32Status');
    const esp32StatusText = document.getElementById('esp32StatusText');
    
    if (connected) {
        esp32StatusDot.classList.add('connected');
        esp32StatusText.textContent = 'ESP32 Conectado';
    } else {
        esp32StatusDot.classList.remove('connected');
        esp32StatusText.textContent = 'ESP32 Desconectado';
    }
}

// Inicializar gráfico
function initChart() {
    const ctx = document.getElementById('sensorChart').getContext('2d');
    sensorChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                {
                    label: 'Temperatura (°C)',
                    data: [],
                    borderColor: '#ef4444',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    tension: 0.4
                },
                {
                    label: 'Humedad (%)',
                    data: [],
                    borderColor: '#3b82f6',
                    backgroundColor: 'rgba(59, 130, 246, 0.1)',
                    tension: 0.4
                },
                {
                    label: 'Luz (lux)',
                    data: [],
                    borderColor: '#f59e0b',
                    backgroundColor: 'rgba(245, 158, 11, 0.1)',
                    tension: 0.4,
                    yAxisID: 'y1'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false,
            },
            plugins: {
                legend: {
                    labels: {
                        color: '#f1f5f9',
                        font: {
                            size: 12
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: {
                        color: '#334155'
                    },
                    ticks: {
                        color: '#94a3b8'
                    }
                },
                y: {
                    type: 'linear',
                    display: true,
                    position: 'left',
                    grid: {
                        color: '#334155'
                    },
                    ticks: {
                        color: '#94a3b8'
                    }
                },
                y1: {
                    type: 'linear',
                    display: true,
                    position: 'right',
                    grid: {
                        drawOnChartArea: false,
                    },
                    ticks: {
                        color: '#94a3b8'
                    }
                }
            }
        }
    });
}

// Cargar datos iniciales
async function loadInitialData() {
    try {
        const response = await fetch('/datos');
        const data = await response.json();
        
        // Actualizar tabla con datos históricos
        updateTableWithHistorical(data);
        
        // Cargar último dato para las tarjetas
        const latestResponse = await fetch('/datos/latest');
        const latest = await latestResponse.json();
        
        if (latest) {
            updateSensorCards(latest);
            updateChart(latest);
        }
    } catch (error) {
        console.error('Error cargando datos iniciales:', error);
    }
}

// Actualizar tarjetas de sensores
function updateSensorCards(data) {
    // Usar timestamp del servidor si está disponible, sino hora actual
    let timestamp;
    if (data.timestamp) {
        timestamp = formatTimestamp(data.timestamp);
    } else {
        timestamp = new Date().toLocaleTimeString('es-ES', { 
            hour: '2-digit', 
            minute: '2-digit' 
        });
    }
    
    document.getElementById('tempValue').textContent = data.temperatura?.toFixed(1) || '--';
    document.getElementById('tempTimestamp').textContent = timestamp;
    
    document.getElementById('humValue').textContent = data.humedad?.toFixed(1) || '--';
    document.getElementById('humTimestamp').textContent = timestamp;
    
    document.getElementById('luzValue').textContent = data.luz?.toFixed(0) || '--';
    document.getElementById('luzTimestamp').textContent = timestamp;
}

// Formatear timestamp del servidor
function formatTimestamp(timestampStr) {
    const date = new Date(timestampStr);
    return date.toLocaleTimeString('es-ES', { 
        hour: '2-digit', 
        minute: '2-digit',
        second: '2-digit'
    });
}

// Formatear timestamp completo para tabla
function formatFullTimestamp(timestampStr) {
    const date = new Date(timestampStr);
    return date.toLocaleString('es-ES', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
}

// Actualizar gráfico
function updateChart(data) {
    if (!sensorChart) return;
    
    // Usar timestamp del servidor si está disponible
    let timestamp;
    if (data.timestamp) {
        timestamp = formatTimestamp(data.timestamp);
    } else {
        timestamp = new Date().toLocaleTimeString('es-ES', { 
            hour: '2-digit', 
            minute: '2-digit' 
        });
    }
    
    // Mantener solo últimos 20 puntos
    if (sensorChart.data.labels.length > 20) {
        sensorChart.data.labels.shift();
        sensorChart.data.datasets.forEach(dataset => dataset.data.shift());
    }
    
    sensorChart.data.labels.push(timestamp);
    sensorChart.data.datasets[0].data.push(data.temperatura);
    sensorChart.data.datasets[1].data.push(data.humedad);
    sensorChart.data.datasets[2].data.push(data.luz);
    
    sensorChart.update();
}

// Actualizar tabla con nuevo dato
function updateTable(data) {
    const tbody = document.getElementById('tableBody');
    
    // Usar timestamp del servidor si está disponible
    let timestamp;
    if (data.timestamp) {
        timestamp = formatFullTimestamp(data.timestamp);
    } else {
        timestamp = new Date().toLocaleString('es-ES');
    }
    
    const newRow = tbody.insertRow(0);
    newRow.innerHTML = `
        <td>${timestamp}</td>
        <td>${data.temperatura?.toFixed(1) || '--'}</td>
        <td>${data.humedad?.toFixed(1) || '--'}</td>
        <td>${data.luz?.toFixed(0) || '--'}</td>
    `;
    
    // Mantener solo últimas 50 filas
    while (tbody.rows.length > 50) {
        tbody.deleteRow(tbody.rows.length - 1);
    }
}

// Actualizar tabla con datos históricos
function updateTableWithHistorical(data) {
    const tbody = document.getElementById('tableBody');
    tbody.innerHTML = '';
    
    data.reverse().forEach(item => {
        // Usar timestamp del servidor
        let timestamp;
        if (item.timestamp) {
            timestamp = formatFullTimestamp(item.timestamp);
        } else {
            timestamp = new Date().toLocaleString('es-ES');
        }
        
        const row = tbody.insertRow();
        row.innerHTML = `
            <td>${timestamp}</td>
            <td>${item.temperatura?.toFixed(1) || '--'}</td>
            <td>${item.humedad?.toFixed(1) || '--'}</td>
            <td>${item.temperatura?.toFixed(0) || '--'}</td>
        `;
    });
}

// Control de LEDs (modo manual)
async function toggleLED(ledId) {
    try {
        const nuevoEstado = !ledStates[ledId];
        
        const response = await fetch(`/led/${ledId}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ estado: nuevoEstado })
        });
        
        if (response.ok) {
            const data = await response.json();
            console.log('LED controlado:', data);
            
            // Actualizar UI inmediatamente
            updateLEDState(ledId, nuevoEstado);
            
            // Mostrar notificación
            mostrarNotificacion(`LED ${ledId} ${nuevoEstado ? 'encendido' : 'apagado'}`, 'success');
        } else {
            const errorData = await response.json();
            console.error('Error controlando LED:', errorData);
            
            if (errorData.error) {
                mostrarNotificacion(errorData.error, 'error');
            } else {
                mostrarNotificación('Error al controlar LED', 'error');
            }
        }
    } catch (error) {
        console.error('Error controlando LED:', error);
        mostrarNotificación('Error de conexión', 'error');
    }
}

// Actualizar estado visual del LED
function updateLEDState(ledId, estado) {
    const indicator = document.getElementById(`led${ledId}Indicator`);
    const btn = document.getElementById(`led${ledId}Btn`);
    
    ledStates[ledId] = estado;
    
    if (estado) {
        indicator.classList.add('on');
        btn.classList.add('on');
        btn.innerHTML = '<i class="fas fa-lightbulb"></i> Apagar';
    } else {
        indicator.classList.remove('on');
        btn.classList.remove('on');
        btn.innerHTML = '<i class="fas fa-lightbulb"></i> Encender';
    }
}

// Actualizar modo de operación
function updateMode(isAutomatic) {
    automaticMode = isAutomatic;
    
    // Actualizar indicador de modo
    const modeIndicator = document.getElementById('modeIndicator');
    const modeText = document.getElementById('modeText');
    const btnCambiarModo = document.getElementById('btnCambiarModo');
    
    // Controlar botones de LED
    const led1Btn = document.getElementById('led1Btn');
    const led2Btn = document.getElementById('led2Btn');
    
    if (isAutomatic) {
        modeIndicator.textContent = 'AUTOMÁTICO';
        modeIndicator.className = 'mode-indicator automatic';
        modeText.textContent = 'Controlado por sensores';
        
        // Actualizar texto del botón
        btnCambiarModo.innerHTML = '<i class="fas fa-exchange-alt"></i> Cambiar a Manual';
        btnCambiarModo.className = 'btn btn-secondary';
        
        // Deshabilitar botones de LED en modo automático
        led1Btn.disabled = true;
        led2Btn.disabled = true;
        led1Btn.classList.remove('on');
        led2Btn.classList.remove('on');
    } else {
        modeIndicator.textContent = 'MANUAL';
        modeIndicator.className = 'mode-indicator manual';
        modeText.textContent = 'Controlado por botones';
        
        // Actualizar texto del botón
        btnCambiarModo.innerHTML = '<i class="fas fa-exchange-alt"></i> Cambiar a Automático';
        btnCambiarModo.className = 'btn btn-primary';
        
        // Habilitar botones de LED en modo manual
        led1Btn.disabled = false;
        led2Btn.disabled = false;
    }
}

// Cambiar modo desde el dashboard
async function cambiarModo() {
    try {
        const nuevoModo = !automaticMode;
        
        const response = await fetch('/mode', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ automatic: nuevoModo })
        });
        
        if (response.ok) {
            const data = await response.json();
            console.log('Modo cambiado:', data);
            
            // Actualizar UI inmediatamente
            updateMode(nuevoModo);
            
            // Mostrar notificación
            mostrarNotificacion(`Modo cambiado a ${nuevoModo ? 'AUTOMÁTICO' : 'MANUAL'}`, 'success');
        } else {
            console.error('Error cambiando modo:', response.statusText);
            mostrarNotificacion('Error al cambiar modo', 'error');
        }
    } catch (error) {
        console.error('Error cambiando modo:', error);
        mostrarNotificación('Error de conexión', 'error');
    }
}

// Mostrar notificaciones
function mostrarNotificacion(mensaje, tipo = 'info') {
    // Crear elemento de notificación
    const notificacion = document.createElement('div');
    notificacion.className = `notificacion notificacion-${tipo}`;
    notificacion.textContent = mensaje;
    
    // Estilos
    notificacion.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 15px 20px;
        border-radius: 8px;
        color: white;
        font-weight: 500;
        z-index: 10000;
        opacity: 0;
        transform: translateX(100%);
        transition: all 0.3s ease;
        max-width: 300px;
    `;
    
    // Colores según tipo
    switch(tipo) {
        case 'success':
            notificacion.style.background = 'var(--success-color)';
            break;
        case 'error':
            notificacion.style.background = 'var(--danger-color)';
            break;
        default:
            notificacion.style.background = 'var(--primary-color)';
    }
    
    document.body.appendChild(notificacion);
    
    // Animar entrada
    setTimeout(() => {
        notificacion.style.opacity = '1';
        notificacion.style.transform = 'translateX(0)';
    }, 100);
    
    // Remover después de 3 segundos
    setTimeout(() => {
        notificacion.style.opacity = '0';
        notificacion.style.transform = 'translateX(100%)';
        setTimeout(() => {
            document.body.removeChild(notificacion);
        }, 300);
    }, 3000);
}

// Configurar event listeners adicionales
function setupEventListeners() {
    // Actualizar datos cada 30 segundos como respaldo
    setInterval(async () => {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
            await loadInitialData();
        }
    }, 30000);
    
    // Animación de tarjetas al hacer hover
    document.querySelectorAll('.card').forEach(card => {
        card.addEventListener('mouseenter', function() {
            this.style.transform = 'translateY(-5px)';
        });
        
        card.addEventListener('mouseleave', function() {
            this.style.transform = 'translateY(0)';
        });
    });
}

// Manejar reconexión automática
window.addEventListener('online', function() {
    console.log('Conexión restaurada');
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        initWebSocket();
    }
});

window.addEventListener('offline', function() {
    console.log('Conexión perdida');
    updateConnectionStatus(false);
});

// Funciones de Búsqueda
async function buscarDatos() {
    const fechaInicio = document.getElementById('fechaInicio').value;
    const fechaFin = document.getElementById('fechaFin').value;
    const horaInicio = document.getElementById('horaInicio').value;
    const horaFin = document.getElementById('horaFin').value;
    
    // Construir URL con parámetros
    let url = '/datos/search?limit=200';
    if (fechaInicio) url += `&fecha_inicio=${fechaInicio}`;
    if (fechaFin) url += `&fecha_fin=${fechaFin}`;
    if (horaInicio) url += `&hora_inicio=${horaInicio}`;
    if (horaFin) url += `&hora_fin=${horaFin}`;
    
    try {
        const response = await fetch(url);
        const data = await response.json();
        
        if (data.error) {
            mostrarError(data.error);
            return;
        }
        
        // Mostrar resultados
        mostrarResultadosBusqueda(data);
        
        // Actualizar tabla con resultados filtrados
        updateTableWithHistorical(data.datos);
        
        // Actualizar información de la tabla
        const tableInfo = document.getElementById('tableInfo');
        tableInfo.textContent = `Mostrando ${data.total_registros} registros filtrados`;
        
    } catch (error) {
        console.error('Error en búsqueda:', error);
        mostrarError('Error al realizar la búsqueda');
    }
}

function mostrarResultadosBusqueda(data) {
    const resultsDiv = document.getElementById('searchResults');
    const resultsInfo = document.getElementById('resultsInfo');
    
    if (data.total_registros === 0) {
        resultsInfo.innerHTML = '<p>No se encontraron datos para los filtros seleccionados</p>';
    } else {
        let filtrosAplicados = [];
        if (data.filtros.fecha_inicio) filtrosAplicados.push(`Desde: ${data.filtros.fecha_inicio}`);
        if (data.filtros.fecha_fin) filtrosAplicados.push(`Hasta: ${data.filtros.fecha_fin}`);
        if (data.filtros.hora_inicio) filtrosAplicados.push(`Hora desde: ${data.filtros.hora_inicio}`);
        if (data.filtros.hora_fin) filtrosAplicados.push(`Hora hasta: ${data.filtros.hora_fin}`);
        
        resultsInfo.innerHTML = `
            <p><strong>${data.total_registros}</strong> registros encontrados</p>
            ${filtrosAplicados.length > 0 ? `<p>Filtros aplicados: ${filtrosAplicados.join(', ')}</p>` : ''}
        `;
    }
    
    resultsDiv.style.display = 'block';
}

function limpiarFiltros() {
    document.getElementById('fechaInicio').value = '';
    document.getElementById('fechaFin').value = '';
    document.getElementById('horaInicio').value = '';
    document.getElementById('horaFin').value = '';
    
    // Ocultar resultados de búsqueda
    document.getElementById('searchResults').style.display = 'none';
    
    // Recargar datos originales
    loadInitialData();
    
    // Restablecer información de tabla
    document.getElementById('tableInfo').textContent = 'Mostrando datos recientes';
}

async function verEstadisticas() {
    const fechaInicio = document.getElementById('fechaInicio').value;
    const fechaFin = document.getElementById('fechaFin').value;
    
    // Construir URL
    let url = '/datos/estadisticas';
    if (fechaInicio) url += `?fecha_inicio=${fechaInicio}`;
    if (fechaFin) url += `&fecha_fin=${fechaFin}`;
    
    try {
        const response = await fetch(url);
        const data = await response.json();
        
        if (data.error) {
            mostrarError(data.error);
            return;
        }
        
        if (data.message) {
            document.getElementById('statsContent').innerHTML = `<p>${data.message}</p>`;
        } else {
            mostrarEstadisticas(data);
        }
        
        // Mostrar modal
        document.getElementById('statsModal').style.display = 'flex';
        
    } catch (error) {
        console.error('Error obteniendo estadísticas:', error);
        mostrarError('Error al obtener estadísticas');
    }
}

function mostrarEstadisticas(stats) {
    const statsContent = document.getElementById('statsContent');
    
    let html = `
        <div class="stats-grid">
            <div class="stat-card">
                <h4>Temperatura</h4>
                <div class="stat-value">${stats.temperatura.promedio}°C</div>
                <div class="stat-label">Promedio</div>
                <div style="margin-top: 10px;">
                    <small>Mín: ${stats.temperatura.min}°C | Máx: ${stats.temperatura.max}°C</small>
                </div>
            </div>
            <div class="stat-card">
                <h4>Humedad</h4>
                <div class="stat-value">${stats.humedad.promedio}%</div>
                <div class="stat-label">Promedio</div>
                <div style="margin-top: 10px;">
                    <small>Mín: ${stats.humedad.min}% | Máx: ${stats.humedad.max}%</small>
                </div>
            </div>
            <div class="stat-card">
                <h4>Luz</h4>
                <div class="stat-value">${stats.luz.promedio}</div>
                <div class="stat-label">Promedio (lux)</div>
                <div style="margin-top: 10px;">
                    <small>Mín: ${stats.luz.min} | Máx: ${stats.luz.max}</small>
                </div>
            </div>
            <div class="stat-card">
                <h4>Total Registros</h4>
                <div class="stat-value">${stats.periodo.total_registros}</div>
                <div class="stat-label">En el período</div>
            </div>
        </div>
        <div style="margin-top: 20px; padding: 15px; background: rgba(30, 41, 59, 0.5); border-radius: 8px;">
            <h4 style="margin-bottom: 10px; color: var(--text-primary);">Período analizado:</h4>
            <p style="color: var(--text-secondary); margin: 0;">
                ${stats.periodo.fecha_inicio || 'Inicio'} - ${stats.periodo.fecha_fin || 'Fin'}
            </p>
        </div>
    `;
    
    statsContent.innerHTML = html;
}

function cerrarModal() {
    document.getElementById('statsModal').style.display = 'none';
}

function mostrarError(mensaje) {
    const resultsDiv = document.getElementById('searchResults');
    const resultsInfo = document.getElementById('resultsInfo');
    
    resultsInfo.innerHTML = `<p style="color: var(--danger-color);"><strong>Error:</strong> ${mensaje}</p>`;
    resultsDiv.style.display = 'block';
}

async function exportarDatos() {
    try {
        // Obtener TODOS los datos de la API
        const response = await fetch('/datos/search?limit=10000');
        const result = await response.json();
        const datos = result.datos || result;

        if (!datos || datos.length === 0) {
            mostrarNotificacion('No hay datos para exportar', 'error');
            return;
        }

        // Ordenar por timestamp ascendente (más antiguo primero)
        datos.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

        const fechaExport = new Date().toLocaleString('es-ES', {
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit'
        });

        // Generar HTML con formato Excel
        let html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head>
<meta charset="UTF-8">
<!--[if gte mso 9]><xml>
<x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
<x:Name>Datos Sensores</x:Name>
<x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
</x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook>
</xml><![endif]-->
<style>
    .titulo { font-size: 16pt; font-weight: bold; color: #1e293b; }
    .subtitulo { font-size: 10pt; color: #64748b; }
    .header { background: #3b82f6; color: #ffffff; font-weight: bold; font-size: 11pt; text-align: center; border: 1px solid #2563eb; }
    .celda { font-size: 10pt; border: 1px solid #cbd5e1; padding: 4px 8px; }
    .celda-fecha { text-align: center; }
    .celda-num { text-align: right; }
    .fila-par { background: #f8fafc; }
    .fila-impar { background: #ffffff; }
    .resumen-label { font-weight: bold; font-size: 10pt; color: #334155; }
    .resumen-valor { font-size: 10pt; color: #1e293b; }
</style>
</head>
<body>
<table>
    <tr><td colspan="4" class="titulo">Datos del Sistema IoT</td></tr>
    <tr><td colspan="4" class="subtitulo">Exportado: ${fechaExport} | Total registros: ${datos.length}</td></tr>
    <tr></tr>
    <tr>
        <td class="header">Fecha y Hora</td>
        <td class="header">Temperatura (°C)</td>
        <td class="header">Humedad (%)</td>
        <td class="header">Luz (lux)</td>
    </tr>`;

        datos.forEach((dato, index) => {
            const filaClass = index % 2 === 0 ? 'fila-par' : 'fila-impar';
            const fecha = dato.timestamp ? formatFullTimestamp(dato.timestamp) : '--';
            const temp = dato.temperatura != null ? dato.temperatura.toFixed(1) : '--';
            const hum = dato.humedad != null ? dato.humedad.toFixed(1) : '--';
            const luz = dato.luz != null ? dato.luz.toFixed(0) : '--';

            html += `
    <tr class="${filaClass}">
        <td class="celda celda-fecha">${fecha}</td>
        <td class="celda celda-num">${temp}</td>
        <td class="celda celda-num">${hum}</td>
        <td class="celda celda-num">${luz}</td>
    </tr>`;
        });

        // Calcular resumen estadístico
        const temps = datos.map(d => d.temperatura).filter(v => v != null);
        const hums = datos.map(d => d.humedad).filter(v => v != null);
        const luzes = datos.map(d => d.luz).filter(v => v != null);

        const avg = arr => arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length) : 0;
        const min = arr => arr.length ? Math.min(...arr) : 0;
        const max = arr => arr.length ? Math.max(...arr) : 0;

        html += `
    <tr></tr>
    <tr><td colspan="4" class="titulo" style="font-size:12pt;">Resumen Estadístico</td></tr>
    <tr>
        <td class="header">Métrica</td>
        <td class="header">Temperatura (°C)</td>
        <td class="header">Humedad (%)</td>
        <td class="header">Luz (lux)</td>
    </tr>
    <tr class="fila-par">
        <td class="celda resumen-label">Promedio</td>
        <td class="celda celda-num resumen-valor">${avg(temps).toFixed(1)}</td>
        <td class="celda celda-num resumen-valor">${avg(hums).toFixed(1)}</td>
        <td class="celda celda-num resumen-valor">${avg(luzes).toFixed(0)}</td>
    </tr>
    <tr class="fila-impar">
        <td class="celda resumen-label">Mínimo</td>
        <td class="celda celda-num resumen-valor">${min(temps).toFixed(1)}</td>
        <td class="celda celda-num resumen-valor">${min(hums).toFixed(1)}</td>
        <td class="celda celda-num resumen-valor">${min(luzes).toFixed(0)}</td>
    </tr>
    <tr class="fila-par">
        <td class="celda resumen-label">Máximo</td>
        <td class="celda celda-num resumen-valor">${max(temps).toFixed(1)}</td>
        <td class="celda celda-num resumen-valor">${max(hums).toFixed(1)}</td>
        <td class="celda celda-num resumen-valor">${max(luzes).toFixed(0)}</td>
    </tr>
</table>
</body>
</html>`;

        const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', `datos_sensores_${new Date().toISOString().split('T')[0]}.xls`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        mostrarNotificacion(`${datos.length} registros exportados correctamente`, 'success');
    } catch (error) {
        console.error('Error exportando datos:', error);
        mostrarNotificacion('Error al exportar datos', 'error');
    }
}

// Restablecer base de datos
async function resetearBaseDatos() {
    // Confirmación con modal personalizado
    const confirmado = await mostrarConfirmacion(
        '¿Estás seguro de que deseas restablecer la base de datos?',
        'Esta acción eliminará todos los registros de sensores y no se puede deshacer.'
    );
    
    if (!confirmado) return;
    
    try {
        const response = await fetch('/datos', {
            method: 'DELETE'
        });
        
        if (response.ok) {
            const data = await response.json();
            mostrarNotificacion(`Base de datos restablecida: ${data.eliminados} registros eliminados`, 'success');
            
            // Limpiar tabla y gráfico
            const tbody = document.getElementById('tableBody');
            tbody.innerHTML = '<tr><td colspan="4" class="loading">Sin datos</td></tr>';
            
            // Limpiar gráfico
            if (sensorChart) {
                sensorChart.data.labels = [];
                sensorChart.data.datasets.forEach(dataset => dataset.data = []);
                sensorChart.update();
            }
            
            // Limpiar tarjetas de sensores
            document.getElementById('tempValue').textContent = '--';
            document.getElementById('humValue').textContent = '--';
            document.getElementById('luzValue').textContent = '--';
            document.getElementById('tempTimestamp').textContent = '--:--';
            document.getElementById('humTimestamp').textContent = '--:--';
            document.getElementById('luzTimestamp').textContent = '--:--';
            
            // Actualizar info de tabla
            document.getElementById('tableInfo').textContent = 'Base de datos vacía';
        } else {
            const errorData = await response.json();
            mostrarNotificacion(errorData.error || 'Error al restablecer la base de datos', 'error');
        }
    } catch (error) {
        console.error('Error restableciendo base de datos:', error);
        mostrarNotificacion('Error de conexión al restablecer', 'error');
    }
}

// Modal de confirmación personalizado
function mostrarConfirmacion(titulo, mensaje) {
    return new Promise((resolve) => {
        // Crear overlay
        const overlay = document.createElement('div');
        overlay.className = 'confirm-overlay';
        
        const modal = document.createElement('div');
        modal.className = 'confirm-modal';
        modal.innerHTML = `
            <div class="confirm-icon">
                <i class="fas fa-exclamation-triangle"></i>
            </div>
            <h3>${titulo}</h3>
            <p>${mensaje}</p>
            <div class="confirm-actions">
                <button class="btn btn-secondary" id="confirmCancel">Cancelar</button>
                <button class="btn btn-danger" id="confirmOk">Restablecer</button>
            </div>
        `;
        
        overlay.appendChild(modal);
        document.body.appendChild(overlay);
        
        // Animar entrada
        setTimeout(() => overlay.classList.add('active'), 10);
        
        modal.querySelector('#confirmCancel').onclick = () => {
            overlay.classList.remove('active');
            setTimeout(() => document.body.removeChild(overlay), 300);
            resolve(false);
        };
        
        modal.querySelector('#confirmOk').onclick = () => {
            overlay.classList.remove('active');
            setTimeout(() => document.body.removeChild(overlay), 300);
            resolve(true);
        };
        
        // Cerrar con clic fuera
        overlay.onclick = (e) => {
            if (e.target === overlay) {
                overlay.classList.remove('active');
                setTimeout(() => document.body.removeChild(overlay), 300);
                resolve(false);
            }
        };
    });
}

// Cerrar modal al hacer clic fuera
window.onclick = function(event) {
    const modal = document.getElementById('statsModal');
    if (event.target === modal) {
        cerrarModal();
    }
}