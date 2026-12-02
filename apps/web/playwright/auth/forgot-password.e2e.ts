import { expect } from "@playwright/test";
import { v4 as uuid } from "uuid";

import { hashPasswordResetToken } from "@calcom/features/auth/lib/passwordResetRequest";
import { verifyPassword } from "@calcom/features/auth/lib/verifyPassword";
import prisma from "@calcom/prisma";

import { test } from "../lib/fixtures";

test.describe.configure({ mode: "parallel" });

/**
 * The link carries a random token of which only the hash is stored, so the test cannot read it from the
 * database. Instead of dealing with e-mails it gives the request a token of its own.
 */
const giveRequestKnownToken = async (id: string) => {
  const token = `${uuid()}${uuid()}`;
  await prisma.resetPasswordRequest.update({
    where: { id },
    data: { tokenHash: hashPasswordResetToken(token) },
  });
  return token;
};

test.afterEach(({ users }) => users.deleteAll());

test.describe("Forgot password", () => {
  test("Can reset forgotten password", async ({ page, users }) => {
    const user = await users.create();

    // Got to reset password flow
    await page.goto("/auth/forgot-password");
    await page.waitForSelector("text=Forgot Password?");

    await page.fill('input[name="email"]', `${user.username}@example.com`);
    await page.press('input[name="email"]', "Enter");
    await page.waitForLoadState("networkidle");

    // wait for confirm page.
    await page.waitForSelector("text=Reset link sent");

    // As a workaround, we query the db for the last created password request
    // there should be one, otherwise we throw
    const { id } = await prisma.resetPasswordRequest.findFirstOrThrow({
      where: {
        email: user.email,
      },
      select: {
        id: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    // The row id alone must not open the reset form
    await page.goto(`/auth/forgot-password/${id}`);
    await page.waitForSelector("text=That request is expired.");

    const token = await giveRequestKnownToken(id);

    // Test when a user changes his email after starting the password reset flow
    await prisma.user.update({
      where: {
        email: user.email,
      },
      data: {
        email: `${user.username}-2@example.com`,
      },
    });

    await page.goto(`/auth/forgot-password/${token}`);

    await page.waitForSelector("text=That request is expired.");

    // Change the email back to continue testing.
    await prisma.user.update({
      where: {
        email: `${user.username}-2@example.com`,
      },
      data: {
        email: user.email,
      },
    });

    await page.goto(`/auth/forgot-password/${token}`);

    const newPassword = `${user.username}-123CAL-${uuid().toString()}`; // To match the password policy

    // Wait for page to fully load
    await page.waitForSelector("text=Reset Password");

    await page.fill('input[name="newPassword"]', newPassword);
    await page.click('button[type="submit"]');

    await page.waitForSelector("text=Password updated");

    await expect(page.locator(`text=Password updated`)).toBeVisible();
    // now we check our DB to confirm the password was indeed updated.
    // we're not logging in to the UI to speed up test performance.
    const updatedUser = await prisma.user.findUniqueOrThrow({
      where: {
        email: user.email,
      },
      select: {
        id: true,
        password: true,
      },
    });

    const updatedPassword = updatedUser.password!.hash;
    expect(await verifyPassword(newPassword, updatedPassword)).toBeTruthy();

    // finally, make sure the same URL cannot be used to reset the password again, as it should be expired.
    await page.goto(`/auth/forgot-password/${token}`);

    await expect(page.locator(`text=Whoops`)).toBeVisible();
  });

  test("Old tokens are invalidated when new reset link is requested", async ({ page, users }) => {
    const user = await users.create();

    await page.goto("/auth/forgot-password");
    await page.waitForSelector("text=Forgot Password?");

    await page.fill('input[name="email"]', `${user.username}@example.com`);
    await page.press('input[name="email"]', "Enter");
    await page.waitForLoadState("networkidle");

    await page.waitForSelector("text=Reset link sent");

    const firstRequest = await prisma.resetPasswordRequest.findFirstOrThrow({
      where: {
        email: user.email,
      },
      select: {
        id: true,
        expires: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const firstToken = await giveRequestKnownToken(firstRequest.id);

    await page.goto("/auth/forgot-password");
    await page.waitForSelector("text=Forgot Password?");

    await page.fill('input[name="email"]', `${user.username}@example.com`);
    await page.press('input[name="email"]', "Enter");
    await page.waitForLoadState("networkidle");

    await page.waitForSelector("text=Reset link sent");

    const secondRequest = await prisma.resetPasswordRequest.findFirstOrThrow({
      where: {
        email: user.email,
      },
      select: {
        id: true,
        expires: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const firstRequestAfterSecond = await prisma.resetPasswordRequest.findUniqueOrThrow({
      where: {
        id: firstRequest.id,
      },
      select: {
        expires: true,
      },
    });

    expect(firstRequest.id).not.toBe(secondRequest.id);
    expect(firstRequestAfterSecond.expires.getTime()).toBeLessThanOrEqual(new Date().getTime());

    await page.goto(`/auth/forgot-password/${firstToken}`);
    await expect(page.locator(`text=Whoops`)).toBeVisible();

    const secondToken = await giveRequestKnownToken(secondRequest.id);
    await page.goto(`/auth/forgot-password/${secondToken}`);
    await expect(page.getByRole("heading", { name: "Reset Password" })).toBeVisible();
  });
});
