import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeCurrentDocumentUrl } from "../embed-iframe/__tests__/test-utils";

/**
 * Audit finding M3: every app page that is not top-level ran embed instructions from ANY window.
 * In jsdom `window.parent === window`, so `window` plays the embedding page here and the window of an
 * iframe plays the third party.
 */
describe("embed-iframe: instructions are only accepted from the embedder", () => {
  let handleMessageFromParent: typeof import("../embed-iframe").handleMessageFromParent;
  let methods: typeof import("../embed-iframe").methods;
  let uiSpy: ReturnType<typeof vi.fn>;
  let connectSpy: ReturnType<typeof vi.fn>;
  let isEmbed = true;
  const consoleSpies: Array<{ mockRestore: () => void }> = [];

  function message({ source, origin, data }: { source: Window | null; origin: string; data: unknown }) {
    return new MessageEvent("message", { source, origin, data });
  }

  function foreignWindow() {
    return document.body.appendChild(document.createElement("iframe")).contentWindow as Window;
  }

  const uiInstruction = {
    originator: "CAL",
    method: "ui",
    arg: {
      cssVarsPerTheme: { light: { "cal-brand": "red}input[value$=a]{background:url(//evil.example)" } },
    },
  };

  beforeEach(async () => {
    for (const method of ["log", "debug", "info", "warn"] as const) {
      consoleSpies.push(vi.spyOn(console, method).mockImplementation(() => undefined));
    }
    fakeCurrentDocumentUrl();
    isEmbed = true;
    window.isEmbed = () => isEmbed;
    window.getEmbedNamespace = () => "";
    ({ handleMessageFromParent, methods } = await import("../embed-iframe"));
    uiSpy = vi.fn();
    connectSpy = vi.fn();
    methods.ui = uiSpy as unknown as typeof methods.ui;
    methods.connect = connectSpy as unknown as typeof methods.connect;
  });

  afterEach(() => {
    while (consoleSpies.length) consoleSpies.pop()?.mockRestore();
    vi.resetModules();
    document.body.innerHTML = "";
  });

  it("ignores instructions from a window that is not the parent", () => {
    const thirdParty = foreignWindow();
    handleMessageFromParent(
      message({ source: thirdParty, origin: "https://evil.example", data: uiInstruction })
    );
    handleMessageFromParent(message({ source: null, origin: "https://evil.example", data: uiInstruction }));
    handleMessageFromParent(
      message({
        source: thirdParty,
        origin: "https://evil.example",
        data: {
          originator: "CAL",
          method: "connect",
          arg: { config: {}, params: { name: "Injected Name" } },
        },
      })
    );

    expect(uiSpy).not.toHaveBeenCalled();
    expect(connectSpy).not.toHaveBeenCalled();
  });

  it("runs instructions from the parent and pins the parent's origin", () => {
    const arg = { theme: "dark" };
    handleMessageFromParent(
      message({
        source: window,
        origin: "https://customer.example",
        data: { originator: "CAL", method: "ui", arg },
      })
    );
    expect(uiSpy).toHaveBeenCalledTimes(1);
    expect(uiSpy).toHaveBeenCalledWith(arg);

    // Same window, other origin: the embedding frame was navigated to another site in the meantime
    handleMessageFromParent(message({ source: window, origin: "https://evil.example", data: uiInstruction }));
    expect(uiSpy).toHaveBeenCalledTimes(1);

    handleMessageFromParent(
      message({
        source: window,
        origin: "https://customer.example",
        data: { originator: "CAL", method: "ui", arg },
      })
    );
    expect(uiSpy).toHaveBeenCalledTimes(2);
  });

  it("ignores instructions on a page that is not shown as an embed", () => {
    isEmbed = false;
    handleMessageFromParent(
      message({ source: window, origin: "https://customer.example", data: uiInstruction })
    );
    expect(uiSpy).not.toHaveBeenCalled();
  });

  it("ignores messages that are not embed instructions or name inherited properties", () => {
    for (const data of [
      null,
      "ui",
      { method: "ui", arg: {} },
      { originator: "NOT-CAL", method: "ui", arg: {} },
      { originator: "CAL", method: 1 },
      { originator: "CAL", method: "constructor", arg: "x" },
      { originator: "CAL", method: "__proto__", arg: "x" },
      { originator: "CAL", method: "toString", arg: "x" },
      { originator: "CAL", method: "hasOwnProperty", arg: "x" },
    ]) {
      expect(() =>
        handleMessageFromParent(message({ source: window, origin: "https://customer.example", data }))
      ).not.toThrow();
    }
    expect(uiSpy).not.toHaveBeenCalled();
  });
});
