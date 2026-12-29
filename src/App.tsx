import { SessionProvider } from './auth/SessionProvider';
import { sessionFromMockRole } from './auth/session';
import { ErrorBoundary } from './components/ErrorBoundary';
import { loadEnv, type AppEnv } from './config/env';
import { AppRoutes } from './routes';

function EnvError({ message }: { message: string }) {
  return (
    <div
      style={{
        fontFamily: 'Inter, system-ui, sans-serif',
        maxWidth: 520,
        margin: '10vh auto',
        padding: 24,
        border: '1px solid #f0c36d',
        borderRadius: 8,
        background: '#fff8e6',
      }}
    >
      <h1 style={{ fontSize: 20, marginBottom: 8 }}>Environment configuration error</h1>
      <p style={{ color: '#555', marginBottom: 12 }}>
        The application cannot start because the environment is invalid:
      </p>
      <code style={{ display: 'block', color: '#8a4b00', marginBottom: 12 }}>{message}</code>
      <p style={{ color: '#555', fontSize: 14 }}>
        Copy <code>.env.example</code> to <code>.env.local</code> and adjust the values.
      </p>
    </div>
  );
}

export default function App() {
  let env: AppEnv;
  try {
    env = loadEnv();
  } catch (error) {
    return <EnvError message={error instanceof Error ? error.message : String(error)} />;
  }

  return (
    <SessionProvider value={sessionFromMockRole(env.mockRole)}>
      <ErrorBoundary>
        <AppRoutes />
      </ErrorBoundary>
    </SessionProvider>
  );
}
