import { describe, expect, it } from "vitest";
import {
  buildDnsReplyFrame,
  extractDnsQueryFrame,
  withImageVersion,
} from "./v86Runtime";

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

function makeUdpFrame(dstPort: number, dnsPayload: Uint8Array): Uint8Array {
  const udpLen = 8 + dnsPayload.byteLength;
  const ipLen = 20 + udpLen;
  const frame = new Uint8Array(14 + ipLen);
  const view = new DataView(frame.buffer);
  frame.set([0x52, 0x54, 0x00, 0x01, 0x02, 0x03], 0); // dst MAC (router)
  frame.set([0x00, 0x22, 0x15, 0xaa, 0xbb, 0xcc], 6); // src MAC (vm)
  view.setUint16(12, 0x0800, false);
  frame[14] = 0x45;
  view.setUint16(16, ipLen, false);
  frame[22] = 64;
  frame[23] = 17; // UDP
  frame.set([192, 168, 86, 100], 26); // src IP
  frame.set([192, 168, 86, 1], 30); // dst IP
  view.setUint16(34, 54321, false); // src port
  view.setUint16(36, dstPort, false); // dst port
  view.setUint16(38, udpLen, false);
  frame.set(dnsPayload, 42);
  return frame;
}

describe("extractDnsQueryFrame & buildDnsReplyFrame", () => {
  it("extracts UDP:53 DNS queries and builds a valid IPv4/UDP reply frame", () => {
    const queryBytes = new Uint8Array(24);
    queryBytes[0] = 0xab;
    queryBytes[1] = 0xcd;
    const frame = makeUdpFrame(53, queryBytes);

    const parsed = extractDnsQueryFrame(frame);
    expect(parsed).not.toBeNull();
    expect(parsed!.srcPort).toBe(54321);
    expect(Array.from(parsed!.srcIp)).toEqual([192, 168, 86, 100]);
    expect(Array.from(parsed!.dstIp)).toEqual([192, 168, 86, 1]);
    expect(Array.from(parsed!.dnsPayload)).toEqual(Array.from(queryBytes));

    const replyDns = new Uint8Array(32);
    replyDns[0] = 0xab;
    replyDns[1] = 0xcd;
    replyDns[2] = 0x81;
    replyDns[3] = 0x80;
    const replyFrame = buildDnsReplyFrame(parsed!, replyDns);
    const replyView = new DataView(replyFrame.buffer);

    expect(Array.from(replyFrame.slice(0, 6))).toEqual([0x00, 0x22, 0x15, 0xaa, 0xbb, 0xcc]);
    expect(Array.from(replyFrame.slice(6, 12))).toEqual([0x52, 0x54, 0x00, 0x01, 0x02, 0x03]);
    expect(replyView.getUint16(12, false)).toBe(0x0800);
    expect(Array.from(replyFrame.slice(26, 30))).toEqual([192, 168, 86, 1]);
    expect(Array.from(replyFrame.slice(30, 34))).toEqual([192, 168, 86, 100]);
    expect(replyView.getUint16(34, false)).toBe(53);
    expect(replyView.getUint16(36, false)).toBe(54321);
    expect(Array.from(replyFrame.slice(42))).toEqual(Array.from(replyDns));

    // Verify RFC 791 IPv4 header checksum sums to 0xffff
    let sum = 0;
    for (let i = 14; i < 34; i += 2) {
      sum += replyView.getUint16(i, false);
    }
    while (sum > 0xffff) {
      sum = (sum & 0xffff) + (sum >>> 16);
    }
    expect(sum).toBe(0xffff);
  });

  it("ignores non-DNS UDP packets", () => {
    const dhcpFrame = makeUdpFrame(67, new Uint8Array(24));
    expect(extractDnsQueryFrame(dhcpFrame)).toBeNull();
  });
});
