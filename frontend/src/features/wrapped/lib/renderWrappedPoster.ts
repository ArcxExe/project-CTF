import type { WrappedReport } from "@/shared/api/services/wrapped";
import { POSTER_THEMES, type PosterTheme, type PosterThemeId } from "./posterThemes";

export const POSTER_WIDTH = 1080;
export const POSTER_HEIGHT = 1350;

const FONT_FAMILY =
  '"Inter", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
const PAD_X = 72;
const CONTENT_WIDTH = POSTER_WIDTH - PAD_X * 2;

function safeNumber(value: number | null | undefined, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function formatInt(value: number | null | undefined): string {
  return String(Math.round(safeNumber(value, 0)));
}

function formatDecimal(value: number | null | undefined, digits = 1): string {
  const num = safeNumber(value, 0);
  const rounded = Number(num.toFixed(digits));
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(digits);
}

function formatPercent(value: number | null | undefined): string {
  const clamped = Math.min(100, Math.max(0, safeNumber(value, 0)));
  return formatDecimal(clamped, 1);
}

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace("#", "").trim();
  const safeAlpha = Math.min(1, Math.max(0, safeNumber(alpha, 1)));
  if (normalized.length !== 6) {
    return `rgba(255, 255, 255, ${safeAlpha})`;
  }
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(255, 255, 255, ${safeAlpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fillStyle: string,
  strokeStyle?: string,
  lineWidth = 1.5,
): void {
  drawRoundedRectPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const normalized = text.trim();
  if (!normalized || maxWidth <= 0 || maxLines <= 0) {
    return [];
  }

  const lines: string[] = [];
  const paragraphs = normalized.split(/\r?\n/);

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const paragraph = paragraphs[pIdx];
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      continue;
    }

    let currentLine = "";
    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        lines.push(currentLine);
        if (lines.length >= maxLines) {
          return applyEllipsis(ctx, lines, maxWidth);
        }
        currentLine = "";
      }

      if (ctx.measureText(word).width <= maxWidth) {
        currentLine = word;
      } else {
        // Split an extra-long unspaced token across lines so it fits the card.
        let chunk = "";
        for (const ch of word) {
          const nextChunk = chunk + ch;
          if (ctx.measureText(nextChunk).width > maxWidth && chunk) {
            lines.push(chunk);
            if (lines.length >= maxLines) {
              return applyEllipsis(ctx, lines, maxWidth);
            }
            chunk = ch;
          } else {
            chunk = nextChunk;
          }
        }
        currentLine = chunk;
      }
    }

    if (currentLine) {
      lines.push(currentLine);
      if (lines.length >= maxLines) {
        const hasMoreParagraphs = pIdx < paragraphs.length - 1;
        return hasMoreParagraphs ? applyEllipsis(ctx, lines, maxWidth) : lines;
      }
    }
  }

  return lines;
}

function applyEllipsis(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  maxWidth: number,
): string[] {
  if (lines.length === 0) {
    return lines;
  }
  const result = [...lines];
  let last = result[result.length - 1];
  while (Array.from(last).length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
    last = Array.from(last).slice(0, -1).join("").trimEnd();
  }
  result[result.length - 1] = `${last}…`;
  return result;
}

function drawBackground(ctx: CanvasRenderingContext2D, theme: PosterTheme): void {
  const bgGradient = ctx.createLinearGradient(0, 0, POSTER_WIDTH, POSTER_HEIGHT);
  bgGradient.addColorStop(0, theme.gradient[0]);
  bgGradient.addColorStop(0.52, theme.gradient[1]);
  bgGradient.addColorStop(1, theme.gradient[2]);
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

  drawGlowOrb(ctx, 180, 220, 480, theme.orbs[0], 0.34);
  drawGlowOrb(ctx, 900, 1080, 520, theme.orbs[1], 0.3);
  drawGlowOrb(ctx, 880, 240, 320, theme.accent, 0.14);

  // Subtle architectural grid overlay matching the story slides.
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
  ctx.lineWidth = 1;
  const gridStep = 72;
  for (let x = gridStep; x < POSTER_WIDTH; x += gridStep) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, POSTER_HEIGHT);
    ctx.stroke();
  }
  for (let y = gridStep; y < POSTER_HEIGHT; y += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(POSTER_WIDTH, y);
    ctx.stroke();
  }
  ctx.restore();

  fillRoundedRect(
    ctx,
    36,
    36,
    POSTER_WIDTH - 72,
    POSTER_HEIGHT - 72,
    36,
    "rgba(255, 255, 255, 0.02)",
    "rgba(255, 255, 255, 0.12)",
    1.5,
  );
}

