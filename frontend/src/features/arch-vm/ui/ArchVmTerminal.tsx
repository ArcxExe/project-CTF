import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { cn } from "@/shared/lib/cn";

export interface ArchVmTerminalHandle {
  writeBytes(byte: number): void;
  writeText(text: string): void;
  clear(): void;
  focus(): void;
}

export interface ArchVmTerminalProps {
  onData?: (data: string) => void;
  className?: string;
}

const ARCH_TERMINAL_THEME = {
  background: "#0b1016",
  foreground: "#d7e0ea",
  cursor: "#1793d1",
  cursorAccent: "#0b1016",
  selectionBackground: "rgba(23, 147, 209, 0.35)",
  black: "#151d26",
  red: "#e06c75",
  green: "#98c379",
  yellow: "#e5c07b",
  blue: "#1793d1",
  magenta: "#c678dd",
  cyan: "#56b6c2",
  white: "#cfd8e3",
  brightBlack: "#5c6c7d",
  brightRed: "#f28b94",
  brightGreen: "#b5e096",
  brightYellow: "#f5d796",
  brightBlue: "#4db8ee",
  brightMagenta: "#dc9bf0",
  brightCyan: "#7ad4e0",
  brightWhite: "#eef4fa",
};

const TERMINAL_FONT_FAMILY =
  "'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace";

export const ArchVmTerminal = forwardRef<ArchVmTerminalHandle, ArchVmTerminalProps>(
  function ArchVmTerminal({ onData, className }, ref) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const terminalRef = useRef<Terminal | null>(null);
    const onDataRef = useRef(onData);

    onDataRef.current = onData;

    useImperativeHandle(
      ref,
      () => ({
        writeBytes(byte: number) {
          terminalRef.current?.write(new Uint8Array([byte & 0xff]));
        },
        writeText(text: string) {
          terminalRef.current?.write(text);
        },
        clear() {
          terminalRef.current?.clear();
        },
        focus() {
          terminalRef.current?.focus();
        },
      }),
      [],
    );

    useEffect(() => {
      const container = containerRef.current;
      if (!container) {
        return;
      }

      const terminal = new Terminal({
        convertEol: false,
        cursorBlink: true,
        fontFamily: TERMINAL_FONT_FAMILY,
        fontSize: 14,
        lineHeight: 1.2,
        scrollback: 5000,
        theme: ARCH_TERMINAL_THEME,
      });

      const fitAddon = new FitAddon();
      terminal.loadAddon(fitAddon);
      terminal.open(container);
      terminalRef.current = terminal;

      const safeFit = () => {
        if (container.clientWidth === 0 || container.clientHeight === 0) {
          return;
        }
        try {
          fitAddon.fit();
        } catch {
          // Ignore transient layout measurements before the terminal viewport settles.
        }
      };

      safeFit();

      const dataDisposable = terminal.onData((data) => {
        onDataRef.current?.(data);
      });

      const resizeObserver =
        typeof ResizeObserver !== "undefined"
          ? new ResizeObserver(() => {
              safeFit();
            })
          : null;

      resizeObserver?.observe(container);

      return () => {
        resizeObserver?.disconnect();
        dataDisposable.dispose();
        fitAddon.dispose();
        terminal.dispose();
        terminalRef.current = null;
      };
    }, []);

    return (
      <div
        ref={containerRef}
        className={cn("h-full w-full overflow-hidden bg-[#0b1016] p-2", className)}
      />
    );
  },
);
