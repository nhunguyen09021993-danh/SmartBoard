import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Đã xảy ra lỗi không xác định.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      let parsedError: { error?: string; operationType?: string; path?: string } | null = null;
      try {
        parsedError = JSON.parse(this.state.errorMessage);
      } catch {
        parsedError = null;
      }

      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
          <div className="w-full max-w-lg rounded-2xl border border-rose-500/30 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="w-7 h-7 shrink-0" />
              <h2 className="text-lg font-bold">Thông báo lỗi hệ thống</h2>
            </div>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Ứng dụng gặp sự cố khi đồng bộ dữ liệu hoặc hiển thị bảng tương tác.
            </p>
            {parsedError ? (
              <div className="mt-4 rounded-xl bg-slate-950 p-4 border border-slate-800 text-xs font-mono text-slate-300 space-y-1">
                <div>Thao tác: {parsedError.operationType}</div>
                <div>Đường dẫn: {parsedError.path}</div>
                <div className="text-rose-400 break-words">Chi tiết: {parsedError.error}</div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl bg-slate-950 p-4 border border-slate-800 text-xs font-mono text-rose-300 break-words">
                {this.state.errorMessage}
              </div>
            )}
            <button
              onClick={() => window.location.reload()}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 py-3 text-sm font-semibold text-white hover:bg-sky-500 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Tải lại ứng dụng</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
