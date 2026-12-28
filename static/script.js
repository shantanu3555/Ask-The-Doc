const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content || "";
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

// ===== Toasts =====
function dismissLater(toast) {
    setTimeout(() => {
        toast.classList.add("leaving");
        setTimeout(() => toast.remove(), 350);
    }, toast.classList.contains("toast-error") ? 7000 : 4000);
}
function showToast(message, isError = false) {
    const toast = document.createElement("div");
    toast.className = "toast" + (isError ? " toast-error" : "");
    toast.textContent = message;
    $("#toasts").appendChild(toast);
    dismissLater(toast);
}
$$(".toast").forEach(dismissLater);

// ===== Theme =====
$$("[data-theme-toggle]").forEach(button => button.addEventListener("click", () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("theme", theme); } catch (e) { /* storage blocked */ }
    document.dispatchEvent(new Event("themechange"));
}));

// ===== Logo: the eyes follow the pointer =====
if (matchMedia("(hover: hover)").matches && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.addEventListener("pointermove", event => {
    const box = $(".logo-mark").getBoundingClientRect();
    const dx = event.clientX - box.left - box.width / 2, dy = event.clientY - box.top - box.height / 2, far = Math.hypot(dx, dy) || 1, reach = Math.min(2.4, far / 25);
    $(".logo-pupils").style.transform = `translate(${dx / far * reach}px, ${dy / far * reach}px)`;
});

// ===== Mobile menu =====
$(".menu-toggle")?.addEventListener("click", event => {
    const open = $("#siteNav").classList.toggle("open");
    event.currentTarget.setAttribute("aria-expanded", open);
});

// ===== Reveal on scroll =====
const revealer = new IntersectionObserver(entries => {
    entries.filter(entry => entry.isIntersecting).forEach((entry, i) => {
        entry.target.style.transitionDelay = `${Math.min(i, 5) * 70}ms`;
        entry.target.classList.add("seen");
        setTimeout(() => entry.target.style.transitionDelay = "", 1000);
        revealer.unobserve(entry.target);
    });
}, { rootMargin: "0px 0px -6% 0px" });
$$("[data-reveal]").forEach(el => revealer.observe(el));

// ===== Dialogs =====
$$("dialog").forEach(dialog => dialog.addEventListener("click", event => {
    if (event.target === dialog || event.target.closest("[data-close]")) dialog.close();
}));
let pendingForm = null;
$$("form[data-confirm]").forEach(form => form.addEventListener("submit", event => {
    event.preventDefault();
    pendingForm = form;
    $("#confirmText").textContent = form.dataset.confirm;
    $("#confirmDialog").showModal();
}));
$("#confirmYes").addEventListener("click", () => pendingForm?.submit());

// ===== Small helpers on elements =====
$("[data-show-password]")?.addEventListener("click", event => {
    const input = $("#password");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    event.currentTarget.textContent = show ? "Hide" : "Show";
    event.currentTarget.setAttribute("aria-pressed", show);
});
$$("[data-copy]").forEach(button => button.addEventListener("click", async () => {
    try {
        await navigator.clipboard.writeText($(button.dataset.copy).textContent.trim());
        showToast("Summary copied.");
    } catch (e) {
        showToast("Couldn't copy. Select the text and copy it instead.", true);
    }
}));
$$("[data-expand]").forEach(button => {
    const text = $(button.dataset.expand);
    button.hidden = text.scrollHeight <= text.clientHeight + 2;
    button.addEventListener("click", () => {
        button.textContent = text.classList.toggle("clamp") ? "Show more" : "Show less";
    });
});
$$("time[data-utc]").forEach(time => {
    const date = new Date(time.dataset.utc.replace(" ", "T") + "Z");
    if (!isNaN(date)) time.textContent = date.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
});
$$("[data-filter]").forEach(input => input.addEventListener("input", () => {
    const query = input.value.trim().toLowerCase();
    let visible = 0;
    $$(input.dataset.filter).forEach(el => {
        el.hidden = !el.textContent.toLowerCase().includes(query);
        if (!el.hidden) visible++;
    });
    const empty = $("[data-filter-empty]");
    if (empty) empty.hidden = visible > 0 || !query;
}));

// ===== File picker =====
const form = $("#summaryForm");
if (form) {
    const input = $("#file"), zone = $("#dropzone"), list = $("#fileList"), error = $("#fileError"), working = $("#working");
    const allowed = input.accept.split(",");
    const maxBytes = 16 * 1024 * 1024;
    let files = [];

    const sizeLabel = bytes => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

    function render() {
        const transfer = new DataTransfer();
        files.forEach(file => transfer.items.add(file));
        input.files = transfer.files;
        form.classList.toggle("has-files", files.length > 0);
        list.replaceChildren(...files.map(file => {
            const item = document.createElement("li"), name = document.createElement("span"), size = document.createElement("small"), remove = document.createElement("button");
            name.textContent = file.name;
            size.textContent = sizeLabel(file.size);
            remove.type = "button";
            remove.className = "btn-ghost";
            remove.textContent = "✕";
            remove.setAttribute("aria-label", `Remove ${file.name}`);
            remove.addEventListener("click", () => { files = files.filter(f => f !== file); error.textContent = ""; render(); });
            item.append(name, size, remove);
            return item;
        }));
    }
    function add(newFiles) {
        const rejected = newFiles.filter(f => !allowed.some(ext => f.name.toLowerCase().endsWith(ext)));
        newFiles.filter(f => !rejected.includes(f)).forEach(f => {
            if (!files.some(g => g.name === f.name && g.size === f.size)) files.push(f);
        });
        error.textContent = rejected.length ? `Can't read ${rejected.map(f => f.name).join(", ")}. Try a PDF, Word, image or audio file.` : "";
        render();
    }
    input.addEventListener("change", () => add([...input.files]));
    ["dragenter", "dragover"].forEach(type => zone.addEventListener(type, () => zone.classList.add("dragging")));
    ["dragleave", "drop"].forEach(type => zone.addEventListener(type, () => zone.classList.remove("dragging")));
    zone.addEventListener("drop", event => { event.preventDefault(); add([...event.dataTransfer.files]); });

    $$("[data-sample]").forEach(button => button.addEventListener("click", () => {
        add([new File([button.dataset.body], button.dataset.sample, { type: "text/plain" })]);
        form.scrollIntoView({ block: "center", behavior: "smooth" });
        showToast("Sample added. Choose your options, then press Summarize.");
    }));

    form.addEventListener("submit", event => {
        // Leave room for the rest of the form within the server's 16 MB limit
        if (files.reduce((sum, f) => sum + f.size, 0) > maxBytes - 10240) {
            event.preventDefault();
            error.textContent = "These files are over 16 MB in total. Remove one and try again.";
            return;
        }
        $("#workingTitle").textContent = files.length === 1 ? "Working on your document" : `Working on ${files.length} documents`;
        working.hidden = false;
    });
    addEventListener("pageshow", () => working.hidden = true);
}

// ===== Words appear one after another =====
function animateWords(el) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const original = el.textContent, parts = original.split(/(\s+)/);
    if (parts.length > 900) return;
    el.replaceChildren(...parts.map((part, i) => {
        if (!part.trim()) return part;
        const word = document.createElement("span");
        word.className = "word";
        word.style.animationDelay = `${Math.min(i * 14, 2400)}ms`;
        word.textContent = part;
        return word;
    }));
    // Back to plain text afterwards, so the effect plays only once
    setTimeout(() => el.textContent = original, Math.min(parts.length * 14, 2400) + 500);
}
$$("[data-words]").forEach(animateWords);

