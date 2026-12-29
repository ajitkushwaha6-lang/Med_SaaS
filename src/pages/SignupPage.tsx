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
const MIN_PASSWORD = 8;

export function SignupPage() {
  const session = useSession();
  const refresh = useRefreshSession();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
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

    if (displayName.trim().length < 2 || displayName.trim().length > 100) {
      setError('Display name must be 2-100 characters.');
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    const supabase = getSupabase();
    if (!supabase) {
      setError('Authentication is not configured in this environment.');
      return;
    }

    setBusy(true);
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { display_name: displayName.trim() } },
      });
      if (signUpError) {
        setError(signUpError.message);
        return;
      }
      if (data.session) {
        // Persist display name via the self-insert RLS policy (non-fatal if
        // a profile row already exists); then go straight to onboarding.
        if (data.user) {
          await supabase
            .from('user_profiles')
            .insert({ id: data.user.id, display_name: displayName.trim() });
        }
        await refresh();
        navigate('/onboarding', { replace: true });
        return;
      }
      setInfo('Almost there — check your inbox and confirm your email, then sign in.');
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
              Create your account
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Register your pharmacy in a few guided steps.
            </Typography>
            {error && <Alert severity="error">{error}</Alert>}
            {info && <Alert severity="info">{info}</Alert>}
            <TextField
              label="Your name"
              size="small"
              required
              fullWidth
              autoComplete="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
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
              autoComplete="new-password"
              helperText={`At least ${MIN_PASSWORD} characters`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <TextField
              label="Confirm password"
              type="password"
              size="small"
              required
              fullWidth
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            <Button type="submit" variant="contained" disabled={busy}>
              {busy ? 'Creating account…' : 'Create account'}
            </Button>
            <Typography variant="body2">
              Already registered?{' '}
              <Link component={RouterLink} to="/login">
                Sign in
              </Link>
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
