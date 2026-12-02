const quotePath = (file) => `"${file.replace(/"/g, '\\"')}"`;

export default {
  "(apps|packages|companion)/**/*.{js,ts,jsx,tsx}": (files) =>
    `biome lint --reporter summary --config-path=biome-staged.json ${files.map(quotePath).join(" ")}`,
  // Through the workspace script: since Prisma 7 the CLI finds the schema by packages/prisma/prisma.config.ts,
  // which it only reads when it is started in that package.
  "packages/prisma/schema.prisma": () => "yarn prisma format",
};
