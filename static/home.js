// Home page: interactive example document and the scroll story.
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp01 = n => Math.min(1, Math.max(0, n));
const phase = (p, from, to) => { const t = clamp01((p - from) / (to - from)); return t * t * (3 - 2 * t); };

// ===== Example document =====
(() => {
    const demo = document.querySelector("[data-demo]");
    const page = demo.querySelector(".demo-page"), stage = demo.querySelector(".demo-stage"), answer = demo.querySelector(".demo-answer");
    const docs = [...demo.querySelectorAll(".demo-doc")], groups = [...demo.querySelectorAll(".demo-questions")], tabs = [...demo.querySelectorAll("[data-doc]")];
    let current = 0, step = 0, touched = false, timer;

    const face = demo.querySelector(".demo-face"), pupils = demo.querySelector(".pupils");
    function ask(button) {
        const pen = [...button.classList].find(name => name.startsWith("pen-"));
        answer.className = `demo-answer bubble ${pen}`;
        face.dataset.mood = "thinking";
        docs[current].querySelectorAll("mark").forEach(mark => {
            mark.className = mark.dataset.key === button.dataset.key ? `${pen} on` : "";
        });
        groups[current].querySelectorAll(".chip").forEach(chip => chip.setAttribute("aria-pressed", chip === button));
        answer.hidden = true;
        clearTimeout(timer);
        timer = setTimeout(() => { answer.textContent = button.dataset.answer; answer.hidden = false; face.dataset.mood = "happy"; }, calm ? 0 : 550);
    }
    function open(index) {
        current = index;
        docs.forEach((doc, i) => doc.hidden = i !== index);
        groups.forEach((group, i) => group.hidden = i !== index);
        tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", i === index));
        page.classList.remove("flip");
        void page.offsetWidth;
        page.classList.add("flip");
        ask(groups[index].querySelector(".chip"));
    }
    tabs.forEach((tab, i) => tab.addEventListener("click", () => { touched = true; open(i); }));
    groups.forEach(group => group.addEventListener("click", event => {
        const chip = event.target.closest(".chip");
        if (chip) { touched = true; ask(chip); }
    }));
    setTimeout(() => ask(groups[0].querySelector(".chip")), calm ? 0 : 1100);
    if (!calm) setInterval(() => {
        if (touched || document.hidden || scrollY > innerHeight) return;
        const chips = groups[current].querySelectorAll(".chip");
        ask(chips[++step % chips.length]);
    }, 4200);

    // The page leans towards the pointer, and the pointer leaves highlighter ink
    if (calm || !matchMedia("(hover: hover)").matches) return;
    document.querySelector("#hero").addEventListener("pointermove", event => {
        const box = stage.getBoundingClientRect();
        const x = (event.clientX - box.left - box.width / 2) / innerWidth, y = (event.clientY - box.top - box.height / 2) / innerHeight;
        page.style.setProperty("--ry", `${x * 16}deg`);
        page.style.setProperty("--rx", `${y * -12}deg`);
        stage.style.setProperty("--px", x);
        const eyes = face.getBoundingClientRect(), dx = event.clientX - eyes.left - eyes.width / 2, dy = event.clientY - eyes.top - eyes.height / 2, far = Math.hypot(dx, dy) || 1;
        pupils.style.transform = `translate(${dx / far * 4}px, ${dy / far * 4}px)`;
    });
    const canvas = page.querySelector("canvas"), ctx = canvas.getContext("2d");
    let trail = [], running = false;
    function size() { canvas.width = page.clientWidth; canvas.height = page.clientHeight; }
    new ResizeObserver(size).observe(page);
    function paint(now) {
        trail = trail.filter(point => now - point.time < 1400);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.lineWidth = 20;
        ctx.strokeStyle = getComputedStyle(page).getPropertyValue("--ink-trail");
        for (let i = 1; i < trail.length; i++) {
            if (trail[i].start) continue;
            ctx.globalAlpha = clamp01(1.4 - (now - trail[i].time) / 1000);
            ctx.beginPath();
            ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
            ctx.lineTo(trail[i].x, trail[i].y);
            ctx.stroke();
        }
        running = trail.length > 0;
        if (running) requestAnimationFrame(paint);
    }
    let fresh = true;
    page.addEventListener("pointerleave", () => fresh = true);
    page.addEventListener("pointermove", event => {
        trail.push({ x: event.offsetX, y: event.offsetY, time: performance.now(), start: fresh });
        fresh = false;
        if (!running) { running = true; requestAnimationFrame(paint); }
    });
})();

