import { createBrowserRouter } from "react-router-dom";
import {
  AdminAnalyticsPage,
  AdminGroupsPage,
  AdminPromoCodesPage,
  AdminRatingPage,
  AdminStreamsPage,
  AdminTasksPage,
  AdminTestsPage,
  AdminLabsPage,
} from "@/pages/AdminPages";
import { AdminGradingScalePage } from "@/pages/AdminGradingScalePage";
import { CompetitionsPage } from "@/pages/CompetitionsPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { AdminProgressPage } from "@/pages/AdminProgressPage";
import { AdminAttendancePage } from "@/pages/AttendancePage";
import { LoginPage } from "@/pages/LoginPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import {
  ParticipantCompetitionPage,
  ParticipantCtfPage,
  ParticipantRatingPage,
  ParticipantTaskPage,
  ParticipantTestPage,
  PromoCodePage,
  RegisterPage,
  ParticipantLabsPage,
} from "@/pages/ParticipantPages";
import { ParticipantTestRunnerPage } from "@/pages/ParticipantTestRunnerPage";
import { ParticipantProfilePage } from "@/pages/ParticipantProfilePage";
import { AdminMaterialsPage } from "@/pages/AdminMaterialsPage";
import { ParticipantMaterialsPage } from "@/pages/ParticipantMaterialsPage";
import { StudentsPage } from "@/pages/StudentsPage";
import { RoleGuard, RoleRedirect } from "@/features/auth/ui/RoleGuard";
import { AdminLayout, ParticipantLayout } from "@/widgets/AppLayout/AppLayout";

export const router = createBrowserRouter([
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
    element: <RegisterPage />,
  },
  {
    path: "/admin",
    element: (
      <RoleGuard allowedRoles={["admin"]}>
        <AdminLayout />
      </RoleGuard>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "dashboard", element: <DashboardPage /> },
      { path: "progress", element: <AdminProgressPage /> },
      { path: "students", element: <StudentsPage /> },
      { path: "attendance", element: <AdminAttendancePage /> },
      { path: "groups", element: <AdminGroupsPage /> },
      { path: "streams", element: <AdminStreamsPage /> },
      { path: "competitions", element: <CompetitionsPage /> },
      { path: "tests", element: <AdminTestsPage /> },
      { path: "tasks", element: <AdminTasksPage /> },
      { path: "rating", element: <AdminRatingPage /> },
      { path: "promo-codes", element: <AdminPromoCodesPage /> },
      { path: "labs", element: <AdminLabsPage /> },
      { path: "materials", element: <AdminMaterialsPage /> },
      { path: "grading-scales", element: <AdminGradingScalePage /> },
      { path: "analytics", element: <AdminAnalyticsPage /> },
    ],
  },
  {
    path: "/participant",
    element: (
      <RoleGuard allowedRoles={["participant"]}>
        <ParticipantLayout />
      </RoleGuard>
    ),
    children: [
      { index: true, element: <ParticipantProfilePage /> },
      { path: "profile", element: <ParticipantProfilePage /> },
      { path: "competition", element: <ParticipantCompetitionPage /> },
      { path: "competitions/:competitionId", element: <ParticipantCompetitionPage /> },
      { path: "test", element: <ParticipantTestPage /> },
      { path: "test/:testId", element: <ParticipantTestRunnerPage /> },
      { path: "ctf", element: <ParticipantCtfPage /> },
      { path: "tasks/:taskId", element: <ParticipantTaskPage /> },
      { path: "rating", element: <ParticipantRatingPage /> },
      { path: "labs", element: <ParticipantLabsPage /> },
      { path: "materials", element: <ParticipantMaterialsPage /> },
      { path: "promo-code", element: <PromoCodePage /> },
    ],
  },
  {
    path: "*",
    element: <NotFoundPage />,
  },
]);
