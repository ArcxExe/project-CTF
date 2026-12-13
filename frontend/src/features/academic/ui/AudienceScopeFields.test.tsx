import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Group, Stream } from "@/shared/types/education";
import { AudienceScopeFields } from "./AudienceScopeFields";

const streams: Stream[] = [
  { id: "flow-1", name: "Поток 1" },
  { id: "flow-2", name: "Поток 2" },
];

const groups: Group[] = [
  { id: "grp-1", name: "БИСТ-22-1", streamId: "flow-1", streamName: "Поток 1" },
  { id: "grp-2", name: "БИСТ-22-2", streamId: "flow-1", streamName: "Поток 1" },
  { id: "grp-3", name: "БИСТ-22-3", streamId: "flow-2", streamName: "Поток 2" },
];

describe("AudienceScopeFields", () => {
  it("removes parent flow from targetFlowIds when a group belonging to that flow is checked", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <AudienceScopeFields
        visibilityScope="TARGETED"
        targetFlowIds={["flow-1", "flow-2"]}
        targetGroupIds={[]}
        streams={streams}
        groups={groups}
        onChange={onChange}
      />,
    );

    const group2Checkbox = screen.getByRole("checkbox", { name: /БИСТ-22-2/ });
    await user.click(group2Checkbox);

    expect(onChange).toHaveBeenCalledWith({
      visibilityScope: "TARGETED",
      targetFlowIds: ["flow-2"],
      targetGroupIds: ["grp-2"],
    });
  });

  it("removes groups belonging to a flow when that flow is checked while keeping groups from other flows", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <AudienceScopeFields
        visibilityScope="TARGETED"
        targetFlowIds={[]}
        targetGroupIds={["grp-1", "grp-3"]}
        streams={streams}
        groups={groups}
        onChange={onChange}
      />,
    );

    const flow1Checkbox = screen.getByRole("checkbox", { name: "Поток 1" });
    await user.click(flow1Checkbox);

    expect(onChange).toHaveBeenCalledWith({
      visibilityScope: "TARGETED",
      targetFlowIds: ["flow-1"],
      targetGroupIds: ["grp-3"],
    });
  });

  it("clears both targetFlowIds and targetGroupIds when switching visibilityScope to ALL", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <AudienceScopeFields
        visibilityScope="TARGETED"
        targetFlowIds={["flow-1"]}
        targetGroupIds={["grp-3"]}
        streams={streams}
        groups={groups}
        onChange={onChange}
      />,
    );

    const select = screen.getByLabelText("Кому доступно");
    await user.selectOptions(select, "ALL");

    expect(onChange).toHaveBeenCalledWith({
      visibilityScope: "ALL",
      targetFlowIds: [],
      targetGroupIds: [],
    });
  });
});
