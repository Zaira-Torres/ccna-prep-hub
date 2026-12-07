# 🌐 CCNA Prep Hub &bull; Suite de Certificación Cisco 200-301

Plataforma integral, moderna y estructurada diseñada para facilitar el estudio, preparación y medición de conocimientos para el examen oficial **Cisco CCNA (200-301)**.

---

## 🚀 Cómo Iniciar la Plataforma

No necesitas instalar Node.js ni bases de datos. La aplicación funciona de manera 100% local y offline directamente en tu navegador:

1. Haz doble clic en el archivo **`index.html`** dentro de esta carpeta, o
2. Arrástralo a cualquier navegador web (Google Chrome, Microsoft Edge, Brave, Firefox, etc.).

---

## 🎯 Módulos y Funcionalidades Incluidas

### 1. 📊 Dashboard de Diagnóstico & Readiness Index
- **Índice de Preparación (0 a 100%)**: Calcula tu probabilidad real de aprobar el examen oficial con base en la precisión ponderada por los porcentajes oficiales de Cisco.
- **Desglose de los 6 Dominios Oficiales**:
  - *Network Fundamentals* (20%)
  - *Network Access* (20%)
  - *IP Connectivity* (25%)
  - *IP Services* (10%)
  - *Security Fundamentals* (15%)
  - *Automation and Programmability* (10%)
- **Racha de Estudio y Actividad**: Mapa de calor de los últimos 14 días para mantener la disciplina diaria.

### 2. ⚡ Práctica por Dominio (Modo Estudio y Modo Quiz)
- Filtra preguntas por temas específicos para atacar tus puntos débiles.
- **Filtros inteligentes**: Todas, Sin responder, Falladas anteriormente y Marcadas con bandera (Flag).
- **Modo Estudio**: Explicación detallada inmediata con conceptos clave y enlaces a la documentación oficial de Cisco.
- **Soporte completo de formatos**: Opción simple, múltiple respuesta (*Choose two/three*) y preguntas interactivas de **Drag & Drop** (emparejamiento).
- **Atajos de teclado**: `A`, `B`, `C`, `D` para marcar opciones, `Enter` para verificar/avanzar, flechas para navegar.

### 3. 🎓 Simulador de Examen Oficial Pearson VUE
- Recreación fiel de la interfaz de examen:
  - **100 preguntas** seleccionadas con la distribución proporcional exacta del blueprint.
  - Temporizador con cuenta regresiva de **120 minutos**.
  - **Navegador de 100 preguntas** con estados (Respondida, Marcada para revisión, Pendiente).
  - **Calificación estilo Boson ExSim-Max:** porcentaje 1:1 de aciertos, sin crédito parcial (múltiple respuesta y drag & drop se aciertan completos) y meta de **≥ 85%**. También se muestra un estimado en la escala de Cisco (300 a 1000), donde 85% ≈ 825, la cifra de corte comúnmente citada (Cisco no publica el puntaje mínimo oficial).
  - **Examen personalizado:** elige dominios, número de preguntas, origen (todas / no vistas / falladas) y si lleva tiempo límite.
  - **Revisión filtrada:** todas, incorrectas, marcadas o sin responder, con tu respuesta junto a la correcta.
  - Reporte de diagnóstico por dominio y modo de revisión con respuestas explicadas.

### 4. 🧮 Subnetting Dojo (Speed Drill)
- Generador infinito de problemas de subredes IPv4 con prefijos aleatorios (`/12` a `/30`).
- Ejercita cálculo mental rápido para:
  - Network Address
  - Broadcast Address
  - Rango de hosts útiles (First & Last usable)
  - Máscara decimal y Wildcard mask
- **Explicación del método Magic Number**: Identifica el octeto crítico y el tamaño del bloque.
- **Tabla interactiva de referencia rápida** (CIDR, potencias de 2 y saltos).

### 5. 🎯 Banco de Errores & Repetición Espaciada (Método Leitner)
- Cada pregunta que falles se añade automáticamente a la **Caja 1**.
- **5 Cajas de Consolidación** (1 día, 3 días, 7 días, 16 días, 35 días).
- Cola inteligente que te indica cuántas preguntas tienes pendientes por repasar cada día.
- Buscador por palabra clave para repasar protocolos específicos (ej. *OSPF*, *VLAN*, *BGP*, *ACL*, *DHCP*).

### 6. 💾 Respaldo y Portabilidad
- En la esquina inferior izquierda puedes:
  - **Exportar** todo tu progreso, historial y notas a un archivo `.json`.
  - **Importar** tu progreso en cualquier otra computadora.
  - **Reiniciar** los datos si deseas empezar un ciclo de estudio desde cero.

---

## 📚 Banco de Preguntas Unificado
- Banco base del repositorio con más de 628 preguntas estructuradas.
- Integración del banco en PDF (`CCNA_200_301_AGO 2023.pdf`):
  - Deduplicación automática (las preguntas repetidas se ignoraron).
  - Asociación de diagramas/exhibits a preguntas existentes.
  - Nuevas preguntas exclusivas del PDF añadidas con capturas de pantalla de alta resolución y respuestas verificadas.
