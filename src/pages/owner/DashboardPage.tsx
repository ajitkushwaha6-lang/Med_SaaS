import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { Link as RouterLink } from 'react-router-dom';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';

interface DashboardMedicine {
  id: string;
  name: string;
  status: string;
  stock_mode: 'quantity' | 'available';
  updated_at: string;
  stock_records: { quantity: number | null; available: boolean }[] | null;
}

interface WebsiteSettings {
  status: string;
  published_at: string | null;
}

interface SubscriptionRow {
  status: string;
  trial_end_at: string | null;
  period_end: string | null;
}

interface ReminderRow {
  enabled: boolean;
  weekday: number | null;
  local_time: string | null;
}

interface ActivityRow {
  id: string;
  action: string;
  entity_type: string;
  created_at: string;
  qualifies_for_compliance: boolean;
}

interface DashboardData {
  medicines: DashboardMedicine[];
  website: WebsiteSettings | null;
  subscription: SubscriptionRow | null;
  reminder: ReminderRow | null;
  activity: ActivityRow[];
  trialDaysLeft: number | null;
}

async function fetchDashboard(pharmacyId: string): Promise<DashboardData> {
  const supabase = getSupabase();
  if (!supabase) {
    return {
      medicines: [],
      website: null,
      subscription: null,
      reminder: null,
      activity: [],
      trialDaysLeft: null,
    };
  }

  const [medRes, siteRes, subRes, remRes, actRes] = await Promise.all([
    supabase
      .from('medicines')
      .select('id, name, status, stock_mode, updated_at, stock_records (quantity, available)')
      .eq('pharmacy_id', pharmacyId),
    supabase
      .from('website_settings')
      .select('status, published_at')
      .eq('pharmacy_id', pharmacyId)
      .maybeSingle(),
    supabase
      .from('subscriptions')
      .select('status, trial_end_at, period_end')
      .eq('pharmacy_id', pharmacyId)
      .maybeSingle(),
    supabase
      .from('reminder_preferences')
      .select('enabled, weekday, local_time')
      .eq('pharmacy_id', pharmacyId)
      .maybeSingle(),
    supabase
      .from('activity_logs')
      .select('id, action, entity_type, created_at, qualifies_for_compliance')
      .eq('pharmacy_id', pharmacyId)
      .order('created_at', { ascending: false })
      .limit(6),
  ]);

  for (const res of [medRes, siteRes, subRes, remRes, actRes]) {
    if (res.error) throw new Error(res.error.message);
  }

  const subscription = (subRes.data as SubscriptionRow) ?? null;
  const trialDaysLeft =
    subscription?.status === 'trial' && subscription.trial_end_at
      ? Math.max(
          0,
          Math.ceil(
            (new Date(subscription.trial_end_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
          ),
        )
      : null;

  return {
    medicines: (medRes.data as unknown as DashboardMedicine[]) ?? [],
    website: (siteRes.data as WebsiteSettings) ?? null,
    subscription,
    reminder: (remRes.data as ReminderRow) ?? null,
    activity: (actRes.data as ActivityRow[]) ?? [],
    trialDaysLeft,
  };
}

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function actionLabel(action: string): string {
  return action
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function MedicinesDashboard() {
  const session = useSession();
  const pharmacyId = session.pharmacyId;

  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!pharmacyId) return;
    try {
      setData(await fetchDashboard(pharmacyId));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    }
  }, [pharmacyId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) return null;

  const { medicines, website, subscription, reminder, activity } = data;
  const active = medicines.filter((m) => m.status !== 'archived');
  const published = active.filter((m) => m.status === 'published');
  const stockOf = (m: DashboardMedicine) => m.stock_records?.[0] ?? null;
  const outOfStock = active.filter((m) => {
    const stock = stockOf(m);
    return (
      (m.stock_mode === 'quantity' && (stock?.quantity ?? 0) === 0) ||
      (m.stock_mode === 'available' && stock?.available === false)
    );
  });
  const lastUpdate = active
    .map((m) => m.updated_at)
    .sort()
    .pop();

  const trialDaysLeft = data.trialDaysLeft;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Stack direction="row" spacing={2} alignItems="center" useFlexGap flexWrap="wrap">
        <Typography variant="h4" fontWeight={700}>
          Dashboard
        </Typography>
        <Box sx={{ flexGrow: 1 }} />
        <Chip
          size="small"
          color={website?.status === 'published' ? 'success' : 'default'}
          label={`Website: ${website?.status ?? 'draft'}`}
        />
        {website?.published_at && (
          <Typography variant="caption" color="text.secondary">
            Last published {new Date(website.published_at).toLocaleString()}
          </Typography>
        )}
      </Stack>

      {medicines.length === 0 && (
        <Card>
          <CardContent sx={{ textAlign: 'center', py: 5 }}>
            <Typography variant="h6" gutterBottom>
              Welcome{session.displayName ? `, ${session.displayName}` : ''}!
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Get started by adding your first medicine — everything else on this dashboard follows
              from your catalogue.
            </Typography>
            <Button component={RouterLink} to="/owner/medicines/new" variant="contained">
              Add your first medicine
            </Button>
          </CardContent>
        </Card>
      )}

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(4, 1fr)' },
          gap: 2,
        }}
      >
        <Card>
          <CardContent>
            <Typography variant="overline" color="text.secondary">
              Medicines
            </Typography>
            <Typography variant="h4" fontWeight={700}>
              {active.length}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {published.length} published
            </Typography>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <Typography variant="overline" color="text.secondary">
              Out of stock
            </Typography>
            <Typography variant="h4" fontWeight={700} color={outOfStock.length > 0 ? 'error' : 'inherit'}>
              {outOfStock.length}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              across active catalogue
            </Typography>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <Typography variant="overline" color="text.secondary">
              Last catalogue update
            </Typography>
            <Typography variant="body1" fontWeight={600}>
              {lastUpdate ? new Date(lastUpdate).toLocaleString() : '—'}
            </Typography>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <Typography variant="overline" color="text.secondary">
              Subscription
            </Typography>
            <Typography variant="body1" fontWeight={600} textTransform="capitalize">
              {subscription?.status ?? 'none'}
            </Typography>
            {trialDaysLeft !== null && (
              <Typography variant="caption" color="text.secondary">
                {trialDaysLeft} day(s) left in trial
              </Typography>
            )}
          </CardContent>
        </Card>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          gap: 2,
        }}
      >
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              Weekly reminder
            </Typography>
            {reminder ? (
              <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                <Chip
                  size="small"
                  color={reminder.enabled ? 'success' : 'default'}
                  label={reminder.enabled ? 'Enabled' : 'Disabled'}
                />
                <Typography variant="body2" color="text.secondary">
                  {reminder.enabled
                    ? `${WEEKDAYS[reminder.weekday ?? 1]} at ${reminder.local_time ?? '10:00'} (Asia/Kolkata) — Dashboard + Email`
                    : 'Reminders are turned off.'}
                </Typography>
              </Stack>
            ) : (
              <Typography variant="body2" color="text.secondary">
                No reminder preferences found.
              </Typography>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              Recent activity
            </Typography>
            {activity.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No activity recorded yet.
              </Typography>
            ) : (
              <Stack spacing={1}>
                {activity.map((row) => (
                  <Stack key={row.id} direction="row" spacing={1} alignItems="center">
                    <Typography variant="body2" sx={{ flexGrow: 1 }}>
                      {actionLabel(row.action)}
                    </Typography>
                    {row.qualifies_for_compliance && (
                      <Chip size="small" variant="outlined" label="counts" />
                    )}
                    <Typography variant="caption" color="text.secondary">
                      {new Date(row.created_at).toLocaleDateString()}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            )}
            <Button
              component={RouterLink}
              to="/owner/activity"
              size="small"
              sx={{ mt: 1 }}
            >
              View all activity
            </Button>
          </CardContent>
        </Card>
      </Box>
    </Box>
  );
}
