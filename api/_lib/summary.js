const count = (answers) => {
  const reasons = {};
  for (const answer of answers) for (const reason of answer.reasons) reasons[reason] = (reasons[reason] ?? 0) + 1;
  return { total: answers.length, reasons };
};

/** How often each reason was chosen. Below three answers nothing is shown, because it is easy to guess whose they are. */
export function summary(answers, least = 3) {
  const places = {};
  for (const answer of answers) (places[answer.place_id] ??= []).push(answer);
  return {
    all: answers.length < least ? null : count(answers),
    places: Object.fromEntries(Object.entries(places).filter(([, list]) => list.length >= least).map(([id, list]) => [id, count(list)])),
  };
}

/** The numbers of the pilot. returned: how many women rated again after their first week. */
export function numbers(members, ratings) {
  const week = 7 * 86400000;
  return {
    members: members.length,
    ratings: ratings.length,
    greens: ratings.filter((r) => r.color === 'green').length,
    returned: members.filter((m) => ratings.some((r) => r.rater_key === m.rater_key
      && Date.parse(r.created_at) > Date.parse(m.joined_at) + week)).length,
  };
}
