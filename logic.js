// Pure game rules (unit tested)
export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketOf = r => (r <= 5 ? '0-5' : r <= 10 ? '6-10' : '11+');
export const points = (pick, actual) => {
  const d = Math.abs(BUCKETS.indexOf(pick) - BUCKETS.indexOf(actual));
  return d === 0 ? 10 : d === 1 ? 3 : 0;
};
// Which match cycle a prediction belongs to, or null if that over is not open
export function openCycle(last, innings, over) {
  if (!last) return innings === 1 && over === 1 ? 1 : null;
  const { cycle, innings: i, over: o, inningsEnd } = last;
  if (inningsEnd) {
    if (over !== 1) return null;
    if (i === 1) return innings === 2 ? cycle : null;
    return innings === 1 ? cycle + 1 : null;
  }
  if (innings === i && over === o + 1 && over <= 20) return cycle;
  return i === 1 && innings === 2 && over === 1 ? cycle : null;
}
