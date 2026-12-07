/* ==========================================================================
   CCNA Prep Hub - View: Exam (Pearson VUE Simulation)
   120 min countdown, 100 blueprint-weighted questions, question grid navigator,
   flag for review, Boson-style scoring (1:1 %, no partial credit, 85% target) with an
   estimated Cisco 300-1000 score, custom exam builder, filtered review, history.
   ========================================================================== */
(function () {
  "use strict";
  const App = window.App;

  App.view("exam", function (host) {
    let examActive = false;
    let questions = [];
    let userAnswers = {}; // qid -> Set(keys) or { idx: rightVal }
    let flagged = new Set();
    let currentIndex = 0;
    let timeLeft = App.EXAM.minutes * 60; // 120 min in seconds
    let timerId = null;
    let examFinished = false;
    let examResult = null;
    let reviewMode = false;
    let startedAt = 0;

    /* Custom exam builder (Boson-style "custom exam"): domains, size, question source, timer. */
    const cfg = { domains: new Set(App.DOMAINS.map((d) => d.id)), count: 100, source: "all", timed: true };
    let reviewFilter = "all"; // all | wrong | flagged | blank
    let isFull = true;
    let isCustom = false;
    let timedRun = true;

    function poolFor(c) {
      let pool = App.questions.filter((q) => c.domains.has(q.domain));
      const at = App.state.attempts;
      if (c.source === "unseen") pool = pool.filter((q) => !at[q.id]);
      else if (c.source === "wrong") pool = pool.filter((q) => at[q.id] && at[q.id].everWrong);
      return pool;
    }

    function startExam(count = 100, c = null) {
      const conf = c || { domains: new Set(App.DOMAINS.map((d) => d.id)), count, source: "all", timed: true };
      isFull = !c && count === 100;
      isCustom = !!c;
      timedRun = conf.timed;
      const pool = poolFor(conf);
      if (!pool.length) return App.toast("No hay preguntas que cumplan con esos filtros.");
      questions = App.pickWeighted(pool, Math.min(conf.count, pool.length));
      userAnswers = {};
      flagged = new Set();
      currentIndex = 0;
      reviewFilter = "all";
      timeLeft = Math.round((App.EXAM.minutes * 60 * questions.length) / 100);
      startedAt = Date.now();
      examActive = true;
      examFinished = false;
      examResult = null;
      reviewMode = false;

      if (timerId) clearInterval(timerId);
      timerId = setInterval(() => {
        const el = App.$("#examTimer");
        if (!timedRun) {
          if (el) el.innerHTML = `${App.icon("clock")} ${App.fmtTime(Math.round((Date.now() - startedAt) / 1000))}`;
          return;
        }
        timeLeft--;
        if (el) {
          el.innerHTML = `${App.icon("clock")} ${App.fmtTime(timeLeft)}`;
          if (timeLeft <= 300) el.classList.add("low");
        }
        if (timeLeft <= 0) {
          clearInterval(timerId);
          finishExam();
        }
      }, 1000);

      renderExamUI();
    }

    function renderStartScreen() {
      host.innerHTML = `
        <div class="page-head">
          <div>
            <div class="eyebrow">Simulador Oficial</div>
            <h1>Simulador de Examen CCNA 200-301</h1>
            <p>Experiencia de prueba idéntica a Pearson VUE para evaluar tu preparación real.</p>
          </div>
        </div>

        <div class="grid grid-2" style="max-width: 1040px; margin: 0 auto;">
          <div class="card">
            <div class="card-title">
              <h3>${App.icon("exam")} Condiciones del Examen</h3>
            </div>
            <ul style="padding-left: 20px; line-height: 1.8; color: var(--text-1); margin-bottom: 18px;">
              <li><b>100 preguntas</b> seleccionadas por ponderación oficial del blueprint.</li>
              <li><b>120 minutos</b> de tiempo límite sin pausas.</li>
              <li>Opción múltiple y arrastrar/soltar. Puedes marcar preguntas con bandera para revisarlas.</li>
            </ul>

            <div class="score-method">
              <strong>${App.icon("target")} Cómo se califica (referencia Boson ExSim-Max)</strong>
              <ul>
                <li><b>Porcentaje 1:1</b> de preguntas correctas.</li>
                <li><b>Sin crédito parcial:</b> en múltiple respuesta y drag &amp; drop debes acertar todo.</li>
                <li><b>Meta: ≥ 85%</b> en exámenes que no hayas visto antes.</li>
                <li>Mostramos también un <b>estimado en escala Cisco 300–1000</b>, donde 85% ≈ 825 (la cifra de corte comúnmente citada; Cisco no publica la oficial).</li>
              </ul>
            </div>

            <div class="row" style="gap: 14px; margin-top: 20px;">
              <button class="btn btn-primary btn-lg" id="btnStartFull">
                ${App.icon("play")} Examen completo (100 · 120 min)
              </button>
              <button class="btn btn-lg" id="btnStartQuick">
                Express (30 · 36 min)
              </button>
            </div>
          </div>

          <div class="card" id="builderCard"></div>
        </div>
        ${renderHistory()}
      `;

      App.$("#btnStartFull").addEventListener("click", () => startExam(100));
      App.$("#btnStartQuick").addEventListener("click", () => startExam(30));
      paintBuilder();
    }

    function paintBuilder() {
      const el = App.$("#builderCard", host);
      if (!el) return;
      const avail = poolFor(cfg).length;
      const n = Math.min(cfg.count, avail);
      const mins = Math.round((App.EXAM.minutes * n) / 100);
      el.innerHTML = `
        <div class="card-title">
          <h3>${App.icon("sparkles")} Examen personalizado</h3>
          <span class="small muted">${avail} preguntas disponibles</span>
        </div>
        <div class="builder-label">Dominios</div>
        <div class="row" style="gap: 8px; margin-bottom: 16px;">
          ${App.DOMAINS.map((d) => `<button class="chip ${cfg.domains.has(d.id) ? "active" : ""}" data-dom="${d.id}" style="--c:${d.color}"><span class="dot"></span>${App.esc(d.es || d.name)} <span class="muted" style="font-weight:600">${Math.round(d.weight * 100)}%</span></button>`).join("")}
        </div>
        <div class="builder-label">Número de preguntas</div>
        <div class="segmented" style="margin-bottom: 16px;">
          ${[10, 30, 50, 100].map((c) => `<button class="${cfg.count === c ? "active" : ""}" data-count="${c}">${c}</button>`).join("")}
        </div>
        <div class="builder-label">Origen de las preguntas</div>
        <div class="segmented" style="margin-bottom: 16px;">
          ${[["all", "Todas"], ["unseen", "No vistas"], ["wrong", "Falladas alguna vez"]].map(([k, t]) => `<button class="${cfg.source === k ? "active" : ""}" data-src="${k}">${t}</button>`).join("")}
        </div>
        <label class="row" style="gap: 10px; cursor: pointer; margin-bottom: 18px;">
          <input type="checkbox" id="cfgTimed" ${cfg.timed ? "checked" : ""} style="width:18px;height:18px;accent-color:var(--accent)">
          <span>Con tiempo límite ${cfg.timed ? `<b>(${mins} min)</b>` : `<span class="muted">(cronómetro libre)</span>`}</span>
        </label>
        <button class="btn btn-primary" id="btnStartCustom" ${n ? "" : "disabled"} style="width: 100%;">
          ${App.icon("play")} Iniciar examen personalizado (${n} preguntas)
        </button>`;
      App.$$("[data-dom]", el).forEach((b) => b.addEventListener("click", () => {
        const id = b.dataset.dom;
        if (cfg.domains.has(id)) { if (cfg.domains.size > 1) cfg.domains.delete(id); }
        else cfg.domains.add(id);
        paintBuilder();
      }));
      App.$$("[data-count]", el).forEach((b) => b.addEventListener("click", () => { cfg.count = +b.dataset.count; paintBuilder(); }));
      App.$$("[data-src]", el).forEach((b) => b.addEventListener("click", () => { cfg.source = b.dataset.src; paintBuilder(); }));
      App.$("#cfgTimed", el).addEventListener("change", (e) => { cfg.timed = e.target.checked; paintBuilder(); });
      App.$("#btnStartCustom", el).addEventListener("click", () => startExam(cfg.count, { ...cfg, domains: new Set(cfg.domains) }));
    }

    function renderHistory() {
      const ex = App.state.exams.slice(-8).reverse();
      if (!ex.length) return "";
      return `
        <div class="card" style="max-width: 1040px; margin: 22px auto 0;">
          <div class="card-title">
            <h3>${App.icon("trophy")} Historial de simulacros</h3>
            <span class="small muted">Meta: ≥ ${Math.round(App.PASS_PCT * 100)}% de aciertos</span>
          </div>
          <table class="table">
            <thead><tr><th>Fecha</th><th>Tipo</th><th>Aciertos</th><th>%</th><th>Escala Cisco (est.)</th><th>Resultado</th></tr></thead>
            <tbody>
              ${ex.map((e) => {
                const pct = e.total ? e.correct / e.total : 0;
                const ok = pct >= App.PASS_PCT;
                return `<tr>
                  <td>${App.fmtDate(e.date)}</td>
                  <td>${e.custom ? "Personalizado" : e.total >= 100 ? "Completo" : "Express"}</td>
                  <td class="mono">${e.correct}/${e.total}</td>
                  <td class="mono"><b>${Math.round(pct * 100)}%</b></td>
                  <td class="mono">${App.scaled(pct)}</td>
                  <td><span class="pill ${ok ? "success" : "danger"}">${ok ? "Meta alcanzada" : "Por debajo"}</span></td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>`;
    }

    function renderExamUI() {
      const q = questions[currentIndex];
      const isFlagged = flagged.has(q.id);
      const isAnswered = isQuestionAnswered(q);

      host.innerHTML = `
        <div class="runner">
          <div>
            <div class="runner-top">
              <div class="row">
                <span class="pill" style="font-family: var(--mono); font-weight: 700; font-size: 0.88rem;">
                  Pregunta ${currentIndex + 1} de ${questions.length}
                </span>
                ${App.domainPill(q.domain)}
                <span class="pill">${q.type === "drag-drop" ? "Drag & Drop" : App.isMulti(q) ? "Múltiple respuesta" : "Opción única"}</span>
              </div>

              <div class="row">
                ${reviewMode ? "" : `<div class="timer ${timedRun && timeLeft <= 300 ? "low" : ""}" id="examTimer">
                  ${App.icon("clock")} ${App.fmtTime(timedRun ? timeLeft : Math.round((Date.now() - startedAt) / 1000))}
                </div>`}
                ${reviewMode ? "" : `<button class="btn btn-sm ${isFlagged ? "is-on" : ""}" id="btnExamFlag">
                  ${App.icon("flag")} ${isFlagged ? "Marcada" : "Marcar para revisión"}
                </button>`}
              </div>
            </div>

            <div class="card q-card">
              <div class="q-text">${App.esc(q.question)}</div>

              ${
                q.needsExhibit && !q.image
                  ? `
                <div class="exhibit-missing">
                  ${App.icon("image", 'style="width: 16px; height: 16px; vertical-align: -2px;"')}
                  Esta pregunta hace referencia a una topología o salida de comando (exhibit).
                </div>
              `
                  : ""
              }

              ${
                q.image
                  ? `
                <div class="exhibit" onclick="App.lightbox('${App.esc(q.image)}')">
                  <img src="${App.esc(q.image)}" alt="Exhibit">
                  <span class="exhibit-tag">Clic para ampliar</span>
                </div>
              `
                  : ""
              }

              ${
                q.type === "drag-drop"
                  ? renderExamDragDrop(q)
                  : renderExamOptions(q)
              }

              ${
                reviewMode
                  ? `
                <div class="feedback ${isQuestionCorrect(q) ? "ok" : "bad"}">
                  <h4>
                    ${isQuestionCorrect(q) ? App.icon("check") : App.icon("x")}
                    ${isQuestionCorrect(q) ? "Respuesta correcta" : isQuestionAnswered(q) ? "Respuesta incorrecta" : "Sin responder"}
                  </h4>
                  ${q.type !== "drag-drop" ? `
                  <div class="answer-compare">
                    <span>Tu respuesta: <b>${userAnswers[q.id] && userAnswers[q.id].size ? [...userAnswers[q.id]].sort().join(", ") : "—"}</b></span>
                    <span>Correcta: <b style="color: var(--success);">${(q.answer || []).join(", ")}</b></span>
                    ${App.isMulti(q) && !isQuestionCorrect(q) && isQuestionAnswered(q) ? `<span class="muted">Sin crédito parcial: había que acertar las ${q.answer.length}.</span>` : ""}
                  </div>` : (!isQuestionCorrect(q) ? `<div class="answer-compare"><span class="muted">Sin crédito parcial: todos los pares deben coincidir.</span></div>` : "")}
                  <p>${App.richText(q.explanation || "Sin explicación registrada.")}</p>
                </div>
              `
                  : ""
              }

              <div class="q-actions">
                <button class="btn" id="btnExamPrev" ${(reviewMode ? nextVisible(-1) == null : currentIndex === 0) ? "disabled" : ""}>
                  ${App.icon("arrowL")} Anterior
                </button>

                <div class="row">
                  ${
                    reviewMode
                      ? (nextVisible(1) != null ? `<button class="btn btn-primary" id="btnExamNext">Siguiente ${App.icon("arrowR")}</button>` : "")
                      : currentIndex < questions.length - 1
                      ? `<button class="btn btn-primary" id="btnExamNext">Siguiente ${App.icon("arrowR")}</button>`
                      : `<button class="btn btn-primary" id="btnExamFinish">Finalizar y Calificar Examen</button>`
                  }
                </div>
              </div>
            </div>
          </div>

          <!-- Navigator Sidebar -->
          <div class="card navigator">
            <div class="card-title" style="margin-bottom: 12px;">
              <h3>${App.icon("layers")} Navegador</h3>
              <span class="small muted">${Object.keys(userAnswers).length}/${questions.length}</span>
            </div>

            ${reviewMode ? `
            <div class="row" style="gap: 6px; margin-bottom: 12px;">
              ${[["all", "Todas", questions.length], ["wrong", "Incorrectas", questions.filter((x) => !isQuestionCorrect(x)).length], ["flagged", "Marcadas", flagged.size], ["blank", "Sin responder", questions.filter((x) => !isQuestionAnswered(x)).length]]
                .map(([k, t, c]) => `<button class="chip ${reviewFilter === k ? "active" : ""}" data-rf="${k}" style="padding:5px 10px;font-size:.76rem">${t} (${c})</button>`).join("")}
            </div>` : ""}
            <div class="nav-grid">
              ${questions
                .map((item, idx) => {
                  if (reviewMode && !matchesFilter(item)) return "";
                  let cls = "nav-cell";
                  if (idx === currentIndex) cls += " current";
                  if (reviewMode) {
                    cls += isQuestionCorrect(item) ? " correct" : " wrong";
                  } else {
                    if (isQuestionAnswered(item)) cls += " answered";
                  }
                  if (flagged.has(item.id)) cls += " flagged";
                  return `<button class="${cls}" data-nav="${idx}">${idx + 1}</button>`;
                })
                .join("")}
            </div>

            <div class="legend">
              <span><i style="background: rgba(34, 211, 238, 0.2); border: 1px solid var(--accent);"></i> Respondida</span>
              <span><i style="background: var(--warning); border-radius: 50%;"></i> Marcada</span>
              <span><i style="background: rgba(148, 178, 255, 0.05); border: 1px solid var(--border);"></i> Pendiente</span>
            </div>

            ${
              !reviewMode
                ? `
              <div class="divider"></div>
              <button class="btn btn-danger btn-sm" id="btnEndExamDirect" style="width: 100%;">
                Entregar Examen Ahora
              </button>
            `
                : `
              <div class="divider"></div>
              <button class="btn btn-primary btn-sm" id="btnBackToReport" style="width: 100%;">
                Volver al Reporte de Calificación
              </button>
            `
            }
          </div>
        </div>
      `;

      attachExamEvents();
    }

    function renderExamOptions(q) {
      const multi = App.isMulti(q);
      const chosen = userAnswers[q.id] || new Set();

      if (q.type === "image-choice") {
        const letters = q.letters || Object.keys(q.options || {}) || ["A", "B", "C", "D"];
        return `
          <div style="margin-top: 18px;">
            <div class="q-hint" style="margin-bottom: 8px;">
              ${multi ? `Selecciona tus respuestas (${q.answer.length} opciones):` : "Selecciona tu respuesta:"}
            </div>
            <div class="letter-grid">
              ${letters
                .map((k) => {
                  const isSelected = chosen.has(k);
                  let cls = "option";
                  if (isSelected) cls += " selected";
                  if (reviewMode) {
                    const correct = (q.answer || []).includes(k);
                    if (correct) cls += " correct";
                    else if (isSelected) cls += " wrong";
                  }
                  return `
                    <button class="${cls}" data-key="${k}" ${reviewMode ? "disabled" : ""}>
                      <span class="key">${k}</span>
                      <span class="txt" style="font-weight: 700;">Opción ${k}</span>
                    </button>
                  `;
                })
                .join("")}
            </div>
          </div>
        `;
      }

      return `
        <div class="options">
          ${multi ? `<div class="q-hint">Selecciona todas las opciones que correspondan (${q.answer.length} opciones).</div>` : ""}
          ${Object.keys(q.options || {})
            .map((k) => {
              const text = q.options[k];
              const isSelected = chosen.has(k);
              let cls = "option";
              if (multi) cls += " multi";
              if (isSelected) cls += " selected";
              if (reviewMode) {
                const correct = (q.answer || []).includes(k);
                if (correct) cls += " correct";
                else if (isSelected) cls += " wrong";
              }
              return `
                <button class="${cls}" data-key="${k}" ${reviewMode ? "disabled" : ""}>
                  <span class="key">${k}</span>
                  <span class="txt">${App.esc(text)}</span>
                </button>
              `;
            })
            .join("")}
        </div>
      `;
    }

    function renderExamDragDrop(q) {
      const pairs = q.pairs || [];
      const rights = App.shuffle([...new Set(pairs.map((p) => p.right))]);
      const currentMap = userAnswers[q.id] || {};

      return `
        <div class="match">
          <div class="q-hint" style="margin-bottom: 6px;">Empareja los elementos:</div>
          ${pairs
            .map((p, idx) => {
              const val = currentMap[idx] || "";
              let rowCls = "match-row";
              if (reviewMode) rowCls += val === p.right ? " correct" : " wrong";
              return `
                <div class="${rowCls}">
                  <div><strong>${App.esc(p.left)}</strong></div>
                  <div>
                    <select class="input mono sel-exam-match" data-idx="${idx}" ${reviewMode ? "disabled" : ""}>
                      <option value="">-- Seleccionar --</option>
                      ${rights
                        .map(
                          (r) => `<option value="${App.esc(r)}" ${val === r ? "selected" : ""}>${App.esc(r)}</option>`
                        )
                        .join("")}
                    </select>
                  </div>
                  ${reviewMode && val !== p.right ? `<div class="fix">Correcto: <b>${App.esc(p.right)}</b></div>` : ""}
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    }

    function matchesFilter(q) {
      if (reviewFilter === "wrong") return !isQuestionCorrect(q);
      if (reviewFilter === "flagged") return flagged.has(q.id);
      if (reviewFilter === "blank") return !isQuestionAnswered(q);
      return true;
    }

    /** Next/previous question index that matches the review filter (null if none). */
    function nextVisible(dir) {
      for (let i = currentIndex + dir; i >= 0 && i < questions.length; i += dir) if (matchesFilter(questions[i])) return i;
      return null;
    }

    function isQuestionAnswered(q) {
      const a = userAnswers[q.id];
      if (!a) return false;
      if (q.type === "drag-drop") {
        return Object.keys(a).length === (q.pairs || []).length;
      }
      return a.size > 0;
    }

    function isQuestionCorrect(q) {
      const a = userAnswers[q.id];
      if (!a) return false;
      if (q.type === "drag-drop") {
        return (q.pairs || []).every((p, idx) => a[idx] === p.right);
      }
      const target = new Set(q.answer || []);
      return a.size === target.size && [...a].every((x) => target.has(x));
    }

    function attachExamEvents() {
      // Option clicks
      App.$$(".option[data-key]", host).forEach((btn) => {
        btn.addEventListener("click", () => {
          if (reviewMode) return;
          const k = btn.dataset.key;
          const q = questions[currentIndex];
          if (!userAnswers[q.id]) userAnswers[q.id] = new Set();
          const cur = userAnswers[q.id];

          if (App.isMulti(q)) {
            if (cur.has(k)) cur.delete(k);
            else cur.add(k);
          } else {
            userAnswers[q.id] = new Set([k]);
          }
          renderExamUI();
        });
      });

      // Match select
      App.$$(".sel-exam-match", host).forEach((sel) => {
        sel.addEventListener("change", (e) => {
          if (reviewMode) return;
          const q = questions[currentIndex];
          if (!userAnswers[q.id]) userAnswers[q.id] = {};
          userAnswers[q.id][parseInt(e.target.dataset.idx, 10)] = e.target.value;
          renderExamUI();
        });
      });

      // Navigation
      App.$$(".nav-cell[data-nav]", host).forEach((btn) => {
        btn.addEventListener("click", () => {
          currentIndex = parseInt(btn.dataset.nav, 10);
          renderExamUI();
        });
      });

      // Flag
      const btnFlag = App.$("#btnExamFlag", host);
      if (btnFlag) {
        btnFlag.addEventListener("click", () => {
          const q = questions[currentIndex];
          if (flagged.has(q.id)) flagged.delete(q.id);
          else flagged.add(q.id);
          renderExamUI();
        });
      }

      // Prev / Next
      const btnPrev = App.$("#btnExamPrev", host);
      if (btnPrev) {
        btnPrev.addEventListener("click", () => {
          const i = reviewMode ? nextVisible(-1) : currentIndex - 1;
          if (i != null && i >= 0) {
            currentIndex = i;
            renderExamUI();
          }
        });
      }

      const btnNext = App.$("#btnExamNext", host);
      if (btnNext) {
        btnNext.addEventListener("click", () => {
          const i = reviewMode ? nextVisible(1) : currentIndex + 1;
          if (i != null && i < questions.length) {
            currentIndex = i;
            renderExamUI();
          }
        });
      }

      // Review filters
      App.$$("[data-rf]", host).forEach((b) =>
        b.addEventListener("click", () => {
          reviewFilter = b.dataset.rf;
          if (!matchesFilter(questions[currentIndex])) {
            const first = questions.findIndex(matchesFilter);
            if (first >= 0) currentIndex = first;
          }
          renderExamUI();
        })
      );

      // Finish / End
      const btnFinish = App.$("#btnExamFinish", host);
      const btnEndDirect = App.$("#btnEndExamDirect", host);
      const handleFinish = () => {
        const unanswered = questions.length - Object.keys(userAnswers).length;
        const msg = unanswered > 0
          ? `Tienes ${unanswered} preguntas sin responder y ${flagged.size} marcadas para revisión.\n¿Deseas finalizar y calificar ahora?`
          : `Has respondido las ${questions.length} preguntas.\n¿Confirmas la entrega del examen?`;
        if (confirm(msg)) finishExam();
      };

      if (btnFinish) btnFinish.addEventListener("click", handleFinish);
      if (btnEndDirect) btnEndDirect.addEventListener("click", handleFinish);

      // Back to report
      const btnBack = App.$("#btnBackToReport", host);
      if (btnBack) btnBack.addEventListener("click", renderResultScreen);
    }

    function finishExam() {
      if (timerId) clearInterval(timerId);
      examActive = false;
      examFinished = true;

      let correctCount = 0;
      const domainBreakdown = {};
      App.DOMAINS.forEach((d) => (domainBreakdown[d.id] = { total: 0, correct: 0 }));

      questions.forEach((q) => {
        const ok = isQuestionCorrect(q);
        if (ok) correctCount++;
        App.record(q.id, ok); // saves into global stats & error bank
        if (domainBreakdown[q.domain]) {
          domainBreakdown[q.domain].total++;
          if (ok) domainBreakdown[q.domain].correct++;
        }
      });

      const total = questions.length;
      const pct = total ? correctCount / total : 0;
      const scaledScore = App.scaled(pct);
      const passed = pct >= App.PASS_PCT;
      const timeSpent = Math.round((Date.now() - startedAt) / 1000);

      examResult = {
        date: Date.now(),
        total,
        correct: correctCount,
        score: scaledScore,
        passed,
        timeSpent,
        domainBreakdown,
        custom: isCustom,
      };

      App.state.exams.push(examResult);
      App.save();
      renderResultScreen();
    }

    function renderResultScreen() {
      const res = examResult;
      const goal = Math.round(App.PASS_PCT * 100);
      const pctNum = Math.round((res.correct / res.total) * 100);
      const passed = res.correct / res.total >= App.PASS_PCT;
      const missing = Math.max(0, Math.ceil(App.PASS_PCT * res.total) - res.correct);
      host.innerHTML = `
        <div class="page-head">
          <div>
            <div class="eyebrow">Reporte de calificación</div>
            <h1>Resultado del Simulacro CCNA</h1>
            <p>Calificado como Boson ExSim-Max: porcentaje 1:1 de aciertos, sin crédito parcial, meta ≥ ${Math.round(App.PASS_PCT * 100)}%.</p>
          </div>
          <div class="row">
            <button class="btn btn-primary" id="btnReviewWrong">
              ${App.icon("x")} Revisar incorrectas (${res.total - res.correct})
            </button>
            <button class="btn" id="btnReviewAll">
              ${App.icon("search")} Revisar todas
            </button>
            <button class="btn btn-ghost" id="btnNewExam">
              ${App.icon("refresh")} Nuevo examen
            </button>
          </div>
        </div>

        <!-- Hero score -->
        <div class="card score-hero" style="margin-bottom: 24px;">
          <div class="ring" style="width: 190px; height: 190px;">
            ${App.ring(pctNum, 190, 14, passed ? "var(--success)" : "var(--danger)")}
            <div class="ring-label">
              <strong>${pctNum}%</strong>
              <span>aciertos</span>
            </div>
          </div>
          <div>
            <div class="verdict ${passed ? "pass" : "fail"}">
              ${passed ? "¡APROBADO! PASS" : "NO APROBADO &bull; FAIL"}
            </div>
            <p style="margin-top: 6px; font-size: 1.05rem; color: var(--text-1);">
              ${
                passed
                  ? `¡Excelente! Alcanzaste la meta de ${goal}% de aciertos que se usa como referencia con Boson.`
                  : `Te faltan <b>${missing}</b> pregunta${missing === 1 ? "" : "s"} correcta${missing === 1 ? "" : "s"} para llegar al ${goal}%. Revisa las áreas débiles a continuación.`
              }
            </p>
            <div class="row" style="margin-top: 14px; gap: 12px;">
              <span class="pill ${passed ? "success" : "danger"}">Meta: ≥ ${goal}%</span>
              <span class="pill">Aciertos: ${res.correct} / ${res.total}</span>
              <span class="pill">Escala Cisco (estimada): ${App.scaled(res.correct / res.total)} / 1000</span>
              <span class="pill">Tiempo: ${App.fmtTime(res.timeSpent)}</span>
            </div>
            <p class="small muted" style="margin-top: 10px;">La escala 300–1000 es solo una referencia: Cisco no publica su puntaje mínimo y escala cada pregunta según su dificultad. 825 es la cifra comúnmente citada.</p>
          </div>
        </div>

        <!-- Domain Diagnostic Breakdown -->
        <div class="card" style="margin-bottom: 24px;">
          <div class="card-title">
            <h3>${App.icon("layers")} Diagnóstico por Dominio Oficial</h3>
            <span class="small muted">Métricas por tema de este examen</span>
          </div>
          <div class="stack" style="gap: 16px;">
            ${App.DOMAINS.map((d) => {
              const b = res.domainBreakdown[d.id] || { total: 0, correct: 0 };
              const domPct = b.total ? Math.round((b.correct / b.total) * 100) : 0;
              const statusCls = domPct >= 80 ? "success" : domPct >= 65 ? "warning" : "danger";
              const statusTxt = domPct >= 80 ? "Sólido" : domPct >= 65 ? "Aceptable" : "Requiere Refuerzo";

              return `
                <div class="domain-row">
                  <div class="name">
                    <span class="dot" style="--c: ${d.color};"></span>
                    <span>${App.esc(d.name)}</span>
                    <span class="pill ${statusCls}">${statusTxt}</span>
                  </div>
                  <div class="pct" style="color: var(--${statusCls});">
                    ${b.correct} / ${b.total} (${domPct}%)
                  </div>
                  <div class="bar">
                    <span style="--c: ${d.color}; width: ${domPct}%;"></span>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      `;

      App.animateRings(host);

      const openReview = (f) => {
        reviewMode = true;
        reviewFilter = f;
        const first = questions.findIndex(matchesFilter);
        if (first < 0) { reviewFilter = "all"; currentIndex = 0; }
        else currentIndex = first;
        renderExamUI();
      };
      App.$("#btnReviewAll").addEventListener("click", () => openReview("all"));
      App.$("#btnReviewWrong").addEventListener("click", () => openReview("wrong"));
      App.$("#btnNewExam").addEventListener("click", () => { reviewMode = false; renderStartScreen(); });
    }

    App.cleanup = () => {
      if (timerId) clearInterval(timerId);
    };

    // Initial render
    renderStartScreen();
  });
})();
