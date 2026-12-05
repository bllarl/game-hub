import { Component, type ErrorInfo, type ReactNode } from 'react';

interface RootErrorBoundaryProps {
  children: ReactNode;
}

interface RootErrorBoundaryState {
  hasError: boolean;
}

export class RootErrorBoundary extends Component<
  RootErrorBoundaryProps,
  RootErrorBoundaryState
> {
  state: RootErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RootErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('RootErrorBoundary caught error:', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
        <div className="w-full max-w-md rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 sm:p-8 text-center space-y-4 shadow-xl">
          <div className="text-4xl" aria-hidden="true">
            🛠️
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg sm:text-xl font-black tracking-tight">
              Beklenmedik bir aksaklık oldu
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Sayfayı yenileyince kaldığın odadan devam edebilirsin.
            </p>
          </div>
          <button
            type="button"
            onClick={this.handleReload}
            className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow-md shadow-indigo-500/20 transition cursor-pointer"
          >
            Sayfayı Yenile
          </button>
        </div>
      </div>
    );
  }
}
