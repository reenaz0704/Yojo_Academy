/**
 * The onboarding questionnaire, moved from login.html to the server so the answer → track map stays private.
 * Owner, 6 Nov: entirely scenario based ("this happens, what would you do?"), the same 15 scenarios as the career
 * quiz. Each answer leans to one track. Scoring is unchanged: version ONBOARDING_RULES_VERSION.
 */
export const ONBOARDING_RULES_VERSION = 'onboarding-2026-11-v2';

type Cat = 'O' | 'D' | 'G';
type Weights = Partial<Record<Cat, number>>;
interface Q {
  b: string;
  q: string;
  sub?: string;
  o?: string[];
  key?: number;
  part?: number[];
  w?: Weights;
  map?: Cat[];
  scale?: boolean;
  forced?: Record<Cat, number>[];
}

const QBANK: Q[] = [
  {
    b: 'SCENARIO',
    q: 'Your company is attacked by hackers right now. What would you do?',
    o: [
      'Stay calm, cut off the attack and get the systems running again.',
      'Think like the attacker: find the exact weak spot they used to get in.',
      'Make sure rules and terms are set beforehand, so no one can attack this way again.',
    ],
    map: ['D', 'O', 'G'],
  },
  {
    b: 'SCENARIO',
    q: 'Your phone suddenly shows: "Your files are locked. Pay to unlock them." What would you do?',
    o: [
      'Report it to the cyber crime cell and check what the law and your phone plan say.',
      'Restore from a backup, reset the phone and lock it down.',
      'Study how the lock works and whether it can be broken without paying.',
    ],
    map: ['G', 'D', 'O'],
  },
  {
    b: 'SCENARIO',
    q: 'Your college lets you test its new website before launch. What would you do first?',
    o: [
      'Try every trick to break in and list each weakness you find.',
      'Write down who may see which student records and get it approved.',
      'Set up alerts so the team knows the moment an attack starts.',
    ],
    map: ['O', 'G', 'D'],
  },
  {
    b: 'SCENARIO',
    q: 'A caller says they are from your bank and asks for the OTP on your phone. What would you do?',
    o: [
      'Hang up, block the number and alert the bank.',
      'Keep them talking carefully to learn how their scam works.',
      'Learn what the bank promises it will never ask for, and share that rule with your family.',
    ],
    map: ['D', 'O', 'G'],
  },
  {
    b: 'SCENARIO',
    q: 'Your friend says their social media account was hacked. What would you do?',
    o: [
      'Help them report it through the platform’s rules and set safer habits for the future.',
      'Work out how the attacker got the password, step by step.',
      'Change the password, turn on two-step login and sign out every other device.',
    ],
    map: ['G', 'O', 'D'],
  },
  {
    b: 'SCENARIO',
    q: 'At 2 AM the office system shows hundreds of failed logins on one account. What would you do?',
    o: [
      'Find out which tool the attacker is using and what it is trying.',
      'Block the source, protect the account and keep watching for the next move.',
      'Check the login policy: should accounts lock after a few failures, and who approves that?',
    ],
    map: ['O', 'D', 'G'],
  },
  {
    b: 'SCENARIO',
    q: 'A partner company wants to connect to your company’s network. What would you do?',
    o: [
      'Ask for a signed security agreement and what happens if they cause a breach.',
      'Test their connection for weak points before it goes live.',
      'Let them reach only what they need and monitor the connection closely.',
    ],
    map: ['G', 'O', 'D'],
  },
  {
    b: 'SCENARIO',
    q: 'A colleague plugs in a USB drive they found in the parking lot. What would you do?',
    o: [
      'Unplug it, scan the computer and keep it off the network until it is clean.',
      'Make a rule against unknown USB drives and train everyone on it.',
      'Examine the drive on a safe test machine to see what it was built to do.',
    ],
    map: ['D', 'G', 'O'],
  },
  {
    b: 'SCENARIO',
    q: 'Your company’s customer data appears on a website online. What would you do?',
    o: [
      'Recreate how the data could have been pulled out, to find the hole.',
      'Inform customers and the authorities as the law requires, and fix the data policy.',
      'Find the leak, stop it and reset every exposed password.',
    ],
    map: ['O', 'G', 'D'],
  },
  {
    b: 'SCENARIO',
    q: 'Your team keeps using passwords like "Welcome@123". What would you do?',
    o: [
      'Turn on two-step login and block common passwords in the system.',
      'Show them in a test how fast such passwords can be cracked.',
      'Write a password policy, get it approved and check that teams follow it.',
    ],
    map: ['D', 'O', 'G'],
  },
  {
    b: 'SCENARIO',
    q: 'Your company website goes down in the middle of a big sale. What would you do?',
    o: [
      'Bring up the backup servers and filter out the flood of bad traffic.',
      'Check the hosting contract and the incident plan, and keep customers informed.',
      'Figure out exactly how the attackers flooded the site.',
    ],
    map: ['D', 'G', 'O'],
  },
  {
    b: 'SCENARIO',
    q: 'You notice a door in your office building that does not lock properly. What would you do?',
    o: [
      'Wonder how many other doors have the same flaw and how someone could use it.',
      'Tell security and make sure a camera covers that door until it is fixed.',
      'Ask whether there is a rule for checking doors, and who is responsible for it.',
    ],
    map: ['O', 'D', 'G'],
  },
  {
    b: 'SCENARIO',
    q: 'Management asks you: "Are we safe from attacks?" What would you do?',
    o: [
      'Show the attacks we caught this quarter and how fast we stopped them.',
      'Present our top risks, how likely each one is, and the plan for each.',
      'Run a fresh attack simulation against our systems and show the results.',
    ],
    map: ['D', 'G', 'O'],
  },
  {
    b: 'SCENARIO',
    q: 'A new app at work asks for access to every employee’s files. What would you do?',
    o: [
      'Test what the app can really reach once it is installed.',
      'Give it only the access it needs and watch what it does.',
      'Read its terms and privacy policy, and get approval before anyone installs it.',
    ],
    map: ['O', 'D', 'G'],
  },
  {
    b: 'SCENARIO',
    q: 'A cyber attack hits a hospital in your city and you are called in to help. What would you do?',
    o: [
      'Help restore the systems so patient care keeps running.',
      'Make sure it is reported correctly and that new rules stop it happening again.',
      'Take the attack apart to find a flaw that could stop it.',
    ],
    map: ['D', 'G', 'O'],
  },
];

