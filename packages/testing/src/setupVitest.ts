import process from "node:process";
import type { CalendarService } from "@calcom/types/Calendar";
import * as matchers from "@testing-library/jest-dom/matchers";
import ResizeObserver from "resize-observer-polyfill";
import { afterAll, afterEach, expect, vi } from "vitest";
import createFetchMock from "vitest-fetch-mock";

// jsdom has no layout, so a Range cannot report a rectangle. The rich text editor asks for one when
// the selection moves; without this it throws after the test that triggered it has already finished.
if (typeof Range !== "undefined" && !Range.prototype.getBoundingClientRect) {
  const emptyRect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) };
  Range.prototype.getBoundingClientRect = () => emptyRect as DOMRect;
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
}

global.ResizeObserver = ResizeObserver;
// jsdom does not implement it; the command menu scrolls its selected item into view.
if (typeof Element !== "undefined") {
  Element.prototype.scrollIntoView = () => undefined;
}

if (typeof window !== "undefined") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

const fetchMocker = createFetchMock(vi);

// sets globalThis.fetch and globalThis.fetchMock to our mocked version
fetchMocker.enableMocks();

// Requests to user-supplied URLs (webhooks, calendar feeds, CalDAV, ...) go through safeFetch, which
// opens its own sockets. In unit tests they are handed to the (mocked) global fetch instead, so tests
// keep observing them there. The key is SAFE_FETCH_TEST_TRANSPORT_KEY of @calcom/lib/ssrfSafeFetch.
(globalThis as unknown as Record<symbol, unknown>)[Symbol.for("calcom.ssrfSafeFetch.testTransport")] = (
  url: string,
  init: RequestInit
) => globalThis.fetch(url, init);

expect.extend(matchers);

class MockExchangeCalendarService implements CalendarService {
  async createEvent() {
    return {
      uid: "mock",
      id: "mock",
      password: "",
      type: "",
      url: "",
      additionalInfo: {},
    };
  }
  async updateEvent() {
    return {
      uid: "mock",
      id: "mock",
      password: "",
      type: "",
      url: "",
      additionalInfo: {},
    };
  }
  async deleteEvent() {}
  async getAvailability() {
    return [];
  }
  async listCalendars() {
    return [];
  }
}

vi.mock("@calcom/exchangecalendar/lib/CalendarService", () => ({
  default: MockExchangeCalendarService,
}));

vi.mock("@calcom/exchange2013calendar/lib/CalendarService", () => ({
  default: MockExchangeCalendarService,
}));

vi.mock("@calcom/exchange2016calendar/lib/CalendarService", () => ({
  default: MockExchangeCalendarService,
}));

const MOCK_PAYMENT_UID = "MOCK_PAYMENT_UID";

function createMockPaymentService(_credentials?: unknown) {
  return {
    async create(
      payment: { amount: number; currency: string },
      bookingId: number,
      _userId: number,
      _username: string | null,
      _bookerName: string | null,
      paymentOption: string,
      _bookerEmail: string,
      _bookerPhoneNumber?: string | null,
      _selectedEventTypeTitle?: string,
      _eventTitle?: string
    ) {
      const { default: prismaMock } = await import("@calcom/testing/lib/__mocks__/prisma");
      const externalId = "mock_payment_external_id";

      const paymentCreateData = {
        uid: MOCK_PAYMENT_UID,
        appId: null,
        bookingId,
        fee: 10,
        success: false,
        refunded: false,
        data: {},
        externalId,
        paymentOption,
        amount: payment.amount,
        currency: payment.currency,
      };

      const createdPayment = await prismaMock.payment.create({
        data: paymentCreateData,
      });

      return createdPayment;
    },
    async collectCard() {
      return { success: true };
    },
    async chargeCard() {
      return { success: true };
    },
    async refund() {
      return { success: true };
    },
    async deletePayment() {
      return { success: true };
    },
    async afterPayment(
      event: Record<string, unknown>,
      _booking: Record<string, unknown>,
      paymentData: { paymentOption?: string; amount: number; currency: string }
    ) {
      const { sendAwaitingPaymentEmailAndSMS } = await import("@calcom/emails/email-manager");
      await sendAwaitingPaymentEmailAndSMS({
        ...event,
        paymentInfo: {
          link: "http://mock-payment.example.com/",
          paymentOption: paymentData.paymentOption || "ON_BOOKING",
          amount: paymentData.amount,
          currency: paymentData.currency,
        },
      });
      return { success: true };
    },
  };
}

