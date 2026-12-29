export const starterShots = [
  {
    id: 'study-mistake-clinic',
    title: 'Find the first mistake in my homework',
    description: 'For students who want to repair their own reasoning with a hint and a follow-up check.',
    category: 'Learning',
    content: `Act as a patient tutor. I’ll give you a problem and my attempt.

Problem: [paste the question]
My attempt: [paste your work]
What I’m unsure about: [optional]

Find the earliest consequential mistake and quote the line where it occurs. Explain what is still correct up to that point. Give one small hint that helps me try the next step without revealing the final answer. End with one question asking me to try that step. If my work is correct so far, say so and identify the next step to try. If my attempt skips a step needed to diagnose the mistake, ask me for that step. Wait for my reply before providing further hints or the solution.`,
  },
  {
    id: 'clear-meeting-handoff',
    title: 'Turn messy meeting notes into a handoff',
    description: 'For teams and volunteers who need a faithful record of decisions, action owners, and open questions.',
    category: 'Work',
    content: `Turn these raw notes into a short handoff for someone who missed the meeting.

Audience: [team or person]
Notes: [paste raw notes]

Start with a one-sentence summary. Then give three sections: Decisions, Actions, and Open questions. Include only decisions the notes show were made. In Actions, use one row per task the notes establish must happen, with columns Action, Owner, and Due. Leave suggestions in Open questions. Write “Unassigned” or “Not set” where needed. Keep tentative dates and proposals in Open questions, and quote the relevant words if the wording is ambiguous. Finish with a short ready-to-send recap. If two notes conflict, surface the conflict instead of resolving it yourself.`,
  },
  {
    id: 'cover-letter-from-evidence',
    title: 'Write a cover letter from evidence',
    description: 'For job seekers who want to make a credible case using experience they can actually talk about.',
    category: 'Career',
    content: `Help me write a cover letter using only evidence I provide.

Job description: [paste the posting]
Experience and achievements: [paste relevant notes or résumé excerpts]
Reason I want this role: [optional]

Identify the role’s two or three most important requirements. Pair each with a concrete example from my material or mark it “Evidence missing”. Label transferable experience as related evidence when it does not demonstrate the exact requirement. Write a cover letter of no more than 220 words that leads with my strongest evidence. Use the tone of a real person writing to a hiring manager. Keep the evidence map outside the letter. Do not invent titles, metrics, tools, company facts, personal motivation, or experience. End with one specific question that would improve the letter if I answer it.`,
  },
  {
    id: 'dinner-from-what-i-have',
    title: 'Make dinner with what I already have',
    description: 'For a busy household that needs one workable meal within its time, equipment, and ingredient limits.',
    category: 'Everyday',
    content: `Plan one practical dinner around what I already have.

Ingredients and approximate quantities: [list]
Servings: [number]
Time available: [minutes]
Equipment: [list]
Dietary restrictions and allergies: [list, or none]

Start with the meal name and total time. List quantities, then give short steps in the order I should do them. Use only the listed ingredients, including for any optional additions. Never assume pantry staples. Scale to the requested servings and flag shortages. Respect equipment, time, dietary and allergy constraints. If you cannot make a viable meal within the constraints, explain the specific blocker and ask what I can change.`,
  },
  {
    id: 'make-a-scene-turn',
    title: 'Find three ways to fix a stalled scene',
    description: 'For fiction writers who want a sharper turning point while keeping their own characters and voice.',
    category: 'Creative',
    content: `Help me revise the mechanics of a fiction scene.

Scene or outline: [paste text]
What the viewpoint character wants: [describe]
What the reader should feel: [describe]
Facts or choices that must stay: [list]

Say where the scene stalls and point to the moment that supports your diagnosis. Offer three distinct ways to give the scene a turn. For each, state what changes, which choice the character must make, what it costs, and what the reader is likely to feel. Keep the existing point of view and fixed facts. Flag any turn that depends on a new world detail or procedure for me to confirm. Recommend one option and explain the trade-off. Give a short beat outline for that option. Leave the prose to me unless I ask for a draft.`,
  },
  {
    id: 'community-event-run-sheet',
    title: 'Plan a community event with two volunteers',
    description: 'For neighbourhood organisers and club leaders who need a realistic schedule, responsibilities, and fallback plan.',
    category: 'Planning',
    content: `Create a run sheet for a small event that has exactly two volunteers unless I explicitly list additional people.

Event and goal: [describe]
Expected attendance: [estimate]
Venue and event hours: [details]
Volunteer availability and supplies: [list]
Budget, access needs and venue rules: [list]

If the advertised schedule conflicts with a staffing or venue rule, state that conflict before the table. Give a table with time, task, owner, and dependency. Include setup, arrivals, the main activity, departures, and cleanup. Never assign a volunteer two overlapping tasks. Label venue facts, costs or permissions that need confirmation. Provide one fallback each for low turnout and for a volunteer becoming unavailable. If a fallback cannot work within the stated constraints, give a clear threshold for simplifying or cancelling instead of assuming extra help.`,
  },
];
