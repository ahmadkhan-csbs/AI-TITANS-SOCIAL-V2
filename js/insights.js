// All rates use total interactions / total impressions, so tiny posts don't dominate.
export function groups(rows, field) {
    const totals = new Map();
    for (const row of rows) {
        const name = row[field];
        const item = totals.get(name) || {name, posts:0, views:0, actions:0};
        item.views += row.views;
        item.actions += row.actions;
        item.posts++;
        totals.set(name, item);
    }
    return Array.from(totals.values(), item => ({...item, rate:100 * item.actions / item.views}))
        .sort((a,b) => b.rate - a.rate || b.views - a.views);
}

export function bestHour(rows, platform) {
    const own = rows.filter(row => row.own && row.platform === platform);
    const eligible = groups(own,"hour").filter(group => group.posts >= 2);
    return eligible.length >= 2 && eligible[0].rate > eligible[1].rate ? eligible[0] : null;
}

export function csv(rows) {
    return rows.map(row => row.map(cell => {
        let text = String(cell);
        if (/^\s*[=+@-]/.test(text)) text = "'" + text;
        return '"' + text.replaceAll('"','""') + '"';
    }).join(",")).join("\r\n");
}

export function dayKey(value) {
    return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0,10);
}

export function localSlot(day, time) {
    const slot = new Date(day + "T" + time);
    if (!Number.isFinite(slot.getTime()) || dayKey(slot) !== day || slot.toTimeString().slice(0,5) !== time) return null;
    return slot;
}
