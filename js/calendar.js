// RFC 5545 limits content lines to 75 octets, including the continuation space.
function fold(line) {
    const encoder = new TextEncoder();
    let result = "";
    let length = 0;
    for (const character of line) {
        const size = encoder.encode(character).byteLength;
        if (length + size > 75) {
            result += "\r\n ";
            length = 1;
        }
        result += character;
        length += size;
    }
    return result;
}

function escapeText(text) {
    return text.replace(/[\\;,]/g, value => "\\" + value).replace(/\r\n?|\n/g, "\\n");
}

function stamp(date) {
    return date.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

export function calendar(posts, now = new Date()) {
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AI Titans Social//Planner//EN"];
    for (const post of posts) {
        lines.push(
            "BEGIN:VEVENT",
            "UID:" + escapeText(post.id) + "@ai-titans-social",
            "DTSTAMP:" + stamp(now),
            "DTSTART:" + stamp(new Date(post.scheduledAt)),
            "DURATION:PT15M",
            "SUMMARY:Post on " + escapeText(post.platform),
            "DESCRIPTION:" + escapeText(post.content),
            "CLASS:PRIVATE",
            "END:VEVENT"
        );
    }
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
}
