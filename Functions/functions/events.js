exports.batteryChanges = (before, after) => {
  const units = after?.['Main Units'];
  if (!units || typeof units !== 'object' || Array.isArray(units)) return [];
  const changes = [];
  for (const [unit, data] of Object.entries(units)) {
    const level = data?.['Battery Level'];
    if (!Number.isFinite(level) || level < 0 || level > 100) continue;
    if (before?.['Main Units']?.[unit]?.['Battery Level'] === level) continue;
    changes.push({ unit, level });
  }
  return changes;
};

exports.occupancyChange = (before, after) => {
  const state = after?.Occupied;
  if (typeof state !== 'boolean' || state === before?.Occupied) return null;
  return state;
};