export const QUESTION_COUNT = QBANK.length;
export const MAX_SKIPS = 3;
const CAT: Record<Cat, 'Offensive' | 'Defensive' | 'GRC'> = { O: 'Offensive', D: 'Defensive', G: 'GRC' };

/** Questions as the page shows them: no keys, weights or maps. */
export function publicQuestions() {
  return QBANK.map((q, i) => ({
    index: i,
    block: q.b,
    question: q.q,
    sub: q.sub ?? null,
    kind: q.scale ? 'scale' : q.map ? 'scenario' : q.forced ? 'forced' : 'choice',
    options: q.scale ? ['1', '2', '3', '4', '5'] : q.o!,
  }));
}

/** Answer per question: option index, 1..5 for scale items, or 'skip'. Returns null when an answer is invalid. */
export function validAnswers(ans: unknown[]): boolean {
  if (ans.length !== QBANK.length) return false;
  let skips = 0;
  for (let i = 0; i < QBANK.length; i++) {
    const a = ans[i],
      q = QBANK[i];
    if (a === 'skip') {
      skips++;
      continue;
    }
    if (typeof a !== 'number' || !Number.isInteger(a)) return false;
    if (q.scale ? a < 1 || a > 5 : a < 0 || a >= q.o!.length) return false;
  }
  return skips <= MAX_SKIPS;
}

function itemScore(q: Q, a: number | 'skip'): Partial<Record<Cat, { w: number; s: number }>> | null {
  if (a === 'skip') return null;
  if (q.scale) return Object.fromEntries(Object.entries(q.w!).map(([c, w]) => [c, { w, s: (a - 1) / 4 }]));
  if (q.map)
    return Object.fromEntries((['O', 'D', 'G'] as Cat[]).map((c) => [c, { w: 1, s: q.map![a] === c ? 1 : 0.5 }]));
  if (q.forced) return Object.fromEntries(Object.entries(q.forced[a]).map(([c, s]) => [c, { w: 1, s }]));
  const s = a === q.key ? 1 : (q.part ?? []).includes(a) ? 0.5 : 0;
  return Object.fromEntries(Object.entries(q.w!).map(([c, w]) => [c, { w, s }]));
}

export interface OnboardingScore {
  scores: { Offensive: number; Defensive: number; GRC: number };
  primary: 'Offensive' | 'Defensive' | 'GRC';
  secondary: 'Offensive' | 'Defensive' | 'GRC';
  provisional: boolean;
  answered: number;
  confidence: 'High' | 'Medium' | 'Low';
}

/** The prototype's scoring (login.html scoreQuiz), unchanged. */
export function scoreOnboarding(ans: (number | 'skip')[]): OnboardingScore {
  const num = { O: 0, D: 0, G: 0 },
    den = { O: 0, D: 0, G: 0 },
    cnt = { O: 0, D: 0, G: 0 };
  const puz = { O: [0, 0], D: [0, 0], G: [0, 0] };
  let answered = 0;
  QBANK.forEach((q, i) => {
    const r = itemScore(q, ans[i]);
    if (!r) return;
    answered++;
    (Object.entries(r) as [Cat, { w: number; s: number }][]).forEach(([c, { w, s }]) => {
      if (!w) return;
      num[c] += w * s;
      den[c] += w;
      cnt[c]++;
      if (i < 7) {
        puz[c][0] += s;
        puz[c][1]++;
      }
    });
  });
  const pct = (c: Cat) => (den[c] ? Math.round((100 * num[c]) / den[c]) : 0);
  const acc = (c: Cat) => (puz[c][1] ? puz[c][0] / puz[c][1] : 0);
  const order = (['O', 'D', 'G'] as Cat[]).sort((a, b) => {
    const d = pct(b) - pct(a);
    return Math.abs(d) > 3 ? d : acc(b) - acc(a) || d;
  });
  const top = pct(order[0]);
  return {
    scores: { Offensive: pct('O'), Defensive: pct('D'), GRC: pct('G') },
    primary: CAT[order[0]],
    secondary: CAT[order[1]],
    provisional: answered < QBANK.length - MAX_SKIPS || Object.values(cnt).some((n) => n < 3),
    answered,
    confidence: top >= 70 ? 'High' : top >= 50 ? 'Medium' : 'Low',
  };
}
