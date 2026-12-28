"""Path quiz (owner, 28 Dec): the same 10 scenarios and scoring as the Academy's career quiz
(yojo-backend-auth-ctf-lms/backend/src/academy/career-quiz.ts). Keep the two in step.

The first 9 answers count, one track each. The last one only settles a tie; if it cannot, the order is
Defensive, Offensive, GRC. Which answer belongs to which track never leaves the server.
"""
from __future__ import annotations

TRACKS = ("Offensive", "Defensive", "GRC")
_TIE_ORDER = ("Defensive", "Offensive", "GRC")

QUESTIONS: tuple[tuple[str, tuple[tuple[str, str], ...]], ...] = (
    ("Your college asks you to test its new results website before launch. You notice that changing the roll number in the web address shows another student’s marks. What do you do next?", (
        ("Ask the team to keep a record of who opens whose marks, and to warn them if it happens again.", "Defensive"),
        ("Check whether other pages (fees, hall tickets) have the same problem, and note each one with screenshots.", "Offensive"),
        ("Tell the principal that private student data is exposed and ask what rules apply to protecting it.", "GRC"),
    )),
    ("Your laptop has become very slow, the fan is always loud, and a program you never installed is running. What do you do?", (
        ("Find out what the unknown program is and how it got onto the laptop.", "Offensive"),
        ("Check whether your college or company has a rule about installing software, and report it.", "GRC"),
        ("Disconnect from the internet, run an antivirus scan and remove the program.", "Defensive"),
    )),
    ("A shop keeps every customer’s phone number and address in an Excel file that all 20 staff can open. What is the best first step?", (
        ("Decide who really needs this data, allow only them, and write a simple rule for handling it.", "GRC"),
        ("Show the owner how easily anyone could copy the file onto a pen drive.", "Offensive"),
        ("Put a password on the file, keep a backup and watch who opens it.", "Defensive"),
    )),
    ("A website’s login page says “wrong password” when the user exists, but “user not found” when it does not. Why could this be a problem?", (
        ("The website should follow a clear rule for error messages, and someone should be responsible for fixing it.", "GRC"),
        ("An attacker can first find out which usernames are real, and then try passwords only on those.", "Offensive"),
        ("Many wrong tries could come from one person, so the site should block them after a few attempts.", "Defensive"),
    )),
    ("You receive an email from your “bank” asking you to click a link and update your details within 24 hours. A friend already clicked it. What do you do?", (
        ("Ask your friend to change their bank password at once and tell the bank, then delete the email.", "Defensive"),
        ("Find out the bank’s official rules on such emails and share them with your family and friends.", "GRC"),
        ("Look closely at the link and sender address to understand how the trick works.", "Offensive"),
    )),
    ("An employee left the company a month ago, but their office login still works. What do you do?", (
        ("Try logging in with the old account to show how big the risk is.", "Offensive"),
        ("Disable the account now and check that it was not used after they left.", "Defensive"),
        ("Make a rule that every account is closed on an employee’s last day, and check it every month.", "GRC"),
    )),
    ("You find a Wi-Fi network named “Free_College_WiFi” with no password near your campus. What would you want to do?", (
        ("Make sure students know the college rules about using unknown Wi-Fi networks.", "GRC"),
        ("Avoid it, and warn friends not to log in to anything while connected to it.", "Defensive"),
        ("Figure out who set it up and what they could see from people who connect.", "Offensive"),
    )),
    ("Your company website suddenly shows a hacker’s message on the home page. What do you do first?", (
        ("Find the weak spot the hacker used to change the page.", "Offensive"),
        ("Take the website offline, restore it from a clean backup and change all passwords.", "Defensive"),
        ("Inform management and customers as needed, and review which security rule was not followed.", "GRC"),
    )),
    ("Your company wants to use a new free app that stores all its files online. What do you check first?", (
        ("Plan backups and set up alerts in case something goes wrong with the app.", "Defensive"),
        ("Read its terms and privacy policy: where the data is stored and who can see it.", "GRC"),
        ("Test the app yourself to see if you can reach files you should not.", "Offensive"),
    )),
    ("Think it through: your friend’s Instagram shows a login from Delhi at 10:00 AM and from Russia at 10:05 AM. Your friend is in Delhi. What is the most logical conclusion?", (
        ("Instagram’s rules allow reporting this: report it and read what the platform promises to do.", "GRC"),
        ("No one can travel that fast, so someone else has the password: log out all devices and change it now.", "Defensive"),
        ("The password was stolen somehow: work out how, so you understand the attacker’s method.", "Offensive"),
    )),
)


def public_questions() -> list[dict]:
    return [{"scenario": scenario, "options": [text for text, _ in options]} for scenario, options in QUESTIONS]


def score(answers: list[int]) -> dict:
    """`answers` holds one option number per question, already checked."""
    picked = [options[a][1] for (_, options), a in zip(QUESTIONS, answers, strict=True)]
    core, breaker = picked[:-1], picked[-1]
    count = {t: core.count(t) for t in TRACKS}
    tied = [t for t in _TIE_ORDER if count[t] == max(count.values())]
    return {"path": breaker if breaker in tied else tied[0], "percentages": {t: round(100 * count[t] / len(core)) for t in TRACKS}}
