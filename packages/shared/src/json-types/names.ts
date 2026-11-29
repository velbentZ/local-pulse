function words(name: string): string[] {
  return name.slice(0, 120).replace(/([a-z0-9])([A-Z])/g, '$1 $2').match(/[A-Za-z0-9]+/g) ?? [];
}

export function typeName(name: string, fallback: string): string {
  const stem = words(name).map((word) => word[0]!.toUpperCase() + word.slice(1)).join('');
  if (!stem) return fallback;
  return /^\d/.test(stem) ? fallback + stem : stem;
}

export function snakeName(name: string): string {
  return words(name).join('_').toLowerCase();
}

export function uniqueNames() {
  const used = new Set<string>();
  const next = new Map<string, number>();
  return (stem: string): string => {
    let name = stem;
    let suffix = next.get(stem) ?? 2;
    while (used.has(name)) name = stem + suffix++;
    next.set(stem, suffix);
    used.add(name);
    return name;
  };
}
