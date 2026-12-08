// The guide for new players asks once per browser, on the first New character (src/guide). Most browser tests make a
// character the way an experienced player does: their browsers start with that question answered "No, I know my
// way". The guide's own test (guide.spec.ts) starts from an empty browser instead.

/** The port of the test server (playwright.config.ts); localStorage belongs to an origin. */
export const PORT = 4183;

export const NO_GUIDE = {
  cookies: [],
  origins: [
    {
      origin: `http://localhost:${PORT}`,
      localStorage: [{ name: 'mpmb-web.guide', value: JSON.stringify({ asked: true, next: false, characters: {} }) }],
    },
  ],
};