// ===== Scroll story: scattered pages gather into one summary =====
(() => {
    const story = document.querySelector(".story"), sheets = [...story.querySelectorAll(".sheet")], card = story.querySelector(".story-card"), captions = [...story.querySelectorAll("h2")];
    if (calm) return story.classList.add("static");
    // Fixed pseudo-random spread, so the pile looks the same on every visit
    const random = seed => { const x = Math.sin(seed * 127.1) * 43758.5453; return x - Math.floor(x); };
    const spread = sheets.map((_, i) => {
        const angle = i / sheets.length * Math.PI * 2 + random(i) * .5, distance = .55 + random(i + 50) * .5;
        return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance * .8, z: random(i + 9) * 380 - 260, rx: random(i + 20) * 70 - 35, ry: random(i + 30) * 80 - 40, rz: random(i + 40) * 100 - 50 };
    });
    let queued = false;
    function draw() {
        queued = false;
        const box = story.getBoundingClientRect();
        if (box.bottom < 0 || box.top > innerHeight) return;
        const p = clamp01(-box.top / (box.height - innerHeight));
        const gather = phase(p, .04, .38), marked = phase(p, .4, .58), fold = phase(p, .62, .82);
        const w = innerWidth * .5, h = innerHeight * .5;
        sheets.forEach((sheet, i) => {
            const s = spread[i], away = 1 - gather, depth = i - sheets.length;
            sheet.style.transform = `translate3d(${s.x * w * away + depth * .8 * gather}px, ${s.y * h * away - depth * 1.2 * gather}px, ${s.z * away + depth * 3}px) rotateX(${s.rx * away}deg) rotateY(${s.ry * away + fold * 90}deg) rotateZ(${s.rz * away + (random(i + 70) * 7 - 3.5) * gather * (1 - marked)}deg)`;
            sheet.style.visibility = fold > .98 ? "hidden" : "";
        });
        story.style.setProperty("--marked", marked);
        const turn = phase(p, .74, .92);
        card.style.transform = `rotateY(${(turn - 1) * 90}deg) scale(${.85 + turn * .15})`;
        card.style.visibility = turn < .02 ? "hidden" : "";
        const active = p < .38 ? 0 : p < .68 ? 1 : 2;
        captions.forEach((caption, i) => caption.classList.toggle("on", i === active));
    }
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
    addEventListener("scroll", queue, { passive: true });
    addEventListener("resize", queue);
    draw();
})();

document.querySelectorAll("[data-lang]").forEach(button => button.addEventListener("click", () => {
    document.querySelectorAll("[data-lang]").forEach(b => b.setAttribute("aria-pressed", b === button));
    document.querySelectorAll("[data-text]").forEach(text => {
        text.hidden = text.dataset.text !== button.dataset.lang;
        if (!text.hidden) animateWords(text);
    });
}));

// ===== Buttons drift towards the pointer =====
if (!calm && matchMedia("(hover: hover)").matches) document.querySelectorAll("[data-magnet]").forEach(button => {
    button.addEventListener("pointermove", event => {
        const box = button.getBoundingClientRect();
        button.style.translate = `${(event.clientX - box.left - box.width / 2) * .18}px ${(event.clientY - box.top - box.height / 2) * .3}px`;
    });
    button.addEventListener("pointerleave", () => button.style.translate = "");
});

// ===== Tile: mark sentences to build a summary =====
document.querySelectorAll("[data-marker]").forEach(tile => {
    const sentences = [...tile.querySelectorAll("[data-short]")], list = tile.querySelector("ul"), empty = tile.querySelector("[data-empty]");
    function set(sentence, on) {
        if ((sentence.getAttribute("aria-pressed") === "true") === on) return;
        sentence.setAttribute("aria-pressed", on);
        const index = sentences.indexOf(sentence);
        if (on) {
            const item = document.createElement("li");
            item.textContent = sentence.dataset.short;
            item.dataset.index = index;
            list.insertBefore(item, [...list.children].find(other => +other.dataset.index > index) || null);
        } else list.querySelector(`[data-index="${index}"]`).remove();
        empty.hidden = list.children.length > 0;
    }
    const toggle = sentence => set(sentence, sentence.getAttribute("aria-pressed") !== "true");
    sentences.forEach(sentence => {
        sentence.addEventListener("click", () => toggle(sentence));
        sentence.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(sentence); }
        });
    });
    tile.querySelector("[data-pick-all]").addEventListener("click", () => sentences.forEach((sentence, i) => setTimeout(() => set(sentence, "pick" in sentence.dataset), calm ? 0 : i * 130)));
});

