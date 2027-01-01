import {read,write,download,key} from "./session.js";
import {element,schedule,platforms} from "./planner.js";
import {bestHour,csv,groups,localSlot,dayKey} from "./insights.js";
import {t} from "./locale.js";

const $ = id=>document.getElementById(id);
const network = $("analysisNetwork");
const report = text => $("insightStatus").textContent = text;
const history = () => read("results",[]);
const label = name => name === "self" ? t("My account","मेरा खाता") : name.slice(5);
const totals = rows => groups(rows,"account").map(row =>
    [label(row.name),row.posts,row.views,row.actions,row.rate.toFixed(2)+"%"]);
const subset = () => history().filter(row => row.platform === network.value);

function render() {
    const rows = subset();
    const best = bestHour(rows,network.value);
    $("bestTime").textContent = best ? best.name + ":00 – " + best.name + ":59" :
        t("No clear winner yet","अभी पर्याप्त अंतर नहीं है");
    $("sampleSize").textContent = best ?
        best.rate.toFixed(2) + t("% engagement across ","% जुड़ाव · ") + best.posts + t(" of your posts in this hour."," पोस्ट इस घंटे में।") :
        t("Compare at least two posts per hour across two different hours on your account. Ties give no recommendation.",
          "अपने खाते के दो अलग घंटों में कम से कम दो-दो पोस्ट दर्ज करें। बराबरी पर सुझाव नहीं मिलेगा।");
    const table = $("competitors");
    table.replaceChildren();
    if (!rows.length) {
        const tr = element("tr","");
        const cell = element("td",t("No results recorded for this platform.","इस प्लेटफ़ॉर्म के नतीजे दर्ज नहीं हुए हैं।"));
        cell.colSpan = 5;
        tr.append(cell);
        table.append(tr);
    }
    for (const values of totals(rows)) {
        const tr = element("tr","");
        for (const value of values) tr.append(element("td",value));
        table.append(tr);
    }
    $("rawResults").replaceChildren();
    for (const row of rows) {
        const line = element("div","","line inset");
        const remove = element("button",t("Remove","हटाएँ"),"danger");
        remove.onclick = () => {
            if (!confirm(t("Remove this result?","यह नतीजा हटाएँ?"))) return;
            save(history().filter(item => item.id !== row.id));
        };
        line.append(element("small",label(row.account)+" · "+row.date.replace("T"," ")+" · "+row.actions+" / "+row.views),remove);
        $("rawResults").append(line);
    }
}

function save(rows) {
    try {
        write("results",rows);
        render();
        report(t("Results updated.","नतीजे अपडेट हुए।"));
        return true;
    } catch {report(t("Storage unavailable.","स्टोरेज उपलब्ध नहीं है।"));return false;}
}
$("whose").onchange = () => {
    $("named").hidden = $("whose").value === "me";
    $("handle").required = !$("named").hidden;
};
$("logResult").onsubmit = event => {
    event.preventDefault();
    const own = $("whose").value === "me";
    const name = $("handle").value.trim().toLowerCase();
    const date = $("posted").value;
    const when = localSlot(...date.split("T"));
    if (!when || when > new Date() || (!own && !name)) return report(t("Enter a past date and account.","बीती तारीख और खाता दर्ज करें।"));
    const row = {id:crypto.randomUUID(), own, account: own ? "self" : "peer:"+name,
        platform:network.value, date, hour:date.slice(11,13), views:Number($("views").value),actions:Number($("actions").value)};
    try {
        const rows = history();
        if (rows.some(r=>r.date===date && r.platform===row.platform && r.account===row.account &&
            r.views===row.views && r.actions===row.actions)) return report(t("Result already recorded.","यह नतीजा पहले से मौजूद है।"));
        if (save([row,...rows])) $("views").value = $("actions").value = "";
    } catch {report(t("Check storage.","स्टोरेज जाँचें।"));}
};
$("realCSV").onclick = () => {
    try {
        const posts = schedule();
        const rows = subset();
        const best = bestHour(rows,network.value);
        const lines = [["Report date",dayKey(new Date())],["Platform","Upcoming plans","Elapsed plans"]];
        const now = Date.now();
        for (const platform of platforms) {
            const matched = posts.filter(p=>p.platform===platform);
            const count = matched.filter(p=>Date.parse(p.scheduledAt)>now).length;
            lines.push([platform,count,matched.length-count]);
        }
        lines.push([],["Performance",network.value],["Best recorded hour",best ? best.name+":00" : "Insufficient evidence"],
            ["Account","Posts","Impressions","Interactions","Engagement"],...totals(rows),[],
            ["Account","Local time","Impressions","Interactions"],
            ...rows.map(r=>[label(r.account),r.date,r.views,r.actions]));
        download("report-"+network.value+".csv","\uFEFF"+csv(lines),"text/csv;charset=utf-8");
    } catch { report(t("Could not export the report.","रिपोर्ट डाउनलोड नहीं हुई।")); }
};
$("realPDF").onclick = () => {
    document.body.classList.add("reportOnly");
    try { window.print(); } finally { document.body.classList.remove("reportOnly"); }
};
network.onchange = () => {report(""); render();};
addEventListener("storage",e=>{if (!e.key || e.key===key("results")) render();});
try {render();} catch {report(t("Check storage.","स्टोरेज जाँचें।"));}
