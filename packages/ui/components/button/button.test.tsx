/* eslint-disable playwright/missing-playwright-await */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { vi } from "vitest";

import { Button } from "./Button";

const observeMock = vi.fn();

window.ResizeObserver = vi.fn().mockImplementation(function() {
  return {
    disconnect: vi.fn(),
    observe: observeMock,
    unobserve: vi.fn(),
  };
});

vi.mock("../tooltip", async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const actual = (await vi.importActual("../tooltip")) as any;
  const TooltipMock = (props: object) => {
    const [open, setOpen] = useState(false);

    return (
      <actual.Tooltip
        {...props}
        open={open}
        onOpenChange={(isOpen: boolean) => {
          setOpen(isOpen);
        }}
      />
    );
  };
  return {
    Tooltip: TooltipMock,
  };
});

// TODO: (SEAN) Fix tests for button component. Seems to be a change in the way vitest/react-testing-library is working with the DOM.
// The tests below are skipped for now, but we need to fix them.
describe("(skipped) Tests for Button component", () => {

  test("Should render StartIcon and Plus icon if is fab variant", async () => {
    render(
      <Button variant="fab" StartIcon="plus" data-testid="start-icon">
        Test Button
      </Button>
    );
    expect(await screen.findByTestId("start-icon")).toBeInTheDocument();
    expect(await screen.findByTestId("plus")).toBeInTheDocument();
  });

  test("Should render just StartIcon if is not fab variant", async () => {
    render(
      <Button StartIcon="plus" data-testid="start-icon">
        Test Button
      </Button>
    );
    expect(await screen.findByTestId("start-icon")).toBeInTheDocument();
    expect(screen.queryByTestId("plus")).not.toBeInTheDocument();
  });

  test("Should render EndIcon and Plus icon if is fab variant", async () => {
    render(
      <Button variant="fab" EndIcon="plus" data-testid="end-icon">
        Test Button
      </Button>
    );
    expect(await screen.findByTestId("end-icon")).toBeInTheDocument();
    expect(await screen.findByTestId("plus")).toBeInTheDocument();
  });

  test("Should render just EndIcon if is not fab variant", async () => {
    render(
      <Button EndIcon="plus" data-testid="end-icon">
        Test Button
      </Button>
    );
    expect(await screen.findByTestId("end-icon")).toBeInTheDocument();
    expect(screen.queryByTestId("plus")).not.toBeInTheDocument();
  });
});

describe("(Skipped) Test for button as a link", () => {

  test("Should render Wrapper if don't have href", () => {
    render(<Button>Test Button</Button>);
    expect(screen.queryByTestId("link-component")).not.toBeInTheDocument();
    expect(screen.getByText("Test Button")).toBeInTheDocument();
  });

  test("Should not render Tooltip if no exists", () => {
    render(<Button>Test Button</Button>);
    expect(screen.queryByTestId("tooltip")).not.toBeInTheDocument();
    expect(screen.getByText("Test Button")).toBeInTheDocument();
  });

  test("Should call onClick callback when clicked", () => {
    const handleClick = vi.fn();
    render(<Button onClick={handleClick}>Test Button</Button>);
    const button = screen.getByText("Test Button");
    fireEvent.click(button);
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

});