// ===== Audio player with waveform =====
$$("[data-player]").forEach(async player => {
    const audio = $("audio", player), ui = $(".player-ui", player), bars = $(".wave-bars", player), range = $("input", player), time = $(".player-time", player), toggle = $(".player-toggle", player);
    try {
        const response = await fetch(audio.src);
        const context = new OfflineAudioContext(1, 1, 22050);
        const samples = (await context.decodeAudioData(await response.arrayBuffer())).getChannelData(0);
        const count = 56, size = Math.floor(samples.length / count), peaks = [];
        for (let i = 0; i < count; i++) {
            let peak = 0;
            for (let j = i * size; j < (i + 1) * size; j += 8) peak = Math.max(peak, Math.abs(samples[j]));
            peaks.push(peak);
        }
        const top = Math.max(...peaks) || 1;
        bars.replaceChildren(...peaks.map((peak, i) => {
            const bar = document.createElement("i");
            bar.style.height = `${12 + peak / top * 88}%`;
            bar.style.animationDelay = `${i * 12}ms`;
            return bar;
        }));
    } catch (e) {
        return; // the browser's own controls stay in place
    }
    audio.controls = false;
    ui.hidden = false;
    const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
    function update() {
        const done = audio.duration ? audio.currentTime / audio.duration : 0;
        [...bars.children].forEach((bar, i) => bar.classList.toggle("played", i / bars.children.length < done));
        range.value = done * 1000;
        time.textContent = clock(audio.paused && !audio.currentTime ? audio.duration || 0 : audio.currentTime);
        if (!audio.paused) requestAnimationFrame(update);
    }
    toggle.addEventListener("click", () => audio.paused ? audio.play() : audio.pause());
    range.addEventListener("input", () => { if (audio.duration) audio.currentTime = range.value / 1000 * audio.duration; });
    ["play", "pause", "ended", "seeked", "loadedmetadata"].forEach(type => audio.addEventListener(type, () => {
        player.classList.toggle("playing", !audio.paused);
        toggle.setAttribute("aria-label", audio.paused ? "Play summary" : "Pause");
        update();
    }));
    update();
});

