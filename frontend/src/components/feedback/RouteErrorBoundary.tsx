import { Component, type ReactNode } from 'react'
import { AlertTriangle, Home, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface RouteErrorBoundaryProps {
  children: ReactNode
}

interface RouteErrorBoundaryState {
  hasError: boolean
  errorMessage: string
}

export class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  state: RouteErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  }

  static getDerivedStateFromError(error: Error): RouteErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Lỗi không xác định.',
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
          <div
            role="alert"
            className="w-full max-w-md rounded-lg border border-border bg-card p-6 text-center"
          >
            <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-md bg-destructive/10 text-destructive">
              <AlertTriangle className="size-5" aria-hidden="true" />
            </div>
            <h1 className="text-lg font-semibold text-foreground">
              Đã xảy ra lỗi khi hiển thị trang này
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {this.state.errorMessage}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button variant="outline" size="sm" onClick={this.handleReset}>
                <RotateCw className="size-4" aria-hidden="true" />
                Tải lại trang
              </Button>
              <Button size="sm" asChild>
                <a href="/">
                  <Home className="size-4" aria-hidden="true" />
                  Về trang chủ
                </a>
              </Button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
