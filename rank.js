export function compareGroups(a, b, order) {
  if (order === 'price') return a.total - b.total || a.distance - b.distance;
  if (order === 'center') return a.distance - b.distance || a.total - b.total;
  return a.score - b.score || a.distance - b.distance || a.total - b.total;
}

export function rankGroups(map, { quantity, budget, order, centerOnly }) {
  if (quantity > map.limit || !map.columns || !map.rows.length) return [];
  const groups = [];
  const centerColumn = (map.columns + 1) / 2;
  const centerRow = (map.rows.length - 1) / 2;

  for (const [rowIndex, row] of map.rows.entries()) {
    const seats = [...row.seats].sort((a, b) => a.column - b.column);
    for (let start = 0; start + quantity <= seats.length; start++) {
      const block = seats.slice(start, start + quantity);
      if (!block.every((seat, index) => seat.available && Number.isFinite(seat.price) &&
        seat.price > 0 && seat.column === block[0].column + index)) continue;

      const total = block.reduce((sum, seat) => sum + Math.round(seat.price * 100), 0) / 100;
      if (total > budget) continue;

      const midpoint = (block[0].column + block.at(-1).column) / 2;
      const across = Math.abs(midpoint - centerColumn) / Math.max(1, centerColumn - 1);
      const depth = Math.abs(rowIndex - centerRow) / Math.max(1, centerRow);
      const centered = across <= 0.2 && depth <= 0.4;
      if (centerOnly && !centered) continue;

      const distance = 0.7 * across + 0.3 * depth;
      groups.push({
        row: row.label,
        seats: block.map(({ id, price }) => ({ id, price })),
        total,
        centered,
        distance,
        score: 0.7 * distance + 0.3 * total / budget,
      });
    }
  }

  return groups.sort((a, b) => compareGroups(a, b, order));
}
