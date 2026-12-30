// Sorts a feedback remark by its words, so the admin can filter them. It is a rule of thumb, not a judgement:
// the full remark is always shown next to it. Tuned on the 190 forms of 30 Dec.
export const MOODS = ["Positive", "Mixed", "Negative or to improve", "Neutral or unclear"] as const;
export type Mood = (typeof MOODS)[number];

const PRAISE = "good|great|nice|nicd|excellent|super|superb|awesome|amazing|wonderful|fantastic|perfect|best|likes?|liked|loved?|enjoy(?:ed|able)?|impress(?:ed|ive)|thanks?|useful|helpful|happy|interesting|rocking|well organi[sz]ed";
const POSITIVE = new RegExp(`\\b(?:${PRAISE})\\b`);
const NOT_GOOD = new RegExp(`\\b(?:not|never|nothing|no|dont|don't|didnt|didn't|isnt|isn't|wasnt|wasn't)(?: \\w+)? (?:${PRAISE})\\b`, "g");
const NO_COMPLAINT = /\b(?:nothing|no need|not needed|no) (?:to |for )?(?:improve(?:ment|d)?|change|complaints?|issues?|problems?)\b/g;
const TO_IMPROVE = /\b(?:improv\w*|should|needs?|must|have to|(?:i|we) wish|but|increase|reduce|try to|give us|could be|more time|time management|please (?:make|give|improve|increase|provide|add|explain|keep|teach)|poor|bad|worst|worse|boring|waste|lengthy|too (?:\w+ )?(?:fast|hard|long|short|difficult|slow)|faster|slow|difficult\w*|confus\w*|copying|copied|cheat\w*|no proper|not proper\w*|no chance|does ?not|doesn't|did ?not|didn't|unable|can'?t|cannot|insufficient|not (?:enough|clear|available|understand\w*)|disappoint\w*|problems?|issues?|errors?)\b/;

export function mood(remark: string): Mood {
  const s = remark.toLowerCase().replace(/[’`]/g, "'").replace(/(.)\1{2,}/g, "$1").replace(/\s+/g, " ").replace(NO_COMPLAINT, " ");
  const plain = s.replace(NOT_GOOD, " bad ");
  const praise = POSITIVE.test(plain), improve = TO_IMPROVE.test(plain);
  return praise && improve ? "Mixed" : praise ? "Positive" : improve ? "Negative or to improve" : "Neutral or unclear";
}
