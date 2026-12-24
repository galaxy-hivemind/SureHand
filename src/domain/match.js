// How much of a trade's skill list a worker has. Only confirmed skills (and,
// for a learner, skills a trainer marked "practised") should be passed in.
export const gap = (have, tradeSkills) => tradeSkills.filter((skill) => !have.includes(skill));

export const matchScore = (have, tradeSkills) =>
  tradeSkills.length === 0 ? 0 : (tradeSkills.length - gap(have, tradeSkills).length) / tradeSkills.length;
