/* ==========================================================================
   CCNA Prep Hub - View: Terminal IOS (CLI Lab)
   Simulated Cisco IOS command line with modes, abbreviations, "?" help,
   Tab completion, realistic show output and guided missions.
   ========================================================================== */
(function () {
  "use strict";
  const App = window.App;

  /* ---------------- IPv4 helpers ---------------- */
  const isIp = (s) => /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split(".").every((o) => +o <= 255);
  const ip2n = (s) => s.split(".").reduce((a, o) => ((a << 8) >>> 0) + +o, 0) >>> 0;
  const n2ip = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".");
  const maskLen = (m) => {
    const inv = ~ip2n(m) >>> 0;
    if ((inv & (inv + 1)) !== 0) return -1;
    return 32 - (inv === 0 ? 0 : inv.toString(2).length);
  };
  const lenMask = (l) => n2ip(l === 0 ? 0 : (0xffffffff << (32 - l)) >>> 0);
  const netOf = (ip, m) => n2ip((ip2n(ip) & ip2n(m)) >>> 0);
  const inSubnet = (ip, net, m) => ((ip2n(ip) & ip2n(m)) >>> 0) === ((ip2n(net) & ip2n(m)) >>> 0);

  /* Cisco type 7 (reversible) and a deterministic stand-in for type 5 hashes */
  const XLAT = "dsfd;kfoA,.iyewrkldJKDHSUBsgvca69834ncxv9873254k;fg87";
  const hashStr = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    return h;
  };
  const type7 = (pw) => {
    const seed = hashStr(pw) % 16;
    let out = String(seed).padStart(2, "0");
    for (let i = 0; i < pw.length; i++)
      out += (pw.charCodeAt(i) ^ XLAT.charCodeAt((seed + i) % XLAT.length)).toString(16).toUpperCase().padStart(2, "0");
    return out;
  };
  const md5ish = (pw) => {
    const A = "./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    let h = hashStr(pw + "salt"), out = "";
    for (let i = 0; i < 26; i++) {
      h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0;
      out += A[h % 64];
    }
    return `$1$${out.slice(0, 4)}$${out.slice(4)}`;
  };

  /* ---------------- Device model ---------------- */
  const IF_TYPES = {
    router: ["GigabitEthernet", "Serial", "Loopback"],
    switch: ["FastEthernet", "GigabitEthernet", "Vlan"],
  };
  const short = (n) =>
    n.replace("GigabitEthernet", "Gi").replace("FastEthernet", "Fa").replace("Serial", "Se").replace("Loopback", "Lo").replace("Vlan", "Vl");

  function addIface(d, name, shut) {
    const isSwPort = d.kind === "switch" && !/^Vlan/.test(name);
    d.ifaces[name] = {
      name, ip: null, mask: null, ipv6: [], shut, desc: null,
      mode: isSwPort ? "dynamic auto" : null, vlan: 1, native: 1, allowed: "all", nonego: false,
      ps: { on: false, max: 1, sticky: false, viol: "shutdown" }, portfast: false, bpduguard: false,
      natIn: false, natOut: false, acg: {},
    };
    d.order.push(name);
    return d.ifaces[name];
  }

  function makeDevice(kind, hostname) {
    const d = {
      kind, hostname: hostname || (kind === "switch" ? "Switch" : "Router"),
      enableSecret: null, enablePassword: null, banner: null, spe: false, domain: null, lookup: true,
      users: {}, rsa: 0, sshVer: null, ipv6: false, stp: "pvst", gateway: null,
      ifaces: {}, order: [], lines: { con: {}, vty: { login: true }, vtyAll: kind === "switch" },
      routes: [], ospf: null, vlans: { 1: "default" }, dhcp: { excl: [], pools: {} },
      acls: {}, nat: [], startup: null, ran: new Set(),
    };
    if (kind === "router") {
      ["GigabitEthernet0/0", "GigabitEthernet0/1", "GigabitEthernet0/2", "Serial0/0/0", "Serial0/0/1"].forEach((n) => addIface(d, n, true));
    } else {
      for (let i = 1; i <= 24; i++) addIface(d, "FastEthernet0/" + i, false);
      addIface(d, "GigabitEthernet0/1", false);
      addIface(d, "GigabitEthernet0/2", false);
      addIface(d, "Vlan1", true);
    }
    return d;
  }

  function resolveIface(tok, d, create) {
    const m = /^([a-z-]+)(\d+(?:\/\d+)*)$/i.exec(tok || "");
    if (!m) return null;
    const types = IF_TYPES[d.kind].filter((t) => t.toLowerCase().startsWith(m[1].toLowerCase()));
    if (types.length !== 1) return null;
    const name = types[0] + m[2];
    if (d.ifaces[name]) return name;
    if (create && types[0] === "Loopback" && /^\d+$/.test(m[2])) return addIface(d, name, false).name;
    if (create && types[0] === "Vlan" && /^\d+$/.test(m[2]) && +m[2] >= 1 && +m[2] <= 4094) return addIface(d, name, true).name;
    return null;
  }

  function parseRange(rest, d) {
    const out = [];
    for (const part of rest.replace(/\s+/g, "").split(",")) {
      const m = /^([a-z-]+)((?:\d+\/)*)(\d+)(?:-(\d+))?$/i.exec(part);
      if (!m) return null;
      const from = +m[3], to = m[4] ? +m[4] : from;
      if (to < from) return null;
      for (let i = from; i <= to; i++) {
        const n = resolveIface(m[1] + m[2] + i, d, false);
        if (!n) return null;
        out.push(n);
      }
    }
    return out.length ? out : null;
  }

  const vlanSet = (s) => {
    const out = new Set();
    for (const p of String(s).split(",")) {
      const [a, b] = p.split("-").map(Number);
      for (let i = a; i <= (b || a); i++) out.add(i);
    }
    return out;
  };

  /* ---------------- Running-config & show output ---------------- */
  function configBody(d) {
    const L = ["!", "version 15.2"];
    L.push(d.spe ? "service password-encryption" : "no service password-encryption", "!", "hostname " + d.hostname, "!");
    if (d.enableSecret) L.push("enable secret 5 " + md5ish(d.enableSecret));
    if (d.enablePassword) L.push("enable password " + (d.spe ? "7 " + type7(d.enablePassword) : d.enablePassword));
    L.push("!");
    if (d.dhcp.excl.length || Object.keys(d.dhcp.pools).length) {
      d.dhcp.excl.forEach((e) => L.push("ip dhcp excluded-address " + e.join(" ")));
      Object.entries(d.dhcp.pools).forEach(([n, p]) => {
        L.push("!", "ip dhcp pool " + n);
        if (p.network) L.push(" network " + p.network + " " + p.mask);
        if (p.router) L.push(" default-router " + p.router);
        if (p.dns) L.push(" dns-server " + p.dns);
        if (p.domain) L.push(" domain-name " + p.domain);
      });
      L.push("!");
    }
    if (!d.lookup) L.push("no ip domain-lookup");
    if (d.domain) L.push("ip domain-name " + d.domain);
    if (d.ipv6) L.push("ipv6 unicast-routing");
    Object.entries(d.users).forEach(([u, x]) =>
      L.push(`username ${u}${x.priv != null ? " privilege " + x.priv : ""} ${x.secret ? "secret 5 " + md5ish(x.secret) : "password " + (d.spe ? "7 " + type7(x.password) : x.password)}`)
    );
    if (d.kind === "switch") L.push("!", "spanning-tree mode " + d.stp, "spanning-tree extend system-id");
    d.order.forEach((n) => {
      const i = d.ifaces[n];
      L.push("!", "interface " + n);
      if (i.desc) L.push(" description " + i.desc);
      if (i.mode) {
        if (i.mode === "access" && i.vlan !== 1) L.push(" switchport access vlan " + i.vlan);
        if (i.native !== 1) L.push(" switchport trunk native vlan " + i.native);
        if (i.allowed !== "all") L.push(" switchport trunk allowed vlan " + i.allowed);
        if (i.mode !== "dynamic auto") L.push(" switchport mode " + i.mode);
        if (i.nonego) L.push(" switchport nonegotiate");
        if (i.ps.on) L.push(" switchport port-security");
        if (i.ps.max !== 1) L.push(" switchport port-security maximum " + i.ps.max);
        if (i.ps.viol !== "shutdown") L.push(" switchport port-security violation " + i.ps.viol);
        if (i.ps.sticky) L.push(" switchport port-security mac-address sticky");
        if (i.portfast) L.push(" spanning-tree portfast");
        if (i.bpduguard) L.push(" spanning-tree bpduguard enable");
      } else {
        L.push(i.ip ? ` ip address ${i.ip} ${i.mask}` : " no ip address");
        if (i.acg.in) L.push(` ip access-group ${i.acg.in} in`);
        if (i.acg.out) L.push(` ip access-group ${i.acg.out} out`);
        if (i.natIn) L.push(" ip nat inside");
        if (i.natOut) L.push(" ip nat outside");
        i.ipv6.forEach((a) => L.push(" ipv6 address " + a));
        if (/^GigabitEthernet/.test(n)) L.push(" duplex auto", " speed auto");
      }
      if (i.shut) L.push(" shutdown");
    });
    if (d.ospf) {
      L.push("!", "router ospf " + d.ospf.pid);
      if (d.ospf.rid) L.push(" router-id " + d.ospf.rid);
      if (d.ospf.refbw) L.push(" auto-cost reference-bandwidth " + d.ospf.refbw);
      d.ospf.passive.forEach((p) => L.push(" passive-interface " + p));
      d.ospf.networks.forEach((x) => L.push(` network ${x.net} ${x.wild} area ${x.area}`));
      if (d.ospf.defOrig) L.push(" default-information originate");
    }
    if (d.gateway) L.push("!", "ip default-gateway " + d.gateway);
    if (d.kind === "router") L.push("!", "ip classless");
    d.nat.forEach((x) => L.push(x.text));
    d.routes.forEach((r) => L.push(`ip route ${r.net} ${r.mask} ${r.nh}`));
    if (d.sshVer) L.push("!", "ip ssh version " + d.sshVer);
    const acls = Object.keys(d.acls).sort((a, b) => a - b);
    if (acls.length) {
      L.push("!");
      acls.forEach((n) => d.acls[n].forEach((e) => L.push(`access-list ${n} ${e.action}${e.action === "deny" ? "  " : ""} ${aclSrc(e)}`)));
    }
    if (d.banner != null) L.push("!", "banner motd ^C" + d.banner + "^C");
    const lineCfg = (l) => {
      const o = [];
      if (l.timeout) o.push(" exec-timeout " + l.timeout);
      if (l.password) o.push(" password " + (d.spe ? "7 " + type7(l.password) : l.password));
      if (l.sync) o.push(" logging synchronous");
      if (l.loginLocal) o.push(" login local");
      else if (l.login) o.push(" login");
      if (l.transport) o.push(" transport input " + l.transport);
      return o;
    };
    L.push("!", "line con 0", ...lineCfg(d.lines.con), "!", "line aux 0", "!", "line vty 0 4", ...lineCfg(d.lines.vty));
    if (d.lines.vtyAll) L.push("line vty 5 15", ...lineCfg(d.lines.vty));
    L.push("!", "end");
    return L.join("\n");
  }
  const aclSrc = (e) => (e.any ? "any" : e.wild === "0.0.0.0" ? e.ip : `${e.ip} ${e.wild}`);

  function runningConfig(d) {
    const body = configBody(d);
    return `Building configuration...\n\nCurrent configuration : ${body.length + 40} bytes\n${body}`;
  }

  /* Physical links between devices (multi-device labs): d.links[ifn] = { peer, pifn } */
  const linkOf = (d, n) => (d.links ? d.links[n] : null);
  /** Line protocol is up when the port is not shut and, if cabled, the far end is not shut. */
  const lineUp = (d, n) => {
    const i = d.ifaces[n];
    if (!i || i.shut) return false;
    const l = linkOf(d, n);
    return !l || !l.peer.ifaces[l.pifn].shut;
  };

  function connected(d) {
    const out = [];
    d.order.forEach((n) => {
      const i = d.ifaces[n];
      if (i.ip && lineUp(d, n)) out.push({ net: netOf(i.ip, i.mask), len: maskLen(i.mask), ip: i.ip, ifn: n });
    });
    return out;
  }

  function installedStatics(d) {
    const conn = connected(d);
    return d.routes.filter((r) => {
      if (isIp(r.nh)) return conn.some((c) => inSubnet(r.nh, c.net, lenMask(c.len)));
      return d.ifaces[r.nh] && lineUp(d, r.nh);
    });
  }

  /* ---------------- OSPF (single area, between linked devices) ---------------- */
  const ifCost = (d, n) => {
    const ref = (d.ospf && d.ospf.refbw) || 100; // Mbps
    const bw = /^Serial/.test(n) ? 1.544 : /^FastEthernet/.test(n) ? 100 : /^Loopback/.test(n) ? 8000 : 1000;
    return Math.max(1, Math.floor(ref / bw));
  };
  const ospfArea = (d, ip) => {
    if (!d.ospf) return null;
    const x = d.ospf.networks.find((s) => inSubnet(ip, s.net, n2ip(~ip2n(s.wild) >>> 0)));
    return x ? x.area : null;
  };
  function routerId(d) {
    if (d.ospf && d.ospf.rid) return d.ospf.rid;
    const ips = (pref) => d.order.filter((n) => pref.test(n) && d.ifaces[n].ip && lineUp(d, n)).map((n) => d.ifaces[n].ip);
    const pick = (l) => l.sort((a, b) => ip2n(b) - ip2n(a))[0];
    return pick(ips(/^Loopback/)) || pick(ips(/./)) || "0.0.0.0";
  }
  /** Adjacencies: link up, same subnet, both interfaces in OSPF in the same area, not passive, distinct RIDs. */
  function ospfNeighbors(d) {
    if (!d.ospf || !d.links) return [];
    const out = [];
    Object.entries(d.links).forEach(([n, l]) => {
      const a = d.ifaces[n], p = l.peer, b = p.ifaces[l.pifn];
      if (!p.ospf || !a.ip || !b.ip || !lineUp(d, n) || a.mask !== b.mask || !inSubnet(a.ip, b.ip, a.mask)) return;
      const areaA = ospfArea(d, a.ip), areaB = ospfArea(p, b.ip);
      if (areaA == null || areaA !== areaB) return;
      if (d.ospf.passive.includes(n) || p.ospf.passive.includes(l.pifn)) return;
      if (routerId(d) === routerId(p)) return;
      out.push({ peer: p, rid: routerId(p), addr: b.ip, ifn: n, pifn: l.pifn, area: areaA });
    });
    return out;
  }
  /** Routes learned from neighbors: every OSPF-enabled, up interface of the neighbor (loopbacks as /32). */
  function ospfRoutes(d) {
    const own = connected(d);
    const out = [];
    ospfNeighbors(d).forEach((nb) => {
      const p = nb.peer;
      p.order.forEach((n) => {
        const i = p.ifaces[n];
        if (!i.ip || !lineUp(p, n) || ospfArea(p, i.ip) == null) return;
        const len = /^Loopback/.test(n) ? 32 : maskLen(i.mask);
        const net = netOf(i.ip, lenMask(len));
        if (own.some((c) => c.net === net && c.len === len)) return;
        if (out.some((r) => r.net === net && r.len === len)) return;
        out.push({ net, len, nh: nb.addr, ifn: nb.ifn, cost: ifCost(d, nb.ifn) + ifCost(p, n) });
      });
    });
    return out;
  }

  /** Longest-prefix route lookup: returns { kind, ifn, nh } or null. */
  function lookup(d, ip) {
    const cands = [];
    connected(d).forEach((c) => inSubnet(ip, c.net, lenMask(c.len)) && cands.push({ len: c.len, kind: "C", ifn: c.ifn, nh: null }));
    ospfRoutes(d).forEach((r) => inSubnet(ip, r.net, lenMask(r.len)) && cands.push({ len: r.len, kind: "O", ifn: r.ifn, nh: r.nh }));
    installedStatics(d).forEach((r) => inSubnet(ip, r.net, r.mask) && cands.push({ len: maskLen(r.mask), kind: "S", nh: isIp(r.nh) ? r.nh : null, ifn: isIp(r.nh) ? null : r.nh }));
    cands.sort((a, b) => b.len - a.len);
    return cands[0] || null;
  }
  const ownerOf = (d, ip) => d.order.find((n) => d.ifaces[n].ip === ip && lineUp(d, n));

  function showIpRoute(d) {
    const head = [
      "Codes: L - local, C - connected, S - static, R - RIP, M - mobile, B - BGP",
      "       D - EIGRP, EX - EIGRP external, O - OSPF, IA - OSPF inter area",
      "       N1 - OSPF NSSA external type 1, N2 - OSPF NSSA external type 2",
      "       E1 - OSPF external type 1, E2 - OSPF external type 2",
      "       i - IS-IS, su - IS-IS summary, L1 - IS-IS level-1, L2 - IS-IS level-2",
      "       ia - IS-IS inter area, * - candidate default, U - per-user static route",
      "       o - ODR, P - periodic downloaded static route, H - NHRP, l - LISP",
      "       + - replicated route, % - next hop override",
      "",
    ];
    const entries = [];
    connected(d).forEach((c) => {
      entries.push({ code: "C", net: c.net, len: c.len, text: `is directly connected, ${c.ifn}` });
      if (c.len < 32) entries.push({ code: "L", net: c.ip, len: 32, text: `is directly connected, ${c.ifn}` });
    });
    ospfRoutes(d).forEach((r) =>
      entries.push({ code: "O", net: r.net, len: r.len, text: `[110/${r.cost}] via ${r.nh}, 00:00:12, ${r.ifn}` })
    );
    const statics = installedStatics(d);
    statics.forEach((r) => {
      const len = maskLen(r.mask);
      const dflt = len === 0;
      entries.push({
        code: dflt ? "S*" : "S", net: r.net, len,
        text: isIp(r.nh) ? `[1/0] via ${r.nh}` : `is directly connected, ${r.nh}`,
      });
    });
    const dflt = statics.find((r) => maskLen(r.mask) === 0);
    head.push(dflt ? `Gateway of last resort is ${isIp(dflt.nh) ? dflt.nh : "0.0.0.0"} to network 0.0.0.0` : "Gateway of last resort is not set", "");
    const classLen = (ip) => { const o = +ip.split(".")[0]; return o < 128 ? 8 : o < 192 ? 16 : 24; };
    const groups = new Map();
    const top = [];
    entries.forEach((e) => {
      const cl = classLen(e.net);
      if (e.len < cl) return top.push(e);
      const key = netOf(e.net, lenMask(cl)) + "/" + cl;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(e);
    });
    // A major network holding only one classful-length entry is printed flat.
    [...groups.entries()].forEach(([k, list]) => {
      if (list.every((e) => e.len === classLen(e.net))) { top.push(...list); groups.delete(k); }
    });
    const lines = [];
    const sortKey = (k) => ip2n(k.split("/")[0]);
    const items = [
      ...top.map((e) => ({ k: ip2n(e.net), e })),
      ...[...groups.keys()].map((g) => ({ k: sortKey(g), g })),
    ].sort((a, b) => a.k - b.k);
    items.forEach((it) => {
      if (it.e) lines.push(`${it.e.code.padEnd(6)}${it.e.net}/${it.e.len} ${it.e.text}`);
      else {
        const list = groups.get(it.g).sort((a, b) => ip2n(a.net) - ip2n(b.net) || a.len - b.len);
        const masks = new Set(list.map((x) => x.len));
        lines.push(
          masks.size > 1
            ? `      ${it.g} is variably subnetted, ${list.length} subnets, ${masks.size} masks`
            : `      ${it.g.split("/")[0]}/${list[0].len} is subnetted, ${list.length} subnets`
        );
        list.forEach((e) => lines.push(`${e.code.padEnd(9)}${e.net}/${e.len} ${e.text}`));
      }
    });
    return head.concat(lines).join("\n");
  }

  function showIpIntBrief(d) {
    const L = ["Interface              IP-Address      OK? Method Status                Protocol"];
    d.order.forEach((n) => {
      const i = d.ifaces[n];
      const st = i.shut ? "administratively down" : lineUp(d, n) ? "up" : "down";
      const pr = lineUp(d, n) ? "up" : "down";
      L.push(`${n.padEnd(23)}${(i.ip || "unassigned").padEnd(16)}YES ${(i.ip ? "manual" : "unset").padEnd(7)}${st.padEnd(22)}${pr}`);
    });
    return L.join("\n");
  }

  function showVlanBrief(d) {
    const L = [
      "VLAN Name                             Status    Ports",
      "---- -------------------------------- --------- -------------------------------",
    ];
    const ids = Object.keys(d.vlans).map(Number).sort((a, b) => a - b);
    ids.forEach((id) => {
      const ports = d.order.filter((n) => d.ifaces[n].mode && d.ifaces[n].mode !== "trunk" && d.ifaces[n].vlan === id).map(short);
      const chunks = [];
      for (let k = 0; k < ports.length; k += 4) chunks.push(ports.slice(k, k + 4).join(", ") + (k + 4 < ports.length ? "," : ""));
      L.push(`${String(id).padEnd(5)}${d.vlans[id].padEnd(33)}${"active".padEnd(10)}${chunks[0] || ""}`);
      chunks.slice(1).forEach((c) => L.push(" ".repeat(48) + c));
    });
    L.push(
      "1002 fddi-default                     act/unsup ",
      "1003 token-ring-default               act/unsup ",
      "1004 fddinet-default                  act/unsup ",
      "1005 trnet-default                    act/unsup "
    );
    return L.join("\n");
  }

  function showTrunk(d) {
    const tr = d.order.filter((n) => d.ifaces[n].mode === "trunk");
    if (!tr.length) return "";
    const allowedOf = (i) => (i.allowed === "all" ? "1-4094" : i.allowed);
    const active = (i) => {
      const s = i.allowed === "all" ? null : vlanSet(i.allowed);
      return Object.keys(d.vlans).map(Number).filter((v) => !s || s.has(v)).sort((a, b) => a - b).join(",") || "none";
    };
    const L = ["Port        Mode             Encapsulation  Status        Native vlan"];
    tr.forEach((n) => L.push(`${short(n).padEnd(12)}${"on".padEnd(17)}${"802.1q".padEnd(15)}${"trunking".padEnd(14)}${d.ifaces[n].native}`));
    L.push("", "Port        Vlans allowed on trunk");
    tr.forEach((n) => L.push(`${short(n).padEnd(12)}${allowedOf(d.ifaces[n])}`));
    L.push("", "Port        Vlans allowed and active in management domain");
    tr.forEach((n) => L.push(`${short(n).padEnd(12)}${active(d.ifaces[n])}`));
    L.push("", "Port        Vlans in spanning tree forwarding state and not pruned");
    tr.forEach((n) => L.push(`${short(n).padEnd(12)}${active(d.ifaces[n])}`));
    return L.join("\n");
  }

  function showPortSec(d, n) {
    const i = d.ifaces[n];
    const cap = (s) => s[0].toUpperCase() + s.slice(1);
    return [
      `Port Security              : ${i.ps.on ? "Enabled" : "Disabled"}`,
      `Port Status                : ${i.ps.on ? (i.shut ? "Secure-shutdown" : "Secure-up") : "Secure-down"}`,
      `Violation Mode             : ${cap(i.ps.viol)}`,
      "Aging Time                 : 0 mins",
      "Aging Type                 : Absolute",
      "SecureStatic Address Aging : Disabled",
      `Maximum MAC Addresses      : ${i.ps.max}`,
      "Total MAC Addresses        : 0",
      "Configured MAC Addresses   : 0",
      "Sticky MAC Addresses       : 0",
      "Last Source Address:Vlan   : 0000.0000.0000:0",
      "Security Violation Count   : 0",
    ].join("\n");
  }

  function showVersion(d) {
    if (d.kind === "switch")
      return [
        "Cisco IOS Software, C2960 Software (C2960-LANBASEK9-M), Version 15.0(2)SE4, RELEASE SOFTWARE (fc1)",
        "Technical Support: http://www.cisco.com/techsupport",
        "",
        `${d.hostname} uptime is 14 minutes`,
        'System image file is "flash:c2960-lanbasek9-mz.150-2.SE4.bin"',
        "",
        "cisco WS-C2960-24TT-L (PowerPC405) processor with 65536K bytes of memory.",
        "24 FastEthernet interfaces",
        "2 Gigabit Ethernet interfaces",
        "",
        "64K bytes of flash-simulated non-volatile configuration memory.",
        "Configuration register is 0xF",
      ].join("\n");
    return [
      "Cisco IOS Software, C2900 Software (C2900-UNIVERSALK9-M), Version 15.1(4)M4, RELEASE SOFTWARE (fc2)",
      "Technical Support: http://www.cisco.com/techsupport",
      "",
      `${d.hostname} uptime is 14 minutes`,
      'System image file is "flash0:c2900-universalk9-mz.SPA.151-4.M4.bin"',
      "",
      "Cisco CISCO2911/K9 (revision 1.0) with 491520K/32768K bytes of memory.",
      "3 Gigabit Ethernet interfaces",
      "2 Serial(sync/async) interfaces",
      "",
      "255K bytes of non-volatile configuration memory.",
      "Configuration register is 0x2102",
    ].join("\n");
  }

  /* ---------------- Grammar ---------------- */
  const DESC = {
    enable: "Turn on privileged commands", disable: "Turn off privileged commands", exit: "Exit from the current mode",
    end: "Exit from configure mode", configure: "Enter configuration mode", terminal: "Configure from the terminal",
    show: "Show running system information", ping: "Send echo messages", copy: "Copy from one file to another",
    write: "Write running configuration to memory", memory: "Write to NV memory", do: "To run exec commands in config mode",
    "running-config": "Current operating configuration", "startup-config": "Contents of startup configuration",
    hostname: "Set system's network name", interface: "Select an interface to configure", ip: "Global IP configuration subcommands",
    ipv6: "IPv6 configuration", banner: "Define a login banner", motd: "Set Message of the Day banner",
    secret: "Assign the privileged level secret", password: "Assign the privileged level password",
    service: "Modify use of network based services", "password-encryption": "Encrypt system passwords",
    username: "Establish User Name Authentication", privilege: "Set user privilege level", crypto: "Encryption module",
    key: "Long term key operations", generate: "Generate new keys", rsa: "Generate RSA keys", modulus: "Provide number of modulus bits on the command line",
    ssh: "Configure ssh options", version: "Specify protocol version", route: "Establish static routes",
    router: "Enable a routing process", ospf: "Open Shortest Path First (OSPF)", vlan: "VLAN commands",
    dhcp: "Configure DHCP server and relay parameters", pool: "Configure DHCP address pools", "excluded-address": "Prevent DHCP from assigning certain addresses",
    "access-list": "Add an access list entry", permit: "Specify packets to forward", deny: "Specify packets to reject",
    any: "Any source host", host: "A single host address", nat: "NAT configuration commands", inside: "Inside address translation",
    outside: "Outside address translation", source: "Source address translation", list: "Specify access list describing local addresses",
    overload: "Overload an address translation", static: "Static address translation", line: "Configure a terminal line",
    console: "Primary terminal line", vty: "Virtual terminal", "domain-name": "Define the default domain name",
    "domain-lookup": "Enable IP Domain Name System hostname translation", domain: "IP DNS Resolver",
    "default-gateway": "Specify default gateway (if not routing IP)", "spanning-tree": "Spanning Tree Subsystem",
    mode: "Set the operating mode", address: "Set the IP address of an interface", shutdown: "Shutdown the selected interface",
    no: "Negate a command or set its defaults", description: "Interface specific description", switchport: "Set switching mode characteristics",
    access: "Set access mode characteristics of the interface", trunk: "Set trunking mode characteristics of the interface",
    native: "Set trunking native characteristics", allowed: "Set allowed VLAN characteristics", "port-security": "Security related command",
    maximum: "Max secure addresses", violation: "Security violation mode", "mac-address": "Secure mac address", sticky: "Configure dynamic secure addresses as sticky",
    protect: "Security violation protect mode", restrict: "Security violation restrict mode", nonegotiate: "Device will not engage in negotiation protocol",
    portfast: "Portfast options for the interface", bpduguard: "Don't accept BPDUs on this interface", "access-group": "Specify access control for packets",
    in: "inbound packets", out: "outbound packets", login: "Enable password checking", local: "Local password checking",
    transport: "Define transport protocols for line", input: "Define which protocols to use when connecting to the terminal server",
    telnet: "TCP/IP Telnet protocol", all: "All protocols", none: "No protocols", "exec-timeout": "Set the EXEC timeout",
    "logging": "Modify message logging facilities", synchronous: "Synchronized message output",
    network: "Network number and mask", area: "Set the OSPF area ID", "router-id": "router-id for this OSPF process",
    "passive-interface": "Suppress routing updates on an interface", "default-information": "Control distribution of default information",
    originate: "Distribute a default route", "auto-cost": "Calculate OSPF interface cost according to bandwidth",
    "reference-bandwidth": "Use reference bandwidth method to assign OSPF cost", name: "Ascii name of the VLAN",
    "default-router": "Default routers", "dns-server": "DNS servers", brief: "Brief summary of IP status and configuration",
    interfaces: "Interface status and configuration", protocols: "IP routing protocol process parameters", "access-lists": "List access lists",
    neighbor: "Neighbor list", translations: "Translation entries", history: "Display the session command history",
    clock: "Display the system clock", binding: "DHCP address bindings", range: "interface range command",
    "unicast-routing": "Enable unicast routing", pvst: "Per-Vlan spanning tree mode", "rapid-pvst": "Per-Vlan rapid spanning tree mode",
    "link-local": "Use link-local address", "eui-64": "Use eui-64 interface identifier", "general-keys": "Generate a general purpose RSA key pair for signing and encryption",
    "reference": "", "default": "Set a command to its defaults", enable2: "",
  };

  const SHOW_DESC = {
    ip: "IP information", interface: "IP interface status and configuration", interfaces: "Interface status and configuration",
    route: "IP routing table", dhcp: "Show items in the DHCP database", nat: "IP NAT information", ospf: "OSPF information",
    ssh: "Information on SSH", vlan: "VTP VLAN status", version: "System hardware and software status",
    "port-security": "Show secure port information", trunk: "Show interface trunk information", brief: "Brief summary",
    "access-lists": "List access lists", protocols: "IP routing protocol process parameters and statistics",
  };
  const PH = { "<ip>": "A.B.C.D", "<mask>": "A.B.C.D", "<wild>": "A.B.C.D", "<word>": "WORD", "<rest>": "LINE", "<iface>": "", "<vlist>": "WORD", "<v6>": "X:X:X:X::X/<0-128>" };
  const PH_DESC = {
    "<ip>": "IP address", "<mask>": "Mask", "<wild>": "Wildcard bits", "<word>": "Name / string", "<rest>": "Text",
    "<vlist>": "VLAN IDs of the allowed VLANs", "<v6>": "IPv6 prefix",
  };

  function expand(pattern) {
    // "a {b|c} d" -> ["a b d", "a c d"]
    const m = /\{([^}]+)\}/.exec(pattern);
    if (!m) return [pattern];
    return m[1].split("|").flatMap((alt) => expand(pattern.replace(m[0], "§" + alt)));
  }

  function compile(defs) {
    const out = [];
    defs.forEach(([pat, fn, when]) =>
      expand(pat).forEach((p) =>
        out.push({ toks: p.split(" ").map((t) => ({ lit: !t.startsWith("<"), alt: t.startsWith("§"), v: t.replace("§", "") })), fn, when })
      )
    );
    return out;
  }

  function paramOk(t, tok) {
    const [kind, range] = t.v.split(":");
    switch (kind.replace(">", "") + ">") {
      case "<ip>": case "<mask>": case "<wild>": return isIp(tok);
      case "<num>": {
        if (!/^\d+$/.test(tok)) return false;
        if (!range) return true;
        const [a, b] = range.replace(">", "").split("-").map(Number);
        return +tok >= a && +tok <= b;
      }
      case "<iface>": return /^[a-z-]+\d/i.test(tok);
      case "<vlist>": return /^\d+([,-]\d+)*$/.test(tok);
      case "<v6>": return /^[0-9a-f:]+\/\d{1,3}$/i.test(tok);
      default: return true; // <word>, <rest>
    }
  }

  const phLabel = (t) => {
    if (t.v.startsWith("<num")) {
      const r = t.v.split(":")[1];
      return r ? "<" + r.replace(">", "") + ">" : "<0-4294967295>";
    }
    return PH[t.v] || t.v;
  };

  /* Tokenise, keeping character offsets; merge "g 0/0" into "g0/0" after "interface". */
  function tokenize(line) {
    const toks = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(line))) toks.push({ t: m[0], pos: m.index });
    const types = ["gigabitethernet", "fastethernet", "serial", "loopback", "vlan"];
    for (let i = 1; i < toks.length - 1; i++) {
      const prev = toks[i - 1].t.toLowerCase();
      const isIfKw = (prev.length >= 2 && "interface".startsWith(prev)) || (prev.length >= 4 && "passive-interface".startsWith(prev));
      if (isIfKw && /^[a-z-]+$/i.test(toks[i].t) && /^\d+(\/\d+)*$/.test(toks[i + 1].t) && types.some((x) => x.startsWith(toks[i].t.toLowerCase()))) {
        toks[i] = { t: toks[i].t + toks[i + 1].t, pos: toks[i].pos };
        toks.splice(i + 1, 1);
      }
    }
    return toks;
  }

  /* Resolve tokens against patterns. Returns {ok, pat, params, rest} or {err, at}. */
  function resolve(toks, pats, d, partial) {
    let cands = pats.filter((p) => !p.when || p.when(d)).map((p) => ({ p, params: [], rest: null }));
    const n = partial ? toks.length - 1 : toks.length;
    for (let k = 0; k < n; k++) {
      const tok = toks[k].t;
      const low = tok.toLowerCase();
      const live = cands.filter((c) => c.rest === null);
      const lits = new Set(live.filter((c) => c.p.toks[k] && c.p.toks[k].lit && c.p.toks[k].v.startsWith(low)).map((c) => c.p.toks[k].v));
      const exact = lits.has(low);
      const hasParam = live.some((c) => c.p.toks[k] && !c.p.toks[k].lit && paramOk(c.p.toks[k], tok));
      if (!exact && lits.size > 1 && !hasParam) return { err: "ambiguous", at: k };
      const next = [];
      cands.forEach((c) => {
        if (c.rest !== null) return next.push(c);
        const t = c.p.toks[k];
        if (!t) return;
        if (t.lit) {
          if (exact ? t.v === low : t.v.startsWith(low)) next.push({ ...c, params: t.alt ? [...c.params, t.v] : c.params });
        } else if (t.v === "<rest>") {
          next.push({ ...c, rest: toks.slice(k).map((x) => x.t).join(" ") });
        } else if (paramOk(t, tok)) {
          next.push({ ...c, params: [...c.params, tok] });
        }
      });
      if (!next.length) return { err: "invalid", at: k };
      cands = next;
    }
    return { cands, n };
  }

  function finalize(res, toks) {
    if (res.err) return res;
    const done = res.cands.filter((c) => c.rest !== null || c.p.toks.length === toks.length);
    if (!done.length) return { err: "incomplete" };
    const c = done[0];
    return { ok: true, pat: c.p, params: c.rest !== null ? [...c.params, c.rest] : c.params };
  }

  /* ---------------- Simulator ---------------- */
  function createSim(d) {
    const sim = { d, mode: "user", ifs: [], sub: null, pending: null, history: [] };
    let OUT = [];
    const out = (s, cls) => String(s).split("\n").forEach((l) => OUT.push({ t: l, cls }));
    const err = (s) => out(s, "err");
    const log = (s) => out(s, "log");

    const promptStr = () => {
      const h = d.hostname;
      return {
        user: h + ">", priv: h + "#", config: h + "(config)#",
        if: h + (sim.ifs.length > 1 ? "(config-if-range)#" : "(config-if)#"),
        line: h + "(config-line)#", router: h + "(config-router)#", vlan: h + "(config-vlan)#", dhcp: h + "(dhcp-config)#",
      }[sim.mode];
    };
    sim.prompt = () => (sim.pending ? sim.pending.label : promptStr());

    const isSw = (dd) => dd.kind === "switch";
    const isRt = (dd) => dd.kind === "router";
    const curIfs = () => sim.ifs.map((n) => d.ifaces[n]);
    const swPortsOnly = (dd) => dd.kind === "switch" && sim.ifs.every((n) => !/^Vlan/.test(n));
    const l3If = (dd) => dd.kind === "router" || sim.ifs.every((n) => /^Vlan/.test(n));

    const endCfg = () => {
      sim.mode = "priv";
      sim.ifs = [];
      sim.sub = null;
      log("%SYS-5-CONFIG_I: Configured from console by console");
    };
    const exitSub = () => {
      sim.mode = "config";
      sim.ifs = [];
      sim.sub = null;
    };

    const setShut = (shut) =>
      curIfs().forEach((i) => {
        if (i.shut === shut) return;
        i.shut = shut;
        if (shut) {
          log(`%LINK-5-CHANGED: Interface ${i.name}, changed state to administratively down`);
          log(`%LINEPROTO-5-UPDOWN: Line protocol on Interface ${i.name}, changed state to down`);
        } else if (lineUp(d, i.name)) {
          log(`%LINK-5-CHANGED: Interface ${i.name}, changed state to up`);
          log(`%LINEPROTO-5-UPDOWN: Line protocol on Interface ${i.name}, changed state to up`);
        } else {
          log(`%LINK-5-CHANGED: Interface ${i.name}, changed state to down`);
        }
      });

    const save = () => {
      d.startup = configBody(d);
      out("Building configuration...\n[OK]");
    };

    const doPing = (ip) => {
      out(`Type escape sequence to abort.\nSending 5, 100-byte ICMP Echos to ${ip}, timeout is 2 seconds:`);
      d.arp = d.arp || new Set();
      let ok = 0;
      if (ownerOf(d, ip)) ok = 5;
      else {
        const r = lookup(d, ip);
        if (r && !d.world) ok = r.kind === "C" ? 4 : 5; // single-device lab: the far end is assumed to answer
        else if (r) {
          // Multi-device lab: the packet must reach the device that owns the IP and a route must exist back.
          const target = d.world.find((x) => x !== d && ownerOf(x, ip));
          const hop = r.nh || ip;
          const hopDev = d.world.find((x) => x !== d && ownerOf(x, hop));
          const exitIf = r.ifn || (r.nh && (lookup(d, r.nh) || {}).ifn);
          const src = exitIf && d.ifaces[exitIf] && d.ifaces[exitIf].ip;
          if (target && hopDev === target && src && lookup(target, src)) ok = d.arp.has(ip) ? 5 : 4;
        }
      }
      if (ok) {
        d.arp.add(ip);
        (d.pingOk = d.pingOk || new Set()).add(ip);
      }
      const marks = ok === 5 ? "!!!!!" : ok === 4 ? ".!!!!" : ".....";
      out(marks + "\n" + (ok ? `Success rate is ${ok * 20} percent (${ok}/5), round-trip min/avg/max = 1/${ok === 5 ? 1 : 2}/4 ms` : "Success rate is 0 percent (0/5)"));
    };

    /* ---- show commands (shared by user & priv) ---- */
    const SHOW = [
      ["show ip interface brief", () => out(showIpIntBrief(d))],
      ["show ip route", () => out(showIpRoute(d))],
      ["show vlan brief", () => out(showVlanBrief(d)), isSw],
      ["show version", () => out(showVersion(d))],
      ["show history", () => out(sim.history.slice(-10).map((h) => "  " + h).join("\n"))],
      ["show clock", () => out("*" + new Date().toUTCString().replace("GMT", "UTC"))],
    ];
    const SHOW_PRIV = [
      ["show running-config", () => out(runningConfig(d))],
      ["show startup-config", () => out(d.startup ? `Using ${d.startup.length} bytes\n${d.startup}` : "startup-config is not present")],
      ["show interfaces trunk", () => { const t = showTrunk(d); if (t) out(t); }, isSw],
      ["show port-security", () => {
        out("Secure Port  MaxSecureAddr  CurrentAddr  SecurityViolation  Security Action\n                (Count)       (Count)          (Count)\n---------------------------------------------------------------------------");
        d.order.filter((n) => d.ifaces[n].ps.on).forEach((n) => out(`${short(n).padStart(11)}  ${String(d.ifaces[n].ps.max).padStart(13)}  ${"0".padStart(11)}  ${"0".padStart(17)}  ${d.ifaces[n].ps.viol[0].toUpperCase() + d.ifaces[n].ps.viol.slice(1)}`));
        out("---------------------------------------------------------------------------");
      }, isSw],
      ["show port-security interface <iface>", (p) => {
        const n = resolveIface(p[0], d);
        if (!n) return { invalidAt: 3 };
        out(showPortSec(d, n));
      }, isSw],
      ["show access-lists", () => Object.keys(d.acls).sort((a, b) => a - b).forEach((n) => {
        out("Standard IP access list " + n);
        d.acls[n].forEach((e, k) => out(`    ${(k + 1) * 10} ${e.action}${e.action === "deny" ? "  " : ""} ${aclSrc(e)}`));
      })],
      ["show ip nat translations", () => out(d.nat.length ? "Pro  Inside global         Inside local          Outside local         Outside global" : ""), isRt],
      ["show ip ssh", () => out(d.rsa ? `SSH Enabled - version ${d.sshVer === 2 ? "2.0" : "1.99"}\nAuthentication timeout: 120 secs; Authentication retries: 3` : "SSH Disabled - version 1.99\n%Please create RSA keys to enable SSH (and of atleast 768 bits for SSH v2).")],
      ["show ip ospf neighbor", () => {
        if (!d.ospf) return;
        out("\nNeighbor ID     Pri   State           Dead Time   Address         Interface");
        const me = routerId(d);
        ospfNeighbors(d).forEach((nb) =>
          out(`${nb.rid.padEnd(16)}${"1".padEnd(6)}${(ip2n(nb.rid) > ip2n(me) ? "FULL/DR" : "FULL/BDR").padEnd(16)}00:00:3${(ip2n(nb.rid) % 9)}    ${nb.addr.padEnd(16)}${nb.ifn}`)
        );
      }, isRt],
      ["show ip protocols", () => {
        if (!d.ospf) return;
        const o = d.ospf;
        out(`*** IP Routing is NSF aware ***\n\nRouting Protocol is "ospf ${o.pid}"\n  Outgoing update filter list for all interfaces is not set\n  Incoming update filter list for all interfaces is not set\n  Router ID ${routerId(d)}\n  Number of areas in this router is ${new Set(o.networks.map((x) => x.area)).size}. ${new Set(o.networks.map((x) => x.area)).size} normal 0 stub 0 nssa\n  Maximum path: 4\n  Routing for Networks:`);
        o.networks.forEach((x) => out(`    ${x.net} ${x.wild} area ${x.area}`));
        if (o.passive.length) { out("  Passive Interface(s):"); o.passive.forEach((p) => out("    " + p)); }
        out("  Routing Information Sources:\n    Gateway         Distance      Last Update\n  Distance: (default is 110)");
      }, isRt],
      ["show ip dhcp binding", () => out("Bindings from all pools not associated with VRF:\nIP address          Client-ID/              Lease expiration        Type\n                    Hardware address/\n                    User name"), isRt],
    ];

    const EXEC_COMMON = [
      ["ping <ip>", (p) => doPing(p[0])],
    ];

    const USER = compile([
      ["enable", () => {
        const pw = d.enableSecret || d.enablePassword;
        if (!pw) { sim.mode = "priv"; return; }
        let tries = 0;
        sim.pending = {
          label: "Password: ", secret: true,
          handle: (a) => {
            if (a === pw) { sim.pending = null; sim.mode = "priv"; return; }
            tries++;
            if (tries >= 3) { sim.pending = null; err("% Bad secrets"); }
          },
        };
      }],
      ["exit", () => { out("\n" + d.hostname + " con0 is now available\n\nPress RETURN to get started."); }],
      ...SHOW, ...EXEC_COMMON,
    ]);

    const PRIV = compile([
      ["configure terminal", () => { out("Enter configuration commands, one per line.  End with CNTL/Z."); sim.mode = "config"; }],
      ["disable", () => (sim.mode = "user")],
      ["exit", () => { sim.mode = "user"; out("\n" + d.hostname + " con0 is now available\n\nPress RETURN to get started."); }],
      ["copy running-config startup-config", () => {
        sim.pending = { label: "Destination filename [startup-config]? ", handle: () => { sim.pending = null; save(); } };
      }],
      ["write memory", save],
      ["write", save],
      ...SHOW, ...SHOW_PRIV, ...EXEC_COMMON,
    ]);

    const COMMON_CFG = [
      ["end", endCfg],
      ["do <rest>", (p) => runIn("priv", p[0])],
    ];

    const banner = (rest) => {
      const delim = rest[0];
      const body = rest.slice(1);
      const close = body.indexOf(delim);
      if (close >= 0) { d.banner = body.slice(0, close); return; }
      const lines = body ? [body] : [];
      out(`Enter TEXT message.  End with the character '${delim}'.`);
      sim.pending = {
        label: "", handle: (a) => {
          const k = a.indexOf(delim);
          if (k >= 0) { lines.push(a.slice(0, k)); d.banner = lines.join("\n"); sim.pending = null; }
          else lines.push(a);
        },
      };
    };

    const aclAdd = (num, action, entry) => {
      const n = +num;
      if (!((n >= 1 && n <= 99) || (n >= 1300 && n <= 1999))) return { invalidAt: 2 };
      (d.acls[n] = d.acls[n] || []).push({ action, ...entry });
    };

    const genRsa = (bits) => {
      if (d.hostname === "Router" || d.hostname === "Switch") return err("% Please define a hostname other than " + d.hostname + ".");
      if (!d.domain) return err("% Please define a domain-name first.");
      const finish = (b) => {
        if (!(b >= 360 && b <= 4096)) { err("% A decimal number between 360 and 4096."); return; }
        out(`% Generating ${b} bit RSA keys, keys will be non-exportable...[OK]`);
        const first = !d.rsa;
        d.rsa = b;
        if (first) log("%SSH-5-ENABLED: SSH 1.99 has been enabled");
      };
      out(`The name for the keys will be: ${d.hostname}.${d.domain}`);
      if (bits) return finish(+bits);
      out("Choose the size of the key modulus in the range of 360 to 4096 for your\n  General Purpose Keys. Choosing a key modulus greater than 512 may take\n  a few minutes.\n");
      sim.pending = { label: "How many bits in the modulus [512]: ", handle: (a) => { sim.pending = null; finish(a.trim() ? +a.trim() : 512); } };
    };

    const enterIf = (tok) => {
      const n = resolveIface(tok, d, true);
      if (!n) return { invalidAt: 1 };
      sim.mode = "if";
      sim.ifs = [n];
    };

    const CONFIG = compile([
      ["hostname <word>", (p) => {
        if (!/^[a-z]/i.test(p[0])) return err("% Hostname contains one or more illegal characters.");
        d.hostname = p[0];
      }],
      ["enable secret <word>", (p) => (d.enableSecret = p[0])],
      ["enable password <word>", (p) => (d.enablePassword = p[0])],
      ["no enable secret", () => (d.enableSecret = null)],
      ["no enable password", () => (d.enablePassword = null)],
      ["banner motd <rest>", (p) => banner(p[0])],
      ["no banner motd", () => (d.banner = null)],
      ["service password-encryption", () => (d.spe = true)],
      ["no service password-encryption", () => (d.spe = false)],
      ["ip domain-name <word>", (p) => (d.domain = p[0])],
      ["ip domain name <word>", (p) => (d.domain = p[0])],
      ["no ip domain-lookup", () => (d.lookup = false)],
      ["no ip domain lookup", () => (d.lookup = false)],
      ["ip domain-lookup", () => (d.lookup = true)],
      ["username <word> secret <word>", (p) => (d.users[p[0]] = { secret: p[1] })],
      ["username <word> password <word>", (p) => (d.users[p[0]] = { password: p[1] })],
      ["username <word> privilege <num:0-15> secret <word>", (p) => (d.users[p[0]] = { priv: +p[1], secret: p[2] })],
      ["username <word> privilege <num:0-15> password <word>", (p) => (d.users[p[0]] = { priv: +p[1], password: p[2] })],
      ["crypto key generate rsa", () => genRsa()],
      ["crypto key generate rsa modulus <num>", (p) => genRsa(p[0])],
      ["crypto key generate rsa general-keys modulus <num>", (p) => genRsa(p[0])],
      ["ip ssh version <num:1-2>", (p) => {
        if (+p[0] === 2 && d.rsa && d.rsa < 768) return err("Please create RSA keys (of atleast 768 bits size) to enable SSH v2.");
        d.sshVer = +p[0];
      }],
      ["interface <iface>", (p) => enterIf(p[0])],
      ["interface range <rest>", (p) => {
        const list = parseRange(p[0], d);
        if (!list) return { invalidAt: 2 };
        sim.mode = "if";
        sim.ifs = list;
      }],
      ["ip route <ip> <mask> <ip>", (p) => {
        if (maskLen(p[1]) < 0 || netOf(p[0], p[1]) !== p[0]) return err("%Inconsistent address and mask");
        if (!d.routes.some((r) => r.net === p[0] && r.mask === p[1] && r.nh === p[2])) d.routes.push({ net: p[0], mask: p[1], nh: p[2] });
      }, isRt],
      ["ip route <ip> <mask> <iface>", (p) => {
        const n = resolveIface(p[2], d);
        if (!n) return { invalidAt: 4 };
        if (maskLen(p[1]) < 0 || netOf(p[0], p[1]) !== p[0]) return err("%Inconsistent address and mask");
        d.routes.push({ net: p[0], mask: p[1], nh: n });
      }, isRt],
      ["no ip route <ip> <mask> <ip>", (p) => (d.routes = d.routes.filter((r) => !(r.net === p[0] && r.mask === p[1] && r.nh === p[2])))],
      ["ip default-gateway <ip>", (p) => (d.gateway = p[0]), isSw],
      ["ipv6 unicast-routing", () => (d.ipv6 = true), isRt],
      ["router ospf <num:1-65535>", (p) => {
        if (d.ospf && d.ospf.pid !== +p[0]) return err("% Este laboratorio admite un solo proceso OSPF (usa el " + d.ospf.pid + ").");
        d.ospf = d.ospf || { pid: +p[0], rid: null, networks: [], passive: [], refbw: null, defOrig: false };
        sim.mode = "router";
      }, isRt],
      ["no router ospf <num>", () => (d.ospf = null), isRt],
      ["vlan <num:1-4094>", (p) => {
        if (+p[0] >= 1002 && +p[0] <= 1005) return err("Default VLAN " + p[0] + " may not have its name changed.");
        if (!d.vlans[+p[0]]) d.vlans[+p[0]] = "VLAN" + String(p[0]).padStart(4, "0");
        sim.mode = "vlan";
        sim.sub = +p[0];
      }, isSw],
      ["no vlan <num:2-1001>", (p) => delete d.vlans[+p[0]], isSw],
      ["spanning-tree mode {pvst|rapid-pvst}", (p) => (d.stp = p[0]), isSw],
      ["ip dhcp excluded-address <ip>", (p) => d.dhcp.excl.push([p[0]]), isRt],
      ["ip dhcp excluded-address <ip> <ip>", (p) => {
        if (ip2n(p[1]) < ip2n(p[0])) return err("% Invalid range");
        d.dhcp.excl.push([p[0], p[1]]);
      }, isRt],
      ["ip dhcp pool <word>", (p) => {
        d.dhcp.pools[p[0]] = d.dhcp.pools[p[0]] || {};
        sim.mode = "dhcp";
        sim.sub = p[0];
      }, isRt],
      ["access-list <num> {permit|deny} any", (p) => aclAdd(p[0], p[1], { any: true })],
      ["access-list <num> {permit|deny} host <ip>", (p) => aclAdd(p[0], p[1], { ip: p[2], wild: "0.0.0.0" })],
      ["access-list <num> {permit|deny} <ip>", (p) => aclAdd(p[0], p[1], { ip: p[2], wild: "0.0.0.0" })],
      ["access-list <num> {permit|deny} <ip> <wild>", (p) => aclAdd(p[0], p[1], { ip: netOf(p[2], n2ip(~ip2n(p[3]) >>> 0)), wild: p[3] })],
      ["no access-list <num>", (p) => delete d.acls[+p[0]]],
      ["ip nat inside source list <num> interface <iface> overload", (p) => {
        const n = resolveIface(p[1], d);
        if (!n) return { invalidAt: 7 };
        d.nat = d.nat.filter((x) => x.kind !== "pat");
        d.nat.push({ kind: "pat", list: +p[0], ifn: n, text: `ip nat inside source list ${p[0]} interface ${n} overload` });
      }, isRt],
      ["ip nat inside source static <ip> <ip>", (p) => d.nat.push({ kind: "static", local: p[0], global: p[1], text: `ip nat inside source static ${p[0]} ${p[1]}` }), isRt],
      ["line console <num:0-0>", () => { sim.mode = "line"; sim.sub = "con"; }],
      ["line vty <num:0-15> <num:0-15>", (p) => { sim.mode = "line"; sim.sub = "vty"; if (+p[1] > 4) d.lines.vtyAll = true; }],
      ["exit", () => (sim.mode = "priv")],
      ...COMMON_CFG,
    ]);

    const IFACE = compile([
      ["ip address <ip> <mask>", (p) => {
        const [ip, mask] = p;
        const len = maskLen(mask);
        if (len < 0) return err(`% Bad mask 0x${ip2n(mask).toString(16).toUpperCase()} for address ${ip}`);
        const host = ip2n(ip) & (~ip2n(mask) >>> 0);
        if (len < 31 && (host === 0 || host === (~ip2n(mask) >>> 0))) return err(`Bad mask /${len} for address ${ip}`);
        for (const n of d.order) {
          const o = d.ifaces[n];
          if (sim.ifs.includes(n) || !o.ip) continue;
          if (inSubnet(ip, o.ip, o.mask) || inSubnet(o.ip, ip, mask)) return err(`% ${netOf(ip, mask)} overlaps with ${n}`);
        }
        curIfs().forEach((i) => { i.ip = ip; i.mask = mask; });
      }, l3If],
      ["no ip address", () => curIfs().forEach((i) => { i.ip = null; i.mask = null; }), l3If],
      ["ipv6 address <v6>", (p) => curIfs().forEach((i) => i.ipv6.includes(p[0].toUpperCase()) || i.ipv6.push(p[0].toUpperCase())), l3If],
      ["ipv6 address <v6> eui-64", (p) => curIfs().forEach((i) => i.ipv6.push(p[0].toUpperCase() + " eui-64")), l3If],
      ["ipv6 address <word> link-local", (p) => curIfs().forEach((i) => i.ipv6.push(p[0].toUpperCase() + " link-local")), l3If],
      ["shutdown", () => setShut(true)],
      ["no shutdown", () => setShut(false)],
      ["description <rest>", (p) => curIfs().forEach((i) => (i.desc = p[0]))],
      ["no description", () => curIfs().forEach((i) => (i.desc = null))],
      ["switchport mode {access|trunk}", (p) => curIfs().forEach((i) => (i.mode = p[0])), swPortsOnly],
      ["switchport mode dynamic {auto|desirable}", (p) => curIfs().forEach((i) => (i.mode = "dynamic " + p[0])), swPortsOnly],
      ["switchport access vlan <num:1-4094>", (p) => {
        const v = +p[0];
        if (!d.vlans[v]) { err("% Access VLAN does not exist. Creating vlan " + v); d.vlans[v] = "VLAN" + String(v).padStart(4, "0"); }
        curIfs().forEach((i) => (i.vlan = v));
      }, swPortsOnly],
      ["switchport trunk native vlan <num:1-4094>", (p) => curIfs().forEach((i) => (i.native = +p[0])), swPortsOnly],
      ["switchport trunk allowed vlan <vlist>", (p) => curIfs().forEach((i) => (i.allowed = p[0])), swPortsOnly],
      ["switchport trunk allowed vlan all", () => curIfs().forEach((i) => (i.allowed = "all")), swPortsOnly],
      ["switchport nonegotiate", () => curIfs().forEach((i) => (i.nonego = true)), swPortsOnly],
      ...[
        ["switchport port-security", (i) => (i.ps.on = true)],
        ["no switchport port-security", (i) => (i.ps.on = false)],
        ["switchport port-security maximum <num:1-8192>", (i, p) => (i.ps.max = +p[0])],
        ["switchport port-security violation {protect|restrict|shutdown}", (i, p) => (i.ps.viol = p[0])],
        ["switchport port-security mac-address sticky", (i) => (i.ps.sticky = true)],
      ].map(([pat, f]) => [pat, (p) => {
        const bad = curIfs().find((i) => i.mode !== "access");
        if (bad) return err(`Command rejected: ${bad.name} is a ${bad.mode === "trunk" ? "trunk" : "dynamic"} port.`);
        curIfs().forEach((i) => f(i, p));
      }, swPortsOnly]),
      ["spanning-tree portfast", () => {
        out("%Warning: portfast should only be enabled on ports connected to a single\n host. Connecting hubs, concentrators, switches, bridges, etc... to this\n interface  when portfast is enabled, can cause temporary bridging loops.\n Use with CAUTION");
        curIfs().forEach((i) => (i.portfast = true));
      }, swPortsOnly],
      ["spanning-tree bpduguard enable", () => curIfs().forEach((i) => (i.bpduguard = true)), swPortsOnly],
      ["ip nat {inside|outside}", (p) => curIfs().forEach((i) => (p[0] === "inside" ? (i.natIn = true) : (i.natOut = true))), isRt],
      ["ip access-group <num> {in|out}", (p) => curIfs().forEach((i) => (i.acg[p[1]] = +p[0])), l3If],
      ["no ip access-group <num> {in|out}", (p) => curIfs().forEach((i) => delete i.acg[p[1]]), l3If],
      ["exit", exitSub],
      ...COMMON_CFG,
    ]);

    const L = () => d.lines[sim.sub];
    const LINE = compile([
      ["password <word>", (p) => (L().password = p[0])],
      ["login", () => { L().login = true; L().loginLocal = false; if (!L().password) out("% Login disabled on line, until 'password' is set"); }],
      ["login local", () => { L().loginLocal = true; L().login = false; }],
      ["no login", () => { L().login = false; L().loginLocal = false; }],
      ["transport input {ssh|telnet|all|none}", (p) => (L().transport = p[0])],
      ["transport input telnet ssh", () => (L().transport = "telnet ssh")],
      ["transport input ssh telnet", () => (L().transport = "ssh telnet")],
      ["exec-timeout <num:0-35791> <num:0-2147483>", (p) => (L().timeout = p[0] + " " + p[1])],
      ["logging synchronous", () => (L().sync = true)],
      ["exit", exitSub],
      ...COMMON_CFG,
    ]);

    const ROUTER = compile([
      ["network <ip> <wild> area <num>", (p) => {
        const net = n2ip((ip2n(p[0]) & ~ip2n(p[1])) >>> 0);
        if (!d.ospf.networks.some((x) => x.net === net && x.wild === p[1])) d.ospf.networks.push({ net, wild: p[1], area: +p[2] });
      }],
      ["no network <ip> <wild> area <num>", (p) => (d.ospf.networks = d.ospf.networks.filter((x) => !(x.wild === p[1] && x.net === n2ip((ip2n(p[0]) & ~ip2n(p[1])) >>> 0))))],
      ["router-id <ip>", (p) => {
        if (d.ospf.networks.length && d.ospf.rid !== p[0]) out('% OSPF: Reload or use "clear ip ospf process" command, for this to take effect');
        d.ospf.rid = p[0];
      }],
      ["passive-interface <iface>", (p) => {
        const n = resolveIface(p[0], d);
        if (!n) return { invalidAt: 1 };
        if (!d.ospf.passive.includes(n)) d.ospf.passive.push(n);
      }],
      ["auto-cost reference-bandwidth <num:1-4294967>", (p) => { d.ospf.refbw = +p[0]; out("% OSPF: Reference bandwidth is changed.\n        Please ensure reference bandwidth is consistent across all routers."); }],
      ["default-information originate", () => (d.ospf.defOrig = true)],
      ["exit", exitSub],
      ...COMMON_CFG,
    ]);

    const VLAN = compile([
      ["name <word>", (p) => (d.vlans[sim.sub] = p[0])],
      ["exit", exitSub],
      ...COMMON_CFG,
    ]);

    const DHCP = compile([
      ["network <ip> <mask>", (p) => Object.assign(d.dhcp.pools[sim.sub], { network: netOf(p[0], p[1]), mask: p[1] })],
      ["default-router <ip>", (p) => (d.dhcp.pools[sim.sub].router = p[0])],
      ["dns-server <ip>", (p) => (d.dhcp.pools[sim.sub].dns = p[0])],
      ["domain-name <word>", (p) => (d.dhcp.pools[sim.sub].domain = p[0])],
      ["exit", exitSub],
      ...COMMON_CFG,
    ]);

    const TABLE = { user: USER, priv: PRIV, config: CONFIG, if: IFACE, line: LINE, router: ROUTER, vlan: VLAN, dhcp: DHCP };

    function runIn(mode, line) {
      const saved = sim.mode;
      sim.mode = mode;
      const toks = tokenize(line);
      const r = finalize(resolve(toks, TABLE[mode], d), toks);
      if (r.ok) {
        if (/^show/.test(r.pat.toks[0].v)) d.ran.add(canon(r.pat));
        r.pat.fn(r.params);
      } else report(r, toks, line, 0);
      sim.mode = saved;
    }

    const canon = (pat) => pat.toks.filter((t) => t.lit).map((t) => t.v).join(" ");

    function report(r, toks, line, offset) {
      if (r.err === "ambiguous") return err(`% Ambiguous command:  "${line.trim()}"`);
      if (r.err === "incomplete") return err("% Incomplete command.");
      const pos = toks[r.at] ? toks[r.at].pos : line.length;
      err(" ".repeat(offset + pos) + "^\n% Invalid input detected at '^' marker.");
    }

    /* ---- public: execute a line ---- */
    sim.exec = (line) => {
      OUT = [];
      if (sim.pending) {
        const p = sim.pending;
        out(p.label + (p.secret ? "" : line), "echo");
        p.handle(line);
        return OUT;
      }
      out(promptStr() + line, "echo");
      if (!line.trim()) return OUT;
      sim.history.push(line);
      // Output modifiers: show ... | include|exclude|begin <regex>
      const pipe = /^(.*?)\s+\|\s*(\S+)\s+(.+)$/.exec(line);
      if (pipe && /^\s*(sh|sho|show|do)\b/i.test(pipe[1])) {
        const kind = ["include", "exclude", "begin", "section"].find((k) => k.startsWith(pipe[2].toLowerCase()));
        if (kind) {
          let re;
          try { re = new RegExp(pipe[3].trim(), "i"); } catch (e) { re = { test: (s) => s.includes(pipe[3].trim()) }; }
          const echo = OUT.slice();
          const hist = sim.history.pop();
          sim.exec(pipe[1]);
          sim.history.push(hist);
          let body = OUT.slice(1);
          if (kind === "include") body = body.filter((l) => re.test(l.t));
          else if (kind === "exclude") body = body.filter((l) => !re.test(l.t));
          else if (kind === "begin") { const k = body.findIndex((l) => re.test(l.t)); body = k < 0 ? [] : body.slice(k); }
          else {
            const keep = [];
            let inSec = false;
            body.forEach((l) => {
              if (!/^\s/.test(l.t)) inSec = re.test(l.t);
              if (inSec) keep.push(l);
            });
            body = keep;
          }
          OUT = echo.concat(body);
          return OUT;
        }
      }
      const toks = tokenize(line);
      const mode = sim.mode;
      let r = finalize(resolve(toks, TABLE[mode], d), toks);
      // Sub-modes fall back to global config, exactly like IOS does.
      if (!r.ok && !["user", "priv", "config"].includes(mode)) {
        const g = finalize(resolve(toks, CONFIG, d), toks);
        if (g.ok && canon(g.pat) !== "exit") {
          sim.mode = "config";
          sim.ifs = [];
          sim.sub = null;
          r = g;
        }
      }
      if (r.ok) {
        if (/^show/.test(r.pat.toks[0].v)) d.ran.add(canon(r.pat));
        const res = r.pat.fn(r.params);
        if (res && res.invalidAt != null) report({ err: "invalid", at: res.invalidAt }, toks, line, promptStr().length);
      } else if (r.err === "invalid" && (mode === "user" || mode === "priv") && toks.length === 1 && r.at === 0 && d.lookup) {
        out(`Translating "${toks[0].t}"...domain server (255.255.255.255)\n% Unknown command or computer name, or unable to find computer address`);
      } else {
        report(r, toks, line, promptStr().length);
      }
      return OUT;
    };

    sim.ctrlZ = () => {
      OUT = [];
      if (["user", "priv"].includes(sim.mode) || sim.pending) return OUT;
      out(promptStr() + "^Z", "echo");
      endCfg();
      return OUT;
    };

    /* ---- "?" help ---- */
    sim.help = (line) => {
      OUT = [];
      out(promptStr() + line + "?", "echo");
      const toks = tokenize(line);
      const partial = line.length && !/\s$/.test(line);
      const tryTable = (tbl) => resolve(partial ? toks : toks, tbl, d, partial);
      let res = tryTable(TABLE[sim.mode]);
      if (res.err && !["user", "priv", "config"].includes(sim.mode)) res = tryTable(CONFIG);
      if (res.err) {
        if (res.err === "ambiguous") err(`% Ambiguous command:  "${line.trim()}"`);
        else err("% Unrecognized command");
        return OUT;
      }
      const k = res.n;
      const live = res.cands.filter((c) => c.rest === null);
      if (partial) {
        const pre = toks[toks.length - 1].t.toLowerCase();
        const words = [...new Set(live.map((c) => c.p.toks[k]).filter((t) => t && t.lit && t.v.startsWith(pre)).map((t) => t.v))].sort();
        out(words.length ? words.join("  ") : "% Unrecognized command");
        return OUT;
      }
      const opts = new Map();
      let cr = false;
      const inShow = toks.length && "show".startsWith(toks[0].t.toLowerCase()) && toks[0].t.length >= 2;
      live.forEach((c) => {
        const t = c.p.toks[k];
        if (!t) { cr = true; return; }
        if (t.lit) opts.set(t.v, (inShow && SHOW_DESC[t.v]) || DESC[t.v] || "");
        else if (t.v === "<iface>") IF_TYPES[d.kind].forEach((x) => opts.set(x, x + " interface"));
        else opts.set(phLabel(t), PH_DESC[t.v.split(":")[0].replace(/>?$/, ">")] || "");
      });
      const w = Math.max(14, ...[...opts.keys()].map((x) => x.length + 2));
      [...opts.entries()].sort((a, b) => a[0].localeCompare(b[0])).forEach(([kk, v]) => out("  " + kk.padEnd(w) + v));
      if (cr) out("  <cr>");
      return OUT;
    };

    /* ---- Tab completion ---- */
    sim.complete = (line) => {
      if (!line || /\s$/.test(line)) return line;
      const toks = tokenize(line);
      let res = resolve(toks, TABLE[sim.mode], d, true);
      if (res.err && !["user", "priv", "config"].includes(sim.mode)) res = resolve(toks, CONFIG, d, true);
      if (res.err) return line;
      const pre = toks[toks.length - 1].t.toLowerCase();
      const words = [...new Set(res.cands.filter((c) => c.rest === null).map((c) => c.p.toks[res.n]).filter((t) => t && t.lit && t.v.startsWith(pre)).map((t) => t.v))];
      if (words.length !== 1) return line;
      return line.slice(0, toks[toks.length - 1].pos) + words[0] + " ";
    };

    return sim;
  }

  /* ---------------- Missions ---------------- */
  const iface = (d, n) => d.ifaces[n];
  const ipIs = (d, n, ip, mask) => iface(d, n).ip === ip && iface(d, n).mask === mask;
  const up = (d, n) => !iface(d, n).shut;
  const ospfCovers = (d, ip, area) => d.ospf && d.ospf.networks.some((x) => x.area === area && inSubnet(ip, x.net, n2ip(~ip2n(x.wild) >>> 0)));
  const sameVlans = (a, list) => a !== "all" && [...vlanSet(a)].sort().join() === list.slice().sort().join();

  const presetLan = (d) => {
    d.hostname = "R1";
    Object.assign(iface(d, "GigabitEthernet0/0"), { ip: "192.168.10.1", mask: "255.255.255.0", shut: false, desc: "LAN" });
    Object.assign(iface(d, "GigabitEthernet0/1"), { ip: "10.0.0.1", mask: "255.255.255.252", shut: false, desc: "WAN-ISP" });
  };

  const MISSIONS = [
    {
      id: "basic", level: "Básico", title: "Configuración inicial y seguridad", device: "router", domain: "security",
      topo: "Router nuevo de fábrica conectado por consola.",
      brief: "Toda configuración CCNA empieza aquí: nombre, contraseñas, banner y guardar. <b>enable secret</b> usa hash (tipo 5/9) y siempre gana sobre <b>enable password</b>. <b>service password-encryption</b> sólo aplica el débil tipo 7 a las demás contraseñas.",
      goals: [
        ["Asigna el hostname <code>R1</code>", (d) => d.hostname === "R1"],
        ["Protege el modo privilegiado con <code>enable secret class</code>", (d) => d.enableSecret === "class"],
        ["Desactiva la búsqueda DNS de comandos mal escritos", (d) => !d.lookup],
        ["Configura un banner MOTD", (d) => !!d.banner],
        ["Consola: contraseña <code>cisco</code> y <code>login</code>", (d) => d.lines.con.password === "cisco" && d.lines.con.login],
        ["Cifra las contraseñas en texto plano", (d) => d.spe],
        ["Guarda la configuración en NVRAM (al final)", (d) => d.startup && d.startup === configBody(d)],
      ],
      solution: ["enable", "configure terminal", "hostname R1", "enable secret class", "no ip domain-lookup", "banner motd #Acceso solo autorizado#", "line console 0", "password cisco", "login", "exit", "service password-encryption", "end", "copy running-config startup-config"],
    },
    {
      id: "ifaces", level: "Básico", title: "Direccionamiento de interfaces", device: "router", domain: "fundamentals",
      setup: (d) => (d.hostname = "R1"),
      topo: "R1 G0/0 → LAN 192.168.10.0/24 · R1 G0/1 → enlace /30 hacia el ISP.",
      brief: "Las interfaces de un router vienen <b>administratively down</b>: sin <b>no shutdown</b> no hay ruta conectada. La primera IP útil de la LAN suele ser el gateway.",
      goals: [
        ["G0/0: <code>192.168.10.1/24</code> y encendida", (d) => ipIs(d, "GigabitEthernet0/0", "192.168.10.1", "255.255.255.0") && up(d, "GigabitEthernet0/0")],
        ["G0/0: agrega una descripción", (d) => !!iface(d, "GigabitEthernet0/0").desc],
        ["G0/1: <code>10.0.0.1/30</code> y encendida", (d) => ipIs(d, "GigabitEthernet0/1", "10.0.0.1", "255.255.255.252") && up(d, "GigabitEthernet0/1")],
        ["Verifica con <code>show ip interface brief</code>", (d) => d.ran.has("show ip interface brief")],
        ["Revisa las rutas C y L con <code>show ip route</code>", (d) => d.ran.has("show ip route")],
      ],
      solution: ["enable", "conf t", "int g0/0", "description LAN", "ip address 192.168.10.1 255.255.255.0", "no shutdown", "int g0/1", "ip address 10.0.0.1 255.255.255.252", "no shutdown", "end", "show ip interface brief", "show ip route"],
    },
    {
      id: "vlans", level: "Básico", title: "VLANs y puertos de acceso", device: "switch", domain: "access",
      setup: (d) => (d.hostname = "S1"),
      topo: "S1 (2960): Fa0/1 → PC de Ventas · Fa0/2 → PC de TI.",
      brief: "Un puerto de acceso pertenece a una sola VLAN. Fíjalo con <b>switchport mode access</b> para que no negocie DTP. Si asignas una VLAN inexistente, IOS la crea automáticamente.",
      goals: [
        ["Crea la VLAN 10 llamada <code>VENTAS</code>", (d) => d.vlans[10] === "VENTAS"],
        ["Crea la VLAN 20 llamada <code>TI</code>", (d) => d.vlans[20] === "TI"],
        ["Fa0/1: modo acceso en VLAN 10", (d) => iface(d, "FastEthernet0/1").mode === "access" && iface(d, "FastEthernet0/1").vlan === 10],
        ["Fa0/2: modo acceso en VLAN 20", (d) => iface(d, "FastEthernet0/2").mode === "access" && iface(d, "FastEthernet0/2").vlan === 20],
        ["Verifica con <code>show vlan brief</code>", (d) => d.ran.has("show vlan brief")],
      ],
      solution: ["enable", "conf t", "vlan 10", "name VENTAS", "vlan 20", "name TI", "exit", "int fa0/1", "switchport mode access", "switchport access vlan 10", "int fa0/2", "switchport mode access", "switchport access vlan 20", "end", "show vlan brief"],
    },
    {
      id: "trunk", level: "Intermedio", title: "Enlace troncal 802.1Q", device: "switch", domain: "access",
      setup: (d) => { d.hostname = "S1"; d.vlans[10] = "VENTAS"; d.vlans[20] = "TI"; },
      topo: "S1 Gi0/1 ⇄ S2 Gi0/1. Ya existen las VLAN 10 y 20.",
      brief: "Un trunk transporta varias VLAN etiquetadas con 802.1Q. La VLAN nativa viaja <b>sin etiqueta</b> y debe coincidir en ambos extremos; cambiarla de la VLAN 1 es una buena práctica de seguridad.",
      goals: [
        ["Crea la VLAN 99 (nativa)", (d) => !!d.vlans[99]],
        ["Gi0/1 en modo trunk", (d) => iface(d, "GigabitEthernet0/1").mode === "trunk"],
        ["VLAN nativa 99 en Gi0/1", (d) => iface(d, "GigabitEthernet0/1").native === 99],
        ["Permite solo las VLAN 10, 20 y 99", (d) => sameVlans(iface(d, "GigabitEthernet0/1").allowed, [10, 20, 99])],
        ["Verifica con <code>show interfaces trunk</code>", (d) => d.ran.has("show interfaces trunk")],
      ],
      solution: ["enable", "conf t", "vlan 99", "name NATIVA", "exit", "int g0/1", "switchport mode trunk", "switchport trunk native vlan 99", "switchport trunk allowed vlan 10,20,99", "end", "show interfaces trunk"],
    },
    {
      id: "static", level: "Intermedio", title: "Rutas estáticas y por defecto", device: "router", domain: "connectivity", setup: presetLan,
      topo: "R1 G0/1 (10.0.0.1/30) → ISP 10.0.0.2. Red remota 172.16.0.0/16 detrás del ISP.",
      brief: "<b>ip route red máscara siguiente-salto</b>. La ruta por defecto es 0.0.0.0 0.0.0.0 y aparece como <b>S*</b>. Una estática solo se instala si el siguiente salto es alcanzable (AD = 1).",
      goals: [
        ["Ruta a <code>172.16.0.0/16</code> vía 10.0.0.2", (d) => d.routes.some((r) => r.net === "172.16.0.0" && r.mask === "255.255.0.0" && r.nh === "10.0.0.2")],
        ["Ruta por defecto vía 10.0.0.2", (d) => d.routes.some((r) => r.net === "0.0.0.0" && r.mask === "0.0.0.0" && r.nh === "10.0.0.2")],
        ["Comprueba la tabla con <code>show ip route</code>", (d) => d.ran.has("show ip route")],
        ["Haz ping a 172.16.1.1", (d) => d.ranPing],
      ],
      solution: ["enable", "conf t", "ip route 172.16.0.0 255.255.0.0 10.0.0.2", "ip route 0.0.0.0 0.0.0.0 10.0.0.2", "end", "show ip route", "ping 172.16.1.1"],
    },
    {
      id: "ospf", level: "Intermedio", title: "OSPFv2 de área única", device: "router", domain: "connectivity", setup: presetLan,
      topo: "R1 anuncia su LAN y su enlace WAN en el área 0.",
      brief: "El comando <b>network</b> usa <b>wildcard</b> (inverso de la máscara). Router ID: manual &gt; loopback más alta &gt; interfaz activa más alta. <b>passive-interface</b> deja de enviar Hellos hacia la LAN pero la sigue anunciando.",
      goals: [
        ["Inicia el proceso <code>router ospf 1</code>", (d) => d.ospf && d.ospf.pid === 1],
        ["Router ID manual <code>1.1.1.1</code>", (d) => d.ospf && d.ospf.rid === "1.1.1.1"],
        ["Anuncia la LAN 192.168.10.0/24 en el área 0", (d) => ospfCovers(d, "192.168.10.1", 0)],
        ["Anuncia el enlace 10.0.0.0/30 en el área 0", (d) => ospfCovers(d, "10.0.0.1", 0)],
        ["G0/0 como interfaz pasiva", (d) => d.ospf && d.ospf.passive.includes("GigabitEthernet0/0")],
        ["Verifica con <code>show ip protocols</code>", (d) => d.ran.has("show ip protocols")],
      ],
      solution: ["enable", "conf t", "router ospf 1", "router-id 1.1.1.1", "network 192.168.10.0 0.0.0.255 area 0", "network 10.0.0.0 0.0.0.3 area 0", "passive-interface g0/0", "end", "show ip protocols"],
    },
    {
      id: "acl", level: "Intermedio", title: "ACL estándar numerada", device: "router", domain: "security", setup: presetLan,
      topo: "Bloquear al host 172.16.5.10 hacia la LAN 192.168.10.0/24 y permitir todo lo demás.",
      brief: "Las ACL estándar (1-99, 1300-1999) filtran solo por <b>origen</b>, así que se colocan <b>lo más cerca posible del destino</b>. Se evalúan en orden y terminan con un <b>deny any implícito</b>: sin un permit no pasa nada.",
      goals: [
        ["ACL 10: primero deny al host 172.16.5.10", (d) => d.acls[10] && d.acls[10][0] && d.acls[10][0].action === "deny" && d.acls[10][0].ip === "172.16.5.10" && d.acls[10][0].wild === "0.0.0.0"],
        ["ACL 10: después permit any", (d) => d.acls[10] && d.acls[10].slice(1).some((e) => e.action === "permit" && e.any)],
        ["Aplícala en G0/0 en dirección <code>out</code>", (d) => iface(d, "GigabitEthernet0/0").acg.out === 10],
        ["Verifica con <code>show access-lists</code>", (d) => d.ran.has("show access-lists")],
      ],
      solution: ["enable", "conf t", "access-list 10 deny host 172.16.5.10", "access-list 10 permit any", "int g0/0", "ip access-group 10 out", "end", "show access-lists"],
    },
    {
      id: "ssh", level: "Avanzado", title: "Acceso remoto seguro por SSH", device: "router", domain: "security", setup: presetLan,
      topo: "Administrar R1 de forma remota, sin Telnet.",
      brief: "SSH necesita <b>hostname</b> distinto al de fábrica, <b>ip domain-name</b> y llaves RSA (≥ 768 bits para SSHv2). En las líneas VTY usa <b>login local</b> y <b>transport input ssh</b>.",
      goals: [
        ["Define el dominio <code>ccna.lab</code>", (d) => d.domain === "ccna.lab"],
        ["Usuario local <code>admin</code> con privilegio 15 y secret", (d) => d.users.admin && d.users.admin.priv === 15 && !!d.users.admin.secret],
        ["Genera llaves RSA de 2048 bits", (d) => d.rsa >= 2048],
        ["Fuerza SSH versión 2", (d) => d.sshVer === 2],
        ["VTY: autenticación con usuarios locales", (d) => d.lines.vty.loginLocal],
        ["VTY: solo SSH como transporte", (d) => d.lines.vty.transport === "ssh"],
      ],
      solution: ["enable", "conf t", "ip domain-name ccna.lab", "username admin privilege 15 secret Cisco123", "crypto key generate rsa modulus 2048", "ip ssh version 2", "line vty 0 4", "login local", "transport input ssh", "end"],
    },
    {
      id: "dhcp", level: "Avanzado", title: "Servidor DHCP en el router", device: "router", domain: "services", setup: presetLan,
      topo: "Los PCs de la LAN 192.168.10.0/24 deben recibir IP automáticamente.",
      brief: "Excluye primero las direcciones estáticas (gateway, servidores). Después crea el pool con <b>network</b>, <b>default-router</b> y <b>dns-server</b>. DHCP usa UDP 67 (servidor) y 68 (cliente): proceso DORA.",
      goals: [
        ["Excluye de 192.168.10.1 a 192.168.10.10", (d) => d.dhcp.excl.some((e) => e[0] === "192.168.10.1" && e[1] === "192.168.10.10")],
        ["Crea un pool para la red 192.168.10.0/24", (d) => Object.values(d.dhcp.pools).some((p) => p.network === "192.168.10.0" && p.mask === "255.255.255.0")],
        ["Gateway del pool: 192.168.10.1", (d) => Object.values(d.dhcp.pools).some((p) => p.router === "192.168.10.1")],
        ["Asigna un servidor DNS", (d) => Object.values(d.dhcp.pools).some((p) => !!p.dns)],
      ],
      solution: ["enable", "conf t", "ip dhcp excluded-address 192.168.10.1 192.168.10.10", "ip dhcp pool LAN", "network 192.168.10.0 255.255.255.0", "default-router 192.168.10.1", "dns-server 8.8.8.8", "end"],
    },
    {
      id: "nat", level: "Avanzado", title: "NAT con sobrecarga (PAT)", device: "router", domain: "services", setup: presetLan,
      topo: "Toda la LAN 192.168.10.0/24 sale a Internet con la IP de G0/1.",
      brief: "PAT traduce muchas IP privadas a una sola pública usando puertos. Necesitas: una ACL que defina a quién traducir, marcar interfaces <b>inside</b>/<b>outside</b> y la regla con <b>overload</b>.",
      goals: [
        ["ACL 1 que permita 192.168.10.0/24", (d) => d.acls[1] && d.acls[1].some((e) => e.action === "permit" && e.ip === "192.168.10.0" && e.wild === "0.0.0.255")],
        ["G0/0 como <code>ip nat inside</code>", (d) => iface(d, "GigabitEthernet0/0").natIn],
        ["G0/1 como <code>ip nat outside</code>", (d) => iface(d, "GigabitEthernet0/1").natOut],
        ["Regla PAT: lista 1 sobre G0/1 con overload", (d) => d.nat.some((x) => x.kind === "pat" && x.list === 1 && x.ifn === "GigabitEthernet0/1")],
      ],
      solution: ["enable", "conf t", "access-list 1 permit 192.168.10.0 0.0.0.255", "int g0/0", "ip nat inside", "int g0/1", "ip nat outside", "exit", "ip nat inside source list 1 interface g0/1 overload", "end"],
    },
    {
      id: "portsec", level: "Avanzado", title: "Port Security", device: "switch", domain: "security",
      setup: (d) => (d.hostname = "S1"),
      topo: "S1 Fa0/5 → escritorio de recepción: solo se permiten 2 equipos.",
      brief: "Port Security solo funciona en puertos <b>access</b> (en modo dinámico IOS rechaza el comando). Los modos de violación son: <b>shutdown</b> (err-disabled, por defecto), <b>restrict</b> (descarta y registra) y <b>protect</b> (descarta en silencio).",
      goals: [
        ["Fa0/5 en modo acceso", (d) => iface(d, "FastEthernet0/5").mode === "access"],
        ["Habilita port-security", (d) => iface(d, "FastEthernet0/5").ps.on],
        ["Máximo 2 direcciones MAC", (d) => iface(d, "FastEthernet0/5").ps.max === 2],
        ["Aprende las MAC con sticky", (d) => iface(d, "FastEthernet0/5").ps.sticky],
        ["Modo de violación restrict", (d) => iface(d, "FastEthernet0/5").ps.viol === "restrict"],
      ],
      solution: ["enable", "conf t", "int fa0/5", "switchport mode access", "switchport port-security", "switchport port-security maximum 2", "switchport port-security mac-address sticky", "switchport port-security violation restrict", "end"],
    },
    {
      id: "link2", level: "Multi-equipo", title: "R1 ⇄ R2: enlace y rutas estáticas", device: "router", domain: "connectivity",
      devices: [
        { name: "R1", setup: (d) => { d.hostname = "R1"; Object.assign(iface(d, "GigabitEthernet0/0"), { ip: "192.168.10.1", mask: "255.255.255.0", shut: false, desc: "LAN-R1" }); } },
        { name: "R2", setup: (d) => { d.hostname = "R2"; Object.assign(iface(d, "GigabitEthernet0/0"), { ip: "192.168.20.1", mask: "255.255.255.0", shut: false, desc: "LAN-R2" }); } },
      ],
      links: [["R1", "GigabitEthernet0/1", "R2", "GigabitEthernet0/1"]],
      topo: "R1 G0/1 ⇄ G0/1 R2 (10.0.0.0/30). LAN de R1: 192.168.10.0/24 · LAN de R2: 192.168.20.0/24. Cambia de consola con las pestañas.",
      brief: "Un enlace solo sube cuando <b>ambos extremos</b> tienen <b>no shutdown</b>. Las rutas estáticas deben existir <b>en los dos sentidos</b>: si R2 no sabe volver a 10.0.0.1 o a la LAN de R1, el ping falla aunque R1 tenga su ruta.",
      goals: [
        ["R1 G0/1: <code>10.0.0.1/30</code> y encendida", (d, D) => ipIs(D.R1, "GigabitEthernet0/1", "10.0.0.1", "255.255.255.252") && up(D.R1, "GigabitEthernet0/1")],
        ["R2 G0/1: <code>10.0.0.2/30</code> y encendida", (d, D) => ipIs(D.R2, "GigabitEthernet0/1", "10.0.0.2", "255.255.255.252") && up(D.R2, "GigabitEthernet0/1")],
        ["El enlace está up/up en ambos lados", (d, D) => lineUp(D.R1, "GigabitEthernet0/1") && !!D.R1.ifaces["GigabitEthernet0/1"].ip && !!D.R2.ifaces["GigabitEthernet0/1"].ip],
        ["R1: ruta estática a 192.168.20.0/24 vía 10.0.0.2", (d, D) => D.R1.routes.some((r) => r.net === "192.168.20.0" && r.mask === "255.255.255.0" && r.nh === "10.0.0.2")],
        ["R2: ruta estática a 192.168.10.0/24 vía 10.0.0.1", (d, D) => D.R2.routes.some((r) => r.net === "192.168.10.0" && r.mask === "255.255.255.0" && r.nh === "10.0.0.1")],
        ["Ping exitoso desde R1 a 192.168.20.1", (d, D) => !!(D.R1.pingOk && D.R1.pingOk.has("192.168.20.1"))],
      ],
      solution: ["R1:", "enable", "conf t", "int g0/1", "ip address 10.0.0.1 255.255.255.252", "no shutdown", "exit", "ip route 192.168.20.0 255.255.255.0 10.0.0.2", "end",
        "R2:", "enable", "conf t", "int g0/1", "ip address 10.0.0.2 255.255.255.252", "no shutdown", "exit", "ip route 192.168.10.0 255.255.255.0 10.0.0.1", "end",
        "R1:", "ping 192.168.20.1"],
    },
    {
      id: "ospf2", level: "Multi-equipo", title: "R1 ⇄ R2: vecindad OSPF", device: "router", domain: "connectivity",
      devices: [
        { name: "R1", setup: (d) => { presetLan(d); } },
        { name: "R2", setup: (d) => {
          d.hostname = "R2";
          Object.assign(iface(d, "GigabitEthernet0/0"), { ip: "192.168.20.1", mask: "255.255.255.0", shut: false, desc: "LAN-R2" });
          Object.assign(iface(d, "GigabitEthernet0/1"), { ip: "10.0.0.2", mask: "255.255.255.252", shut: false, desc: "WAN-R1" });
        } },
      ],
      links: [["R1", "GigabitEthernet0/1", "R2", "GigabitEthernet0/1"]],
      topo: "R1 (LAN 192.168.10.0/24) ⇄ R2 (LAN 192.168.20.0/24) por 10.0.0.0/30. Interfaces ya configuradas.",
      brief: "Para ser vecinos OSPF deben coincidir <b>área</b>, <b>subred/máscara</b> y temporizadores Hello/Dead, y la interfaz no puede ser <b>pasiva</b>. Revisa con <b>show ip ospf neighbor</b> (estado FULL) y busca rutas <b>O</b> en <b>show ip route</b>.",
      goals: [
        ["R1: OSPF 1 con su LAN y el enlace en el área 0", (d, D) => ospfArea(D.R1, "192.168.10.1") === 0 && ospfArea(D.R1, "10.0.0.1") === 0],
        ["R2: OSPF 1 con su LAN y el enlace en el área 0", (d, D) => ospfArea(D.R2, "192.168.20.1") === 0 && ospfArea(D.R2, "10.0.0.2") === 0],
        ["Router IDs 1.1.1.1 (R1) y 2.2.2.2 (R2)", (d, D) => routerId(D.R1) === "1.1.1.1" && routerId(D.R2) === "2.2.2.2"],
        ["G0/0 pasiva en ambos routers", (d, D) => D.R1.ospf && D.R2.ospf && D.R1.ospf.passive.includes("GigabitEthernet0/0") && D.R2.ospf.passive.includes("GigabitEthernet0/0")],
        ["Vecindad FULL (verifica con <code>show ip ospf neighbor</code>)", (d, D) => ospfNeighbors(D.R1).length > 0 && (D.R1.ran.has("show ip ospf neighbor") || D.R2.ran.has("show ip ospf neighbor"))],
        ["R1 aprende 192.168.20.0/24 como ruta O", (d, D) => ospfRoutes(D.R1).some((r) => r.net === "192.168.20.0" && r.len === 24)],
        ["Ping exitoso desde R1 a 192.168.20.1", (d, D) => !!(D.R1.pingOk && D.R1.pingOk.has("192.168.20.1"))],
      ],
      solution: ["R1:", "enable", "conf t", "router ospf 1", "router-id 1.1.1.1", "network 192.168.10.0 0.0.0.255 area 0", "network 10.0.0.0 0.0.0.3 area 0", "passive-interface g0/0", "end",
        "R2:", "enable", "conf t", "router ospf 1", "router-id 2.2.2.2", "network 192.168.20.0 0.0.0.255 area 0", "network 10.0.0.0 0.0.0.3 area 0", "passive-interface g0/0", "end",
        "R1:", "show ip ospf neighbor", "show ip route", "ping 192.168.20.1"],
    },
    {
      id: "free-2", level: "Libre", title: "Sandbox: R1 ⇄ R2", device: "router", domain: "connectivity",
      devices: [{ name: "R1", setup: (d) => (d.hostname = "R1") }, { name: "R2", setup: (d) => (d.hostname = "R2") }],
      links: [["R1", "GigabitEthernet0/1", "R2", "GigabitEthernet0/1"], ["R1", "Serial0/0/0", "R2", "Serial0/0/0"]],
      topo: "Dos routers de fábrica: G0/1 ⇄ G0/1 y S0/0/0 ⇄ S0/0/0.", brief: "Arma tu propia topología: direccionamiento, estáticas, OSPF… Cambia de equipo con las pestañas.", goals: [], solution: [],
    },
    { id: "free-r", level: "Libre", title: "Sandbox: Router", device: "router", domain: "connectivity", topo: "Cisco 2911 de fábrica.", brief: "Practica lo que quieras. Escribe <b>?</b> en cualquier momento para ver los comandos disponibles.", goals: [], solution: [] },
    { id: "free-s", level: "Libre", title: "Sandbox: Switch", device: "switch", domain: "access", topo: "Catalyst 2960 de fábrica.", brief: "Practica lo que quieras. Escribe <b>?</b> en cualquier momento para ver los comandos disponibles.", goals: [], solution: [] },
  ];

  /* ---------------- Lab builder (one or several linked devices) ---------------- */
  function buildLab(m) {
    const specs = m.devices || [{ name: m.device === "switch" ? "S1" : "R1", kind: m.device, setup: m.setup }];
    const devs = {}, sims = {}, names = [];
    specs.forEach((s) => {
      const d = makeDevice(s.kind || m.device);
      if (s.setup) s.setup(d);
      devs[s.name] = d;
      names.push(s.name);
    });
    if (m.links) {
      const world = names.map((n) => devs[n]);
      world.forEach((d) => { d.world = world; d.links = {}; });
      m.links.forEach(([a, ai, b, bi]) => {
        devs[a].links[ai] = { peer: devs[b], pifn: bi };
        devs[b].links[bi] = { peer: devs[a], pifn: ai };
      });
    }
    names.forEach((n) => (sims[n] = createSim(devs[n])));
    return { names, devs, sims, check: (f) => !!f(devs[names[0]], devs) };
  }

  /** Snapshot of link states and OSPF neighbors, to print console events on every device. */
  function snapshot(lab) {
    const s = {};
    lab.names.forEach((n) => {
      const d = lab.devs[n];
      s[n] = {
        lines: Object.fromEntries(Object.keys(d.links || {}).map((i) => [i, lineUp(d, i)])),
        nbrs: Object.fromEntries(ospfNeighbors(d).map((x) => [x.rid + "|" + x.ifn, x])),
      };
    });
    return s;
  }
  function diffEvents(lab, before, after) {
    const ev = {};
    lab.names.forEach((n) => {
      const out = (ev[n] = []);
      const b = before[n], a = after[n];
      Object.keys(a.lines).forEach((i) => {
        if (b.lines[i] === a.lines[i] || lab.devs[n].ifaces[i].shut) return;
        out.push({ t: `%LINK-5-CHANGED: Interface ${i}, changed state to ${a.lines[i] ? "up" : "down"}`, cls: "log" });
        out.push({ t: `%LINEPROTO-5-UPDOWN: Line protocol on Interface ${i}, changed state to ${a.lines[i] ? "up" : "down"}`, cls: "log" });
      });
      const pid = lab.devs[n].ospf ? lab.devs[n].ospf.pid : 1;
      Object.keys(a.nbrs).filter((k) => !b.nbrs[k]).forEach((k) =>
        out.push({ t: `%OSPF-5-ADJCHG: Process ${pid}, Nbr ${a.nbrs[k].rid} on ${a.nbrs[k].ifn} from LOADING to FULL, Loading Done`, cls: "log" })
      );
      Object.keys(b.nbrs).filter((k) => !a.nbrs[k]).forEach((k) =>
        out.push({ t: `%OSPF-5-ADJCHG: Process ${pid}, Nbr ${b.nbrs[k].rid} on ${b.nbrs[k].ifn} from FULL to DOWN, Neighbor Down: Interface down or detached`, cls: "log" })
      );
    });
    return ev;
  }

  /* ---------------- View ---------------- */
  App.view("cli", function (host, params) {
    const st = App.state.cli || (App.state.cli = { done: {} });
    let mission = MISSIONS.find((m) => m.id === params[0]) || MISSIONS.find((m) => !st.done[m.id] && m.goals.length) || MISSIONS[0];
    let lab, active, buffers, histIdx, hintCount, showSol;
    const sim = () => lab.sims[active];

    const bootBanner = (kind, name) => [
      { t: kind === "router" ? "System Bootstrap, Version 15.1(4)M4, RELEASE SOFTWARE (fc1)" : "Boot Sector Filesystem (bs:) installed, fsid: 3", cls: "dim" },
      { t: `${kind === "router" ? "Cisco CISCO2911/K9" : "Cisco WS-C2960-24TT-L"} (${name}) — laboratorio simulado CCNA Prep Hub`, cls: "dim" },
      { t: "", cls: "" },
      { t: "Press RETURN to get started!", cls: "dim" },
      { t: "", cls: "" },
    ];

    function boot() {
      lab = buildLab(mission);
      active = lab.names[0];
      buffers = {};
      lab.names.forEach((n) => (buffers[n] = bootBanner(lab.devs[n].kind, n)));
      histIdx = -1;
      hintCount = 0;
      showSol = false;
    }

    const completed = () => mission.goals.length && mission.goals.every(([, f]) => lab.check(f));
    const devLabel = (n) => (lab.devs[n].kind === "switch" ? `${n} · Catalyst 2960` : `${n} · ISR 2911`);

    function renderShell() {
      const doneCount = MISSIONS.filter((m) => m.goals.length && st.done[m.id]).length;
      const total = MISSIONS.filter((m) => m.goals.length).length;
      const multi = lab.names.length > 1;
      host.innerHTML = `
        <div class="page-head">
          <div>
            <div class="eyebrow">Laboratorio práctico · Cisco IOS</div>
            <h1>Terminal IOS</h1>
            <p>Configura routers y switches como en el examen: modos, abreviaturas, <span class="kbd">?</span> y <span class="kbd">Tab</span> funcionan igual que en un equipo real.</p>
          </div>
          <div class="row">
            <span class="pill success" id="cliCounter" style="padding:8px 14px;font-size:.85rem">${App.icon("trophy")} ${doneCount}/${total} misiones completadas</span>
          </div>
        </div>
        <div class="cli-layout">
          <aside class="mission-list" id="missionList">
            ${MISSIONS.map((m) => {
              const dm = App.domain(m.domain);
              const kind = m.devices ? "R1 ⇄ R2" : m.device === "switch" ? "Switch" : "Router";
              return `<button class="mission ${m.id === mission.id ? "active" : ""} ${st.done[m.id] ? "done" : ""}" data-m="${m.id}" style="--c:${dm ? dm.color : "var(--accent)"}">
                <span class="mission-ico">${st.done[m.id] ? App.icon("check") : App.icon(m.devices ? "subnet" : m.device === "switch" ? "layers" : "terminal")}</span>
                <span class="mission-txt"><strong>${App.esc(m.title)}</strong><small>${m.level} · ${kind}</small></span>
              </button>`;
            }).join("")}
          </aside>
          <section class="cli-main">
            <div class="terminal" id="term">
              <div class="term-bar">
                <i></i><i></i><i></i>
                ${multi
                  ? `<div class="term-tabs">${lab.names.map((n) => `<button class="term-tab ${n === active ? "active" : ""}" data-dev="${n}">${App.icon("terminal")} ${n}</button>`).join("")}</div>
                     <span class="term-title">${App.esc(mission.title)}</span>`
                  : `<span>${App.icon("terminal")} ${App.esc(mission.title)} — consola ${devLabel(active)}</span>`}
                <button class="term-btn" id="btnReset" title="Reiniciar laboratorio">${App.icon("refresh")}</button>
              </div>
              <div class="term-body" id="termBody">
                <pre id="termOut"></pre>
                <div class="term-input"><span id="termPrompt"></span><input id="termIn" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Línea de comandos IOS"></div>
              </div>
            </div>
            <div class="cli-tips small muted">
              <span><span class="kbd">?</span> ayuda</span><span><span class="kbd">Tab</span> autocompletar</span>
              <span><span class="kbd">↑</span><span class="kbd">↓</span> historial</span><span><span class="kbd">Ctrl</span>+<span class="kbd">Z</span> end</span>
              ${multi ? `<span><span class="kbd">Alt</span>+<span class="kbd">1</span>/<span class="kbd">2</span> cambiar de equipo</span>` : ""}
              <span>Abreviaturas: <code>conf t</code>, <code>int g0/0</code>, <code>no shut</code>, <code>sh ip int br</code></span>
            </div>
            <div class="grid grid-2" style="margin-top:18px">
              <div class="card" id="goalsCard"></div>
              <div class="card" id="infoCard"></div>
            </div>
          </section>
        </div>`;
      App.$$(".mission", host).forEach((b) =>
        b.addEventListener("click", () => {
          mission = MISSIONS.find((m) => m.id === b.dataset.m);
          history.replaceState(null, "", "#cli/" + mission.id);
          boot();
          renderShell();
        })
      );
      App.$$(".term-tab", host).forEach((b) => b.addEventListener("click", () => switchTo(b.dataset.dev)));
      App.$("#btnReset", host).addEventListener("click", () => { boot(); renderShell(); App.toast("Laboratorio reiniciado a su configuración inicial."); });
      const inp = App.$("#termIn", host);
      App.$("#termBody", host).addEventListener("click", () => { if (!window.getSelection().toString()) inp.focus(); });
      inp.addEventListener("keydown", onKey);
      paintTerm();
      paintGoals();
      paintInfo();
      inp.focus({ preventScroll: true });
    }

    function switchTo(n) {
      if (!lab.devs[n] || n === active) return;
      active = n;
      histIdx = -1;
      App.$$(".term-tab", host).forEach((b) => b.classList.toggle("active", b.dataset.dev === n));
      paintTerm();
      App.$("#termIn", host).focus();
    }

    function paintTerm() {
      const pre = App.$("#termOut", host);
      if (!pre) return;
      if (buffers[active].length > 600) buffers[active] = buffers[active].slice(-500);
      pre.innerHTML = buffers[active].map((l) => `<span class="tl ${l.cls || ""}">${App.esc(l.t) || " "}</span>`).join("\n");
      App.$("#termPrompt", host).textContent = sim().prompt();
      const inp = App.$("#termIn", host);
      inp.type = sim().pending && sim().pending.secret ? "password" : "text";
      const body = App.$("#termBody", host);
      body.scrollTop = body.scrollHeight;
      App.$$(".term-tab", host).forEach((b) => b.classList.remove("unread"));
    }

    function paintGoals() {
      const el = App.$("#goalsCard", host);
      if (!mission.goals.length) {
        const sw = lab.names.some((n) => lab.devs[n].kind === "switch");
        el.innerHTML = `<div class="card-title"><h3>${App.icon("sparkles")} Modo libre</h3></div>
          <p class="small muted">Sin objetivos: explora comandos, prueba errores a propósito y revisa <code>show running-config</code>.</p>
          <div class="cli-cheat">${["show running-config", "show ip interface brief", "show ip route", "show ip ospf neighbor", "show vlan brief", "show interfaces trunk", "show access-lists"].filter((c) => (sw ? !/ospf/.test(c) : !/vlan|trunk/.test(c))).map((c) => `<button class="chip cmd" data-cmd="${c}">${c}</button>`).join("")}</div>`;
      } else {
        const res = mission.goals.map(([, f]) => lab.check(f));
        const n = res.filter(Boolean).length;
        const pct = Math.round((n / res.length) * 100);
        el.innerHTML = `
          <div class="card-title"><h3>${App.icon("target")} Objetivos</h3><span class="pill ${n === res.length ? "success" : ""}">${n}/${res.length}</span></div>
          <div class="bar" style="margin-bottom:14px"><span style="width:${pct}%"></span></div>
          <ul class="goal-list">${mission.goals.map(([t], k) => `<li class="${res[k] ? "ok" : ""}"><span class="gchk">${res[k] ? App.icon("check") : ""}</span><span>${t}</span></li>`).join("")}</ul>`;
      }
      App.$$(".chip.cmd", el).forEach((c) => c.addEventListener("click", () => { App.$("#termIn", host).value = c.dataset.cmd; App.$("#termIn", host).focus(); }));
    }

    function paintInfo() {
      const el = App.$("#infoCard", host);
      const sol = mission.solution;
      const steps = sol.filter((c) => !/^R\d:$/.test(c)).length;
      // Hints reveal commands one by one; device headers ("R1:") come along for free.
      const shown = [];
      let cmds = 0;
      for (const c of sol) {
        if (/^R\d:$/.test(c)) { if (showSol || cmds < hintCount) shown.push("! ── en " + c.slice(0, -1) + " ──"); continue; }
        if (!showSol && cmds >= hintCount) break;
        shown.push(c);
        cmds++;
      }
      el.innerHTML = `
        <div class="card-title"><h3>${App.icon("brain")} Contexto</h3>${App.domainPill(mission.domain)}</div>
        <p class="small" style="margin-bottom:8px"><strong>Topología:</strong> ${App.esc(mission.topo)}</p>
        <p class="small muted" style="line-height:1.6">${mission.brief}</p>
        ${sol.length ? `
          <div class="divider"></div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn btn-sm" id="btnHint" ${hintCount >= steps || showSol ? "disabled" : ""}>${App.icon("sparkles")} Pista (${Math.min(hintCount, steps)}/${steps})</button>
            <button class="btn btn-sm btn-ghost" id="btnSol">${App.icon("eye")} ${showSol ? "Ocultar" : "Ver"} solución</button>
          </div>
          ${showSol || hintCount ? `<pre class="sol">${shown.map((c) => App.esc(c)).join("\n")}</pre>` : ""}` : ""}`;
      const h = App.$("#btnHint", el), s = App.$("#btnSol", el);
      if (h) h.addEventListener("click", () => { hintCount++; paintInfo(); });
      if (s) s.addEventListener("click", () => { showSol = !showSol; paintInfo(); });
    }

    /** Run something on the active device and propagate link/OSPF events to every console. */
    function run(fn) {
      const before = snapshot(lab);
      buffers[active].push(...fn());
      const ev = diffEvents(lab, before, snapshot(lab));
      lab.names.forEach((n) => {
        if (!ev[n].length) return;
        buffers[n].push(...ev[n]);
        if (n !== active) { const tab = App.$(`.term-tab[data-dev="${n}"]`, host); if (tab) tab.classList.add("unread"); }
      });
    }

    function afterCommand() {
      paintTerm();
      const wasDone = !!st.done[mission.id];
      paintGoals();
      if (!wasDone && completed()) {
        st.done[mission.id] = Date.now();
        App.bumpActivity(3);
        buffers[active].push({ t: "", cls: "" }, { t: "★ ¡Misión completada! Todos los objetivos se cumplen.", cls: "win" }, { t: "", cls: "" });
        paintTerm();
        App.toast("🎉 ¡Misión completada: " + mission.title + "!");
        const btn = App.$(`.mission[data-m="${mission.id}"]`, host);
        if (btn) { btn.classList.add("done"); App.$(".mission-ico", btn).innerHTML = App.icon("check"); }
        const counter = App.$("#cliCounter", host);
        if (counter) counter.innerHTML = `${App.icon("trophy")} ${MISSIONS.filter((m) => m.goals.length && st.done[m.id]).length}/${MISSIONS.filter((m) => m.goals.length).length} misiones completadas`;
      }
    }

    function onKey(e) {
      const inp = e.target;
      const s = sim();
      if (e.altKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        switchTo(lab.names[+e.key - 1]);
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const v = inp.value;
        inp.value = "";
        histIdx = -1;
        const wasPending = !!s.pending;
        run(() => s.exec(v));
        if (!wasPending && /^\s*p(i(n(g)?)?)?\s+\d/i.test(v)) s.d.ranPing = true;
        afterCommand();
      } else if (e.key === "?" && !s.pending) {
        e.preventDefault();
        buffers[active].push(...s.help(inp.value));
        paintTerm();
      } else if (e.key === "Tab") {
        e.preventDefault();
        if (!s.pending) inp.value = s.complete(inp.value);
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        if (s.pending) return;
        e.preventDefault();
        const h = s.history;
        if (!h.length) return;
        if (e.key === "ArrowUp") histIdx = histIdx < 0 ? h.length - 1 : Math.max(0, histIdx - 1);
        else histIdx = histIdx < 0 ? -1 : histIdx + 1 >= h.length ? -1 : histIdx + 1;
        inp.value = histIdx < 0 ? "" : h[histIdx];
      } else if ((e.key === "z" || e.key === "Z") && e.ctrlKey) {
        e.preventDefault();
        inp.value = "";
        run(() => s.ctrlZ());
        afterCommand();
      } else if ((e.key === "c" || e.key === "C") && e.ctrlKey && !window.getSelection().toString()) {
        e.preventDefault();
        inp.value = "";
        if (s.pending) s.pending = null;
        buffers[active].push({ t: s.prompt() + "^C", cls: "echo" });
        paintTerm();
      }
    }

    boot();
    renderShell();
  });

  /* expose for tests / dashboard */
  App.CLI = { MISSIONS, makeDevice, createSim, buildLab };
})();
