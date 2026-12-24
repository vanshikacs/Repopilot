// Adapted from betagouv/reva, feasibility.loaders.ts, Apache-2.0 (see LICENSE).
// Changes: inject the database function, strip TS annotations and export the
// two reviewed resolver bodies without the surrounding GraphQL registration.
export const parent = (getCandidaciesByIds) => async (queries) => {
  const candidacyIds = queries.map(({ obj }) => obj.candidacyId);
  const candidacies = await getCandidaciesByIds({ candidacyIds });
  return candidacies;
};

export const corrected = (getCandidaciesByIds) => async (queries) => {
  const candidacyIds = queries.map(({ obj }) => obj.candidacyId);
  const candidacies = await getCandidaciesByIds({ candidacyIds });
  return candidacyIds.map((cid) => candidacies.find((c) => c.id === cid));
};
