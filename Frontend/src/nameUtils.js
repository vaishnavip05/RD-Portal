export function normName(n) {
  return (n || '')
    .toLowerCase()
    .replace(/^(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?)\s*/i, '')
    .replace(/[^a-z0-9]/g, '');
}

export function nameTokens(n) {
  return (n || '')
    .toLowerCase()
    .replace(/^(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?)\s*/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join('|');
}

export function samePerson(a, b) {
  if (!a || !b) return false;
  return normName(a) === normName(b) || nameTokens(a) === nameTokens(b);
}