function drawGlowOrb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  peakAlpha: number,
): void {
  const orb = ctx.createRadialGradient(x, y, 0, x, y, radius);
  orb.addColorStop(0, hexToRgba(color, peakAlpha));
  orb.addColorStop(0.55, hexToRgba(color, peakAlpha * 0.35));
  orb.addColorStop(1, hexToRgba(color, 0));
  ctx.fillStyle = orb;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

interface MetricCardData {
  label: string;
  value: string;
  subtitle: string;
}

function buildMetricCards(report: WrappedReport): MetricCardData[] {
  const hasFinalGrade =
    typeof report.study.finalGrade === "number" && Number.isFinite(report.study.finalGrade);
  const gradeValue = hasFinalGrade ? formatInt(report.study.finalGrade) : "—";
  const sScoreText = `S-балл ${formatDecimal(report.study.sScore)}`;
  const groupTotal = Math.round(safeNumber(report.study.groupTotal, 0));
  const groupRank = Math.round(safeNumber(report.study.groupRank, 0));
  const gradeSubtitle =
    groupTotal > 0 && groupRank > 0
      ? `${sScoreText} · #${groupRank}/${groupTotal}`
      : sScoreText;

  const firstBloods = Math.round(safeNumber(report.ctf.firstBloodsCount, 0));
  const flagsSubtitle =
    firstBloods > 0
      ? `Точность ${formatPercent(report.ctf.accuracyPercent)}% · ${firstBloods} FB`
      : `Точность ${formatPercent(report.ctf.accuracyPercent)}%`;

  const hasCasinoRounds =
    report.casino !== null && Math.round(safeNumber(report.casino.totalRounds, 0)) > 0;
  const thirdCard: MetricCardData = hasCasinoRounds
    ? {
        label: "ДОДЕП",
        value: formatInt(report.casino?.totalRounds),
        subtitle: `игр · винрейт ${formatPercent(report.casino?.overallWinRatePercent)}%`,
      }
    : {
        label: "АКТИВНЫЕ ДНИ",
        value: formatInt(report.rhythm.activeDaysCount),
        subtitle: `Макс. серия: ${formatInt(report.rhythm.longestStreakDays)} дн.`,
      };

  const teacherChanges = formatInt(report.scoreSwings.teacherChanges.totalChanges);
  const promoRedeemed = formatInt(report.scoreSwings.promoChanges.redeemedCount);

  return [
    {
      label: "ОЦЕНКА",
      value: gradeValue,
      subtitle: gradeSubtitle,
    },
    {
      label: "ФЛАГИ",
      value: formatInt(report.ctf.uniqueSolvedCount),
      subtitle: flagsSubtitle,
    },
    thirdCard,
    {
      label: "ПРАВКИ БАЛЛОВ",
      value: formatInt(report.scoreSwings.totalScoreSwingEvents),
      subtitle: `Преподаватель: ${teacherChanges} · Промо: ${promoRedeemed}`,
    },
  ];
}

function drawMetricGrid(
  ctx: CanvasRenderingContext2D,
  cards: MetricCardData[],
  theme: PosterTheme,
  startY: number,
): void {
  const gap = 24;
  const cardWidth = (CONTENT_WIDTH - gap) / 2;
  const cardHeight = 206;

  cards.forEach((card, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = PAD_X + col * (cardWidth + gap);
    const y = startY + row * (cardHeight + gap);

    fillRoundedRect(
      ctx,
      x,
      y,
      cardWidth,
      cardHeight,
      24,
      "rgba(255, 255, 255, 0.075)",
      "rgba(255, 255, 255, 0.15)",
      1.5,
    );

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `700 18px ${FONT_FAMILY}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(card.label, x + 28, y + 26);

    ctx.font = `800 62px ${FONT_FAMILY}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(card.value, x + 28, y + 66);

    ctx.font = `500 20px ${FONT_FAMILY}`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    const subLines = wrapText(ctx, card.subtitle, cardWidth - 56, 1);
    if (subLines[0]) {
      ctx.fillText(subLines[0], x + 28, y + 150);
    }
  });
}

export function renderWrappedPoster(
  canvas: HTMLCanvasElement,
  report: WrappedReport,
  themeId: PosterThemeId,
): void {
  canvas.width = POSTER_WIDTH;
  canvas.height = POSTER_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }

  const theme = POSTER_THEMES[themeId] ?? POSTER_THEMES.aurora;
  const periodTitle = report.periodTitle?.trim() || "Итоги семестра";
  const studentName = report.fullName?.trim() || "Участник";
  const groupName = report.groupName?.trim() || "";

  drawBackground(ctx, theme);

  // Header badge + period
  ctx.textBaseline = "middle";
  ctx.font = `700 18px ${FONT_FAMILY}`;
  const pillLabel = "CTF WRAPPED";
  const pillWidth = Math.max(170, Math.ceil(ctx.measureText(pillLabel).width) + 44);
  fillRoundedRect(
    ctx,
    PAD_X,
    78,
    pillWidth,
    42,
    21,
    hexToRgba(theme.accent, 0.16),
    hexToRgba(theme.accent, 0.45),
    1.5,
  );
  ctx.textAlign = "center";
  ctx.fillStyle = theme.accent;
  ctx.fillText(pillLabel, PAD_X + pillWidth / 2, 99);

  ctx.textAlign = "right";
  ctx.font = `600 22px ${FONT_FAMILY}`;
  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  const headerPeriodMaxWidth = Math.max(0, POSTER_WIDTH - PAD_X * 2 - pillWidth - 24);
  const headerPeriodText =
    wrapText(ctx, periodTitle, headerPeriodMaxWidth, 1)[0] ?? "";
  if (headerPeriodText) {
    ctx.fillText(headerPeriodText, POSTER_WIDTH - PAD_X, 99);
  }

  // Student name & group
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `800 50px ${FONT_FAMILY}`;
  ctx.fillStyle = "#ffffff";
  const nameLines = wrapText(ctx, studentName, CONTENT_WIDTH, 2);
  let headerY = 140;
  for (const line of nameLines) {
    ctx.fillText(line, PAD_X, headerY);
    headerY += 54;
  }

  if (groupName) {
    ctx.font = `500 24px ${FONT_FAMILY}`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
    ctx.fillText(`Группа ${groupName}`, PAD_X, headerY + 4);
  }

  // Archetype hero card
  const archetypeY = 302;
  const archetypeHeight = 208;
  fillRoundedRect(
    ctx,
    PAD_X,
    archetypeY,
    CONTENT_WIDTH,
    archetypeHeight,
    28,
    "rgba(255, 255, 255, 0.085)",
    hexToRgba(theme.accent, 0.36),
    1.5,
  );

  const emoji = report.archetype.emoji?.trim() || "✨";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `400 56px ${FONT_FAMILY}`;
  ctx.fillText(emoji, PAD_X + 76, archetypeY + archetypeHeight / 2);

  const archetypeTextX = PAD_X + 144;
  const archetypeTextWidth = CONTENT_WIDTH - 176;

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `700 17px ${FONT_FAMILY}`;
  ctx.fillStyle = theme.accent;
  ctx.fillText("АРХЕТИП СЕМЕСТРА", archetypeTextX, archetypeY + 30);

  const archetypeTitle = report.archetype.title?.trim() || "Надёжный боец";
  ctx.font = `800 34px ${FONT_FAMILY}`;
  ctx.fillStyle = "#ffffff";
  const titleLines = wrapText(ctx, archetypeTitle, archetypeTextWidth, 1);
  if (titleLines[0]) {
    ctx.fillText(titleLines[0], archetypeTextX, archetypeY + 62);
  }

  const archetypeDesc =
    report.archetype.description?.trim() || report.quotes.archetype?.trim() || "";
  if (archetypeDesc) {
    ctx.font = `400 22px ${FONT_FAMILY}`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.84)";
    const descLines = wrapText(ctx, archetypeDesc, archetypeTextWidth, 2);
    descLines.forEach((line, idx) => {
      ctx.fillText(line, archetypeTextX, archetypeY + 114 + idx * 30);
    });
  }

  // 2x2 Metric cards
  const metrics = buildMetricCards(report);
  drawMetricGrid(ctx, metrics, theme, 536);

  // Teacher note or summary quote
  const noteText = report.teacherNote?.trim() || "";
  const summaryText = report.quotes.summary?.trim() || "";
  const noteY = 996;
  const noteHeight = 208;

  if (noteText) {
    fillRoundedRect(
      ctx,
      PAD_X,
      noteY,
      CONTENT_WIDTH,
      noteHeight,
      24,
      hexToRgba(theme.accent, 0.1),
      hexToRgba(theme.accent, 0.32),
      1.5,
    );

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `700 17px ${FONT_FAMILY}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText("ПОЗДРАВЛЕНИЕ ПРЕПОДАВАТЕЛЯ", PAD_X + 28, noteY + 24);

    ctx.font = `500 23px ${FONT_FAMILY}`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    const wrappedNote = wrapText(ctx, noteText, CONTENT_WIDTH - 56, 4);
    wrappedNote.forEach((line, idx) => {
      ctx.fillText(line, PAD_X + 28, noteY + 62 + idx * 32);
    });
  } else if (summaryText) {
    fillRoundedRect(
      ctx,
      PAD_X,
      noteY + 20,
      CONTENT_WIDTH,
      172,
      24,
      "rgba(255, 255, 255, 0.06)",
      "rgba(255, 255, 255, 0.13)",
      1.5,
    );

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `500 24px ${FONT_FAMILY}`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    const wrappedQuote = wrapText(ctx, `«${summaryText}»`, CONTENT_WIDTH - 56, 3);
    wrappedQuote.forEach((line, idx) => {
      ctx.fillText(line, PAD_X + 28, noteY + 54 + idx * 34);
    });
  }

  // Footer watermark
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD_X, 1236);
  ctx.lineTo(POSTER_WIDTH - PAD_X, 1236);
  ctx.stroke();
  ctx.restore();

  const badgeEmojis = report.badges
    .map((badge) => badge.emoji?.trim())
    .filter(Boolean)
    .slice(0, 4)
    .join(" ");

  let badgeReservedWidth = 0;
  if (badgeEmojis) {
    ctx.font = `400 24px ${FONT_FAMILY}`;
    badgeReservedWidth = Math.ceil(ctx.measureText(badgeEmojis).width) + 24;
  }

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `600 22px ${FONT_FAMILY}`;
  ctx.fillStyle = "rgba(255, 255, 255, 0.74)";
  const footerMaxWidth = Math.max(0, CONTENT_WIDTH - badgeReservedWidth);
  const footerText =
    wrapText(ctx, `CTF Платформа · ${periodTitle}`, footerMaxWidth, 1)[0] ?? "";
  if (footerText) {
    ctx.fillText(footerText, PAD_X, 1274);
  }

  if (badgeEmojis) {
    ctx.textAlign = "right";
    ctx.font = `400 24px ${FONT_FAMILY}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(badgeEmojis, POSTER_WIDTH - PAD_X, 1274);
  }
}

function buildPosterFilename(report: WrappedReport, themeId: PosterThemeId): string {
  const periodSlug = (report.periodTitle || "wrapped")
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, "-")
    .replace(/^-+|-+$/g, "");
  return `ctf-wrapped-${periodSlug || "semester"}-${themeId}.png`;
}

export function downloadWrappedPoster(
  report: WrappedReport,
  themeId: PosterThemeId,
): void {
  const canvas = document.createElement("canvas");
  renderWrappedPoster(canvas, report, themeId);

  const dataUrl = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = buildPosterFilename(report, themeId);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