// ===== Workspace: summary, document and chat =====
$$("[data-workspace]").forEach(space => {
    const log = $(".chat-log", space), input = $(".chat-input", space), send = $("button[type=submit]", space), doc = $(".doc-text", space), map = $(".doc-map", space);
    const tabs = $$("[data-tab]", space), chat = $(".result-chat", space), status = $(".chat-status", space), pens = $$(".pens input", space), notesButton = $("[data-notes]", space), menu = $(".select-menu", space);
    const text = doc.textContent;
    const marks = [];   // { start, end, pen, turn } - turn is null for passages the reader marked
    const turns = [];   // { question, answer, bubble, pen }
    let busy = false, moodTimer;

    // --- Tabs ---
    function openTab(name) {
        tabs.forEach(tab => {
            const active = tab.dataset.tab === name;
            tab.setAttribute("aria-selected", active);
            tab.tabIndex = active ? 0 : -1;
        });
        $$("[data-panel]", space).forEach(panel => panel.hidden = panel.dataset.panel !== name);
        drawMap();
    }
    tabs.forEach((tab, i) => {
        tab.addEventListener("click", () => openTab(tab.dataset.tab));
        tab.addEventListener("keydown", event => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            const other = tabs[1 - i];
            openTab(other.dataset.tab);
            other.focus();
        });
    });

    // --- Doc's face ---
    function mood(name, message) {
        chat.dataset.mood = name;
        if (message) status.textContent = message;
        clearTimeout(moodTimer);
        if (name === "happy" || name === "sorry") moodTimer = setTimeout(() => chat.dataset.mood = "idle", 2600);
    }
    const pupils = $(".pupils", space), face = $(".face", space);
    if (matchMedia("(hover: hover)").matches) document.addEventListener("pointermove", event => {
        const box = face.getBoundingClientRect();
        const dx = event.clientX - box.left - box.width / 2, dy = event.clientY - box.top - box.height / 2, far = Math.hypot(dx, dy) || 1, reach = Math.min(4, far / 30);
        pupils.style.transform = `translate(${dx / far * reach}px, ${dy / far * reach}px)`;
    });

    // --- Highlights ---
    const pen = () => +pens.find(p => p.checked).value;
    const nextPen = () => pens[(pen() + 1) % pens.length].checked = true;

    function draw(fresh) {
        const top = doc.scrollTop;
        const edges = [...new Set([0, text.length, ...marks.flatMap(m => [m.start, m.end])])].sort((a, b) => a - b);
        doc.replaceChildren(...edges.slice(0, -1).map((start, i) => {
            const end = edges[i + 1], owner = marks.findLast(m => m.start <= start && m.end >= end);
            if (!owner) return text.slice(start, end);
            const el = document.createElement("mark");
            el.className = `pen-${owner.pen}` + (owner === fresh ? " sweep" : "");
            el.dataset.mark = marks.indexOf(owner);
            el.tabIndex = 0;
            el.setAttribute("role", "button");
            el.title = owner.turn === null ? "Your mark. Click to remove it." : "Click to see the answer";
            el.textContent = text.slice(start, end);
            return el;
        }));
        doc.scrollTop = top;
        notesButton.disabled = !marks.length && !turns.length;
        drawMap();
    }
    function drawMap() {
        if (!doc.clientHeight) return;
        map.replaceChildren(...marks.map((mark, i) => {
            const el = $(`[data-mark="${i}"]`, doc);
            if (!el) return "";
            const tick = document.createElement("button");
            tick.type = "button";
            tick.tabIndex = -1;
            tick.className = `pen-${mark.pen}`;
            tick.style.top = `${el.offsetTop / doc.scrollHeight * 100}%`;
            tick.addEventListener("click", () => reveal(mark));
            return tick;
        }));
    }
    function addMark(start, end, colour, turn) {
        const mark = { start, end, pen: colour, turn };
        marks.push(mark);
        return mark;
    }
    function reveal(mark) {
        openTab("document");
        draw(mark);
        const el = $(`[data-mark="${marks.indexOf(mark)}"]`, doc);
        if (!el) return;
        doc.scrollTo({ top: el.offsetTop - doc.clientHeight / 3, behavior: innerWidth > 860 ? "smooth" : "instant" }); // two smooth scrolls at once cancel each other
        if (innerWidth <= 860) doc.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    function useMark(el) {
        const mark = marks[el.dataset.mark];
        if (mark.turn === null) {
            marks.splice(marks.indexOf(mark), 1);
            return draw();
        }
        const { bubble } = turns[mark.turn];
        log.scrollTo({ top: bubble.offsetTop - 20, behavior: innerWidth > 860 ? "smooth" : "instant" });
        if (innerWidth <= 860) bubble.scrollIntoView({ block: "center", behavior: "smooth" });
        bubble.classList.remove("pulse");
        void bubble.offsetWidth;
        bubble.classList.add("pulse");
    }
    doc.addEventListener("click", event => {
        const el = event.target.closest("[data-mark]");
        if (el && getSelection().isCollapsed) useMark(el);
    });
    doc.addEventListener("keydown", event => {
        if ((event.key === "Enter" || event.key === " ") && event.target.dataset.mark) { event.preventDefault(); useMark(event.target); }
    });
    new ResizeObserver(drawMap).observe(doc);

    // Finds the quoted passage, allowing for different spacing and line breaks
    function locate(source) {
        const words = (source || "").trim().split(/\s+/).filter(Boolean);
        for (const length of new Set([words.length, Math.min(words.length, 8)])) {
            if (length < 2) continue;
            const pattern = words.slice(0, length).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
            const match = new RegExp(pattern, "i").exec(text);
            if (match) return [match.index, match.index + match[0].length];
        }
        return null;
    }

    // --- Chat ---
    function bubble(kind, content, colour) {
        const el = document.createElement("p");
        el.className = `bubble bubble-${kind}` + (colour === undefined ? "" : ` pen-${colour}`);
        el.textContent = content;
        log.appendChild(el);
        log.scrollTop = log.scrollHeight;
        return el;
    }
    async function ask(question, { label = question, place = null } = {}) {
        if (busy || !question) return;
        busy = send.disabled = true;
        input.value = "";
        const colour = pen();
        $$(".quick, .followups", log).forEach(el => el.remove());
        bubble("user", label, colour);
        const reply = bubble("doc", "");
        reply.innerHTML = '<span class="dots" aria-label="Thinking"><i></i><i></i><i></i></span>';
        mood("thinking", "Checking the pages…");
        try {
            const response = await fetch("/ask_question", {
                method: "POST",
                headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken },
                body: JSON.stringify({ question, context: text, history: turns.slice(-4).map(t => ({ question: t.question, answer: t.answer })) })
            });
            const data = await response.json();
            if (!response.ok || !("source" in data)) throw new Error(data.answer || "");
            reply.textContent = data.answer || "No answer came back. Please try again.";
            animateWords(reply);
            turns.push({ question: label, answer: data.answer, bubble: reply, pen: colour });
            place = place || locate(data.source);
            if (place) {
                const mark = addMark(...place, colour, turns.length - 1);
                turns.at(-1).passage = text.slice(...place).replace(/\s+/g, " ");
                const button = document.createElement("button");
                button.type = "button";
                button.className = `source-link pen-${colour}`;
                button.textContent = "Show in document";
                button.addEventListener("click", () => reveal(mark));
                reply.after(button);
                if (innerWidth > 860) reveal(mark); else draw();
                mood("happy", "Found it. I marked the passage for you.");
            } else {
                draw();
                mood("happy", "Here's my answer. No single passage to point to.");
            }
            if (data.followups?.length) {
                const row = document.createElement("div");
                row.className = "followups";
                row.append(...data.followups.map((next, i) => {
                    const chip = document.createElement("button");
                    chip.type = "button";
                    chip.className = "chip";
                    chip.textContent = next;
                    chip.style.animationDelay = `${300 + i * 120}ms`;
                    chip.addEventListener("click", () => ask(next));
                    return chip;
                }));
                log.appendChild(row);
            }
            nextPen();
        } catch (error) {
            reply.textContent = (error instanceof TypeError || error instanceof SyntaxError || !error.message) ? "Couldn't get an answer. Check your connection and try again." : error.message;
            reply.classList.add("bubble-error");
            mood("sorry", "That didn't work. Try me again in a moment.");
        }
        log.scrollTo({ top: Math.max(0, reply.offsetTop - 90), behavior: "smooth" });
        busy = send.disabled = false;
        if (innerWidth > 860) input.focus({ preventScroll: true });
    }
    $(".chat-form", space).addEventListener("submit", event => { event.preventDefault(); ask(input.value.trim()); });
    $$("[data-suggest]", space).forEach((button, i) => button.addEventListener("click", () => { pens[i].checked = true; ask(button.dataset.suggest); }));

    // --- Voice questions, where the browser supports them ---
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition, mic = $(".mic", space);
    if (Recognition) {
        mic.hidden = false;
        let listening = null;
        mic.addEventListener("click", () => {
            if (listening) return listening.stop();
            listening = new Recognition();
            listening.lang = navigator.language || "en-IN";
            listening.interimResults = true;
            listening.onresult = event => input.value = [...event.results].map(result => result[0].transcript).join("");
            listening.onerror = event => { if (event.error !== "aborted" && event.error !== "no-speech") showToast("Couldn't use the microphone. Check that this site is allowed to.", true); };
            listening.onend = () => { listening = null; mic.classList.remove("on"); mood("idle", "Press the arrow when your question looks right."); input.focus(); };
            listening.start();
            mic.classList.add("on");
            mood("thinking", "Listening…");
        });
    }

    // --- Menu on selected text ---
    let picked = null;
    document.addEventListener("selectionchange", () => {
        const selection = getSelection();
        const inside = selection.rangeCount && selection.toString().trim().length > 2 && doc.contains(selection.anchorNode) && doc.contains(selection.focusNode);
        menu.hidden = !inside;
        if (!inside) return;
        const range = selection.getRangeAt(0), before = document.createRange();
        before.setStart(doc, 0);
        before.setEnd(range.startContainer, range.startOffset);
        const start = before.toString().length;
        picked = [start, start + range.toString().length];
        const box = range.getBoundingClientRect(), width = menu.offsetWidth;
        menu.style.left = `${Math.max(12, Math.min(innerWidth - width - 12, box.left + box.width / 2 - width / 2))}px`;
        menu.style.top = `${Math.max(90, Math.min(innerHeight - 64, box.bottom + 10))}px`;
    });
    doc.addEventListener("scroll", () => menu.hidden = true);
    menu.addEventListener("pointerdown", event => event.preventDefault());
    menu.addEventListener("click", event => {
        const act = event.target.dataset.act;
        if (!act) return;
        const place = picked, passage = text.slice(...place).trim(), short = passage.length > 70 ? passage.slice(0, 70) + "…" : passage;
        getSelection().removeAllRanges();
        menu.hidden = true;
        if (act === "mark") {
            const mark = addMark(...place, pen(), null);
            draw(mark);
            nextPen();
            return;
        }
        const long = passage.slice(0, 900);
        if (act === "explain") ask(`Explain this passage in simple words: "${long}"`, { label: `Explain: "${short}"`, place });
        else {
            const language = act === "hindi" ? "Hindi" : "Marathi";
            ask(`Translate this passage into ${language}, in Devanagari script. Give only the translation as your answer: "${long}"`, { label: `In ${language}: "${short}"`, place });
        }
    });

    // --- Notes ---
    notesButton.addEventListener("click", async () => {
        const own = marks.filter(mark => mark.turn === null).map(mark => `- ${text.slice(mark.start, mark.end).replace(/\s+/g, " ").trim()}`);
        const notes = [
            ...turns.map(turn => `Q: ${turn.question}\nA: ${turn.answer}` + (turn.passage ? `\nFrom the document: "${turn.passage}"` : "")),
            ...(own.length ? ["My marks:\n" + own.join("\n")] : [])
        ].join("\n\n");
        try {
            await navigator.clipboard.writeText(notes);
            showToast("Notes copied, with your questions, answers and marks.");
        } catch (e) {
            showToast("Couldn't copy the notes. Your browser blocked it.", true);
        }
    });
});
