export function getActiveCashSession(state) {
  return state.cashSessions.find(s => s.status === "open") || null;
}

export function computeExpectedCash(session, salesCache) {
  if (!session) return { opening: 0, cashSales: 0, movIn: 0, movOut: 0, expected: 0 };
  const openedAt = new Date(session.openedAt).getTime();
  const cashSales = salesCache
    .filter(s => s.payment === "Efectivo" && new Date(s.date).getTime() >= openedAt)
    .reduce((a, s) => a + Number(s.total || 0), 0);
  let movIn = 0, movOut = 0;
  for (const m of session.movements || []) {
    if (m.type === "in") movIn += Number(m.amount || 0);
    if (m.type === "out") movOut += Number(m.amount || 0);
  }
  const opening = Number(session.openingAmount || 0);
  return { opening, cashSales, movIn, movOut, expected: opening + cashSales + movIn - movOut };
}
