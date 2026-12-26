/** Lab hint texts (owner, 10 Dec): sent to a student only after they pay for the hint. HTML, written by Yojo. */
export const LAB_HINTS: Record<string, readonly string[]> = {
  m13: [
    'Examine how product images are loaded on the YOJO Store page.',
    'Open a product image in a new tab and inspect its URL and parameters.',
    'Investigate how that parameter handles relative directory paths.',
  ],
  m14: [
    'Find how product images are requested, then try the classic <code>../</code> traversal and watch what the server does with it.',
    'The filter looks for traversal sequences. Is a path that does not need <code>../</code> to point somewhere still allowed?',
    'Think about how a path that starts at the filesystem root differs from a relative one.',
  ],
  m15: [
    'Try a plain traversal first and notice the file is not found — the sequence was removed from your input.',
    'The filter removes the sequence exactly once and does not run again. What could the removal leave behind?',
    'Build your payload so that deleting the inner part joins two halves into a fresh traversal sequence.',
  ],
  m16: [
    'Try plain traversal, then try URL-encoding the slashes. Both still fail — the filter sees them after one decode.',
    'The server decodes the value one more time after it has filtered it. What encoding survives the filter but becomes a slash on the second decode?',
    'Encode the percent sign itself so your slashes only appear after the second decode.',
  ],
  m17: [
    'Open a product image and note the full path in the <code>filename</code> value. Try a bare absolute path or plain traversal — both are refused.',
    'The check only looks at how the path begins. What happens if your path begins correctly but then goes back up?',
    'Keep the required directory at the start, then append traversal to climb out of it.',
  ],
  m18: [
    'After signing in, note your session works across the site. Admin pages often sit at predictable paths.',
    'Try requesting <code>/admin</code> directly.',
    'If the page loads with admin content, the server never checked your role.',
  ],
  m19: [
    'Look at the JSON the Edit Profile page sends — which fields does it include?',
    'The server stores whatever fields you send. What property might control admin access?',
    'Add <code>"isAdmin": true</code> to the update JSON, then open <code>/admin/users</code>.',
  ],
  m20: [
    'Open one of your own invoices and watch the request the portal makes in Burp. What value identifies the invoice you are viewing?',
    'That value identifies a single billing record. Does the server confirm the record belongs to you before returning it?',
    'Replay the same request for a record that is not yours. A confidential invoice belonging to another customer reveals the flag.',
  ],
  m21: [
    'Capture the update request and resend it in Repeater; note the method and the 403.',
    'The check guards one method. Does the same route accept another verb?',
    'Change the method (for example POST to PUT) and send it again.',
  ],
  m22: [
    'Look at the two endpoints in the workflow. Which one checks your role?',
    'The first step returns 403 for you. Does the final step check anything?',
    'Send your request straight to the final confirmation endpoint, skipping the first step.',
  ],
  m23: [
    'Add the jacket to the cart and look at the parameters in the <code>POST /cart</code> request.',
    'One parameter is the price, in cents. Where should the real price come from?',
    'Lower the <code>price</code> value, re-send, then check the cart and place the order.',
  ],
  m24: [
    'Apply a coupon, then apply the same one again — what happens?',
    'The server only compares against the <i>last</i> coupon applied, not every coupon used.',
    'Alternate <code>WELCOME10</code> and <code>SAVE20</code> repeatedly; the total keeps dropping, then check out.',
  ],
  m25: [
    'Add the jacket, then look at the <code>quantity</code> parameter when adding the keyring.',
    'What does a <i>negative</i> quantity do to a line total of price &times; quantity?',
    'Add the keyring with a negative quantity large enough to pull the cart total under $100, then check out.',
  ],
  m27: [
    'Change your own password once, then remove the <code>current-password</code> field and re-send — does it still work?',
    'The endpoint decides whose password to change from the <code>username</code> field, not your session.',
    'Set <code>username=administrator</code> with a new password, then sign in as <code>administrator</code> and open the admin page.',
  ],
  m34: [
    'Request a reset for your own account and note the token you receive.',
    'The reset request also carries a username. Is the token tied to it?',
    'Submit your valid token with <code>username=carlos</code> and a new password, then sign in as carlos.',
  ],
  m35: [
    'A few wrong passwords lock the account.',
    'What happens to the failure counter when a login succeeds?',
    'Log into your own account every couple of attempts to reset the counter, then keep guessing carlos.',
  ],
  m36: [
    'Sign in with "stay logged in" and base64-decode the cookie.',
    'It is <code>username:hash(password)</code>. Which hash is it?',
    'For each candidate password, build <code>carlos:md5(password)</code>, base64 it, and send it as the cookie.',
  ],
  m37: [
    'Compare the response for a wrong current password vs a right one with mismatched new passwords.',
    '"New passwords do not match" only appears when the current password was correct.',
    'Set <code>username=carlos</code> and mismatched new passwords; brute-force current-password; then resend with matching new passwords.',
  ],
  m38: [
    'After a normal checkout, which exact request actually confirms the order?',
    'That request carries no order id — only a session flag. Is the flag ever cleared or tied to the cart?',
    'Add the jacket (no checkout) and resend the saved confirmation request.',
  ],
  m39: [
    'Append a UNION SELECT to the category value and comment out the rest.',
    'Start with one NULL and add more until the error goes away.',
    'The query returns three columns.',
  ],
  m40: [
    'Confirm the column count first (two columns).',
    'Both columns accept text.',
    'UNION SELECT username, password FROM users.',
  ],
  m41: [
    'Can you make the WHERE clause always true?',
    'Comment out the part of the query after your injection.',
    "Try <code>' OR 1=1--</code> in the category value.",
  ],
  m42: [
    'List table names from <code>all_tables</code>.',
    "List the users table's columns from <code>all_tab_columns</code>.",
    'UNION those column names from the users table you found.',
  ],
  m43: [
    'Build a three-column UNION with NULLs.',
    'Replace one NULL at a time with your string.',
    'The column shown as the product title is the text column.',
  ],
  m44: [
    'Unusual patterns can be more revealing than individual security events.',
    'Consider whether certain authentication events share common characteristics.',
    "Correlate the sequence of authentication activity to understand the incident's outcome.",
  ],
};
