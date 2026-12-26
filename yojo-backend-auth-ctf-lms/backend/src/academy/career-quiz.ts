/**
 * Career-path quiz for new students (owner, 30 Nov): 10 easy-to-medium, reasoning-based scenarios for beginners with basic cyber knowledge.
 *  - 9 core questions: 3 set in offensive work, 3 in defensive work, 3 in governance/risk work. Every question offers
 *    one answer per track, so each answer counts toward exactly one track whatever the setting.
 *  - 1 breaker question (the last one): an analytical puzzle whose answer is used only to settle a tie.
 * The option -> track mapping never leaves the server; the browser sees opaque option ids in a mixed order.
 *
 * Scoring: counts come from the 9 core answers. Percentage per track = count / 9 x 100, rounded (they can add up to
 * 99 or 101). Suggested track = the highest count. On a tie, the breaker answer decides if its track is one of the
 * tied tracks; otherwise the order Defensive, Offensive, GRC decides and the tie is reported so the student can pick.
 * The student always chooses the path that is used.
 */
export const CAREER_QUIZ_VERSION = 'career-path-2026-11-v4';
export const CAREER_RETAKE_DAYS = 30;
export const TRACKS = ['Offensive', 'Defensive', 'GRC'] as const;
export type Track = (typeof TRACKS)[number];

interface Opt {
  id: string;
  text: string;
  track: Track;
}
interface CQ {
  id: string;
  /** The setting of the scenario; 'Breaker' marks the tie-breaker puzzle. */
  theme: Track | 'Breaker';
  scenario: string;
  options: Opt[];
}

const q = (id: string, theme: Track | 'Breaker', scenario: string, options: [string, string, Track][]): CQ => ({
  id,
  theme,
  scenario,
  options: options.map(([oid, text, track]) => ({ id: oid, text, track })),
});

export const CAREER_QUESTIONS: CQ[] = [
  q(
    'o1',
    'Offensive',
    'Your college asks you to test its new results website before launch. You notice that changing the roll number in the web address shows another student’s marks. What do you do next?',
    [
      [
        'a',
        'Ask the team to keep a record of who opens whose marks, and to warn them if it happens again.',
        'Defensive',
      ],
      [
        'b',
        'Check whether other pages (fees, hall tickets) have the same problem, and note each one with screenshots.',
        'Offensive',
      ],
      [
        'c',
        'Tell the principal that private student data is exposed and ask what rules apply to protecting it.',
        'GRC',
      ],
    ],
  ),
  q(
    'd1',
    'Defensive',
    'Your laptop has become very slow, the fan is always loud, and a program you never installed is running. What do you do?',
    [
      ['a', 'Find out what the unknown program is and how it got onto the laptop.', 'Offensive'],
      ['b', 'Check whether your college or company has a rule about installing software, and report it.', 'GRC'],
      ['c', 'Disconnect from the internet, run an antivirus scan and remove the program.', 'Defensive'],
    ],
  ),
  q(
    'g1',
    'GRC',
    'A shop keeps every customer’s phone number and address in an Excel file that all 20 staff can open. What is the best first step?',
    [
      ['a', 'Decide who really needs this data, allow only them, and write a simple rule for handling it.', 'GRC'],
      ['b', 'Show the owner how easily anyone could copy the file onto a pen drive.', 'Offensive'],
      ['c', 'Put a password on the file, keep a backup and watch who opens it.', 'Defensive'],
    ],
  ),
  q(
    'o2',
    'Offensive',
    'A website’s login page says “wrong password” when the user exists, but “user not found” when it does not. Why could this be a problem?',
    [
      [
        'a',
        'The website should follow a clear rule for error messages, and someone should be responsible for fixing it.',
        'GRC',
      ],
      [
        'b',
        'An attacker can first find out which usernames are real, and then try passwords only on those.',
        'Offensive',
      ],
      [
        'c',
        'Many wrong tries could come from one person, so the site should block them after a few attempts.',
        'Defensive',
      ],
    ],
  ),
  q(
    'd2',
    'Defensive',
    'You receive an email from your “bank” asking you to click a link and update your details within 24 hours. A friend already clicked it. What do you do?',
    [
      [
        'a',
        'Ask your friend to change their bank password at once and tell the bank, then delete the email.',
        'Defensive',
      ],
      ['b', 'Find out the bank’s official rules on such emails and share them with your family and friends.', 'GRC'],
      ['c', 'Look closely at the link and sender address to understand how the trick works.', 'Offensive'],
    ],
  ),
  q('g2', 'GRC', 'An employee left the company a month ago, but their office login still works. What do you do?', [
    ['a', 'Try logging in with the old account to show how big the risk is.', 'Offensive'],
    ['b', 'Disable the account now and check that it was not used after they left.', 'Defensive'],
    ['c', 'Make a rule that every account is closed on an employee’s last day, and check it every month.', 'GRC'],
  ]),
  q(
    'o3',
    'Offensive',
    'You find a Wi-Fi network named “Free_College_WiFi” with no password near your campus. What would you want to do?',
    [
      ['a', 'Make sure students know the college rules about using unknown Wi-Fi networks.', 'GRC'],
      ['b', 'Avoid it, and warn friends not to log in to anything while connected to it.', 'Defensive'],
      ['c', 'Figure out who set it up and what they could see from people who connect.', 'Offensive'],
    ],
  ),
  q(
    'd3',
    'Defensive',
    'Your company website suddenly shows a hacker’s message on the home page. What do you do first?',
    [
      ['a', 'Find the weak spot the hacker used to change the page.', 'Offensive'],
      ['b', 'Take the website offline, restore it from a clean backup and change all passwords.', 'Defensive'],
      ['c', 'Inform management and customers as needed, and review which security rule was not followed.', 'GRC'],
    ],
  ),
  q(
    'g3',
    'GRC',
    'Your company wants to use a new free app that stores all its files online. What do you check first?',
    [
      ['a', 'Plan backups and set up alerts in case something goes wrong with the app.', 'Defensive'],
      ['b', 'Read its terms and privacy policy: where the data is stored and who can see it.', 'GRC'],
      ['c', 'Test the app yourself to see if you can reach files you should not.', 'Offensive'],
    ],
  ),
  q(
    'b1',
    'Breaker',
    'Think it through: your friend’s Instagram shows a login from Delhi at 10:00 AM and from Russia at 10:05 AM. Your friend is in Delhi. What is the most logical conclusion?',
    [
      ['a', 'Instagram’s rules allow reporting this: report it and read what the platform promises to do.', 'GRC'],
      [
        'b',
        'No one can travel that fast, so someone else has the password: log out all devices and change it now.',
        'Defensive',
      ],
      ['c', 'The password was stolen somehow: work out how, so you understand the attacker’s method.', 'Offensive'],
    ],
  ),
];

