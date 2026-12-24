import fc from 'fast-check';
export function arbitrary(s) {
  const keys = [...s.rows.map((r) => r.key), ...s.missingKeys],
    deliveryKeys = s.rows.map((r) => r.key);
  return fc
    .record({
      request: fc.array(fc.constantFrom(...keys), { minLength: 1, maxLength: 7 }),
      delivery: fc.shuffledSubarray(deliveryKeys, {
        minLength: deliveryKeys.length,
        maxLength: deliveryKeys.length,
      }),
      cache: fc.boolean(),
      limit: fc.constantFrom(null, 1, 2, 3),
    })
    .map(
      ({ request, ...rest }) => ({
        ...rest,
        slots: request.map((key, id) => ({ key, id })),
        paired: request.includes(s.target),
      }),
      (c) => {
        // fast-check needs an inverse for examples supplied by an external paired protocol.
        const { slots, delivery, cache, limit } = c;
        return { request: slots.map((s) => s.key), delivery, cache, limit };
      },
    );
}
