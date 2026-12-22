export const ranks = [
  { code: "ROA", name: "Recruit Operations Associate", points: 0, tier: "LR" },
  { code: "JOA", name: "Junior Operations Associate", points: 50, tier: "LR" },
  { code: "OC", name: "Operation Corporal", points: 150, tier: "MR" },
  { code: "OLC", name: "Operation Lance Corporal", points: 250, tier: "MR" },
  { code: "OS", name: "Operation Sergeant", points: 350, tier: "MR" },
  { code: "OSS", name: "Operation Staff Sergeant", points: 500, tier: "MR" },
  { code: "OWO", name: "Operation Warrant Officer", points: 650, tier: "HR" },
  { code: "OMW", name: "Operation Master Warrant Officer", points: 800, tier: "HR" },
  { code: "LT", name: "Lieutenant", points: 1000, tier: "HR" },
] as const;

export function rankForProgress(points: number, rankOverride: string | null, owoApproved: number): string {
  if (rankOverride === "LT") return "LT";
  let rank: string = ranks[0].code;
  for (const candidate of ranks.slice(1, 6)) {
    if (points >= candidate.points) rank = candidate.code;
  }
  if (points >= 650 && owoApproved) rank = "OWO";
  if (points >= 800 && rank === "OWO") rank = "OMW";
  return rank;
}
