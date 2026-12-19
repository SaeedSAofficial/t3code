export function lessonsFrom(text: string) {
  return [...text.matchAll(/^#{1,6}\s+Lessons\s*\r?\n([\s\S]*?)(?=^#{1,6}\s|(?![\s\S]))/gim)]
    .map((match) => match[1]?.trim() ?? "")
    .filter(Boolean);
}
export function appendLesson(text: string, lesson: string) {
  if (lessonsFrom(text).some((section) => section.includes(lesson))) return text;
  const heading = /^## Lessons[ \t]*\r?$/im.exec(text);
  if (!heading) return text.trimEnd() + "\n\n## Lessons\n\n" + lesson + "\n";
  const start = heading.index + heading[0].length;
  const after = text.slice(start);
  const end = after.search(/^#{1,2} /m);
  const index = end < 0 ? text.length : start + end;
  return text.slice(0, index).trimEnd() + "\n" + lesson + "\n\n" + text.slice(index);
}
export function overdue(text: string, today: string) {
  return [...new Set(text.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [])].filter((date) => date < today);
}
export function localDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
