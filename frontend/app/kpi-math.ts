export function sparklinePath(values: (number | null)[]): string {
  const present = values.filter((value): value is number => value !== null);
  if (present.length === 0) return "";
  const min = Math.min(...present);
  const max = Math.max(...present);
  let drawing = false;
  return values.map((value, index) => {
    if (value === null) {
      drawing = false;
      return "";
    }
    const x = values.length === 1 ? 50 : index * 100 / (values.length - 1);
    const y = max === min ? 15 : 28 - (value - min) * 26 / (max - min);
    const command = drawing ? "L" : "M";
    drawing = true;
    return `${command}${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(" ");
}

export function referencePositions(value: number, min: number, max: number, reference: number) {
  const position = (point: number) => Math.max(0, Math.min(100, (point - min) / (max - min) * 100));
  return { value: position(value), reference: position(reference) };
}

export function previousChange(value: number | null, history: (number | null)[]): number | null {
  const previous = history.at(-2);
  return value === null || previous === undefined || previous === null ? null : value - previous;
}
