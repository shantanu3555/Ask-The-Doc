// Charts for the admin dashboard and insights pages. Helpers come from script.js.
const charts = [];
const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function drawChart(id, type, labels, values, label) {
    const canvas = document.getElementById(id);
    if (!canvas) return;
    const accent = token("--accent"), muted = token("--muted");
    charts.push(new Chart(canvas, {
        type,
        data: {
            labels,
            datasets: [{
                label, data: values, borderColor: accent, borderWidth: type === "line" ? 2.5 : 0,
                backgroundColor: type === "line" ? accent + "22" : accent,
                fill: true, tension: .35, cubicInterpolationMode: "monotone", pointBackgroundColor: accent, pointRadius: 3, borderRadius: 5, maxBarThickness: 48
            }]
        },
        options: {
            maintainAspectRatio: false,
            font: { family: "Figtree" },
            plugins: { legend: { display: false } },
            scales: {
                x: { grid: { display: false }, ticks: { color: muted } },
                y: { beginAtZero: true, grid: { color: token("--line") }, border: { display: false }, ticks: { color: muted, precision: 0 } }
            }
        }
    }));
}
const dayLabel = iso => new Date(iso + "T00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" });

async function load(url, render) {
    try {
        const response = await fetch(url);
        const data = await response.json();
        if (!response.ok || data.error) throw new Error(data.error);
        const draw = () => { charts.splice(0).forEach(chart => chart.destroy()); render(data); };
        draw();
        document.addEventListener("themechange", draw);
    } catch (e) {
        console.error(e);
        showToast("Couldn't load the charts. Refresh the page to try again.", true);
    }
}

if (document.getElementById("summaryChart")) {
    load("/admin/data", data => {
        const days = data.summary_counts_by_date;
        drawChart("summaryChart", "line", Object.keys(days).map(dayLabel), Object.values(days), "Summaries");
    });
}

if (document.getElementById("registrationChart")) {
    load("/admin/insights/data", data => {
        $("#active-users").textContent = data.active_stats.active;
        $("#total-users").textContent = data.active_stats.total;
        drawChart("registrationChart", "bar", data.registration_trends.map(d => dayLabel(d.date)), data.registration_trends.map(d => d.count), "New users");
        drawChart("formatChart", "bar", data.format_usage.map(d => d.format.toUpperCase()), data.format_usage.map(d => d.count), "Summaries");
        $("#topUsersTable").replaceChildren(...data.top_users.map(user => {
            const row = document.createElement("tr");
            [user.email, user.count].forEach((value, i) => {
                const cell = document.createElement("td");
                cell.textContent = value;
                if (i) cell.className = "num";
                row.appendChild(cell);
            });
            return row;
        }));
    });
}

$$(".view-summary-btn").forEach(button => button.addEventListener("click", () => {
    $("#modalSummaryContent").textContent = button.dataset.summary;
    $("#summaryModal").showModal();
}));
