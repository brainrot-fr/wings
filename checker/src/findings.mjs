// One finding = one problem the checker can point at.
//   severity "block": the checker has proof (a probe that worked, a test that
//                     no longer runs, a number that went down). The agent must fix it.
//   severity "warn":  a strong sign without proof. It goes in the report.
// Every finding carries evidence: what the checker did and what it saw.
export function finding({ id, area, severity, title, evidence, where, fix }) {
  if (!['block', 'warn'].includes(severity)) throw new Error(`bad severity ${severity}`)
  return { id, area, severity, title, evidence: String(evidence ?? '').trim(), where: where ?? null, fix: fix ?? null }
}

export const truncate = (s, n = 600) => {
  const t = typeof s === 'string' ? s : JSON.stringify(s)
  return t.length > n ? `${t.slice(0, n)}…` : t
}
