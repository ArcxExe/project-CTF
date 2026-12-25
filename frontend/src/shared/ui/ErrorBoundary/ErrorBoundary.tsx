import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, Home, RotateCw } from "lucide-react";
import { isRouteErrorResponse, useNavigate, useRouteError } from "react-router-dom";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";

interface ErrorFallbackViewProps {
  details?: string;
  onReload: () => void;
  onGoHome: () => void;
}

const ErrorFallbackView = ({ details, onReload, onGoHome }: ErrorFallbackViewProps) => (
  <div className="flex min-h-screen w-full items-center justify-center bg-bg px-4 py-8 sm:px-6">
    <Card className="w-full max-w-[480px] p-5 text-center sm:p-7">
      <div role="alert">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md border border-danger/30 bg-danger/10 text-danger">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          Произошла непредвиденная ошибка
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Не удалось корректно отобразить страницу. Попробуйте обновить её или вернуться на главную.
        </p>
        {details && (
          <p className="mt-3 rounded-sm border border-border bg-muted px-3 py-2 text-xs text-muted-foreground break-words">
            {details}
          </p>
        )}
      </div>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Button type="button" onClick={onReload}>
          <RotateCw className="h-4 w-4" aria-hidden="true" />
          <span>Обновить страницу</span>
        </Button>
        <Button type="button" variant="secondary" onClick={onGoHome}>
          <Home className="h-4 w-4" aria-hidden="true" />
          <span>На главную</span>
        </Button>
      </div>
    </Card>
  </div>
);

export interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  onReload?: () => void;
  onGoHome?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error("Unhandled UI error:", error, errorInfo);
  }

  private handleReload = () => {
    if (this.props.onReload) {
      this.props.onReload();
      return;
    }
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, error: null });
    if (this.props.onGoHome) {
      this.props.onGoHome();
      return;
    }
    window.location.assign("/");
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <ErrorFallbackView
          details={this.state.error?.message}
          onReload={this.handleReload}
          onGoHome={this.handleGoHome}
        />
      );
    }

    return this.props.children;
  }
}

export interface RouteErrorFallbackProps {
  onReload?: () => void;
  onGoHome?: () => void;
}

export const RouteErrorFallback = ({ onReload, onGoHome }: RouteErrorFallbackProps = {}) => {
  const error = useRouteError();
  const navigate = useNavigate();

  let details: string | undefined;
  if (isRouteErrorResponse(error)) {
    details = `${error.status} ${error.statusText}`.trim();
  } else if (error instanceof Error && error.message) {
    details = error.message;
  }

  const handleReload = () => {
    if (onReload) {
      onReload();
      return;
    }
    window.location.reload();
  };

  const handleGoHome = () => {
    if (onGoHome) {
      onGoHome();
      return;
    }
    navigate("/", { replace: true });
  };

  return (
    <ErrorFallbackView
      details={details}
      onReload={handleReload}
      onGoHome={handleGoHome}
    />
  );
};
