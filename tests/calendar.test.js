import test from "node:test";
import assert from "node:assert/strict";
import { calendar } from "../js/calendar.js";

test("export instants in UTC and preserve punctuation and line breaks as text", () => {
    const event = calendar([{
        id: "123", platform: "LinkedIn", content: "Notes; one, two\nNEXT",
        scheduledAt: "2027-01-02T10:00:00+05:30"
    }]);
    assert.ok(event.includes("DTSTART:20270102T043000Z\r\n"));
    assert.ok(event.includes("DESCRIPTION:Notes\\; one\\, two\\nNEXT\r\n"));
    assert.ok(event.endsWith("END:VCALENDAR\r\n"));
});

test("fold long multilingual captions without splitting Unicode characters", () => {
    const content = "आइडिया 🎉 ".repeat(60);
    const event = calendar([{id: "a", platform: "X", content, scheduledAt:"2027-03-01T00:00:00Z"}]);
    assert.ok(event.split("\r\n").every(line => Buffer.byteLength(line) <= 75));
    assert.ok(event.replaceAll("\r\n ", "").includes(content));
});
