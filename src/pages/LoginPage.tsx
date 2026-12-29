import { useEffect, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useRefreshSession } from '../auth/authRefresh';
import { useSession } from '../auth/sessionContext';
import { getSupabase } from '../lib/supabase';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const session = useSession();
  const refresh = useRefreshSession();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session.role === 'owner') navigate('/owner', { replace: true });
    else if (session.role === 'admin') navigate('/admin', { replace: true });
    else if (session.role === 'onboarding') navigate('/onboarding', { replace: true });
  }, [session.role, navigate]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setInfo(null);

    if (!EMAIL_RE.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (password === '') {
      setError('Password is required.');
      return;
    }

    const supabase = getSupabase();
    if (!supabase) {
      setError('Authentication is not configured in this environment.');
      return;
    }

    setBusy(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        if (signInError.code === 'email_not_confirmed') {
          setInfo('Please confirm your email first — check your inbox for the confirmation link.');
        } else if (signInError.message.toLowerCase().includes('invalid login')) {
          setError('Incorrect email or password.');
        } else {
          setError(signInError.message);
        }
        return;
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', px: 2, py: 6 }}>
      <Card sx={{ maxWidth: 440, width: '100%' }}>
        <CardContent>
          <Stack component="form" spacing={2} onSubmit={handleSubmit} noValidate>
            <Typography variant="h5" fontWeight={700}>
              Sign in
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Pharmacy owners and administrators sign in here.
            </Typography>
            {error && <Alert severity="error">{error}</Alert>}
            {info && <Alert severity="info">{info}</Alert>}
            <TextField
              label="Email"
              type="email"
              size="small"
              required
              fullWidth
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <TextField
              label="Password"
              type="password"
              size="small"
              required
              fullWidth
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button type="submit" variant="contained" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
            <Typography variant="body2">
              No account yet?{' '}
              <Link component={RouterLink} to="/signup">
                Create one
              </Link>
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