vi.mock("@calcom/app-store/stripepayment/index", () => ({
  BuildPaymentService: createMockPaymentService,
}));

vi.mock("@calcom/app-store/paypal/index", () => ({
  BuildPaymentService: createMockPaymentService,
}));

vi.mock("@calcom/app-store/alby/index", () => ({
  BuildPaymentService: createMockPaymentService,
}));

vi.mock("@calcom/app-store/hitpay/index", () => ({
  BuildPaymentService: createMockPaymentService,
}));

vi.mock("@calcom/app-store/btcpayserver/index", () => ({
  BuildPaymentService: createMockPaymentService,
}));

vi.mock("@calcom/app-store/mock-payment-app/index", () => ({
  BuildPaymentService: createMockPaymentService,
}));

vi.mock("@calcom/app-store/payment.services.generated", () => ({
  PaymentServiceMap: {
    stripepayment: Promise.resolve({ BuildPaymentService: createMockPaymentService }),
    paypal: Promise.resolve({ BuildPaymentService: createMockPaymentService }),
    alby: Promise.resolve({ BuildPaymentService: createMockPaymentService }),
    hitpay: Promise.resolve({ BuildPaymentService: createMockPaymentService }),
    btcpayserver: Promise.resolve({ BuildPaymentService: createMockPaymentService }),
    "mock-payment-app": Promise.resolve({ BuildPaymentService: createMockPaymentService }),
  },
}));

class MockCrmService {
  async createEvent() {
    return [];
  }
  async updateEvent() {
    return [];
  }
  async deleteEvent() {}
  async getContacts() {
    return [];
  }
  async createContacts() {
    return [];
  }
}

vi.mock("@calcom/app-store/crm.apps.generated", () => ({
  CrmServiceMap: {
    closecom: Promise.resolve({ default: MockCrmService }),
    hubspot: Promise.resolve({ default: MockCrmService }),
    "pipedrive-crm": Promise.resolve({ default: MockCrmService }),
    salesforce: Promise.resolve({ default: MockCrmService }),
    "zoho-bigin": Promise.resolve({ default: MockCrmService }),
    zohocrm: Promise.resolve({ default: MockCrmService }),
  },
}));

// vi.mock is hoisted and has to stand at the top level, so the condition moved into the factory: the
// integration tests get the real module.
vi.mock("@calcom/app-store/salesforce/lib/graphql/documents/queries", async (importOriginal) =>
  process.env.INTEGRATION_TESTS ? await importOriginal() : { GetAccountRecordsForRRSkip: {} }
);

/**
 * jsdom runs animation frames from a timer. If a component scheduled a frame and the test file ends
 * before it ran, the timer fires after jsdom has closed the window and throws
 * "Cannot read properties of null (reading '_location')", which fails the whole run although every
 * test passed. Which file it hits depends on timing. Frames are therefore tracked in every
 * jsdom test file and the pending ones are cancelled after each test and before the file ends.
 */
if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
  const pendingFrames = new Set<number>();
  const originalRequest = window.requestAnimationFrame.bind(window);
  const originalCancel = window.cancelAnimationFrame.bind(window);

  const trackedRequest = (callback: FrameRequestCallback): number => {
    const id = originalRequest((time) => {
      pendingFrames.delete(id);
      callback(time);
    });
    pendingFrames.add(id);
    return id;
  };
  const trackedCancel = (id: number): void => {
    pendingFrames.delete(id);
    originalCancel(id);
  };

  window.requestAnimationFrame = trackedRequest;
  window.cancelAnimationFrame = trackedCancel;
  globalThis.requestAnimationFrame = trackedRequest;
  globalThis.cancelAnimationFrame = trackedCancel;

  const cancelPendingFrames = () => {
    for (const id of Array.from(pendingFrames)) originalCancel(id);
    pendingFrames.clear();
  };

  afterEach(cancelPendingFrames);
  afterAll(cancelPendingFrames);
}
