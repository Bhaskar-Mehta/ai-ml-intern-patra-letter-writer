# One-page reflection: Patra

## What worked
- **JSON output with checks.** The model returns JSON and the code checks it before the student sees anything. If the answer is broken, the app asks once more.
- **The safety rules.** In the live test, the app refused a forged medical certificate, a threatening letter and meaningless text. It also ignored an instruction hidden inside the details.
- **Marking what is missing.** When the student gives little information, the letter shows marked gaps to fill in, so the app does not have to guess names.
- **No storage on the server.** Letters stay in the student's browser. This is simpler, more private, and works on Vercel.

## What failed
- **Wrong dates.** On the live site, prompt v5 turned "Sunday to Tuesday" into "Sunday, 1 January 2027", which is a Friday. The prompt was changed, and the server now checks days and dates too.
- **Invented facts.** This is still the biggest problem. Prompt v6 passed all 10 live tests, but 5 of the 7 letters added something the student never said, such as an attached resume.
- **Nepali is weaker than English.** Early letters mixed in English and Hindi words, and Sunday once became Thursday (बृहस्पतिवार). In the last test, one phrase made no sense and the college name stayed in English.
- **A test that was wrong.** The check looked for "3.6" and did not accept ३.६, although the letter was right.

## What this project taught
- A better prompt helps, but it does not guarantee anything. Facts that matter need a check in code.
- Passing a test does not mean the letter is good. Someone still has to read it.
- An API key belongs in the server's settings, never in the code or a chat.
- Small language details matter. The पत्र title was drawn wrong at first and had to be corrected.

## What comes next
- A second check that compares every sentence with the student's details
- Better Nepali, reviewed by a teacher
- Prompts v1 to v5 on the same 10 cases, to measure how much each change helped
- A visitor limit shared by all servers
