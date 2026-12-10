import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { ReactionBar } from "../ReactionBar";
import { ColorConstants } from "../../constants/ColorConstants";
import { CURATED_REACTION_EMOJIS, type AggregatedReaction } from "../../../utils/reactionUtils";

const sampleReactions: AggregatedReaction[] = [
  {
    emoji: "🔥",
    count: 2,
    reactedByMe: true,
    users: [
      { uid: "u2", userName: "Alex" },
      { uid: "u1", userName: "Trevor" },
    ],
  },
  {
    emoji: "💀",
    count: 1,
    reactedByMe: false,
    users: [{ uid: "u3", userName: "Sam" }],
  },
];

function renderBar(overrides: Partial<React.ComponentProps<typeof ReactionBar>> = {}) {
  const onToggle = jest.fn();
  const onSignIn = jest.fn().mockResolvedValue(undefined);
  render(
    <ThemeProvider theme={ColorConstants.light}>
      <ReactionBar
        sectionId="sec-1"
        reactions={sampleReactions}
        currentUid="u1"
        isSignedIn={true}
        onToggle={onToggle}
        onSignIn={onSignIn}
        {...overrides}
      />
    </ThemeProvider>
  );
  return { onToggle, onSignIn };
}

describe("ReactionBar", () => {
  it("renders reaction pills with counts, aria-pressed state, and reactor tooltips", () => {
    renderBar();

    const firePill = screen.getByRole("button", { name: /Fire reaction, 2: You and Alex/i });
    expect(firePill).toHaveAttribute("aria-pressed", "true");
    expect(firePill).toHaveAttribute("title", "You and Alex");

    const deadPill = screen.getByRole("button", { name: /Dead reaction, 1: Sam/i });
    expect(deadPill).toHaveAttribute("aria-pressed", "false");
    expect(deadPill).toHaveAttribute("title", "Sam");
  });

  it("calls onToggle when a signed-in user clicks an existing pill", () => {
    const { onToggle } = renderBar();

    fireEvent.click(screen.getByRole("button", { name: /Fire reaction/i }));
    expect(onToggle).toHaveBeenCalledWith("sec-1", "🔥");

    fireEvent.click(screen.getByRole("button", { name: /Dead reaction/i }));
    expect(onToggle).toHaveBeenCalledWith("sec-1", "💀");
  });

  it("opens the curated emoji picker for signed-in users and closes after picking one", () => {
    const { onToggle } = renderBar();

    fireEvent.click(screen.getByRole("button", { name: "Add reaction" }));
    const dialog = screen.getByRole("dialog", { name: "Add reaction" });
    expect(dialog).toBeInTheDocument();

    for (const opt of CURATED_REACTION_EMOJIS) {
      expect(screen.getByRole("button", { name: opt.label })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: "Hot Dog" }));
    expect(onToggle).toHaveBeenCalledWith("sec-1", "🌭");
    expect(screen.queryByRole("dialog", { name: "Add reaction" })).not.toBeInTheDocument();
  });

  it("prompts signed-out visitors to sign in when clicking a pill or add button", async () => {
    const { onToggle, onSignIn } = renderBar({ isSignedIn: false, currentUid: null });

    fireEvent.click(screen.getByRole("button", { name: /Fire reaction/i }));
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Sign in to react" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
    await waitFor(() => expect(onSignIn).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Sign in to react" })).not.toBeInTheDocument()
    );
  });

  it("opens the Who reacted popover on right-click and closes on Escape", () => {
    renderBar();

    fireEvent.contextMenu(screen.getByRole("button", { name: /Fire reaction/i }));
    const detailsDialog = screen.getByRole("dialog", { name: "Who reacted" });
    expect(detailsDialog).toBeInTheDocument();
    expect(detailsDialog).toHaveTextContent("You and Alex");
    expect(detailsDialog).toHaveTextContent("Sam");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Who reacted" })).not.toBeInTheDocument();
  });
});