/** What the browser may see: scenario text and opaque option ids, never the track. */
export function publicCareerQuestions() {
  return CAREER_QUESTIONS.map((x, i) => ({
    index: i,
    id: x.id,
    scenario: x.scenario,
    options: x.options.map((o) => ({ id: o.id, text: o.text })),
  }));
}

/** answers: one option id per question, in question order (breaker last). Returns null when the shape is wrong. */
export function scoreCareer(answers: unknown) {
  if (!Array.isArray(answers) || answers.length !== CAREER_QUESTIONS.length) return null;
  const count: Record<Track, number> = { Offensive: 0, Defensive: 0, GRC: 0 };
  let breaker: Track | null = null;
  for (let i = 0; i < CAREER_QUESTIONS.length; i++) {
    const o = CAREER_QUESTIONS[i].options.find((x) => x.id === answers[i]);
    if (!o) return null;
    if (CAREER_QUESTIONS[i].theme === 'Breaker') breaker = o.track;
    else count[o.track]++;
  }
  const n = CAREER_QUESTIONS.filter((x) => x.theme !== 'Breaker').length;
  const pct = (t: Track) => Math.round((100 * count[t]) / n);
  const top = Math.max(...TRACKS.map((t) => count[t]));
  const TIE_ORDER: Track[] = ['Defensive', 'Offensive', 'GRC'];
  let tied = TIE_ORDER.filter((t) => count[t] === top);
  let decidedByBreaker = false;
  if (tied.length > 1 && breaker && tied.includes(breaker)) {
    tied = [breaker];
    decidedByBreaker = true;
  }
  return {
    counts: count,
    percentages: { Offensive: pct('Offensive'), Defensive: pct('Defensive'), GRC: pct('GRC') },
    suggested: tied[0],
    tiedWith: tied.slice(1),
    breaker,
    decidedByBreaker,
  };
}
