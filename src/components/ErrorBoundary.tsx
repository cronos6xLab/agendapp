import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = 'Ocurrió un error inesperado al cargar la aplicación.';
    if (error?.message) {
      if (error.message.includes('permission-denied') || error.message.includes('Missing or insufficient permissions')) {
        friendly = 'No tienes permisos para acceder a este recurso. Verifica tu sesión e intenta de nuevo.';
      } else if (error.message.includes('Quota exceeded')) {
        friendly = 'Se alcanzó temporalmente el límite diario de consultas de la base de datos.';
      }
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAFAF9] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-zinc-200 rounded-xl p-8 text-center">
            <h1 className="font-display text-xl font-semibold text-zinc-950">
              Algo salió mal
            </h1>
            <p className="mt-2 text-sm text-zinc-600 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-5 py-2.5 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] cursor-pointer"
            >
              Recargar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
