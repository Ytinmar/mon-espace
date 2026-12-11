import { Component, type ReactNode } from 'react';

/** Affiche un message clair (au lieu d'une page blanche) si une erreur survient dans l'interface. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ padding: 32, maxWidth: 560, margin: '10vh auto', textAlign: 'center' }}>
        <h1 style={{ fontSize: 22, marginBottom: 8 }}>Oups, un problème d'affichage</h1>
        <p className="muted">Tes données ne sont pas perdues. Recharge l'application ; si le problème revient, envoie une capture de ce message.</p>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, color: 'var(--danger)', margin: '16px 0', textAlign: 'left' }}>{String(this.state.error.message)}</pre>
        <button className="btn primary" onClick={() => location.reload()}>Recharger</button>
      </div>
    );
  }
}
