/* ==========================================================================
   CCNA Prep Hub - View: Flashcards (Datos clave para memorizar)
   Flip cards by deck, "lo sé / repasar" tracking, reference table mode.
   ========================================================================== */
(function () {
  "use strict";
  const App = window.App;

  const DECKS = [
    {
      id: "ad", name: "Distancia administrativa", domain: "connectivity", icon: "target",
      tip: "Menor AD = fuente más confiable. Se compara solo cuando dos protocolos ofrecen el mismo prefijo.",
      cards: [
        ["Red directamente conectada", "AD 0"], ["Ruta estática", "AD 1"], ["Ruta resumida de EIGRP", "AD 5"],
        ["eBGP (BGP externo)", "AD 20"], ["EIGRP interno", "AD 90"], ["OSPF", "AD 110"], ["IS-IS", "AD 115"],
        ["RIP", "AD 120"], ["EIGRP externo", "AD 170"], ["iBGP (BGP interno)", "AD 200"],
        ["Ruta inalcanzable / no confiable", "AD 255 (nunca se instala)"],
        ["¿Cómo se crea una ruta estática flotante?", "Asignándole una AD mayor que la ruta principal, p. ej. <code>ip route 0.0.0.0 0.0.0.0 10.0.0.6 130</code>"],
      ],
    },
    {
      id: "ports", name: "Puertos bien conocidos", domain: "services", icon: "layers",
      tip: "Fíjate también en si el protocolo usa TCP, UDP o ambos.",
      cards: [
        ["FTP", "TCP 20 (datos) y 21 (control)"], ["SSH / SCP / SFTP", "TCP 22"], ["Telnet", "TCP 23"], ["SMTP", "TCP 25"],
        ["DNS", "UDP 53 (consultas) · TCP 53 (transferencias de zona)"], ["DHCP", "UDP 67 servidor · UDP 68 cliente"],
        ["TFTP", "UDP 69"], ["HTTP", "TCP 80"], ["POP3", "TCP 110"], ["NTP", "UDP 123"], ["IMAP", "TCP 143"],
        ["SNMP", "UDP 161 (agente) · UDP 162 (traps)"], ["HTTPS", "TCP 443"], ["Syslog", "UDP 514"],
        ["RDP", "TCP 3389"], ["CAPWAP", "UDP 5246 control · UDP 5247 datos"],
      ],
    },
    {
      id: "syslog", name: "Niveles de Syslog", domain: "services", icon: "flag",
      tip: "Mnemotecnia: <b>E</b>very <b>A</b>wesome <b>C</b>isco <b>E</b>ngineer <b>W</b>ill <b>N</b>eed <b>I</b>ce-cream <b>D</b>aily. Configurar un nivel incluye todos los más graves (números menores).",
      cards: [
        ["Nivel 0", "Emergency — sistema inutilizable"], ["Nivel 1", "Alert — se requiere acción inmediata"],
        ["Nivel 2", "Critical — condición crítica"], ["Nivel 3", "Error — condición de error"],
        ["Nivel 4", "Warning — advertencia"], ["Nivel 5", "Notification — normal pero significativo (p. ej. %LINK-5)"],
        ["Nivel 6", "Informational — mensajes informativos"], ["Nivel 7", "Debugging — mensajes de depuración"],
        ["<code>logging trap 4</code> envía al servidor…", "Niveles 0 a 4 (emergency → warning)"],
      ],
    },
    {
      id: "ospf", name: "OSPF", domain: "connectivity", icon: "subnet",
      tip: "Estados de vecindad en orden: Down → Init → 2-Way → ExStart → Exchange → Loading → Full.",
      cards: [
        ["Estados de vecindad OSPF (en orden)", "Down, Init, 2-Way, ExStart, Exchange, Loading, Full"],
        ["Estado normal entre dos DROTHER", "2-Way (solo forman Full con el DR y el BDR)"],
        ["Temporizadores Hello / Dead en Ethernet", "10 s / 40 s (deben coincidir para ser vecinos)"],
        ["Multicast a todos los routers OSPF", "224.0.0.5"], ["Multicast a DR/BDR", "224.0.0.6"],
        ["Orden de selección del Router ID", "1) <code>router-id</code> manual · 2) IP de loopback más alta · 3) IP de interfaz activa más alta"],
        ["Elección del DR", "Mayor prioridad de interfaz (por defecto 1); empate → mayor Router ID. Prioridad 0 = nunca DR"],
        ["Fórmula del costo OSPF", "Ancho de banda de referencia (100 Mbps por defecto) ÷ ancho de banda de la interfaz"],
        ["LSA tipo 1 / tipo 2", "Tipo 1 Router LSA · Tipo 2 Network LSA (lo genera el DR)"],
        ["¿Qué debe coincidir para formar vecindad?", "Área, Hello/Dead, subred y máscara, autenticación, MTU y tipo de stub"],
        ["Wildcard de una /30", "0.0.0.3"],
      ],
    },
    {
      id: "stp", name: "Spanning Tree", domain: "access", icon: "layers",
      tip: "Root bridge = Bridge ID más bajo (prioridad + MAC). La prioridad va en incrementos de 4096.",
      cards: [
        ["Prioridad de bridge por defecto", "32768 (+ VLAN ID por extended system-id)"],
        ["¿Cómo se elige el root bridge?", "Menor Bridge ID: primero prioridad y, si empatan, la MAC más baja"],
        ["Estados de puerto en 802.1D", "Blocking → Listening → Learning → Forwarding (+ Disabled)"],
        ["Estados de puerto en RSTP (802.1w)", "Discarding, Learning, Forwarding"],
        ["Roles de puerto en RSTP", "Root, Designated, Alternate, Backup"],
        ["Temporizadores 802.1D", "Hello 2 s · Forward delay 15 s · Max age 20 s"],
        ["Costo STP (corto) 10 / 100 Mbps", "100 / 19"], ["Costo STP (corto) 1 / 10 Gbps", "4 / 2"],
        ["PortFast", "Lleva un puerto de acceso directo a Forwarding; solo para hosts finales"],
        ["BPDU Guard", "Pone el puerto en err-disabled si recibe un BPDU"],
        ["Root Guard", "Impide que un puerto se convierta en root port (protege la posición del root)"],
      ],
    },
    {
      id: "ipv6", name: "IPv6", domain: "fundamentals", icon: "sparkles",
      tip: "Las direcciones link-local (FE80::/10) existen en toda interfaz IPv6 y son el siguiente salto de las rutas dinámicas.",
      cards: [
        ["::1/128", "Loopback"], ["::/128", "Dirección no especificada"], ["2000::/3", "Unicast global (GUA)"],
        ["FE80::/10", "Link-local"], ["FC00::/7 (en la práctica FD00::/8)", "Unique local (ULA, equivalente a privadas)"],
        ["FF00::/8", "Multicast"], ["FF02::1", "Todos los nodos del enlace"], ["FF02::2", "Todos los routers del enlace"],
        ["FF02::1:FF00:0/104", "Solicited-node multicast (lo usa NDP en lugar de ARP)"],
        ["2001:DB8::/32", "Reservado para documentación"],
        ["EUI-64", "Divide la MAC, inserta FFFE en el medio e invierte el 7.º bit (U/L)"],
        ["Mensajes NDP RS / RA", "ICMPv6 133 Router Solicitation · 134 Router Advertisement"],
        ["Mensajes NDP NS / NA", "ICMPv6 135 Neighbor Solicitation · 136 Neighbor Advertisement"],
        ["SLAAC", "El host forma su dirección con el prefijo del RA y un ID propio (EUI-64 o aleatorio)"],
      ],
    },
    {
      id: "ipv4", name: "Direccionamiento IPv4", domain: "fundamentals", icon: "subnet",
      tip: "Para calcular hosts: 2^(bits de host) − 2. Las /31 son la excepción (enlaces punto a punto, RFC 3021).",
      cards: [
        ["Rangos privados (RFC 1918)", "10.0.0.0/8 · 172.16.0.0/12 · 192.168.0.0/16"],
        ["APIPA (link-local IPv4)", "169.254.0.0/16"], ["Loopback IPv4", "127.0.0.0/8"],
        ["Clase A / B / C (primer octeto)", "A 1-126 · B 128-191 · C 192-223"], ["Clase D", "224-239 (multicast)"],
        ["Hosts útiles en una /26", "62"], ["Hosts útiles en una /27", "30"], ["Hosts útiles en una /28", "14"],
        ["Hosts útiles en una /29", "6"], ["Hosts útiles en una /30", "2"],
        ["Máscara de una /22", "255.255.252.0"], ["Máscara de una /19", "255.255.224.0"],
      ],
    },
    {
      id: "wireless", name: "Inalámbrico", domain: "access", icon: "bolt",
      tip: "En 2.4 GHz solo los canales 1, 6 y 11 no se traslapan (en América).",
      cards: [
        ["802.11a", "5 GHz · hasta 54 Mbps"], ["802.11b", "2.4 GHz · hasta 11 Mbps"], ["802.11g", "2.4 GHz · hasta 54 Mbps"],
        ["802.11n (Wi-Fi 4)", "2.4 y 5 GHz · MIMO · hasta 600 Mbps"], ["802.11ac (Wi-Fi 5)", "Solo 5 GHz · MU-MIMO"],
        ["802.11ax (Wi-Fi 6 / 6E)", "2.4 y 5 GHz (6E añade 6 GHz) · OFDMA"],
        ["Canales no traslapados en 2.4 GHz", "1, 6 y 11"],
        ["WPA2 Personal vs Enterprise", "Personal: PSK · Enterprise: 802.1X con servidor RADIUS"],
        ["Cifrado de WPA2", "AES-CCMP"], ["Novedad de WPA3-Personal", "SAE (Simultaneous Authentication of Equals) en lugar de PSK"],
        ["AP en modo FlexConnect", "Puede conmutar tráfico localmente si pierde el contacto con el WLC"],
        ["BSS vs ESS", "BSS: un AP con su BSSID · ESS: varios AP con el mismo SSID y roaming"],
      ],
    },
    {
      id: "auto", name: "Automatización y APIs", domain: "automation", icon: "brain",
      tip: "CRUD ↔ HTTP: Create=POST, Read=GET, Update=PUT/PATCH, Delete=DELETE.",
      cards: [
        ["POST / GET / PUT / DELETE", "Crear / leer / reemplazar / eliminar (CRUD)"],
        ["HTTP 200 / 201 / 204", "OK / Created / No Content"], ["HTTP 400 / 401 / 403 / 404", "Bad Request / Unauthorized / Forbidden / Not Found"],
        ["HTTP 500", "Internal Server Error"],
        ["Ansible", "Sin agente (agentless) · push por SSH · playbooks en YAML"],
        ["Puppet", "Con agente · modelo pull · manifests (DSL tipo Ruby) · puerto 8140"],
        ["Chef", "Con agente · pull · recipes/cookbooks en Ruby"],
        ["Planos de un dispositivo", "Datos (reenvío), control (protocolos/decisiones) y gestión (SSH, SNMP)"],
        ["API northbound vs southbound", "Northbound: controlador ↔ aplicaciones (REST) · Southbound: controlador ↔ dispositivos (OpenFlow, NETCONF)"],
        ["Tipos de datos JSON", "string, number, boolean, null, object { } y array [ ]"],
        ["NETCONF vs RESTCONF", "NETCONF: SSH puerto 830, XML · RESTCONF: HTTPS, XML o JSON · ambos usan modelos YANG"],
      ],
    },
    {
      id: "sec", name: "Seguridad", domain: "security", icon: "lock",
      tip: "AAA = Authentication (quién eres), Authorization (qué puedes hacer), Accounting (qué hiciste).",
      cards: [
        ["Rango de ACL estándar", "1-99 y 1300-1999 · filtran solo por IP de origen"],
        ["Rango de ACL extendida", "100-199 y 2000-2699 · origen, destino, protocolo y puerto"],
        ["Dónde colocar una ACL estándar / extendida", "Estándar: cerca del destino · Extendida: cerca del origen"],
        ["Regla implícita al final de toda ACL", "deny any (deniega todo lo no permitido)"],
        ["RADIUS vs TACACS+", "RADIUS: UDP 1812/1813, solo cifra la contraseña · TACACS+: TCP 49, cifra todo y separa AAA"],
        ["DHCP Snooping", "Puertos trusted/untrusted; bloquea servidores DHCP falsos y construye la tabla de bindings"],
        ["Dynamic ARP Inspection (DAI)", "Valida ARP contra la tabla de DHCP Snooping para evitar ARP spoofing"],
        ["Modos de violación de port-security", "shutdown (por defecto, err-disabled) · restrict (descarta y registra) · protect (descarta sin avisar)"],
        ["Tipos de contraseña de IOS 5 / 7 / 8 / 9", "5: MD5 · 7: reversible (débil) · 8: PBKDF2-SHA256 · 9: scrypt"],
      ],
    },
  ];

  App.FLASH_DECKS = DECKS;

  App.view("cards", function (host, params) {
    const store = App.state.cards || (App.state.cards = {});
    let deck = DECKS.find((d) => d.id === params[0]) || DECKS[0];
    let onlyPending = false;
    let tableMode = false;
    let order = [];
    let pos = 0;
    let flipped = false;
    let sessionSeen = 0;

    const known = (d) => (store[d.id] = store[d.id] || { known: {} }).known;
    const knownCount = (d) => Object.keys(known(d)).filter((k) => known(d)[k] && d.cards[k]).length;

    function buildOrder() {
      const idx = deck.cards.map((_, i) => i).filter((i) => !onlyPending || !known(deck)[i]);
      order = App.shuffle(idx);
      pos = 0;
      flipped = false;
    }

    function totalMastery() {
      const tot = DECKS.reduce((a, d) => a + d.cards.length, 0);
      const k = DECKS.reduce((a, d) => a + knownCount(d), 0);
      return { tot, k, pct: Math.round((k / tot) * 100) };
    }

    function render() {
      const m = totalMastery();
      const dm = App.domain(deck.domain);
      host.innerHTML = `
        <div class="page-head">
          <div>
            <div class="eyebrow">Memoria activa · ${m.tot} tarjetas</div>
            <h1>Flashcards: datos clave</h1>
            <p>Lo que el examen te pide saber de memoria: AD, puertos, OSPF, STP, IPv6, Syslog, inalámbrico y más.</p>
          </div>
          <div class="row">
            <div class="mastery"><div class="ring">${App.ring(m.pct, 64, 7)}</div><div><strong id="masteryTxt">${m.k}/${m.tot}</strong><span>dominadas</span></div></div>
          </div>
        </div>

        <div class="deck-grid">
          ${DECKS.map((d) => {
            const c = App.domain(d.domain);
            const kc = knownCount(d);
            return `<button class="deck ${d.id === deck.id ? "active" : ""}" data-deck="${d.id}" style="--c:${c ? c.color : "var(--accent)"}">
              <span class="deck-ico">${App.icon(d.icon)}</span>
              <strong>${d.name}</strong>
              <small>${kc}/${d.cards.length}</small>
              <span class="bar"><span style="width:${Math.round((kc / d.cards.length) * 100)}%"></span></span>
            </button>`;
          }).join("")}
        </div>

        <div class="card" style="margin-top:20px">
          <div class="row-between" style="margin-bottom:16px">
            <div class="row" style="gap:10px">
              <h3 style="display:flex;align-items:center;gap:9px">${App.icon(deck.icon, `style="width:19px;height:19px;color:${dm ? dm.color : "var(--accent)"}"`)} ${deck.name}</h3>
              ${App.domainPill(deck.domain)}
            </div>
            <div class="row" style="gap:8px">
              <div class="segmented">
                <button class="${!tableMode ? "active" : ""}" data-mode="cards">Tarjetas</button>
                <button class="${tableMode ? "active" : ""}" data-mode="table">Tabla</button>
              </div>
              ${!tableMode ? `<button class="chip ${onlyPending ? "active" : ""}" id="tglPending">Solo pendientes</button>
              <button class="btn btn-sm btn-ghost" id="btnShuffle">${App.icon("refresh")} Barajar</button>` : ""}
              <button class="btn btn-sm btn-ghost" id="btnResetDeck" title="Marcar todo el mazo como pendiente">${App.icon("trash")}</button>
            </div>
          </div>
          <p class="small muted deck-tip">${deck.tip}</p>
          <div id="deckBody" style="--c-deck:${dm ? dm.color : "var(--accent)"}"></div>
        </div>`;

      App.$$(".deck", host).forEach((b) => b.addEventListener("click", () => {
        deck = DECKS.find((d) => d.id === b.dataset.deck);
        history.replaceState(null, "", "#cards/" + deck.id);
        buildOrder();
        render();
      }));
      App.$$("[data-mode]", host).forEach((b) => b.addEventListener("click", () => { tableMode = b.dataset.mode === "table"; render(); }));
      const tp = App.$("#tglPending", host);
      if (tp) tp.addEventListener("click", () => { onlyPending = !onlyPending; buildOrder(); render(); });
      const sh = App.$("#btnShuffle", host);
      if (sh) sh.addEventListener("click", () => { buildOrder(); paintBody(); });
      App.$("#btnResetDeck", host).addEventListener("click", () => {
        if (!confirm(`¿Marcar las ${deck.cards.length} tarjetas de "${deck.name}" como pendientes?`)) return;
        store[deck.id] = { known: {} };
        App.save();
        buildOrder();
        render();
      });
      paintBody();
      App.animateRings && App.animateRings();
    }

    function paintBody() {
      const el = App.$("#deckBody", host);
      if (tableMode) {
        el.innerHTML = `<table class="table"><thead><tr><th style="width:44%">Concepto</th><th>Respuesta</th><th style="width:60px"></th></tr></thead><tbody>
          ${deck.cards.map(([f, b], i) => `<tr><td><strong>${f}</strong></td><td>${b}</td><td>${known(deck)[i] ? `<span class="pill success">${App.icon("check")}</span>` : ""}</td></tr>`).join("")}
        </tbody></table>`;
        return;
      }
      if (!order.length) {
        el.innerHTML = `<div class="empty">${App.icon("trophy")}<h3>¡Dominaste todo el mazo!</h3>
          <p class="small muted">Desactiva "Solo pendientes" para repasarlo completo o elige otro mazo.</p></div>`;
        return;
      }
      if (pos >= order.length) {
        el.innerHTML = `<div class="empty">${App.icon("sparkles")}<h3>Ronda terminada</h3>
          <p class="small muted">Llevas ${knownCount(deck)}/${deck.cards.length} tarjetas dominadas en este mazo.</p>
          <button class="btn btn-primary" id="btnAgain" style="margin-top:14px">${App.icon("refresh")} Otra ronda</button></div>`;
        App.$("#btnAgain", el).addEventListener("click", () => { buildOrder(); paintBody(); });
        return;
      }
      const i = order[pos];
      const [f, b] = deck.cards[i];
      el.innerHTML = `
        <div class="flash-wrap">
          <div class="flash ${flipped ? "flipped" : ""}" id="flash" tabindex="0" role="button" aria-label="Voltear tarjeta">
            <div class="flash-face front">
              <span class="flash-tag">Pregunta · ${pos + 1}/${order.length}</span>
              <div class="flash-text">${f}</div>
              <span class="flash-hint">Clic o <span class="kbd">Espacio</span> para voltear</span>
            </div>
            <div class="flash-face back">
              <span class="flash-tag">Respuesta</span>
              <div class="flash-text">${b}</div>
              ${known(deck)[i] ? `<span class="flash-hint">${App.icon("check")} Ya la tenías dominada</span>` : `<span class="flash-hint">¿La sabías?</span>`}
            </div>
          </div>
          <div class="flash-actions">
            <button class="btn" id="btnPrev" ${pos === 0 ? "disabled" : ""}>${App.icon("arrowL")}</button>
            <button class="btn btn-danger" id="btnNo" ${!flipped ? "disabled" : ""}>${App.icon("x")} Repasar <span class="kbd">1</span></button>
            <button class="btn btn-primary" id="btnYes" ${!flipped ? "disabled" : ""}>${App.icon("check")} Lo sé <span class="kbd">2</span></button>
            <button class="btn" id="btnNext">${App.icon("arrowR")}</button>
          </div>
          <div class="bar" style="max-width:520px;margin:18px auto 0"><span style="width:${Math.round((pos / order.length) * 100)}%"></span></div>
        </div>`;
      App.$("#flash", el).addEventListener("click", flip);
      App.$("#btnPrev", el).addEventListener("click", () => move(-1));
      App.$("#btnNext", el).addEventListener("click", () => move(1));
      App.$("#btnNo", el).addEventListener("click", () => grade(false));
      App.$("#btnYes", el).addEventListener("click", () => grade(true));
    }

    function flip() {
      flipped = !flipped;
      const f = App.$("#flash", host);
      if (f) f.classList.toggle("flipped", flipped);
      App.$$("#btnNo, #btnYes", host).forEach((b) => (b.disabled = !flipped));
    }
    function move(dlt) {
      pos = Math.max(0, Math.min(order.length, pos + dlt));
      flipped = false;
      paintBody();
    }
    function grade(ok) {
      if (!flipped || pos >= order.length) return;
      const i = order[pos];
      if (ok) known(deck)[i] = true;
      else delete known(deck)[i];
      sessionSeen++;
      if (sessionSeen % 5 === 0) App.bumpActivity(1);
      else App.save();
      pos++;
      flipped = false;
      paintStats();
      paintBody();
    }

    function paintStats() {
      const m = totalMastery();
      const t = App.$("#masteryTxt", host);
      if (t) t.textContent = `${m.k}/${m.tot}`;
      const v = App.$(".mastery .ring .value", host);
      if (v) {
        const c = +v.getAttribute("stroke-dasharray");
        v.setAttribute("stroke-dashoffset", c * (1 - m.pct / 100));
      }
      const b = App.$(`.deck[data-deck="${deck.id}"]`, host);
      if (b) {
        const kc = knownCount(deck);
        App.$("small", b).textContent = `${kc}/${deck.cards.length}`;
        App.$(".bar > span", b).style.width = Math.round((kc / deck.cards.length) * 100) + "%";
      }
    }

    function onKey(e) {
      if (tableMode || /input|textarea/i.test(document.activeElement.tagName)) return;
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); }
      else if (e.key === "1") grade(false);
      else if (e.key === "2") grade(true);
      else if (e.key === "ArrowRight") move(1);
      else if (e.key === "ArrowLeft") move(-1);
    }
    document.addEventListener("keydown", onKey);
    App.cleanup = () => document.removeEventListener("keydown", onKey);

    buildOrder();
    render();
  });
})();
