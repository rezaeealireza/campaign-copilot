import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { NarrativeStream } from "./narrative-stream";

describe("NarrativeStream", () => {
  it("shows a waiting message before any narrative arrives", () => {
    render(<NarrativeStream messages={[]} activeRequest="start" />);
    expect(screen.getByText("Starting the agent…")).toBeInTheDocument();
  });

  it("renders agent messages literally and marks streaming text with a caret", () => {
    const { container } = render(
      <NarrativeStream
        activeRequest="start"
        messages={[
          {
            id: "msg-1",
            role: "agent",
            text: 'Drafting <img src=x onerror="alert(1)"> & <script>alert(2)</script>',
            streaming: true,
          },
        ]}
      />,
    );

    const stream = screen.getByTestId("narrative-stream");
    expect(stream).toHaveTextContent(
      'Drafting <img src=x onerror="alert(1)"> & <script>alert(2)</script>',
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(stream).not.toHaveAttribute("aria-live");
    expect(container.querySelector(".stream-caret")).toHaveAttribute("aria-hidden", "true");
  });

  it("omits the caret for completed messages", () => {
    const { container } = render(
      <NarrativeStream
        activeRequest={null}
        messages={[
          { id: "msg-1", role: "agent", text: "Finished sentence.", streaming: false },
        ]}
      />,
    );

    expect(screen.getByText("Finished sentence.")).toBeInTheDocument();
    expect(container.querySelector(".stream-caret")).toBeNull();
  });
});
