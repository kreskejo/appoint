vi.mock("@calcom/lib/next-seo.config", () => ({
  default: {
    headSeo: {
      siteName: "Appoint",
    },
    defaultNextSeo: {
      title: "Appoint",
      description: "Scheduling infrastructure for everyone.",
    },
  },
  seoConfig: {
    headSeo: {
      siteName: "Appoint",
    },
  },
  buildSeoMeta: vi.fn().mockReturnValue({}),
}));
