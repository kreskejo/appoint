import { productName as APP_NAME } from "@calcom/i18n/brand";
import type { App } from "@calcom/types/App";

export const metadata = {
  name: "CalDav (Beta)",
  description:
    "Caldav is a protocol that allows different clients/servers to access scheduling information on remote servers as well as schedule meetings with other users on the same server or other servers. It extends WebDAV specification and uses iCalendar format for the data.",
  installed: true,
  type: "caldav_calendar",
  title: "CalDav (Beta)",
  variant: "calendar",
  category: "calendar",
  categories: ["calendar"],
  logo: "icon.svg",
  publisher: APP_NAME,
  slug: "caldav-calendar",
  url: "https://cal.com/",
  email: "support@example.com",
  dirName: "caldavcalendar",
} as App;

export * as api from "./api";
export * as lib from "./lib";
