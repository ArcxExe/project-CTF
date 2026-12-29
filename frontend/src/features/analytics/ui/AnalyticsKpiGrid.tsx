import type { AnalyticsSummary } from "@/shared/api/services/analytics";

interface AnalyticsKpiGridProps {
  analytics: AnalyticsSummary;
  maxKtScore: number;
  normInfo: {
    label: string;
    singleNorm: number | null;
  };
}

const clampPct = (value: number) => Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

export const AnalyticsKpiGrid = ({ analytics, maxKtScore, normInfo }: AnalyticsKpiGridProps) => {
  const { metrics, students } = analytics;
  const totalStudents = students.length;

  const admittedCount = students.filter((s) => Boolean(s.isEligible)).length;
  const notAdmittedCount = Math.max(0, totalStudents - admittedCount);

  const studentsWithKt = students.filter((s) => (s.ktScore ?? 0) > 0).length;
  const maxKtInGroup = students.reduce((max, s) => Math.max(max, s.ktScore ?? 0), 0);

  const studentsWithCtf = students.filter((s) => (s.ctfScore ?? 0) > 0).length;

  const leaderS = students.reduce(
    (max, s) => Math.max(max, s.sScore ?? s.totalScore100 ?? 0),
    0,
  );

  const labAdmissionPct = metrics.labAdmissionPercentage ?? 0;
  const avgLabPct = metrics.avgLabPercent ?? 0;
  const avgKtPct = metrics.avgKtPercent ?? 0;
  const avgCtfPct = metrics.avgCtfPercent ?? 0;
  const avgSScore = metrics.avgSScore ?? 0;
  const avgAttendance = metrics.avgAttendancePercent ?? 0;

  const g5 = metrics.grade5Count ?? 0;
  const g4 = metrics.grade4Count ?? 0;
  const g3 = metrics.grade3Count ?? 0;
  const g2 = metrics.grade2Count ?? 0;
  const totalGraded = g5 + g4 + g3 + g2;
  const gradePct = (count: number) => (totalGraded > 0 ? (count / totalGraded) * 100 : 0);

  return (
    <section className="an-kpi-grid" aria-label="Ключевые показатели аналитики">
      <div className="an-kpi-card">
        <div className="an-kpi-top">
          <span className="an-kpi-label">Лабораторные (ЛР 1–8)</span>
          <span className="an-kpi-tag">Ср. L: {avgLabPct.toFixed(1)}%</span>
        </div>
        <div className="an-kpi-value">
          {metrics.avgLabScore.toFixed(2)} <small>/ 143</small>
        </div>
        <div className="an-kpi-bar" aria-hidden="true">
          <div
            className="an-kpi-bar-fill"
            style={{ width: `${clampPct(avgLabPct)}%`, background: "var(--an-accent)" }}
          />
        </div>
        <div className="an-kpi-foot">
          <span>Максимум в группе: {metrics.maxLabScore}</span>
          <span>Норма: 143</span>
        </div>
      </div>

      <div className="an-kpi-card">
        <div className="an-kpi-top">
          <span className="an-kpi-label">Допуск по ЛР (8 из 8)</span>
          <span className="an-kpi-tag green">
            Активных: {metrics.admissionPercentage.toFixed(0)}%
          </span>
        </div>
        <div className="an-kpi-value">
          {labAdmissionPct.toFixed(1)}%{" "}
          <small>
            ({admittedCount} из {totalStudents})
          </small>
        </div>
        <div className="an-kpi-bar" aria-hidden="true">
          <div
            className="an-kpi-bar-fill"
            style={{ width: `${clampPct(labAdmissionPct)}%`, background: "var(--an-green)" }}
          />
        </div>
        <div className="an-kpi-foot">
          <span>Допущено: {admittedCount} студ.</span>
          <span>Недопуск: {notAdmittedCount} студ.</span>
        </div>
      </div>

      <div className="an-kpi-card">
        <div className="an-kpi-top">
          <span className="an-kpi-label">Контрольные точки (КТ 1–4)</span>
          <span className="an-kpi-tag violet">Ср. K: {avgKtPct.toFixed(1)}%</span>
        </div>
        <div className="an-kpi-value">
          {(metrics.avgKtScore ?? 0).toFixed(2)} <small>/ {maxKtScore}</small>
        </div>
        <div className="an-kpi-bar" aria-hidden="true">
          <div
            className="an-kpi-bar-fill"
            style={{ width: `${clampPct(avgKtPct)}%`, background: "var(--an-violet)" }}
          />
        </div>
        <div className="an-kpi-foot">
          <span>Сдали хотя бы 1 КТ: {studentsWithKt}</span>
          <span>Макс: {maxKtInGroup.toFixed(1)}</span>
        </div>
      </div>

      <div className="an-kpi-card">
        <div className="an-kpi-top">
          <span className="an-kpi-label">Практикум CTF (норма {normInfo.label})</span>
          <span className="an-kpi-tag amber">Ср. C: {avgCtfPct.toFixed(1)}%</span>
        </div>
        <div className="an-kpi-value">
          {normInfo.singleNorm != null ? (
            <>
              {metrics.avgCtfScore.toFixed(1)} <small>/ {normInfo.singleNorm}</small>
            </>
          ) : (
            <>{metrics.avgCtfScore.toFixed(1)} б.</>
          )}
        </div>
        <div className="an-kpi-bar" aria-hidden="true">
          <div
            className="an-kpi-bar-fill"
            style={{ width: `${clampPct(avgCtfPct)}%`, background: "var(--an-amber)" }}
          />
        </div>
        <div className="an-kpi-foot">
          <span>
            Решили ≥1 задачи: {studentsWithCtf} / {totalStudents}
          </span>
          <span>Макс: {metrics.maxCtfScore}</span>
        </div>
      </div>

      <div className="an-kpi-card">
        <div className="an-kpi-top">
          <span className="an-kpi-label">Ср. Успеваемость (S%)</span>
          <span className="an-kpi-tag">Посещ.: {avgAttendance.toFixed(1)}%</span>
        </div>
        <div className="an-kpi-value">{avgSScore.toFixed(2)}%</div>
        <div className="an-kpi-bar" aria-hidden="true">
          <div
            className="an-kpi-bar-fill"
            style={{ width: `${clampPct(avgSScore)}%`, background: "var(--an-accent)" }}
          />
        </div>
        <div className="an-kpi-foot">
          <span>Лидер: {leaderS.toFixed(2)}%</span>
          <span>Порог «3»: 50%</span>
        </div>
      </div>

      <div className="an-kpi-card">
        <div className="an-kpi-top">
          <span className="an-kpi-label">Распределение оценок</span>
          <span className={metrics.blockedOrDisqualifiedCount > 0 ? "an-kpi-tag red" : "an-kpi-tag"}>
            {totalStudents} студ.
          </span>
        </div>
        <div
          className="an-grade-stack"
          title={`5: ${g5} | 4: ${g4} | 3: ${g3} | 2: ${g2}`}
          aria-label={`Распределение оценок: 5 — ${g5}, 4 — ${g4}, 3 — ${g3}, 2 — ${g2}`}
        >
          {g5 > 0 && <div style={{ width: `${gradePct(g5)}%`, background: "var(--an-green)" }} />}
          {g4 > 0 && <div style={{ width: `${gradePct(g4)}%`, background: "var(--an-accent)" }} />}
          {g3 > 0 && <div style={{ width: `${gradePct(g3)}%`, background: "var(--an-amber)" }} />}
          {g2 > 0 && <div style={{ width: `${gradePct(g2)}%`, background: "var(--an-red)" }} />}
        </div>
        <div className="an-grade-pills">
          <span className="an-gp g5">5: {g5}</span>
          <span className="an-gp g4">4: {g4}</span>
          <span className="an-gp g3">3: {g3}</span>
          <span className="an-gp g2">2: {g2}</span>
        </div>
        <div className="an-kpi-foot">
          <span>Вне рейтинга / блок: {metrics.blockedOrDisqualifiedCount}</span>
          <span />
        </div>
      </div>
    </section>
  );
};
