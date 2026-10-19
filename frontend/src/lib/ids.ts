export function shortId(id: string | null | undefined, size = 8): string {
  if (!id) return "";
  const hex = id.replace(/-/g, "");
  if (hex.length <= size || !/^[0-9a-f]+$/i.test(hex)) return id;
  return hex.slice(-size);
}
