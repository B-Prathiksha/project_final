const TEAMS = [
  { name: 'Chennai Comets', p: ['Arjun','Vikram','Karthik','Surya','Naveen','Hari','Manoj','Ravi','Dinesh','Selvam','Kumar'] },
  { name: 'Mumbai Mariners', p: ['Rohan','Aditya','Sameer','Nikhil','Yash','Omkar','Pranav','Imran','Tejas','Farhan','Jay'] }
];
const OUTCOMES = [0,0,0,0,0,0,1,1,1,1,1,1,1,2,2,3,4,4,4,6,6,'W','wd'];

// Builds the next delivery purely from the previous one, so a restart resumes correctly
export function nextBall(last) {
  let s;
  if (!last) s = fresh(1, 1, null);
  else if (last.inningsEnd) s = last.innings === 1 ? fresh(last.cycle, 2, last.score + 1) : fresh(last.cycle + 1, 1, null);
  else s = { ...last };
  const bat = TEAMS[s.innings - 1], field = TEAMS[2 - s.innings];
  const over = Math.floor(s.legalBalls / 6) + 1;
  const r = OUTCOMES[Math.floor(Math.random() * OUTCOMES.length)];
  const wide = r === 'wd', wicket = r === 'W';
  const batRuns = typeof r === 'number' ? r : 0;
  const striker = bat.p[s.s], bowler = field.p[10 - ((over - 1) % 5)];

  s.score += batRuns + (wide ? 1 : 0);
  if (!wide) s.legalBalls++;
  if (wicket) { s.wickets++; if (s.wickets < 10) s.s = s.wickets + 1; }
  if (batRuns % 2) [s.s, s.ns] = [s.ns, s.s];
  const overEnd = !wide && s.legalBalls % 6 === 0;
  if (overEnd) [s.s, s.ns] = [s.ns, s.s];
  const inningsEnd = s.wickets === 10 || s.legalBalls === 120 || (s.target !== null && s.score >= s.target);

  return { ...s, type: 'ball', seq: (last?.seq || 0) + 1, team: bat.name, over,
    ball: wide ? (s.legalBalls % 6) + 1 : ((s.legalBalls - 1) % 6) + 1,
    striker, bowler, batRuns, runs: batRuns + (wide ? 1 : 0), wide, wicket, overEnd, inningsEnd,
    overs: `${Math.floor(s.legalBalls / 6)}.${s.legalBalls % 6}`,
    runRate: s.legalBalls ? +(s.score * 6 / s.legalBalls).toFixed(2) : 0,
    commentary: `${bowler} to ${striker}: ${wicket ? 'OUT!' : wide ? 'wide.' : batRuns + ' run(s).'}` };
}
const fresh = (cycle, innings, target) => ({ cycle, innings, target, score: 0, wickets: 0, legalBalls: 0, s: 0, ns: 1 });
