import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let parsedDetail: string | null = null;
      try {
        const parsed = JSON.parse(this.state.message) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed.error) {
          parsedDetail = `${parsed.operationType || 'operation'} on ${parsed.path || 'record'}: ${parsed.error}`;
        }
      } catch {
        parsedDetail = null;
      }

      const isChunkError =
        this.state.message.includes(
          'Failed to fetch dynamically imported module'
        ) ||
        this.state.message.includes('Importing a module script failed') ||
        this.state.message.includes('Loading chunk');

      return (
        <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-4 sm:p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <h2 className="text-lg font-semibold text-slate-900">
              {isChunkError
                ? 'Workspace updated — reload required'
                : 'Unable to complete office request'}
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed break-words">
              {isChunkError
                ? 'A newer version of this screen was loaded while the tab was open. Please reload to continue.'
                : parsedDetail || this.state.message}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              {!isChunkError && (
                <button
                  type="button"
                  onClick={() => this.setState({ hasError: false, message: '' })}
                  className="px-4 py-2 text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors"
                >
                  Try Again
                </button>
              )}
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
              >
                Reload Workspace
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
