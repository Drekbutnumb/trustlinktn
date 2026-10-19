const FSI = "⁨";
const PDI = "⁩";

export function isolate(text: string, locale: string): string {
  if (locale !== "ar" || text === "") return text;
  return `${FSI}${text}${PDI}`;
}
