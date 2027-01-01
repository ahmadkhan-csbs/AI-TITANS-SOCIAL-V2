import "./results.js";
import { demo, download } from "./session.js";
import { element, watchSchedule, drafts, platforms } from "./planner.js";

// All summaries, chart points and exports come from the same illustrative rows.
const sample = [
    ["LinkedIn", 8400, 58000, 84, "9.2%", [6200,6500,6900,6800,7400,7600,8120,8400]],
    ["Instagram", 5800, 43000, 67, "8.8%", [4800,4700,5100,5300,5200,5600,5570,5800]],
    ["Facebook", 2900, 21000, 45, "8.1%", [2140,2260,2400,2490,2530,2520,2610,2900]],
    ["X", 1200, 9000, 33, "7.5%", [600,660,820,900,940,1080,1170,1200]],
    ["Threads", 950, 6200, 16, "7.9%", [450,525,550,700,750,790,870,950]]
];
const $ = id => document.getElementById(id);
$("sampleReport").open = demo;
watchSchedule((posts, now) => {
    try {
        $("draftTotal").textContent = new Set(drafts().map(item => item.draftId || "original")).size;
    } catch { $("draftTotal").textContent = "—"; }
    $("mix").replaceChildren();
    if (!posts) {
        $("planTotal").textContent = $("elapsedTotal").textContent = "—";
        $("mix").textContent = "Could not read the local schedule.";
        return;
    }
    const next = posts.filter(post => Date.parse(post.scheduledAt) > now.getTime());
    $("planTotal").textContent = next.length;
    $("elapsedTotal").textContent = posts.length - next.length;
    for (const name of platforms) {
        const count = next.filter(post => post.platform === name).length;
        const line = element("div", "", "mixLine");
        const meter = element("progress", "");
        meter.max = Math.max(next.length, 1);
        meter.value = count;
        meter.setAttribute("aria-label", name + " share of upcoming plans");
        line.append(element("span", name), meter, element("strong", count));
        $("mix").append(line);
    }
});

const filtered = () => sample.filter(row => !$("filter").value || row[0] === $("filter").value);
function render() {
    const rows = filtered();
    ["followersCount","reachCount","postCount"].forEach((id,i) => {
        $(id).textContent = rows.reduce((total,row) => total + row[i+1],0).toLocaleString();
    });
    $("rows").replaceChildren();
    for (const row of rows) {
        const tr = element("tr","");
        for (const cell of row.slice(0,5)) tr.append(element("td", cell));
        $("rows").append(tr);
    }
    $("chart").replaceChildren();
    const totals = [1,5,10,15,20,24,27,30].map((day,i) => ({
        day, followers: rows.reduce((sum,row) => sum + row[5][i],0)
    }));
    const max = Math.max(...totals.map(item => item.followers));
    for (const {day, followers} of totals) {
        const bar = element("div", "");
        const block = element("span", "");
        block.style.height = Math.round(126 * followers / max) + "px";
        bar.append(element("strong", followers.toLocaleString()), block, element("small", "Day " + day));
        $("chart").append(bar);
    }
}

$("filter").onchange = render;
$("downloadPDF").onclick = () => window.print();
$("downloadCSV").onclick = () => {
    const rows = filtered().map(row => row.slice(0,5).join(","));
    download("sample-analytics.csv", ["Platform,Followers,Reach,Posts,Engagement",...rows].join("\r\n"), "text/csv;charset=utf-8");
};
render();