// ===== Tile: summary length =====
document.querySelectorAll("[data-length]").forEach(tile => {
    const text = tile.querySelector(".length-text");
    const versions = [
        "Pay by the fifth. Give sixty days' notice to leave.",
        text.textContent,
        "Rent is due in advance by the fifth of each month, by bank transfer. A tenant who wants to leave early must give sixty days' written notice to the owner. The deposit is returned within thirty days, minus repairs beyond ordinary wear."
    ];
    tile.querySelector("input").addEventListener("input", event => {
        text.textContent = versions[event.target.value];
        animateWords(text);
    });
});

// ===== Tile: photo to text =====
document.querySelectorAll(".scan").forEach(scan => scan.querySelector("input").addEventListener("input", event => scan.style.setProperty("--cut", `${event.target.value}%`)));

// ===== Tile: listen =====
document.querySelectorAll("[data-voices]").forEach(tile => tile.querySelectorAll("[data-voice]").forEach(button => button.addEventListener("click", () => {
    tile.querySelectorAll("[data-voice]").forEach(b => b.setAttribute("aria-pressed", b === button));
    tile.querySelectorAll("[data-voice-panel]").forEach(panel => {
        panel.hidden = panel.dataset.voicePanel !== button.dataset.voice;
        panel.querySelector("audio").pause();
    });
})));

// ===== Tile: file cards that can be thrown =====
document.querySelectorAll(".toss").forEach(area => {
    const cards = [...area.children].map((el, i) => ({ el, x: 0, y: 0, vx: 0, vy: 0, turn: (i * 37 % 26) - 13, held: false }));
    let running = false, last;
    const limits = card => [Math.max(0, area.clientWidth - card.el.offsetWidth), Math.max(0, area.clientHeight - card.el.offsetHeight)];
    const place = card => card.el.style.transform = `translate(${card.x}px, ${card.y}px) rotate(${card.turn}deg)`;
    function layout() {
        cards.forEach((card, i) => {
            const [w, h] = limits(card);
            card.x = w * (i + .5) / cards.length;
            card.y = h * (i % 2 ? .82 : .15);
            place(card);
        });
    }
    function step(now) {
        const dt = Math.min(32, now - last) / 16;
        last = now;
        let moving = false;
        cards.forEach(card => {
            if (card.held || Math.abs(card.vx) + Math.abs(card.vy) < .05) return;
            const [w, h] = limits(card);
            card.x += card.vx * dt;
            card.y += card.vy * dt;
            card.turn = Math.max(-20, Math.min(20, card.turn + card.vx * .25 * dt));
            if (card.x < 0 || card.x > w) { card.vx *= -.65; card.x = Math.min(w, Math.max(0, card.x)); }
            if (card.y < 0 || card.y > h) { card.vy *= -.65; card.y = Math.min(h, Math.max(0, card.y)); }
            card.vx *= Math.pow(.95, dt);
            card.vy *= Math.pow(.95, dt);
            place(card);
            moving = true;
        });
        running = moving;
        if (moving) requestAnimationFrame(step);
    }
    cards.forEach(card => {
        let from, time;
        card.el.addEventListener("pointerdown", event => {
            card.el.setPointerCapture(event.pointerId);
            card.held = true;
            card.vx = card.vy = 0;
            from = [event.clientX, event.clientY];
            time = performance.now();
            area.appendChild(card.el);
            card.el.setPointerCapture(event.pointerId);
        });
        card.el.addEventListener("pointermove", event => {
            if (!card.held) return;
            const dx = event.clientX - from[0], dy = event.clientY - from[1], now = performance.now(), dt = Math.max(4, now - time) / 16, [w, h] = limits(card);
            card.x = Math.min(w, Math.max(0, card.x + dx));
            card.y = Math.min(h, Math.max(0, card.y + dy));
            card.vx = card.vx * .4 + dx / dt * .6;
            card.vy = card.vy * .4 + dy / dt * .6;
            from = [event.clientX, event.clientY];
            time = now;
            place(card);
        });
        const release = () => {
            if (!card.held) return;
            card.held = false;
            if (calm || performance.now() - time > 120) card.vx = card.vy = 0;
            if (!running) { running = true; last = performance.now(); requestAnimationFrame(step); }
        };
        card.el.addEventListener("pointerup", release);
        card.el.addEventListener("pointercancel", release);
    });
    let width = 0;
    new ResizeObserver(() => { if (area.clientWidth !== width) { width = area.clientWidth; layout(); } }).observe(area);
});
