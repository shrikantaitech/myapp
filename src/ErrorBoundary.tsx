import { Component, type ReactNode } from 'react';

type Props = { children: ReactNode; resetKey?: string; fullScreen?: boolean; onHome?: () => void };
type State = { error: Error | null };

/* Catches any rendering crash so the app never shows a blank white screen. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State { return { error }; }

  componentDidCatch(error: Error) { console.error('UI crash:', error); }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className={`crashBox${this.props.fullScreen ? ' crashFull' : ''}`} role="alert">
        <h3>Something went wrong on this screen</h3>
        <p>Your data is safe. Tap Try again, or go back to the dashboard.</p>
        <code>{String(error.message || error).slice(0, 220)}</code>
        <div className="crashActions">
          <button type="button" className="primary" onClick={() => this.setState({ error: null })}>Try again</button>
          <button type="button" className="secondary" onClick={() => { this.setState({ error: null }); this.props.onHome ? this.props.onHome() : window.location.reload(); }}>
            {this.props.onHome ? 'Go to dashboard' : 'Reload app'}
          </button>
        </div>
      </div>
    );
  }
}
