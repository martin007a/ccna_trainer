(() => {
  "use strict";

  const questions = window.CCNA_QUESTIONS || [];
  const STORAGE_KEY = "ccna-lab-progress-v1";
  const THEME_KEY = "ccna-lab-theme";
  const categories = [...new Set(questions.map((q) => q.category))];

  const defaultState = {
    attempts: 0,
    correct: 0,
    mastered: [],
    wrong: [],
    perQuestion: {},
    smartReview: false,
  };

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return {
        ...defaultState,
        ...(saved || {}),
        mastered: Array.isArray(saved?.mastered) ? saved.mastered : [],
        wrong: Array.isArray(saved?.wrong) ? saved.wrong : [],
        perQuestion: saved?.perQuestion || {},
      };
    } catch {
      return { ...defaultState, mastered: [], wrong: [], perQuestion: {} };
    }
  }

  let state = loadState();
  let activeCategory = "all";
  let queue = [];
  let queueIndex = 0;
  let currentQuestion = null;
  let selected = new Set();
  let matchingAnswers = new Map();
  let questionSessions = new Map();
  let checked = false;
  let studyMode = "training";
  let examQuestions = [];
  let examIndex = 0;
  let examAnswers = new Map();
  let examSubmitted = false;
  let examDeadline = null;
  let examTimer = null;
  const EXAM_LENGTH = 60;
  const EXAM_DURATION_SECONDS = 60 * 60;
  const EXAM_PASS_PERCENT = 80;

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const categoryFilter = $("#category-filter");
  const smartReview = $("#smart-review");

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function setText(selector, value) {
    $(selector).textContent = value;
  }

  function setCategoryOptions() {
    categories.forEach((category) => {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category;
      categoryFilter.append(option);
    });
  }

  function filteredQuestions() {
    const pool = activeCategory === "all"
      ? questions
      : questions.filter((question) => question.category === activeCategory);
    if (state.smartReview) {
      const review = pool.filter((question) => state.wrong.includes(question.id));
      return review.length ? review : pool;
    }
    return pool;
  }

  function rebuildQueue(resetIndex = true) {
    queue = filteredQuestions().map((question) => question.id);
    if (resetIndex) {
      queueIndex = 0;
      questionSessions = new Map();
    }
    if (!queue.length) {
      currentQuestion = null;
      renderEmpty();
      return;
    }
    if (queueIndex >= queue.length) queueIndex = 0;
    currentQuestion = questions.find((question) => question.id === queue[queueIndex]);
    renderQuestion();
  }

  function renderEmpty() {
    setText("#question-category", "Žádné otázky");
    setText("#question-number", "0 / 0");
    setText("#question-text", "V této kategorii zatím nemáš otázky k opakování.");
    setText("#question-queue-total", "z 0");
    $("#answer-options").replaceChildren();
    $("#question-images").replaceChildren();
    $("#check-button").hidden = true;
    $("#explain-button").hidden = true;
    $("#previous-question").disabled = true;
    $("#next-question").disabled = true;
    $("#jump-question").disabled = true;
    $("#jump-question-button").disabled = true;
  }

  function updateQuestionNavigation() {
    setText("#question-number", `Otázka ${queueIndex + 1} / ${queue.length} · #${currentQuestion.id}`);
    $("#jump-question").max = String(queue.length);
    $("#jump-question").value = String(queueIndex + 1);
    setText("#question-queue-total", `z ${queue.length}`);
    $("#previous-question").disabled = queueIndex === 0;
    $("#next-question").disabled = queueIndex === queue.length - 1;
    $("#jump-question").disabled = false;
    $("#jump-question-button").disabled = false;
  }

  function getMatchingPairs(question) {
    const pairs = question.options.map((option, index) => {
      const separator = option.indexOf("→");
      if (separator < 0) return null;
      return {
        index,
        left: option.slice(0, separator).trim(),
        right: option.slice(separator + 1).trim(),
      };
    });
    return pairs.every((pair) => pair && pair.left && pair.right) ? pairs : null;
  }

  function shuffle(items) {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1));
      [result[index], result[other]] = [result[other], result[index]];
    }
    return result;
  }

  function currentSession() {
    if (!questionSessions.has(queueIndex)) {
      questionSessions.set(queueIndex, {
        selected: [],
        matchingAnswers: {},
        matchingOrder: null,
        checked: false,
        isCorrect: false,
      });
    }
    return questionSessions.get(queueIndex);
  }

  function renderQuestion() {
    if (!currentQuestion) return;
    const session = currentSession();
    selected = new Set(session.selected);
    matchingAnswers = new Map(Object.entries(session.matchingAnswers));
    checked = session.checked;
    const required = currentQuestion.correctIndexes.length;
    const matchingPairs = getMatchingPairs(currentQuestion);
    setText("#question-category", currentQuestion.category);
    updateQuestionNavigation();
    setText("#question-mode", matchingPairs
      ? "Přiřazování"
      : currentQuestion.multiSelect ? `Vyber ${required}` : "Jedna odpověď");
    setText("#question-text", matchingPairs
      ? currentQuestion.question.split(/\n\s*\n/)[0].trim()
      : currentQuestion.question);
    setText("#selection-note", currentQuestion.multiSelect
      ? `Vyber přesně ${required} odpovědi.`
      : "Vyber jednu odpověď.");

    $("#question-images").replaceChildren();

    const options = $("#answer-options");
    options.replaceChildren();
    if (matchingPairs) {
      renderMatchingQuestion(matchingPairs, session, options);
    } else {
      currentQuestion.options.forEach((option, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `answer-option${currentQuestion.multiSelect ? " multi-select" : ""}${selected.has(index) ? " selected" : ""}`;
        button.dataset.index = String(index);
        button.setAttribute("aria-pressed", String(selected.has(index)));
        button.innerHTML = `
          <span class="option-key">${index + 1}</span>
          ${currentQuestion.multiSelect ? '<span class="option-indicator" aria-hidden="true"></span>' : ""}
          <span>${escapeHtml(option)}</span>
          <span class="option-state"></span>
        `;
        button.addEventListener("click", () => toggleOption(index));
        options.append(button);
      });
    }

    $("#explanation-panel").hidden = true;
    $("#explain-button").hidden = !checked;
    $("#check-button").hidden = checked;
    if (checked) {
      if (!matchingPairs) {
        const correctSet = new Set(currentQuestion.correctIndexes);
        $$(".answer-option").forEach((button) => {
          const index = Number(button.dataset.index);
          button.disabled = true;
          if (correctSet.has(index)) {
            button.classList.add("correct");
            button.querySelector(".option-state").textContent = "✓";
          } else if (selected.has(index)) {
            button.classList.add("wrong");
            button.querySelector(".option-state").textContent = "×";
          }
        });
      }
      setText("#selection-note", session.isCorrect
        ? "Správně. Výborně."
        : "Tato odpověď nebyla správná. Projdi vysvětlení.");
    } else if (matchingPairs) {
      updateMatchingSelection(matchingPairs, session);
    } else {
      updateSelection();
    }
  }

  function renderQuestionImages() {
    const imageContainer = $("#question-images");
    imageContainer.replaceChildren();
    currentQuestion.images.forEach((src) => {
      const image = document.createElement("img");
      image.src = src;
      image.alt = `Topologie k otázce ${currentQuestion.id}`;
      image.loading = "lazy";
      imageContainer.append(image);
    });
  }

  function renderMatchingQuestion(pairs, session, container) {
    const repeatedLeft = new Set(pairs.map((pair) => pair.left)).size < pairs.length;
    const rows = pairs.map((pair) => ({
      ...pair,
      prompt: repeatedLeft ? pair.right : pair.left,
      answer: repeatedLeft ? pair.left : pair.right,
    }));
    const choices = [...new Set(rows.map((row) => row.answer))];
    if (!session.matchingOrder) session.matchingOrder = shuffle(choices);

    const list = document.createElement("div");
    list.className = "matching-list";
    rows.forEach((row) => {
      const line = document.createElement("label");
      line.className = "matching-row";
      line.dataset.matchIndex = String(row.index);
      const prompt = document.createElement("span");
      prompt.className = "matching-prompt";
      prompt.textContent = row.prompt;
      const select = document.createElement("select");
      select.className = "matching-select";
      select.dataset.matchIndex = String(row.index);
      select.setAttribute("aria-label", `Přiřazení: ${row.prompt}`);

      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Vyber pojem…";
      select.append(placeholder);
      session.matchingOrder.forEach((choice) => {
        const option = document.createElement("option");
        option.value = choice;
        option.textContent = choice;
        select.append(option);
      });
      select.value = matchingAnswers.get(String(row.index)) || "";
      select.disabled = checked;
      if (checked) {
        const isCorrect = select.value === row.answer;
        line.classList.add(isCorrect ? "matching-correct" : "matching-wrong");
      }
      select.addEventListener("change", () => {
        if (select.value) matchingAnswers.set(String(row.index), select.value);
        else matchingAnswers.delete(String(row.index));
        session.matchingAnswers = Object.fromEntries(matchingAnswers);
        updateMatchingSelection(rows, session);
      });
      line.append(prompt, select);
      list.append(line);
    });
    container.append(list);
    if (!checked) updateMatchingSelection(rows, session);
  }

  function updateMatchingSelection(rows, session) {
    const count = rows.filter((row) => matchingAnswers.has(String(row.index))).length;
    setText("#selection-note", `Přiřazeno ${count} z ${rows.length} pojmů.`);
    session.matchingAnswers = Object.fromEntries(matchingAnswers);
  }

  function escapeHtml(value) {
    const element = document.createElement("span");
    element.textContent = value;
    return element.innerHTML;
  }

  function toggleOption(index) {
    if (checked) return;
    if (selected.has(index)) {
      selected.delete(index);
    } else {
      selected.add(index);
    }
    updateSelection();
  }

  function updateSelection() {
    $$(".answer-option").forEach((button) => {
      const index = Number(button.dataset.index);
      button.classList.toggle("selected", selected.has(index));
      button.setAttribute("aria-pressed", String(selected.has(index)));
      button.disabled = checked;
    });
    currentSession().selected = [...selected];
    const required = currentQuestion.correctIndexes.length;
    setText("#selection-note", currentQuestion.multiSelect
      ? `Vybráno ${selected.size} z ${required}.`
      : selected.size ? "Odpověď je připravena ke kontrole." : "Vyber jednu odpověď.");
  }

  function checkAnswer() {
    if (!currentQuestion || checked) return;
    const session = currentSession();
    const matchingPairs = getMatchingPairs(currentQuestion);
    if (matchingPairs) {
      if (matchingAnswers.size !== matchingPairs.length) {
        setText("#selection-note", "Přiřaď každý pojem, než odpověď zkontroluješ.");
        return;
      }
    }
    const required = currentQuestion.correctIndexes.length;
    if (!matchingPairs && selected.size !== required) {
      setText("#selection-note", `Vyber přesně ${required} ${required === 1 ? "odpověď" : "odpovědi"}.`);
      return;
    }

    checked = true;
    let isCorrect;
    if (matchingPairs) {
      const repeatedLeft = new Set(matchingPairs.map((pair) => pair.left)).size < matchingPairs.length;
      isCorrect = matchingPairs.every((pair) => {
        const expected = repeatedLeft ? pair.left : pair.right;
        return matchingAnswers.get(String(pair.index)) === expected;
      });
      $$(".matching-select").forEach((select) => { select.disabled = true; });
      $$(".matching-row").forEach((row) => {
        const pair = matchingPairs.find((item) => String(item.index) === row.dataset.matchIndex);
        const expected = repeatedLeft ? pair.left : pair.right;
        row.classList.add(matchingAnswers.get(row.dataset.matchIndex) === expected
          ? "matching-correct"
          : "matching-wrong");
      });
    } else {
      const correctSet = new Set(currentQuestion.correctIndexes);
      isCorrect = selected.size === correctSet.size
        && [...selected].every((index) => correctSet.has(index));
      $$(".answer-option").forEach((button) => {
        const index = Number(button.dataset.index);
        button.disabled = true;
        if (correctSet.has(index)) {
          button.classList.add("correct");
          button.querySelector(".option-state").textContent = "✓";
        } else if (selected.has(index)) {
          button.classList.add("wrong");
          button.querySelector(".option-state").textContent = "×";
        }
      });
    }
    session.checked = true;
    session.isCorrect = isCorrect;

    state.attempts += 1;
    const record = state.perQuestion[currentQuestion.id] || { attempts: 0, correct: 0 };
    record.attempts += 1;
    if (isCorrect) {
      state.correct += 1;
      record.correct += 1;
      if (!state.mastered.includes(currentQuestion.id)) state.mastered.push(currentQuestion.id);
      state.wrong = state.wrong.filter((id) => id !== currentQuestion.id);
      setText("#selection-note", "Správně. Výborně.");
    } else {
      if (!state.wrong.includes(currentQuestion.id)) state.wrong.push(currentQuestion.id);
      setText("#selection-note", "Není to úplně správně. Projdi vysvětlení a zopakuj otázku.");
      if (state.smartReview) {
        queue.push(currentQuestion.id);
        updateQuestionNavigation();
      }
    }
    state.perQuestion[currentQuestion.id] = record;
    saveState();
    updateProgress();

    $("#check-button").hidden = true;
    $("#explain-button").hidden = false;
  }

  function navigateToQuestion(index) {
    if (index < 0 || index >= queue.length) return;
    queueIndex = index;
    currentQuestion = questions.find((question) => question.id === queue[queueIndex]);
    renderQuestion();
  }

  function nextQuestion() {
    navigateToQuestion(queueIndex + 1);
  }

  function previousQuestion() {
    navigateToQuestion(queueIndex - 1);
  }

  function jumpToQuestion() {
    const requested = Number($("#jump-question").value);
    if (!Number.isInteger(requested) || requested < 1 || requested > queue.length) {
      setText("#selection-note", `Zadej číslo otázky od 1 do ${queue.length}.`);
      return;
    }
    navigateToQuestion(requested - 1);
  }

  function resetProgress() {
    if (!window.confirm("Opravdu chceš vymazat celý lokální progres?")) return;
    state = { ...defaultState, mastered: [], wrong: [], perQuestion: {} };
    saveState();
    updateProgress();
    rebuildQueue();
  }

  function setStudyMode(mode) {
    studyMode = mode;
    $$("[data-study-mode]").forEach((button) => {
      button.classList.toggle("active", button.dataset.studyMode === mode);
    });
    $("#training-view").hidden = mode !== "training";
    $("#exam-view").hidden = mode !== "exam";
  }

  function startExam() {
    examQuestions = shuffle(questions).slice(0, Math.min(EXAM_LENGTH, questions.length));
    examIndex = 0;
    examAnswers = new Map();
    examSubmitted = false;
    examDeadline = Date.now() + EXAM_DURATION_SECONDS * 1000;
    window.clearInterval(examTimer);
    $("#exam-start").hidden = true;
    $("#exam-result").hidden = true;
    $("#exam-run").hidden = false;
    $("#exam-run").classList.remove("exam-review");
    $("#restart-exam-review").hidden = true;
    $("#submit-exam").hidden = false;
    $("#exam-timer").classList.remove("warning");
    renderExamQuestion();
    updateExamTimer();
    examTimer = window.setInterval(updateExamTimer, 1000);
  }

  function currentExamQuestion() {
    return examQuestions[examIndex];
  }

  function examAnswerFor(question) {
    return examAnswers.get(question.id) || { selected: [], matching: {} };
  }

  function isExamAnswerComplete(question, answer) {
    const pairs = getMatchingPairs(question);
    if (pairs) return Object.keys(answer.matching).length === pairs.length;
    return answer.selected.length === question.correctIndexes.length;
  }

  function isExamAnswerCorrect(question, answer) {
    const pairs = getMatchingPairs(question);
    if (pairs) {
      const repeatedLeft = new Set(pairs.map((pair) => pair.left)).size < pairs.length;
      return pairs.every((pair) => {
        const expected = repeatedLeft ? pair.left : pair.right;
        return answer.matching[String(pair.index)] === expected;
      });
    }
    const correctSet = new Set(question.correctIndexes);
    return answer.selected.length === correctSet.size
      && answer.selected.every((index) => correctSet.has(index));
  }

  function renderExamQuestion() {
    const question = currentExamQuestion();
    if (!question) return;
    const answer = examAnswerFor(question);
    const pairs = getMatchingPairs(question);
    setText("#exam-title", `Otázka ${examIndex + 1} z ${examQuestions.length}`);
    setText("#exam-category", question.category);
    setText("#exam-question-text", pairs
      ? question.question.split(/\n\s*\n/)[0].trim()
      : question.question);
    $("#exam-progress-bar").style.width = `${((examIndex + 1) / examQuestions.length) * 100}%`;
    $("#exam-prev").disabled = examIndex === 0;
    $("#exam-next").disabled = examIndex === examQuestions.length - 1;

    const imageContainer = $("#exam-images");
    imageContainer.replaceChildren();
    question.images.forEach((src) => {
      const image = document.createElement("img");
      image.src = src;
      image.alt = `Topologie k otázce ${question.id}`;
      image.loading = "lazy";
      imageContainer.append(image);
    });

    const options = $("#exam-options");
    options.replaceChildren();
    if (pairs) {
      const repeatedLeft = new Set(pairs.map((pair) => pair.left)).size < pairs.length;
      const rows = pairs.map((pair) => ({
        ...pair,
        prompt: repeatedLeft ? pair.right : pair.left,
        answer: repeatedLeft ? pair.left : pair.right,
      }));
      const choices = [...new Set(rows.map((row) => row.answer))];
      const list = document.createElement("div");
      list.className = "matching-list";
      rows.forEach((row) => {
        const line = document.createElement("label");
        line.className = "matching-row";
        const prompt = document.createElement("span");
        prompt.className = "matching-prompt";
        prompt.textContent = row.prompt;
        const select = document.createElement("select");
        select.className = "matching-select";
        select.setAttribute("aria-label", `Přiřazení: ${row.prompt}`);
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Vyber pojem…";
        select.append(placeholder);
        shuffle(choices).forEach((choice) => {
          const option = document.createElement("option");
          option.value = choice;
          option.textContent = choice;
          select.append(option);
        });
        select.value = answer.matching[String(row.index)] || "";
        select.disabled = examSubmitted;
        select.addEventListener("change", () => {
          if (select.value) answer.matching[String(row.index)] = select.value;
          else delete answer.matching[String(row.index)];
          examAnswers.set(question.id, answer);
          updateExamAnswerCount();
          setText("#exam-selection-note", `Přiřazeno ${Object.keys(answer.matching).length} z ${rows.length} pojmů.`);
        });
        if (examSubmitted) {
          line.classList.add(select.value === row.answer ? "matching-correct" : "matching-wrong");
        }
        line.append(prompt, select);
        list.append(line);
      });
      options.append(list);
      setText("#exam-selection-note", `Přiřazeno ${Object.keys(answer.matching).length} z ${rows.length} pojmů.`);
    } else {
      question.options.forEach((option, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `answer-option${question.multiSelect ? " multi-select" : ""}`;
        button.disabled = examSubmitted;
        button.innerHTML = `
          <span class="option-key">${index + 1}</span>
          ${question.multiSelect ? '<span class="option-indicator" aria-hidden="true"></span>' : ""}
          <span>${escapeHtml(option)}</span>
          <span class="option-state"></span>
        `;
        const selected = answer.selected.includes(index);
        button.classList.toggle("selected", selected);
        button.setAttribute("aria-pressed", String(selected));
        if (examSubmitted) {
          const correct = question.correctIndexes.includes(index);
          if (correct) {
            button.classList.add("correct");
            button.querySelector(".option-state").textContent = "✓";
          } else if (selected) {
            button.classList.add("wrong");
            button.querySelector(".option-state").textContent = "×";
          }
        }
        button.addEventListener("click", () => {
          if (examSubmitted) return;
          if (question.multiSelect) {
            answer.selected = answer.selected.includes(index)
              ? answer.selected.filter((item) => item !== index)
              : [...answer.selected, index];
          } else {
            answer.selected = [index];
          }
          examAnswers.set(question.id, answer);
          renderExamQuestion();
        });
        options.append(button);
      });
      setText("#exam-selection-note", question.multiSelect
        ? `Vybráno ${answer.selected.length} z ${question.correctIndexes.length}.`
        : answer.selected.length ? "Odpověď je připravena." : "Vyber jednu odpověď.");
    }
    renderExamQuestionMap();
    updateExamAnswerCount();
  }

  function renderExamQuestionMap() {
    const map = $("#exam-question-map");
    map.replaceChildren();
    examQuestions.forEach((question, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = String(index + 1);
      button.className = `${index === examIndex ? "current" : ""}${isExamAnswerComplete(question, examAnswerFor(question)) ? " answered" : ""}`;
      button.setAttribute("aria-label", `Přejít na otázku ${index + 1}`);
      button.addEventListener("click", () => {
        examIndex = index;
        renderExamQuestion();
      });
      map.append(button);
    });
  }

  function updateExamAnswerCount() {
    const answered = examQuestions.filter((question) => isExamAnswerComplete(question, examAnswerFor(question))).length;
    setText("#exam-answer-count", `${answered} z ${examQuestions.length} zodpovězeno`);
  }

  function updateExamTimer() {
    if (!examDeadline || examSubmitted) return;
    const remaining = Math.max(0, Math.ceil((examDeadline - Date.now()) / 1000));
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    setText("#exam-timer", `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`);
    $("#exam-timer").classList.toggle("warning", remaining <= 300);
    if (remaining === 0) submitExam(true);
  }

  function submitExam(autoSubmit = false) {
    if (examSubmitted) return;
    const unanswered = examQuestions.filter((question) => !isExamAnswerComplete(question, examAnswerFor(question))).length;
    if (!autoSubmit && unanswered > 0 && !window.confirm(`Máš ${unanswered} nezodpovězených otázek. Opravdu chceš test odevzdat?`)) {
      return;
    }
    examSubmitted = true;
    window.clearInterval(examTimer);
    const correct = examQuestions.filter((question) => isExamAnswerCorrect(question, examAnswerFor(question))).length;
    const percent = Math.round((correct / examQuestions.length) * 100);
    const passed = percent >= EXAM_PASS_PERCENT;
    $("#exam-run").hidden = true;
    $("#exam-result").hidden = false;
    $("#exam-score").textContent = `${percent}%`;
    $("#exam-score-ring").classList.toggle("failed", !passed);
    setText("#exam-result-title", passed ? "Test splněn" : "Test nesplněn");
    setText("#exam-result-summary", `${correct} z ${examQuestions.length} otázek je správně. Hranice úspěchu je ${EXAM_PASS_PERCENT} %.${autoSubmit ? " Test byl odevzdán automaticky po vypršení časového limitu." : ""}`);
  }

  function restartExam() {
    window.clearInterval(examTimer);
    examDeadline = null;
    examQuestions = [];
    examAnswers = new Map();
    examSubmitted = false;
    $("#exam-run").hidden = true;
    $("#exam-result").hidden = true;
    $("#exam-start").hidden = false;
    $("#restart-exam-review").hidden = true;
    $("#submit-exam").hidden = false;
    setText("#exam-timer", "60:00");
  }

  function reviewExam() {
    examIndex = 0;
    $("#exam-result").hidden = true;
    $("#exam-run").hidden = false;
    $("#exam-run").classList.add("exam-review");
    $("#submit-exam").hidden = true;
    $("#restart-exam-review").hidden = false;
    setText("#exam-timer", "Konec");
    renderExamQuestion();
  }

  function updateProgress() {
    const success = state.attempts ? Math.round((state.correct / state.attempts) * 100) : 0;
    const masteredPercent = questions.length
      ? Math.round((state.mastered.length / questions.length) * 100)
      : 0;
    setText("#hero-success", `${success}%`);
    setText("#hero-mastered", String(state.mastered.length));
    setText("#hero-review", String(state.wrong.length));
    setText("#sidebar-progress", `${masteredPercent}%`);
    $("#sidebar-progress-bar").style.width = `${masteredPercent}%`;
    setText("#sidebar-progress-label", `${state.mastered.length} z ${questions.length} otázek zvládnutých`);
    setText("#stat-success", `${success}%`);
    setText("#stat-accuracy-detail", `${state.correct} správně z ${state.attempts} pokusů`);
    setText("#stat-mastered", `${state.mastered.length} / ${questions.length}`);
    setText("#stat-attempts", String(state.attempts));
    setText("#stat-correct-detail", `${state.correct} správných odpovědí`);
    setText("#stat-review", String(state.wrong.length));

    $("#category-progress").replaceChildren();
    categories.forEach((category) => {
      const categoryQuestions = questions.filter((question) => question.category === category);
      const mastered = categoryQuestions.filter((question) => state.mastered.includes(question.id)).length;
      const percent = Math.round((mastered / categoryQuestions.length) * 100);
      const row = document.createElement("div");
      row.className = "category-row";
      row.innerHTML = `
        <span>${escapeHtml(category)}</span>
        <div class="progress-track"><span style="width:${percent}%"></span></div>
        <span>${mastered}/${categoryQuestions.length}</span>
      `;
      $("#category-progress").append(row);
    });
  }

  function ipToInt(ip) {
    const octets = ip.trim().split(".").map(Number);
    if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
      throw new Error("Zadej platnou IPv4 adresu ve tvaru 192.168.1.10.");
    }
    return octets.reduce((value, octet) => ((value << 8) | octet) >>> 0, 0);
  }

  function intToIp(value) {
    return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join(".");
  }

  function parsePrefix(value) {
    const text = value.trim();
    let prefix;
    if (text.startsWith("/")) prefix = Number(text.slice(1));
    else if (/^\d+$/.test(text)) prefix = Number(text);
    else {
      const octets = text.split(".").map(Number);
      if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
        throw new Error("Maska musí být /0–/32 nebo čtyři oktety.");
      }
      const binary = octets.map((octet) => octet.toString(2).padStart(8, "0")).join("");
      if (!/^1*0*$/.test(binary)) throw new Error("Maska není spojitá (např. 255.255.255.0).");
      prefix = binary.indexOf("0") === -1 ? 32 : binary.indexOf("0");
    }
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      throw new Error("Prefix musí být číslo 0 až 32.");
    }
    return prefix;
  }

  function maskFromPrefix(prefix) {
    return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  }

  function calculateSubnet() {
    try {
      const ip = ipToInt($("#subnet-ip").value);
      const prefix = parsePrefix($("#subnet-prefix").value);
      const mask = maskFromPrefix(prefix);
      const network = (ip & mask) >>> 0;
      const broadcast = (network | (~mask >>> 0)) >>> 0;
      const hostCount = 2 ** (32 - prefix);
      const firstHost = prefix <= 30 ? network + 1 : network;
      const lastHost = prefix <= 30 ? broadcast - 1 : broadcast;
      const maskOctets = intToIp(mask).split(".").map(Number);
      const interestingIndex = maskOctets.findIndex((octet) => octet !== 255 && octet !== 0);
      const interestingOctet = interestingIndex >= 0 ? maskOctets[interestingIndex] : 0;
      const magic = interestingIndex >= 0 ? 256 - interestingOctet : 1;

      setText("#mask-binary", intToIp(mask).split(".").map((octet) => Number(octet).toString(2).padStart(8, "0")).join("."));
      setText("#interesting-octet", interestingIndex >= 0
        ? `Zajímavý oktet je ${interestingIndex + 1}. Oktet masky má hodnotu ${interestingOctet}.`
        : "Maska má všechny bity síťové; host část neexistuje.");
      setText("#magic-number", String(magic));
      setText("#magic-explanation", interestingIndex >= 0
        ? `256 − ${interestingOctet} = ${magic}. Blok začíná na násobcích ${magic} v oktetu ${interestingIndex + 1}.`
        : "Pro /32 je jediná adresa zároveň network i host.");
      setText("#network-address", `${intToIp(network)} /${prefix}`);
      setText("#first-host", intToIp(firstHost));
      setText("#last-host", intToIp(lastHost));
      setText("#broadcast-address", intToIp(broadcast));
      $("#subnet-result").hidden = false;
      setText("#subnet-error", "");
    } catch (error) {
      $("#subnet-result").hidden = true;
      setText("#subnet-error", error.message);
    }
  }

  const subnetExamples = [
    ["192.168.10.132", "26"],
    ["10.20.30.45", "27"],
    ["172.16.5.200", "28"],
    ["192.168.1.96", "26"],
    ["10.0.0.250", "29"],
  ];

  function randomSubnetExample() {
    const example = subnetExamples[Math.floor(Math.random() * subnetExamples.length)];
    $("#subnet-ip").value = example[0];
    $("#subnet-prefix").value = example[1];
    calculateSubnet();
  }

  let bitValue = 0;
  function renderBits() {
    const weights = [128, 64, 32, 16, 8, 4, 2, 1];
    const table = $("#bit-table");
    table.replaceChildren();
    weights.forEach((weight, index) => {
      const cell = document.createElement("div");
      cell.className = "bit-cell";
      const bit = (bitValue & weight) ? 1 : 0;
      cell.innerHTML = `<small>${weight}</small><button type="button" aria-label="Přepnout bit ${weight}" aria-pressed="${bit === 1}">${bit}</button>`;
      cell.querySelector("button").classList.toggle("on", bit === 1);
      cell.querySelector("button").addEventListener("click", () => {
        bitValue ^= weight;
        renderBits();
      });
      table.append(cell);
    });
    setText("#decimal-output", String(bitValue));
    setText("#hex-output", `0x${bitValue.toString(16).toUpperCase().padStart(2, "0")}`);
    setText("#binary-output", bitValue.toString(2).padStart(8, "0"));
  }

  function ipv6Expand(value) {
    const parts = value.split("::");
    const left = parts[0] ? parts[0].split(":") : [];
    const right = parts[1] ? parts[1].split(":") : [];
    const missing = 8 - left.length - right.length;
    return [...left, ...Array(missing).fill("0"), ...right].map((part) => part.padStart(4, "0")).join(":");
  }

  function ipv6Compress(expanded) {
    const groups = expanded.split(":");
    let bestStart = -1;
    let bestLength = 0;
    let currentStart = -1;
    for (let index = 0; index <= groups.length; index += 1) {
      if (index < groups.length && groups[index] === "0000") {
        if (currentStart < 0) currentStart = index;
      } else if (currentStart >= 0) {
        const length = index - currentStart;
        if (length > bestLength) {
          bestStart = currentStart;
          bestLength = length;
        }
        currentStart = -1;
      }
    }
    const normalized = groups.map((group) => Number.parseInt(group, 16).toString(16));
    if (bestLength < 2) return normalized.join(":");
    const left = normalized.slice(0, bestStart).join(":");
    const right = normalized.slice(bestStart + bestLength).join(":");
    return `${left}::${right}`;
  }

  function generateIpv6() {
    const groups = Array.from({ length: 8 }, () => Math.floor(Math.random() * 65536).toString(16).padStart(4, "0"));
    const expanded = groups.join(":").toUpperCase();
    const noLeadingZeros = groups.map((group) => Number.parseInt(group, 16).toString(16)).join(":");
    const compressed = ipv6Compress(expanded);
    setText("#ipv6-expanded", expanded);
    setText("#ipv6-step-one", noLeadingZeros);
    setText("#ipv6-step-two", compressed);
    setText("#ipv6-compressed", compressed);
  }

  let practiceType = "subnet";
  let practice = null;

  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function generatePractice() {
    $("#practice-feedback").textContent = "";
    $("#practice-feedback").className = "practice-feedback";
    $("#practice-input").value = "";
    if (practiceType === "subnet") {
      const prefix = randomInt(24, 30);
      const ip = `192.168.${randomInt(1, 250)}.${randomInt(1, 254)}`;
      const mask = maskFromPrefix(prefix);
      const ipValue = ipToInt(ip);
      const network = (ipValue & mask) >>> 0;
      const broadcast = (network | (~mask >>> 0)) >>> 0;
      const ask = Math.random() > .5 ? "network" : "hosts";
      practice = {
        answer: ask === "network" ? intToIp(network) : String(2 ** (32 - prefix) - 2),
        explanation: ask === "network"
          ? `Network address je ${intToIp(network)}.`
          : `Počet použitelných hostů je 2^${32 - prefix} − 2 = ${2 ** (32 - prefix) - 2}.`,
      };
      setText("#practice-question", `${ask === "network" ? "Urči network address" : "Kolik je použitelných hostů"} pro ${ip}/${prefix}?`);
      setText("#practice-hint", ask === "network" ? "Použij Magic Number a vynuluj host část." : "Odečti network a broadcast.");
    } else {
      const value = randomInt(0, 255);
      practice = {
        answer: value.toString(2).padStart(8, "0"),
        explanation: `Desítková hodnota ${value} je binárně ${value.toString(2).padStart(8, "0")}.`,
      };
      setText("#practice-question", `Převeď číslo ${value} do 8-bitového binárního tvaru.`);
      setText("#practice-hint", "Použij váhy 128, 64, 32, 16, 8, 4, 2, 1.");
    }
  }

  function checkPractice() {
    if (!practice) return;
    const answer = $("#practice-input").value.trim().toLowerCase();
    const correct = answer === practice.answer.toLowerCase();
    const feedback = $("#practice-feedback");
    feedback.textContent = correct ? `Správně. ${practice.explanation}` : `Ne správně. ${practice.explanation}`;
    feedback.className = `practice-feedback ${correct ? "correct" : "wrong"}`;
  }

  function applyTheme(theme) {
    document.body.classList.toggle("light", theme === "light");
    localStorage.setItem(THEME_KEY, theme);
  }

  function initialize() {
    if (!questions.length) {
      renderEmpty();
      return;
    }
    setCategoryOptions();
    smartReview.checked = state.smartReview;
    applyTheme(localStorage.getItem(THEME_KEY) || "dark");
    updateProgress();
    rebuildQueue();
    calculateSubnet();
    renderBits();
    generateIpv6();
    generatePractice();

    $$("[data-study-mode]").forEach((button) => {
      button.addEventListener("click", () => setStudyMode(button.dataset.studyMode));
    });
    $("#start-exam").addEventListener("click", startExam);
    $("#exam-prev").addEventListener("click", () => {
      if (examIndex > 0) {
        examIndex -= 1;
        renderExamQuestion();
      }
    });
    $("#exam-next").addEventListener("click", () => {
      if (examIndex < examQuestions.length - 1) {
        examIndex += 1;
        renderExamQuestion();
      }
    });
    $("#submit-exam").addEventListener("click", () => submitExam(false));
    $("#review-exam").addEventListener("click", reviewExam);
    $("#restart-exam").addEventListener("click", restartExam);
    $("#restart-exam-review").addEventListener("click", restartExam);

    categoryFilter.addEventListener("change", () => {
      activeCategory = categoryFilter.value;
      rebuildQueue();
    });
    smartReview.addEventListener("change", () => {
      state.smartReview = smartReview.checked;
      saveState();
      rebuildQueue();
    });
    $("#check-button").addEventListener("click", checkAnswer);
    $("#previous-question").addEventListener("click", previousQuestion);
    $("#next-question").addEventListener("click", nextQuestion);
    $("#jump-question").addEventListener("keydown", (event) => {
      if (event.key === "Enter") jumpToQuestion();
    });
    $("#jump-question-button").addEventListener("click", jumpToQuestion);
    $("#explain-button").addEventListener("click", () => {
      $("#explanation-panel").hidden = false;
      setText("#explanation-text", currentQuestion.explanationCs);
      setText("#explanation-en", currentQuestion.explanationEn || "Originální vysvětlení není k dispozici.");
      renderQuestionImages();
      $("#explain-button").hidden = true;
    });
    $("#reset-progress").addEventListener("click", resetProgress);
    $("#calculate-subnet").addEventListener("click", calculateSubnet);
    $("#random-subnet").addEventListener("click", randomSubnetExample);
    $("#new-ipv6").addEventListener("click", generateIpv6);
    $("#practice-check").addEventListener("click", checkPractice);
    $("#practice-next").addEventListener("click", generatePractice);
    $("#practice-input").addEventListener("keydown", (event) => {
      if (event.key === "Enter") checkPractice();
    });
    $$("[data-practice]").forEach((button) => {
      button.addEventListener("click", () => {
        practiceType = button.dataset.practice;
        $$("[data-practice]").forEach((item) => item.classList.toggle("active", item === button));
        generatePractice();
      });
    });
    $("#theme-toggle").addEventListener("click", () => {
      applyTheme(document.body.classList.contains("light") ? "dark" : "light");
    });

    document.addEventListener("keydown", (event) => {
      if (event.target.matches("input, select, textarea")) return;
      if (studyMode === "exam" && !examSubmitted) {
        if (event.key === "ArrowLeft" && examIndex > 0) {
          examIndex -= 1;
          renderExamQuestion();
        } else if (event.key === "ArrowRight" && examIndex < examQuestions.length - 1) {
          examIndex += 1;
          renderExamQuestion();
        }
        return;
      }
      if (/^[1-9]$/.test(event.key) && !checked && !getMatchingPairs(currentQuestion)) {
        const index = Number(event.key) - 1;
        if (index < currentQuestion?.options.length) toggleOption(index);
      } else if (event.key === "ArrowLeft") {
        previousQuestion();
      } else if (event.key === "ArrowRight") {
        nextQuestion();
      } else if (event.key === "Enter") {
        if (!checked) checkAnswer();
        else nextQuestion();
      }
    });

    $$(".nav-link").forEach((link) => {
      link.addEventListener("click", () => {
        $$(".nav-link").forEach((item) => item.classList.toggle("active", item === link));
      });
    });
  }

  initialize();
})();
