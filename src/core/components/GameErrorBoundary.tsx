import { Component, type ErrorInfo, type ReactNode } from 'react';
import { sound } from '../sound';

interface GameErrorBoundaryProps {
  children: ReactNode;
  resetKey: string;
  isHost: boolean;
  onReturnToLobby: () => void;
}

interface GameErrorBoundaryState {
  hasError: boolean;
}

export class GameErrorBoundary extends Component<
  GameErrorBoundaryProps,
  GameErrorBoundaryState
> {
  state: GameErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): GameErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Active game runtime error:', error, info.componentStack);
  }

  componentDidUpdate(prevProps: GameErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private handleRetry = () => {
    sound.select();
    this.setState({ hasError: false });
  };

  private handleReturnToLobby = () => {
    sound.swoosh();
    this.setState({ hasError: false });
    this.props.onReturnToLobby();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="py-10 px-4 text-center space-y-5 animate-pop-in">
        <div className="w-16 h-16 mx-auto rounded-3xl bg-rose-500/15 border border-rose-400/45 flex items-center justify-center text-4xl">
          🛠️
        </div>

        <div className="space-y-1.5 max-w-md mx-auto">
          <h3 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white">
            Oyunda beklenmedik bir hata oluştu
          </h3>
          <p className="text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Merak etme, oda ve sesli sohbet bağlantın kesilmedi. Ekranı yeniden deneyebilir veya lobiye dönebilirsin.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={this.handleRetry}
            className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-display font-extrabold text-xs sm:text-sm shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
          >
            🔄 Tekrar Dene
          </button>

          {this.props.isHost && (
            <button
              type="button"
              onClick={this.handleReturnToLobby}
              className="px-5 py-2.5 rounded-full bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-900 dark:text-white font-display font-extrabold text-xs sm:text-sm shadow-[0_4px_0_#a1a1aa] dark:shadow-[0_4px_0_#27272a] bento-press transition cursor-pointer"
            >
              ← Lobiye Dön
            </button>
          )}
        </div>
      </div>
    );
  }
}
