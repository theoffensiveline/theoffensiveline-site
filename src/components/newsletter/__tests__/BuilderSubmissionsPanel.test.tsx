import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "styled-components";
import { BuilderSubmissionsPanel } from "../BuilderSubmissionsPanel";
import * as firestoreCrud from "../../../services/firestoreCrud";

jest.mock("../../../services/firestoreCrud", () => {
  const actual = jest.requireActual("../../../services/firestoreCrud");
  return {
    ...actual,
    getSubmissions: jest.fn(),
    moderateSubmission: jest.fn(),
    reorderSubmissions: jest.fn(),
    deleteSubmission: jest.fn(),
  };
});

jest.mock("../SubmissionContent", () => ({
  SubmissionContent: ({ text }: { text: string }) => <div>{text}</div>,
}));

const testTheme = {
  text: "#111111",
  neutral1: "#333333",
  neutral2: "#666666",
  neutral3: "#999999",
  background: "#ffffff",
  componentBackground: "#f7f7f7",
  primary: "#2563eb",
};

function renderPanel(props?: Partial<React.ComponentProps<typeof BuilderSubmissionsPanel>>) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ThemeProvider theme={testTheme as any}>
        <BuilderSubmissionsPanel newsletterId="nl-1" issueId="2026_w03" week={3} {...props} />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

const mockGetSubmissions = firestoreCrud.getSubmissions as jest.Mock;
const mockModerateSubmission = firestoreCrud.moderateSubmission as jest.Mock;
const mockReorderSubmissions = firestoreCrud.reorderSubmissions as jest.Mock;
const mockDeleteSubmission = firestoreCrud.deleteSubmission as jest.Mock;

describe("BuilderSubmissionsPanel", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockModerateSubmission.mockResolvedValue(undefined);
    mockReorderSubmissions.mockResolvedValue(undefined);
    mockDeleteSubmission.mockResolvedValue(undefined);
  });

  it("renders empty state when there are no submissions", async () => {
    mockGetSubmissions.mockResolvedValue([]);
    renderPanel();
    expect(await screen.findByText(/No reader submissions for this week yet/i)).toBeInTheDocument();
  });

  it("orders by sortOrder and supports hiding, showing, reordering, and two-click deleting", async () => {
    let store: Array<{
      id: string;
      title: string;
      text: string;
      authorUid: string;
      authorName: string;
      season: number;
      week: number;
      leagueId: string;
      sortOrder?: number | null;
      hidden?: boolean;
    }> = [
      {
        id: "s1",
        title: "First chronological",
        text: "Unordered blurb",
        authorUid: "u1",
        authorName: "Alice",
        season: 2026,
        week: 3,
        leagueId: "lg1",
      },
      {
        id: "s2",
        title: "Pinned first",
        text: "Curated top blurb",
        authorUid: "u2",
        authorName: "Bob",
        season: 2026,
        week: 3,
        leagueId: "lg1",
        sortOrder: 0,
      },
      {
        id: "s3",
        title: "Already hidden",
        text: "Hidden blurb",
        authorUid: "u3",
        authorName: "Charlie",
        season: 2026,
        week: 3,
        leagueId: "lg1",
        sortOrder: 1,
        hidden: true,
      },
    ];
    mockGetSubmissions.mockImplementation(async () => firestoreCrud.sortSubmissions([...store]));
    mockReorderSubmissions.mockImplementation(async (_nl, _issue, orderedIds: string[]) => {
      store = store.map((item) => ({
        ...item,
        sortOrder: orderedIds.indexOf(item.id),
      }));
    });
    mockModerateSubmission.mockImplementation(async (_nl, _issue, subId: string, fields) => {
      store = store.map((item) => (item.id === subId ? { ...item, ...fields } : item));
    });
    mockDeleteSubmission.mockImplementation(async (_nl, _issue, subId: string) => {
      store = store.filter((item) => item.id !== subId);
    });

    renderPanel();

    expect(await screen.findByText("Curated top blurb")).toBeInTheDocument();
    expect(screen.getByText(/2 visible · 1 hidden/i)).toBeInTheDocument();

    const upAlice = screen.getByRole("button", { name: "Move submission from Alice up" });
    expect(screen.getByRole("button", { name: "Move submission from Bob up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move submission from Alice down" })).toBeDisabled();

    fireEvent.click(upAlice);
    await waitFor(() =>
      expect(mockReorderSubmissions).toHaveBeenCalledWith("nl-1", "2026_w03", ["s2", "s1", "s3"])
    );
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: /^Hide$/i })[0]).toBeEnabled()
    );

    const hideButtons = screen.getAllByRole("button", { name: /^Hide$/i });
    fireEvent.click(hideButtons[0]);
    await waitFor(() =>
      expect(mockModerateSubmission).toHaveBeenCalledWith("nl-1", "2026_w03", "s2", {
        hidden: true,
      })
    );

    await screen.findByText(/1 visible · 2 hidden/i);
    const showButtons = screen.getAllByRole("button", { name: /^Show$/i });
    await waitFor(() => expect(showButtons[0]).toBeEnabled());
    fireEvent.click(showButtons[0]);
    await waitFor(() =>
      expect(mockModerateSubmission).toHaveBeenCalledWith("nl-1", "2026_w03", "s2", {
        hidden: false,
      })
    );

    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: /^Delete$/i })[0]).toBeEnabled()
    );
    const deleteButtons = screen.getAllByRole("button", { name: /^Delete$/i });
    fireEvent.click(deleteButtons[0]);
    expect(mockDeleteSubmission).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Confirm delete/i }));
    await waitFor(() =>
      expect(mockDeleteSubmission).toHaveBeenCalledWith("nl-1", "2026_w03", "s2")
    );
    await waitFor(() => expect(screen.queryByText("Curated top blurb")).not.toBeInTheDocument());
  });

  it("displays an inline error when a moderation action fails", async () => {
    mockGetSubmissions.mockResolvedValue([
      {
        id: "s1",
        title: "",
        text: "Hello",
        authorUid: "u1",
        authorName: "Alice",
        season: 2026,
        week: 3,
        leagueId: "lg1",
      },
    ]);
    mockModerateSubmission.mockRejectedValue(new Error("permission-denied"));

    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /^Hide$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Couldn't update submission visibility/i
    );
  });
});
