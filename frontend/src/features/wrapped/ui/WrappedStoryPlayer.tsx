import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent } from "react";
import {
  Activity,
  Award,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  MessageCircle,
  Send,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { POSTER_THEMES, POSTER_THEME_IDS, type PosterThemeId } from "@/features/wrapped/lib/posterThemes";
import { downloadWrappedPoster } from "@/features/wrapped/lib/renderWrappedPoster";
import type { WrappedReport } from "@/shared/api/services/wrapped";
import { cn } from "@/shared/lib/cn";
import { CasinoGamesSlide, CasinoMonkSlide, CasinoOverviewSlide } from "./slides/CasinoSlides";
import {
  AnimatedNumber,
  MetricPill,
  SlideShell,
  formatCurrencyUnit,
  formatDecimal,
  formatDuration,
  formatInt,
  formatPercent,
  formatSigned,
  safeNumber,
} from "./slides/WrappedSlideParts";
import "./wrapped.css";

export interface WrappedStoryPlayerProps {
  report: WrappedReport;
  isAdminPreview?: boolean;
  onClose?: () => void;
  onSendTelegram?: () => void | Promise<void>;
  isSendingTelegram?: boolean;
  telegramCooldownSeconds?: number;
  telegramStatusMessage?: string | null;
  telegramError?: string | null;
  telegramErrorNeedsLink?: boolean;
}

interface SlideDefinition {
  id: string;
  label: string;
  bgClass: string;
  render: () => ReactNode;
}

const SWIPE_THRESHOLD_PX = 48;

function formatHour(hour: number | null | undefined): string {
  if (typeof hour !== "number" || !Number.isFinite(hour)) {
    return "—";
  }
  const normalized = ((Math.round(hour) % 24) + 24) % 24;
  return `${String(normalized).padStart(2, "0")}:00`;
}

function normalizeHourlyActivity(values: number[] | null | undefined): number[] {
  const result = Array.from({ length: 24 }, () => 0);
  if (!Array.isArray(values)) {
    return result;
  }
  for (let i = 0; i < 24; i += 1) {
    result[i] = Math.max(0, safeNumber(values[i], 0));
  }
  return result;
}

function formatGroupStanding(rank: number, total: number, percentile: number): string {
  const safeRank = Math.round(safeNumber(rank, 0));
  const safeTotal = Math.round(safeNumber(total, 0));
  if (safeTotal <= 0 || safeRank <= 0) {
    return "—";
  }
  if (safeTotal === 1) {
    return "1 / 1";
  }
  return `Топ ${formatPercent(percentile)}%`;
}

export const WrappedStoryPlayer = ({
  report,
  isAdminPreview = false,
  onClose,
  onSendTelegram,
  isSendingTelegram = false,
  telegramCooldownSeconds = 0,
  telegramStatusMessage = null,
  telegramError = null,
  telegramErrorNeedsLink = false,
}: WrappedStoryPlayerProps) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedTheme, setSelectedTheme] = useState<PosterThemeId>("aurora");
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const slides = useMemo<SlideDefinition[]>(() => {
    const hourly = normalizeHourlyActivity(report.rhythm.hourlyActivity);
    const maxHourly = Math.max(...hourly, 0);
    const categories = [...(report.ctf.categories ?? [])].sort(
      (a, b) => safeNumber(b.solvedCount, 0) - safeNumber(a.solvedCount, 0),
    );
    const maxCategoryCount = categories.reduce(
      (max, item) => Math.max(max, safeNumber(item.solvedCount, 0)),
      0,
    );

    const hasFinalGrade =
      typeof report.study.finalGrade === "number" && Number.isFinite(report.study.finalGrade);
    const displayGrade = hasFinalGrade
      ? formatInt(report.study.finalGrade)
      : safeNumber(report.study.cumulativeGrade, 0) > 0
        ? formatDecimal(report.study.cumulativeGrade, 1)
        : "—";
    const displayGradeLabel = hasFinalGrade ? "Итоговая оценка" : "Накопленная оценка";

    const list: SlideDefinition[] = [
      {
        id: "intro",
        label: "Интро",
        bgClass: "wrapped-bg-intro",
        render: () => (
          <SlideShell
            eyebrow={report.periodTitle || "CTF Wrapped"}
            icon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
            title={report.fullName || "Участник"}
            subtitle={
              report.groupName
                ? `Группа ${report.groupName} · твои итоги семестра`
                : "Твои главные моменты и цифры за период"
            }
            quote={report.quotes.intro}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <MetricPill
                label="Активных дней"
                value={<AnimatedNumber value={report.rhythm.activeDaysCount} />}
                hint="Когда ты возвращался на платформу"
                tone="accent"
              />
              <MetricPill
                label="Лучшая серия"
                value={<AnimatedNumber value={report.rhythm.longestStreakDays} suffix=" дн." />}
                hint="Подряд без паузы"
              />
              <MetricPill
                label="Всего событий"
                value={<AnimatedNumber value={report.rhythm.totalEventsCount} />}
                hint="Флаги, тесты и игровые моменты"
              />
            </div>
          </SlideShell>
        ),
      },
      {
        id: "rhythm",
        label: "Твой ритм",
        bgClass: "wrapped-bg-rhythm",
        render: () => (
          <SlideShell
            eyebrow="Твой ритм"
            icon={<Activity className="h-3.5 w-3.5" aria-hidden="true" />}
            title="Когда кипела работа"
            subtitle="Распределение активности по 24 часам суток."
            quote={report.quotes.rhythm}
          >
            <div className="space-y-4">
              <div
                data-testid="rhythm-metrics-grid"
                className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3"
              >
                <MetricPill
                  label="Пиковый час"
                  value={formatHour(report.rhythm.peakHour)}
                  tone="accent"
                />
                <MetricPill
                  label="Пиковый день"
                  value={report.rhythm.peakDayName || "—"}
                  className="order-last col-span-2 sm:order-none sm:col-span-1"
                />
                <MetricPill
                  label="Ночная смена"
                  value={<AnimatedNumber value={report.rhythm.nightActivityPercent} decimals={1} suffix="%" />}
                />
              </div>

              <div className="wrapped-glass rounded-2xl p-4">
                <div className="mb-3 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-white/65">
                  <span>Активность по часам (00–23)</span>
                  <span className="wrapped-tabular">Пик: {formatInt(maxHourly)}</span>
                </div>
                <div
                  className="grid h-36 items-end gap-[3px] sm:gap-1"
                  style={{ gridTemplateColumns: "repeat(24, minmax(0, 1fr))" }}
                  aria-label="График активности по часам"
                >
                  {hourly.map((count, hour) => {
                    const heightPct = maxHourly > 0 ? Math.max(8, Math.round((count / maxHourly) * 100)) : 4;
                    const isPeak = report.rhythm.peakHour === hour && count > 0;
                    return (
                      <div
                        key={hour}
                        className="flex h-full flex-col items-center justify-end"
                        title={`${formatHour(hour)}: ${formatInt(count)}`}
                      >
                        <div
                          className={cn(
                            "w-full rounded-t-sm transition-all",
                            isPeak
                              ? "bg-sky-300 shadow-[0_0_12px_rgba(125,211,252,0.75)]"
                              : count > 0
                                ? "bg-indigo-300/75"
                                : "bg-white/15",
                          )}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="wrapped-tabular mt-2 flex justify-between text-[10px] text-white/60">
                  <span>00</span>
                  <span>06</span>
                  <span>12</span>
                  <span>18</span>
                  <span>23</span>
                </div>
              </div>
            </div>
          </SlideShell>
        ),
      },
      {
        id: "ctf",
        label: "CTF-охота",
        bgClass: "wrapped-bg-ctf",
        render: () => (
          <SlideShell
            eyebrow="CTF-охота"
            icon={<Target className="h-3.5 w-3.5" aria-hidden="true" />}
            title="Как летели флаги"
            subtitle={`Попыток всего: ${formatInt(report.ctf.totalAttempts)} (верных: ${formatInt(report.ctf.correctAttempts)}, мимо: ${formatInt(report.ctf.wrongAttempts)}).`}
            quote={report.quotes.ctf}
          >
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
                <MetricPill
                  label="Уникальных флагов"
                  value={<AnimatedNumber value={report.ctf.uniqueSolvedCount} />}
                  tone="accent"
                />
                <MetricPill
                  label="Точность"
                  value={<AnimatedNumber value={report.ctf.accuracyPercent} decimals={1} suffix="%" />}
                />
                <MetricPill
                  label="С первой попытки"
                  value={<AnimatedNumber value={report.ctf.sniperSolvesCount} />}
                  hint="Снайперские решения"
                />
                <MetricPill
                  label="First Blood"
                  value={<AnimatedNumber value={report.ctf.firstBloodsCount} />}
                  hint="Самый быстрый на задаче"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="wrapped-glass rounded-2xl p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-200">
                    Самое быстрое решение
                  </div>
                  {report.ctf.fastestSolve ? (
                    <div className="mt-1.5 space-y-0.5">
                      <div className="text-base font-bold text-white">
                        {report.ctf.fastestSolve.taskTitle}
                      </div>
                      <div className="wrapped-tabular text-xs text-white/75">
                        {report.ctf.fastestSolve.category} ·{" "}
                        {formatDuration(report.ctf.fastestSolve.durationSeconds)}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1.5 text-sm text-white/70">Пока без скоростных рекордов</div>
                  )}
                </div>

                <div className="wrapped-glass rounded-2xl p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-orange-200">
                    Самый упорный флаг
                  </div>
                  {report.ctf.mostStubbornSolve ? (
                    <div className="mt-1.5 space-y-0.5">
                      <div className="text-base font-bold text-white">
                        {report.ctf.mostStubbornSolve.taskTitle}
                      </div>
                      <div className="wrapped-tabular text-xs text-white/75">
                        {report.ctf.mostStubbornSolve.category} ·{" "}
                        {formatInt(report.ctf.mostStubbornSolve.attemptsCount)} попыт.
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1.5 text-sm text-white/70">Не сдаваться — дело практики</div>
                  )}
                </div>
              </div>
            </div>
          </SlideShell>
        ),
      },
      {
        id: "categories",
        label: "Любимая категория",
        bgClass: "wrapped-bg-categories",
        render: () => (
          <SlideShell
            eyebrow="Любимая категория"
            icon={<Flame className="h-3.5 w-3.5" aria-hidden="true" />}
            title={report.ctf.topCategory || "Категории ещё впереди"}
            subtitle="Разбивка решённых CTF-задач по направлениям."
          >
            {categories.length === 0 ? (
              <div className="wrapped-glass rounded-2xl p-5 text-sm text-white/80">
                Пока нет решённых задач по категориям — самое время забрать первый флаг!
              </div>
            ) : (
              <div className="wrapped-glass space-y-3 rounded-2xl p-4 sm:p-5">
                {categories.map((cat, idx) => {
                  const widthPct =
                    maxCategoryCount > 0
                      ? Math.max(6, Math.round((safeNumber(cat.solvedCount, 0) / maxCategoryCount) * 100))
                      : 0;
                  return (
                    <div key={cat.category} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold sm:text-sm">
                        <span className="truncate text-white">{cat.category}</span>
                        <span className="wrapped-tabular shrink-0 text-white/80">
                          {formatInt(cat.solvedCount)}
                        </span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            idx === 0
                              ? "bg-gradient-to-r from-sky-300 to-cyan-300"
                              : idx === 1
                                ? "bg-gradient-to-r from-indigo-300 to-sky-300"
                                : "bg-gradient-to-r from-violet-300/85 to-indigo-300/85",
                          )}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SlideShell>
        ),
      },
      {
        id: "study",
        label: "Учёба",
        bgClass: "wrapped-bg-study",
        render: () => {
          const attendanceValue =
            report.study.attendancePercent !== null &&
            Number.isFinite(report.study.attendancePercent)
              ? `${formatPercent(report.study.attendancePercent)}%`
              : "—";
          return (
            <SlideShell
              eyebrow="Учёба"
              icon={<BookOpen className="h-3.5 w-3.5" aria-hidden="true" />}
              title="Лабы, тесты и посещаемость"
              subtitle={`Позиция в группе: ${
                report.study.groupTotal > 0 && report.study.groupRank > 0
                  ? `#${formatInt(report.study.groupRank)} из ${formatInt(report.study.groupTotal)}`
                  : "—"
              }${
                report.study.flowTotal && report.study.flowRank
                  ? ` · в потоке #${formatInt(report.study.flowRank)} из ${formatInt(report.study.flowTotal)}`
                  : ""
              }.`}
              quote={report.quotes.study}
            >
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
                <MetricPill
                  label="Зачтено лаб"
                  value={`${formatInt(report.study.acceptedLabsCount)} / ${formatInt(report.study.labsTotalCount)}`}
                  hint={`Баллы: ${formatDecimal(report.study.labScore, 1)} / ${formatDecimal(report.study.labMax, 1)}`}
                  tone="accent"
                />
                <MetricPill
                  label="Тесты"
                  value={formatInt(report.study.quizzesCompleted)}
                  hint={`Средний: ${formatPercent(report.study.quizAvgPercent)}% · Лучший: ${formatPercent(report.study.quizBestPercent)}%`}
                />
                <MetricPill
                  label="Идеальных тестов"
                  value={<AnimatedNumber value={report.study.perfectQuizzesCount} />}
                  hint="Пройдено на 100%"
                />
                <MetricPill
                  label="Посещаемость"
                  value={attendanceValue}
                  hint={`Был: ${formatInt(report.study.presentCount)} · Пропуск: ${formatInt(report.study.absentCount)} · Уваж.: ${formatInt(report.study.excusedCount)}`}
                />
                <MetricPill
                  label="Баллы КТ"
                  value={formatDecimal(report.study.ktScore, 1)}
                  hint="Контрольные точки"
                />
                <MetricPill
                  label="S-балл"
                  value={<AnimatedNumber value={report.study.sScore} decimals={1} />}
                  hint={`CTF: ${formatDecimal(report.study.ctfScore, 1)}`}
                />
              </div>
            </SlideShell>
          );
        },
      },
      {
        id: "swings",
        label: "Качели баллов",
        bgClass: "wrapped-bg-swings",
        render: () => {
          const { teacherChanges, promoChanges, casinoChangesCount, totalScoreSwingEvents } =
            report.scoreSwings;
          const promoBonuses = [
            promoChanges.ctfBonusTotal > 0 ? `+${formatDecimal(promoChanges.ctfBonusTotal, 1)} CTF` : null,
            promoChanges.labBonusTotal > 0 ? `+${formatDecimal(promoChanges.labBonusTotal, 1)} ЛР` : null,
            promoChanges.ktBonusTotal > 0 ? `+${formatDecimal(promoChanges.ktBonusTotal, 1)} КТ` : null,
          ].filter(Boolean);

          return (
            <SlideShell
              eyebrow="Качели баллов"
              icon={<TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />}
              title="Качели баллов"
              subtitle={`Всего событий изменения баллов: ${formatInt(totalScoreSwingEvents)}.`}
              quote={report.quotes.swings}
            >
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
                  <MetricPill
                    label="Преподаватель"
                    value={<AnimatedNumber value={teacherChanges.totalChanges} />}
                    hint={`+${formatInt(teacherChanges.positiveCount)} / -${formatInt(teacherChanges.negativeCount)} · CTF ${formatSigned(teacherChanges.ctfNetDelta, 1)}, ЛР ${formatSigned(teacherChanges.labNetDelta, 1)}`}
                    tone="accent"
                  />
                  <MetricPill
                    label="Промокоды"
                    value={<AnimatedNumber value={promoChanges.redeemedCount} />}
                    hint={promoBonuses.length > 0 ? promoBonuses.join(" · ") : "Бонусных активаций"}
                  />
                  <MetricPill
                    label="Казино"
                    value={<AnimatedNumber value={casinoChangesCount} />}
                    hint="Изменений из игр «Додеп»"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="wrapped-glass rounded-2xl p-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                      Самый крупный плюс
                    </div>
                    {teacherChanges.biggestBonus ? (
                      <div className="mt-1.5 space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-bold text-white">
                            {teacherChanges.biggestBonus.label}
                          </span>
                          <span className="wrapped-tabular font-extrabold text-emerald-300">
                            {formatSigned(teacherChanges.biggestBonus.delta, 1)}{" "}
                            {formatCurrencyUnit(teacherChanges.biggestBonus.unit)}
                          </span>
                        </div>
                        {teacherChanges.biggestBonus.reason && (
                          <div className="text-xs text-white/75">
                            {teacherChanges.biggestBonus.reason}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="mt-1.5 text-sm text-white/70">Пока без ярких плюсов</div>
                    )}
                  </div>

                  <div className="wrapped-glass rounded-2xl p-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                      Самый заметный минус
                    </div>
                    {teacherChanges.biggestPenalty ? (
                      <div className="mt-1.5 space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-bold text-white">
                            {teacherChanges.biggestPenalty.label}
                          </span>
                          <span className="wrapped-tabular font-extrabold text-rose-300">
                            {formatSigned(teacherChanges.biggestPenalty.delta, 1)}{" "}
                            {formatCurrencyUnit(teacherChanges.biggestPenalty.unit)}
                          </span>
                        </div>
                        {teacherChanges.biggestPenalty.reason && (
                          <div className="text-xs text-white/75">
                            {teacherChanges.biggestPenalty.reason}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="mt-1.5 text-sm text-white/70">Ни одного штрафа — красота!</div>
                    )}
                  </div>
                </div>
              </div>
            </SlideShell>
          );
        },
      },
    ];

    if (report.casino !== null && report.casino.totalRounds > 0) {
      const casino = report.casino;
      list.push(
        {
          id: "casino-overview",
          label: "Казино «Додеп»",
          bgClass: "wrapped-bg-casino",
          render: () => <CasinoOverviewSlide casino={casino} quote={report.quotes.casino} />,
        },
        {
          id: "casino-games",
          label: "Игры «Додепа»",
          bgClass: "wrapped-bg-games",
          render: () => <CasinoGamesSlide casino={casino} />,
        },
      );
    } else if (report.casino !== null) {
      list.push({
        id: "casino-monk",
        label: "Монах ведомости",
        bgClass: "wrapped-bg-monk",
        render: () => <CasinoMonkSlide quote={report.quotes.casino} />,
      });
    }

    list.push(
      {
        id: "social",
        label: "Социальный след",
        bgClass: "wrapped-bg-social",
        render: () => (
          <SlideShell
            eyebrow="Социальный след"
            icon={<MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />}
            title="Диалоги и любопытство"
            subtitle="Как часто ты задавал вопросы и ловил бонусные коды."
            quote={report.quotes.social}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <MetricPill
                label="Сообщений преподавателю"
                value={<AnimatedNumber value={report.social.messagesToTeacher} />}
                hint="Прямая связь по задачам и лабам"
                tone="accent"
              />
              <MetricPill
                label="Вопросов ИИ-помощнику"
                value={<AnimatedNumber value={report.social.aiQuestionsCount} />}
                hint="Разборы, подсказки и теория"
              />
              <MetricPill
                label="Активировано промокодов"
                value={<AnimatedNumber value={report.social.promoCodesRedeemed} />}
                hint="Пойманные секретные коды"
              />
            </div>
          </SlideShell>
        ),
      },
      {
        id: "archetype",
        label: "Архетип семестра",
        bgClass: "wrapped-bg-archetype",
        render: () => (
          <SlideShell
            eyebrow="Архетип семестра"
            icon={<Award className="h-3.5 w-3.5" aria-hidden="true" />}
            title="Твоя главная роль"
            quote={report.quotes.archetype}
          >
            <div className="wrapped-holo-card p-5 sm:p-7">
              <div className="relative z-10 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                <div
                  className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15 text-5xl"
                  aria-hidden="true"
                >
                  {report.archetype.emoji || "✨"}
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-widest text-pink-200">
                    Архетип
                  </div>
                  <h3 className="text-2xl font-extrabold text-white sm:text-3xl">
                    {report.archetype.title || "Надёжный боец"}
                  </h3>
                  <p className="text-sm leading-relaxed text-white/90 sm:text-base">
                    {report.archetype.description}
                  </p>
                </div>
              </div>

              {report.badges.length > 0 && (
                <div className="relative z-10 mt-5 flex flex-wrap gap-2">
                  {report.badges.map((badge) => (
                    <span
                      key={badge.code}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <span aria-hidden="true">{badge.emoji}</span>
                      <span>{badge.label}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </SlideShell>
        ),
      },
      {
        id: "summary",
        label: "Финальный постер",
        bgClass: "wrapped-bg-summary",
        render: () => {
          const theme = POSTER_THEMES[selectedTheme];
          const isCooldownActive = telegramCooldownSeconds > 0;
          return (
            <SlideShell
              eyebrow="Финальный постер"
              icon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
              title="Твоя карточка на память"
              quote={report.quotes.summary}
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
                  <MetricPill
                    label={displayGradeLabel}
                    value={displayGrade}
                    hint={report.periodTitle}
                    tone="accent"
                  />
                  <MetricPill
                    label="S-балл"
                    value={formatDecimal(report.study.sScore, 1)}
                    hint={`Лабы: ${formatDecimal(report.study.labScore, 1)} · CTF: ${formatDecimal(report.study.ctfScore, 1)}`}
                  />
                  <MetricPill
                    label="Место в группе"
                    value={formatGroupStanding(
                      report.study.groupRank,
                      report.study.groupTotal,
                      report.study.groupPercentile,
                    )}
                    hint={
                      report.study.groupTotal > 0 && report.study.groupRank > 0
                        ? `#${formatInt(report.study.groupRank)} из ${formatInt(report.study.groupTotal)}`
                        : "Нет данных по группе"
                    }
                  />
                </div>

                {report.teacherNote && report.teacherNote.trim().length > 0 && (
                  <div className="wrapped-glass rounded-2xl border-teal-200/30 p-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-200">
                      Поздравление преподавателя
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-white/90">
                      {report.teacherNote.trim()}
                    </p>
                  </div>
                )}

                <div className="wrapped-glass-strong space-y-3 rounded-2xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-white/75">
                      Тема постера
                    </span>
                    <span
                      className="text-xs font-semibold"
                      style={{ color: theme.accent }}
                    >
                      {theme.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {POSTER_THEME_IDS.map((themeId) => {
                      const candidate = POSTER_THEMES[themeId];
                      const active = themeId === selectedTheme;
                      return (
                        <button
                          key={themeId}
                          type="button"
                          onClick={() => setSelectedTheme(themeId)}
                          aria-pressed={active}
                          className={cn(
                            "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                            active
                              ? "border-white/80 bg-white/20 text-white shadow-sm"
                              : "border-white/15 bg-white/5 text-white/75 hover:bg-white/15 hover:text-white",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 rounded-full border border-white/30"
                            style={{
                              background: `linear-gradient(135deg, ${candidate.gradient[0]}, ${candidate.gradient[2]})`,
                            }}
                          />
                          <span className="truncate">{candidate.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => downloadWrappedPoster(report, selectedTheme)}
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-slate-900 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span>Скачать PNG (1080×1350)</span>
                    </button>

                    {onSendTelegram && (
                      <button
                        type="button"
                        disabled={isSendingTelegram || isCooldownActive}
                        onClick={() => {
                          void onSendTelegram();
                        }}
                        className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        <Send className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {isSendingTelegram
                            ? "Отправляем..."
                            : isCooldownActive
                              ? `Повторить через ${telegramCooldownSeconds} с`
                              : "Отправить в Telegram"}
                        </span>
                      </button>
                    )}
                  </div>

                  {telegramStatusMessage && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="rounded-xl border border-emerald-300/35 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100"
                    >
                      {telegramStatusMessage}
                    </div>
                  )}

                  {telegramError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-300/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-100"
                    >
                      <span>{telegramError}</span>
                      {telegramErrorNeedsLink && (
                        <>
                          {" "}
                          <Link
                            to="/participant/notifications"
                            className="font-bold underline underline-offset-2 hover:text-white"
                          >
                            Привязать Telegram
                          </Link>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </SlideShell>
          );
        },
      },
    );

    return list;
  }, [
    isSendingTelegram,
    onSendTelegram,
    report,
    selectedTheme,
    telegramCooldownSeconds,
    telegramError,
    telegramErrorNeedsLink,
    telegramStatusMessage,
  ]);

  const totalSlides = slides.length;

  useEffect(() => {
    setActiveIndex((prev) => Math.min(prev, Math.max(0, totalSlides - 1)));
  }, [totalSlides]);

  const goPrev = useCallback(() => {
    setActiveIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const goNext = useCallback(() => {
    setActiveIndex((prev) => Math.min(totalSlides - 1, prev + 1));
  }, [totalSlides]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          (target instanceof Element && target.closest('[role="tablist"]')))
      ) {
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        goNext();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        goPrev();
      } else if (event.key === "Escape" && onClose) {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [goNext, goPrev, onClose]);

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (!touch) {
      return;
    }
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) {
      return;
    }
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) {
      return;
    }
    if (dx < 0) {
      goNext();
    } else {
      goPrev();
    }
  };

  const currentSlide = slides[Math.min(activeIndex, totalSlides - 1)] ?? slides[0];

  return (
    <div className="wrapped-root mx-auto w-full max-w-4xl">
      <div
        data-testid="wrapped-stage"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={cn(
          "wrapped-stage flex min-h-[540px] flex-col p-4 sm:min-h-[600px] sm:p-6 md:p-8",
          currentSlide.bgClass,
        )}
      >
        <div className="wrapped-grid-overlay" aria-hidden="true" />
        <div className="wrapped-orb wrapped-orb-a" aria-hidden="true" />
        <div className="wrapped-orb wrapped-orb-b" aria-hidden="true" />

        {/* Header: progress segments + counter + optional preview badge / close */}
        <header className="relative z-10 mb-5 space-y-3">
          <div className="flex items-center gap-1.5" role="group" aria-label="Прогресс слайдов">
            {slides.map((slide, idx) => {
              const isPast = idx < activeIndex;
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`Слайд ${idx + 1} из ${totalSlides}: ${slide.label}`}
                  aria-current={isCurrent ? "step" : undefined}
                  className="group flex-1 py-1 focus-visible:outline-none"
                >
                  <span
                    className={cn(
                      "block h-1.5 w-full rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-white",
                      isCurrent
                        ? "bg-white"
                        : isPast
                          ? "bg-white/65 group-hover:bg-white/85"
                          : "bg-white/25 group-hover:bg-white/45",
                    )}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="wrapped-tabular text-xs font-bold text-white/90">
                {activeIndex + 1} / {totalSlides}
              </span>
              {isAdminPreview && (
                <span className="rounded-full border border-amber-200/40 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100">
                  Предпросмотр
                </span>
              )}
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="wrapped-glass inline-flex h-8 w-8 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        {/* Active slide content */}
        <section
          aria-label={currentSlide.label}
          className="relative z-10 flex flex-1 flex-col"
          key={currentSlide.id}
        >
          {currentSlide.render()}
        </section>

        {/* Navigation footer */}
        <footer className="relative z-10 mt-5 flex items-center justify-between gap-3 border-t border-white/15 pt-4">
          <button
            type="button"
            onClick={goPrev}
            disabled={activeIndex === 0}
            aria-label="Предыдущий слайд"
            className="wrapped-glass inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40 sm:px-4 sm:text-sm"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>Назад</span>
          </button>

          <span className="truncate text-center text-xs font-medium text-white/65">
            {currentSlide.label}
          </span>

          <button
            type="button"
            onClick={goNext}
            disabled={activeIndex >= totalSlides - 1}
            aria-label="Следующий слайд"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/90 px-3.5 py-2 text-xs font-bold text-slate-900 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40 sm:px-4 sm:text-sm"
          >
            <span>Далее</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </footer>
      </div>
    </div>
  );
};
