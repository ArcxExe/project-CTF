import { Suspense, lazy, type ReactNode } from "react";
import { Navigate, createBrowserRouter } from "react-router-dom";
import { RoleGuard, RoleRedirect } from "@/features/auth/ui/RoleGuard";
import { DodepGuard } from "@/features/lottery/ui/DodepGuard";
import { LoginPage } from "@/pages/LoginPage";
import { RouteErrorFallback } from "@/shared/ui/ErrorBoundary/ErrorBoundary";
import { Loader } from "@/shared/ui/Loader/Loader";

const AdminLayout = lazy(() =>
  import("@/widgets/AppLayout/AppLayout").then((m) => ({ default: m.AdminLayout })),
);
const ParticipantLayout = lazy(() =>
  import("@/widgets/AppLayout/AppLayout").then((m) => ({ default: m.ParticipantLayout })),
);

const RegisterPage = lazy(() =>
  import("@/pages/ParticipantPages").then((m) => ({ default: m.RegisterPage })),
);
const NotFoundPage = lazy(() =>
  import("@/pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })),
);

const DashboardPage = lazy(() =>
  import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const AdminAuditPage = lazy(() =>
  import("@/pages/AdminAuditPage").then((m) => ({ default: m.AdminAuditPage })),
);
const AdminProgressPage = lazy(() =>
  import("@/pages/AdminProgressPage").then((m) => ({ default: m.AdminProgressPage })),
);
const StudentsPage = lazy(() =>
  import("@/pages/StudentsPage").then((m) => ({ default: m.StudentsPage })),
);
const AdminAttendancePage = lazy(() =>
  import("@/pages/AttendancePage").then((m) => ({ default: m.AdminAttendancePage })),
);
const CompetitionsPage = lazy(() =>
  import("@/pages/CompetitionsPage").then((m) => ({ default: m.CompetitionsPage })),
);
const AdminGradingScalePage = lazy(() =>
  import("@/pages/AdminGradingScalePage").then((m) => ({ default: m.AdminGradingScalePage })),
);
const AdminAnalyticsPage = lazy(() =>
  import("@/pages/AdminAnalyticsPage").then((m) => ({ default: m.AdminAnalyticsPage })),
);
const AdminWrappedPage = lazy(() =>
  import("@/pages/AdminWrappedPage").then((m) => ({ default: m.AdminWrappedPage })),
);
const MessagesPage = lazy(() => import("@/features/messaging/MessagesPage"));
const AdminAiSupportPage = lazy(() =>
  import("@/pages/AdminAiSupportPage").then((m) => ({ default: m.AdminAiSupportPage })),
);
const AdminTelegramSettingsPage = lazy(() =>
  import("@/pages/AdminMessagingSettingsPage").then((m) => ({
    default: m.AdminTelegramSettingsPage,
  })),
);
const AdminChatPolicySettingsPage = lazy(() =>
  import("@/pages/AdminMessagingSettingsPage").then((m) => ({
    default: m.AdminChatPolicySettingsPage,
  })),
);
const AdminMaterialsPage = lazy(() =>
  import("@/pages/AdminMaterialsPage").then((m) => ({ default: m.AdminMaterialsPage })),
);
const PokerPage = lazy(() => import("@/features/poker/PokerPage"));
const DropPage = lazy(() => import("@/features/drop/DropPage"));
const DropAdmin = lazy(() => import("@/features/drop/DropAdmin"));
const PokerAdmin = lazy(() => import("@/features/poker/PokerAdmin"));
const RoulettePage = lazy(() => import("@/features/roulette/RoulettePage"));
const RouletteAdmin = lazy(() => import("@/features/roulette/RouletteAdmin"));
const AdminLotteryPage = lazy(() =>
  import("@/pages/AdminLotteryPage").then((m) => ({ default: m.AdminLotteryPage })),
);
const AdminGroupsPage = lazy(() =>
  import("@/pages/AdminPages").then((m) => ({ default: m.AdminGroupsPage })),
);
const AdminStreamsPage = lazy(() =>
  import("@/pages/AdminPages").then((m) => ({ default: m.AdminStreamsPage })),
);
const AdminTestsPage = lazy(() =>
  import("@/pages/AdminPages").then((m) => ({ default: m.AdminTestsPage })),
);
const AdminTasksPage = lazy(() =>
  import("@/pages/AdminPages").then((m) => ({ default: m.AdminTasksPage })),
);
const AdminRatingPage = lazy(() =>
  import("@/pages/AdminPages").then((m) => ({ default: m.AdminRatingPage })),
);
const AdminPromoCodesPage = lazy(() =>
  import("@/pages/AdminPages").then((m) => ({ default: m.AdminPromoCodesPage })),
);

const ParticipantDashboardPage = lazy(() =>
  import("@/pages/ParticipantDashboardPage").then((m) => ({
    default: m.ParticipantDashboardPage,
  })),
);
const ParticipantProfilePage = lazy(() =>
  import("@/pages/ParticipantProfilePage").then((m) => ({ default: m.ParticipantProfilePage })),
);
const ParticipantCtfPage = lazy(() =>
  import("@/pages/ParticipantCtfPage").then((m) => ({ default: m.ParticipantCtfPage })),
);
const ParticipantTestRunnerPage = lazy(() =>
  import("@/pages/ParticipantTestRunnerPage").then((m) => ({
    default: m.ParticipantTestRunnerPage,
  })),
);
const ParticipantMaterialsPage = lazy(() =>
  import("@/pages/ParticipantMaterialsPage").then((m) => ({
    default: m.ParticipantMaterialsPage,
  })),
);
const ParticipantCompetitionPage = lazy(() =>
  import("@/pages/ParticipantPages").then((m) => ({ default: m.ParticipantCompetitionPage })),
);
const ParticipantRatingPage = lazy(() =>
  import("@/pages/ParticipantPages").then((m) => ({ default: m.ParticipantRatingPage })),
);
const ParticipantTaskPage = lazy(() =>
  import("@/pages/ParticipantPages").then((m) => ({ default: m.ParticipantTaskPage })),
);
const ParticipantTestPage = lazy(() =>
  import("@/pages/ParticipantPages").then((m) => ({ default: m.ParticipantTestPage })),
);
const PromoCodePage = lazy(() =>
  import("@/pages/ParticipantPages").then((m) => ({ default: m.PromoCodePage })),
);
const ParticipantLotteryPage = lazy(() =>
  import("@/pages/ParticipantLotteryPage").then((m) => ({ default: m.ParticipantLotteryPage })),
);
const ParticipantSupportPage = lazy(() =>
  import("@/pages/ParticipantSupportPage").then((m) => ({ default: m.ParticipantSupportPage })),
);
const ParticipantNotificationsPage = lazy(() =>
  import("@/pages/ParticipantNotificationsPage").then((m) => ({
    default: m.ParticipantNotificationsPage,
  })),
);
const ParticipantWrappedPage = lazy(() =>
  import("@/pages/ParticipantWrappedPage").then((m) => ({
    default: m.ParticipantWrappedPage,
  })),
);
const ArchVmPage = lazy(() =>
  import("@/pages/ArchVmPage").then((m) => ({ default: m.ArchVmPage })),
);

const withSuspense = (element: ReactNode) => (
  <Suspense fallback={<Loader label="Загрузка..." />}>{element}</Suspense>
);

export const router = createBrowserRouter([
  {
    errorElement: <RouteErrorFallback />,
    children: [
      {
        path: "/",
        element: <RoleRedirect />,
      },
      {
        path: "/login",
        element: <LoginPage />,
      },
      {
        path: "/register",
        element: withSuspense(<RegisterPage />),
      },
      {
        path: "/arch",
        element: (
          <RoleGuard allowedRoles={["admin", "participant"]}>
            {withSuspense(<ArchVmPage />)}
          </RoleGuard>
        ),
      },
      {
        path: "/admin",
        element: (
          <RoleGuard allowedRoles={["admin"]}>
            {withSuspense(<AdminLayout />)}
          </RoleGuard>
        ),
        children: [
          { index: true, element: withSuspense(<DashboardPage />) },
          { path: "dashboard", element: withSuspense(<DashboardPage />) },
          { path: "audit", element: withSuspense(<AdminAuditPage />) },
          { path: "progress", element: withSuspense(<AdminProgressPage />) },
          { path: "students", element: withSuspense(<StudentsPage />) },
          { path: "messages", element: withSuspense(<MessagesPage />) },
          { path: "attendance", element: withSuspense(<AdminAttendancePage />) },
          { path: "groups", element: withSuspense(<AdminGroupsPage />) },
          { path: "streams", element: withSuspense(<AdminStreamsPage />) },
          { path: "competitions", element: withSuspense(<CompetitionsPage />) },
          { path: "tests", element: withSuspense(<AdminTestsPage />) },
          { path: "tasks", element: withSuspense(<AdminTasksPage />) },
          { path: "rating", element: withSuspense(<AdminRatingPage />) },
          { path: "promo-codes", element: withSuspense(<AdminPromoCodesPage />) },
          { path: "lottery", element: withSuspense(<AdminLotteryPage />) },
          { path: "poker", element: withSuspense(<PokerAdmin />) },
          { path: "drop", element: withSuspense(<DropAdmin />) },
          { path: "roulette", element: withSuspense(<RouletteAdmin />) },
          { path: "labs", element: <Navigate to="/admin/rating?tab=labs" replace /> },
          { path: "materials", element: withSuspense(<AdminMaterialsPage />) },
          { path: "grading-scales", element: withSuspense(<AdminGradingScalePage />) },
          { path: "analytics", element: withSuspense(<AdminAnalyticsPage />) },
          { path: "wrapped", element: withSuspense(<AdminWrappedPage />) },
          { path: "ai-support", element: withSuspense(<AdminAiSupportPage />) },
          { path: "settings/telegram", element: withSuspense(<AdminTelegramSettingsPage />) },
          { path: "settings/chat-policy", element: withSuspense(<AdminChatPolicySettingsPage />) },
        ],
      },
      {
        element: <RoleGuard allowedRoles={["participant"]}><DodepGuard /></RoleGuard>,
        children: [
          { path: "/participant/lottery", element: withSuspense(<ParticipantLotteryPage />) },
          { path: "/participant/drop", element: withSuspense(<DropPage />) },
          { path: "/participant/poker", element: withSuspense(<PokerPage />) },
          { path: "/participant/roulette", element: withSuspense(<RoulettePage />) },
        ],
      },
      {
        path: "/participant",
        element: (
          <RoleGuard allowedRoles={["participant"]}>
            {withSuspense(<ParticipantLayout />)}
          </RoleGuard>
        ),
        children: [
          { index: true, element: withSuspense(<ParticipantDashboardPage />) },
          { path: "dashboard", element: withSuspense(<ParticipantDashboardPage />) },
          { path: "profile", element: withSuspense(<ParticipantProfilePage />) },
          { path: "competition", element: withSuspense(<ParticipantCompetitionPage />) },
          { path: "competitions/:competitionId", element: withSuspense(<ParticipantCompetitionPage />) },
          { path: "test", element: withSuspense(<ParticipantTestPage />) },
          { path: "test/:testId", element: withSuspense(<ParticipantTestRunnerPage />) },
          { path: "ctf", element: withSuspense(<ParticipantCtfPage />) },
          { path: "tasks/:taskId", element: withSuspense(<ParticipantTaskPage />) },
          { path: "rating", element: withSuspense(<ParticipantRatingPage />) },
          { path: "labs", element: <Navigate to="/participant/rating?tab=labs" replace /> },
          { path: "materials", element: withSuspense(<ParticipantMaterialsPage />) },
          { path: "promo-code", element: withSuspense(<PromoCodePage />) },
          { path: "support", element: withSuspense(<ParticipantSupportPage />) },
          { path: "messages", element: withSuspense(<MessagesPage />) },
          { path: "notifications", element: withSuspense(<ParticipantNotificationsPage />) },
          { path: "wrapped", element: withSuspense(<ParticipantWrappedPage />) },
        ],
      },
      {
        path: "*",
        element: withSuspense(<NotFoundPage />),
      },
    ],
  },
]);
