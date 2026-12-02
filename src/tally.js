// One honest count for the atlas. The desk board counts its tickets; the repo also holds
// founding plates that were never tickets. A plate counts as built only when it is a
// founding plate or the board says its ticket merged. Open and ticket numbers come from
// the board alone, so a failed board read shows no open or ticket numbers at all.

const plate = id => typeof id === 'string' && /^s\d{3}$/.test(id);

// Returns null when the reply is not a usable board.
export function readBoard(reply) {
  const items = reply?.items;
  if (!Array.isArray(items) || !items.length || !items.every(i => plate(i?.item_id) && typeof i.state === 'string'))
    return null;
  const tickets = new Set(items.map(i => i.item_id));
  const merged = new Set(items.filter(i => i.state === 'merged').map(i => i.item_id));
  const counted = Number(reply.counters?.open);
  const open = Number.isSafeInteger(counted) && counted >= 0 ? counted : items.filter(i => i.state === 'open').length;
  return {tickets, merged, open, total: items.length};
}

// tours: the plates the site would show. board: readBoard() result or null.
export function tally(tours, board) {
  if (!board) return {plates: tours, built: tours.length, founding: null, contributed: null, open: null, total: null};
  const plates = tours.filter(t => !board.tickets.has(t.id) || board.merged.has(t.id));
  const founding = plates.filter(t => !board.tickets.has(t.id)).length;
  return {plates, built: plates.length, founding, contributed: plates.length - founding, open: board.open, total: board.total};
}

const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

export function countLine(t) {
  const built = plural(t.built, 'plate', 'plates') + ' built';
  if (t.founding === null) return built;
  return built + ': ' + t.founding + ' founding, ' + t.contributed + ' by contributors · ' +
    t.open + ' open of ' + plural(t.total, 'drawing slot', 'drawing slots');
}
