import { describe, expect, it } from "vitest";
import { withImageVersion } from "./v86Runtime";

describe("withImageVersion", () => {
  it("appends ?v=<imageVersion> to unversioned asset URLs", () => {
    expect(
      withImageVersion("/arch-vm/initramfs.img", "arch32-20261229-15d9187ab66c"),
    ).toBe("/arch-vm/initramfs.img?v=arch32-20261229-15d9187ab66c");
  });

  it("appends &v=<imageVersion> when other query parameters exist", () => {
    expect(withImageVersion("/arch-vm/arch.img?foo=bar", "v2")).toBe(
      "/arch-vm/arch.img?foo=bar&v=v2",
    );
  });

  it("does not duplicate v parameter when already present", () => {
    expect(
      withImageVersion(
        "/arch-vm/initramfs.img?v=arch32-20261229-15d9187ab66c",
        "arch32-20261229-15d9187ab66c",
      ),
    ).toBe("/arch-vm/initramfs.img?v=arch32-20261229-15d9187ab66c");
  });

  it("preserves URL fragments and encodes version characters", () => {
    expect(withImageVersion("/arch-vm/vmlinuz#top", "v 1/2")).toBe(
      "/arch-vm/vmlinuz?v=v%201%2F2#top",
    );
  });

  it("returns original URL when imageVersion is blank", () => {
    expect(withImageVersion("/arch-vm/vmlinuz", "   ")).toBe("/arch-vm/vmlinuz");
  });
});
