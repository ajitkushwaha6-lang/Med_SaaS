import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Container from '@mui/material/Container';
import Grid from '@mui/material/Grid';
import Stack from '@mui/material/Stack';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import EventIcon from '@mui/icons-material/Event';
import LocalPharmacyIcon from '@mui/icons-material/LocalPharmacy';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import SearchIcon from '@mui/icons-material/Search';
import SmartphoneIcon from '@mui/icons-material/Smartphone';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import { Link as RouterLink } from 'react-router-dom';
import { useRefreshSession } from '../../auth/authRefresh';
import { useSession } from '../../auth/sessionContext';
import { DemoBadge } from '../../components/DemoBadge';
import { getSupabase } from '../../lib/supabase';
import { publicTheme } from '../../theme/themes';
import { LANDING_SIGNUP_PATH, landingPlans, type LandingPlan } from './landingPlans';

const FEATURES = [
  {
    icon: <MenuBookIcon />,
    title: 'Six-page website',
    text: 'Home, Medicines, About, Pharmacist, Licence and Contact — ready from day one.',
  },
  {
    icon: <SearchIcon />,
    title: 'Live medicine catalogue',
    text: 'Customers search and browse your medicines, with stock shown in real time.',
  },
  {
    icon: <EventIcon />,
    title: 'Batch & expiry transparency',
    text: 'Show batch and expiry details that build real customer trust.',
  },
  {
    icon: <QrCode2Icon />,
    title: 'Your own QR code',
    text: 'Stick it at the counter — customers open your site instantly on their phone.',
  },
  {
    icon: <VerifiedUserIcon />,
    title: 'Licence & pharmacist page',
    text: 'Display your credentials and pharmacist details to earn trust.',
  },
  {
    icon: <SmartphoneIcon />,
    title: 'Update from your phone',
    text: 'Edit prices and stock yourself — no developer, no technical skills.',
  },
];

const WHY_POINTS = [
  'Customers search Google and WhatsApp before they visit a shop.',
  'Your catalogue stays open 24×7 — no printing, no reprints.',
  'Show licence, batch and expiry info that builds real trust.',
  'Stand out from every shop in town that has no online presence.',
];

const STEPS = [
  { title: 'Register', text: 'Create your account in minutes.' },
  { title: 'Add medicines', text: 'Name, price, stock — that’s it.' },
  { title: 'Publish', text: 'We build your website instantly.' },
  { title: 'Share QR', text: 'Counter sticker, WhatsApp, Google.' },
];

function HeaderAuthActions() {
  const session = useSession();
  const refresh = useRefreshSession();

  async function signOut() {
    const supabase = getSupabase();
    if (!supabase) return;
    await supabase.auth.signOut();
    await refresh();
  }

  if (session.role === 'visitor') {
    return (
      <>
        <Button size="small" component={RouterLink} to="/login" color="inherit">
          Login
        </Button>
        <Button size="small" component={RouterLink} to={LANDING_SIGNUP_PATH} variant="contained">
          Start free trial
        </Button>
      </>
    );
  }

  const dashboardPath = session.role === 'admin' ? '/admin' : '/owner';
  const dashboardLabel = session.role === 'onboarding' ? 'Finish setup' : 'Dashboard';

  return (
    <>
      <Button size="small" component={RouterLink} to={dashboardPath} color="inherit">
        {dashboardLabel}
      </Button>
      <Button size="small" color="inherit" onClick={() => void signOut()}>
        Sign out
      </Button>
    </>
  );
}

function BrowserMock() {
  return (
    <Box>
      <Box
        sx={{
          border: 1,
          borderColor: 'divider',
          borderRadius: 2,
          overflow: 'hidden',
          boxShadow: '0 12px 32px rgba(8, 60, 42, 0.16)',
          bgcolor: 'background.paper',
        }}
      >
        <Stack direction="row" spacing={1} sx={{ p: 1, bgcolor: '#E8EFEC', alignItems: 'center' }}>
          {['#E57373', '#FFB74D', '#81C784'].map((color) => (
            <Box key={color} sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: color }} />
          ))}
          <Box
            sx={{
              flexGrow: 1,
              bgcolor: '#fff',
              borderRadius: 1,
              px: 1,
              py: 0.25,
              fontSize: 12,
              color: 'text.secondary',
            }}
          >
            bizo.in/med/shivam-medical-store
          </Box>
        </Stack>
        <Box sx={{ p: 2 }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
            <Typography variant="subtitle1" fontWeight={700} color="primary">
              Shivam Medical Store
            </Typography>
            <Chip size="small" label="Open now" color="success" variant="outlined" />
          </Stack>
          <Box
            sx={{
              border: 1,
              borderColor: 'divider',
              borderRadius: 1,
              px: 1.5,
              py: 1,
              mb: 1.5,
              color: 'text.disabled',
              fontSize: 13,
            }}
          >
            Search medicines…
          </Box>
          <Grid container spacing={1}>
            {[
              { name: 'Paracetamol 500mg', price: '₹30', stock: 'In stock' },
              { name: 'Cetirizine 10mg', price: '₹45', stock: 'In stock' },
              { name: 'ORS Sachet', price: '₹20', stock: 'Low stock' },
            ].map((med) => (
              <Grid key={med.name} item xs={4}>
                <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1 }}>
                  <Typography variant="caption" fontWeight={600} display="block" noWrap>
                    {med.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block">
                    {med.price}
                  </Typography>
                  <Chip
                    size="small"
                    label={med.stock}
                    color={med.stock === 'In stock' ? 'success' : 'warning'}
                    variant="outlined"
                    sx={{ height: 18, mt: 0.5, '& .MuiChip-label': { px: 0.75, fontSize: 10 } }}
                  />
                </Box>
              </Grid>
            ))}
          </Grid>
        </Box>
      </Box>
      <Typography variant="caption" color="text.secondary" display="block" textAlign="center" mt={1}>
        Example: your shop on Bizo
      </Typography>
    </Box>
  );
}

function PlanCard({ plan }: { plan: LandingPlan }) {
  return (
    <Card
      variant="outlined"
      sx={{
        height: '100%',
        position: 'relative',
        borderColor: plan.popular ? 'primary.main' : 'divider',
        borderWidth: plan.popular ? 2 : 1,
        boxShadow: plan.popular ? '0 8px 24px rgba(11, 110, 79, 0.14)' : 'none',
      }}
    >
      {plan.popular && (
        <Chip
          label="POPULAR"
          color="primary"
          size="small"
          sx={{
            position: 'absolute',
            top: -12,
            left: '50%',
            transform: 'translateX(-50)',
            fontWeight: 700,
          }}
        />
      )}
      <CardContent sx={{ p: 3 }}>
        <Typography variant="h6" fontWeight={700} gutterBottom>
          {plan.name}
        </Typography>
        <Stack direction="row" spacing={1} alignItems="baseline" sx={{ mb: 2 }}>
          <Typography
            variant={plan.priceAmount > 0 ? 'h4' : 'h6'}
            fontWeight={700}
            color={plan.priceAmount > 0 ? 'text.primary' : 'primary.main'}
          >
            {plan.priceLabel}
          </Typography>
          {plan.periodLabel && (
            <Typography variant="body2" color="text.secondary">
              {plan.periodLabel}
            </Typography>
          )}
        </Stack>
        <Stack spacing={1} sx={{ mb: 3 }}>
          {plan.features.map((feature) => (
            <Stack key={feature} direction="row" spacing={1} alignItems="flex-start">
              <CheckCircleOutlineIcon color="primary" sx={{ fontSize: 18, mt: '2px' }} />
              <Typography variant="body2">{feature}</Typography>
            </Stack>
          ))}
        </Stack>
        <Button
          fullWidth
          variant={plan.popular ? 'contained' : 'outlined'}
          component={RouterLink}
          to={LANDING_SIGNUP_PATH}
        >
          {plan.ctaLabel}
        </Button>
      </CardContent>
    </Card>
  );
}

export function MedLandingPage() {
  return (
    <ThemeProvider theme={publicTheme}>
      <CssBaseline />

      <Box
        component="header"
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          bgcolor: 'background.paper',
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Container maxWidth="lg">
          <Toolbar disableGutters sx={{ gap: 1 }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mr: 1 }}>
              <LocalPharmacyIcon color="primary" />
              <Typography
                variant="h6"
                component={RouterLink}
                to="/med"
                sx={{ textDecoration: 'none', color: 'inherit', fontWeight: 700 }}
              >
                Bizo Pharma
              </Typography>
              <DemoBadge />
            </Stack>
            <Box sx={{ flexGrow: 1 }} />
            <Box sx={{ display: { xs: 'none', md: 'flex' }, gap: 0.5 }}>
              <Button size="small" href="#features" color="inherit">
                Features
              </Button>
              <Button size="small" href="#why" color="inherit">
                Why Website
              </Button>
              <Button size="small" href="#plans" color="inherit">
                Plans
              </Button>
              <Button size="small" href="#how" color="inherit">
                How it Works
              </Button>
            </Box>
            <Box sx={{ display: 'flex', gap: 0.5, ml: 1 }}>
              <HeaderAuthActions />
            </Box>
          </Toolbar>
        </Container>
      </Box>

      <Box component="main">
        {/* Hero */}
        <Box sx={{ py: { xs: 5, md: 8 }, bgcolor: 'background.default' }}>
          <Container maxWidth="lg">
            <Grid container spacing={4} alignItems="center">
              <Grid item xs={12} md={6}>
                <Typography variant="h3" fontWeight={800} gutterBottom sx={{ lineHeight: 1.2 }}>
                  Your pharmacy’s own website — live in minutes
                </Typography>
                <Typography variant="h6" color="text.secondary" sx={{ mb: 3, fontWeight: 400 }}>
                  Medicines, stock, licence and contact — published online with a QR code your
                  customers can scan. No tech skills needed.
                </Typography>
                <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                  <Button size="large" variant="contained" component={RouterLink} to={LANDING_SIGNUP_PATH}>
                    Start 14-day free trial
                  </Button>
                  <Button size="large" variant="outlined" href="#plans">
                    See plans
                  </Button>
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                  14-day free trial included · no card needed
                </Typography>
              </Grid>
              <Grid item xs={12} md={6}>
                <BrowserMock />
              </Grid>
            </Grid>
          </Container>
        </Box>

        {/* Features */}
        <Box id="features" sx={{ py: { xs: 5, md: 7 }, scrollMarginTop: '72px' }}>
          <Container maxWidth="lg">
            <Typography variant="h4" fontWeight={800} textAlign="center" gutterBottom>
              Everything your shop needs, online
            </Typography>
            <Typography color="text.secondary" textAlign="center" sx={{ mb: 4 }}>
              One website. All six pages. Ready from day one.
            </Typography>
            <Grid container spacing={2}>
              {FEATURES.map((feature) => (
                <Grid key={feature.title} item xs={12} sm={6} md={4}>
                  <Card variant="outlined" sx={{ height: '100%' }}>
                    <CardContent>
                      <Box
                        sx={{
                          width: 44,
                          height: 44,
                          borderRadius: 2,
                          bgcolor: '#EEF6F2',
                          color: 'primary.main',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          mb: 1.5,
                        }}
                      >
                        {feature.icon}
                      </Box>
                      <Typography variant="subtitle1" fontWeight={700} gutterBottom>
                        {feature.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {feature.text}
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
          </Container>
        </Box>

        {/* Why a website */}
        <Box id="why" sx={{ py: { xs: 5, md: 7 }, bgcolor: '#EEF6F2', scrollMarginTop: '72px' }}>
          <Container maxWidth="md">
            <Typography variant="h4" fontWeight={800} textAlign="center" gutterBottom>
              Why your pharmacy needs a website
            </Typography>
            <Stack spacing={2} sx={{ mt: 3 }}>
              {WHY_POINTS.map((point) => (
                <Stack key={point} direction="row" spacing={1.5} alignItems="flex-start">
                  <CheckCircleOutlineIcon color="primary" sx={{ mt: '2px' }} />
                  <Typography variant="body1">{point}</Typography>
                </Stack>
              ))}
            </Stack>
          </Container>
        </Box>

        {/* Plans */}
        <Box id="plans" sx={{ py: { xs: 5, md: 7 }, scrollMarginTop: '72px' }}>
          <Container maxWidth="lg">
            <Typography variant="h4" fontWeight={800} textAlign="center" gutterBottom>
              Simple, honest plans
            </Typography>
            <Typography color="text.secondary" textAlign="center" sx={{ mb: 4 }}>
              14-day free trial included — no card needed.
            </Typography>
            <Grid container spacing={3} alignItems="stretch" justifyContent="center">
              {landingPlans.map((plan) => (
                <Grid key={plan.id} item xs={12} sm={6} md={4}>
                  <PlanCard plan={plan} />
                </Grid>
              ))}
            </Grid>
            <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ mt: 3 }}>
              Register first — subscribe from your dashboard after login.
            </Typography>
          </Container>
        </Box>

        {/* How it works */}
        <Box id="how" sx={{ py: { xs: 5, md: 7 }, bgcolor: 'background.default', scrollMarginTop: '72px' }}>
          <Container maxWidth="lg">
            <Typography variant="h4" fontWeight={800} textAlign="center" gutterBottom>
              Live in 4 simple steps
            </Typography>
            <Grid container spacing={3} sx={{ mt: 1 }}>
              {STEPS.map((step, index) => (
                <Grid key={step.title} item xs={6} md={3}>
                  <Stack alignItems="center" textAlign="center" spacing={1}>
                    <Box
                      sx={{
                        width: 40,
                        height: 40,
                        borderRadius: '50%',
                        bgcolor: 'primary.main',
                        color: '#fff',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {index + 1}
                    </Box>
                    <Typography variant="subtitle1" fontWeight={700}>
                      {step.title}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {step.text}
                    </Typography>
                  </Stack>
                </Grid>
              ))}
            </Grid>
          </Container>
        </Box>

        {/* Final CTA */}
        <Box sx={{ py: { xs: 5, md: 7 }, bgcolor: 'primary.main', color: '#fff' }}>
          <Container maxWidth="md" sx={{ textAlign: 'center' }}>
            <Typography variant="h4" fontWeight={800} gutterBottom>
              Ready to take your pharmacy online?
            </Typography>
            <Button
              size="large"
              variant="contained"
              component={RouterLink}
              to={LANDING_SIGNUP_PATH}
              sx={{
                bgcolor: '#fff',
                color: 'primary.main',
                fontWeight: 700,
                '&:hover': { bgcolor: '#F0F0F0' },
              }}
            >
              Start your free trial
            </Button>
            <Typography variant="body2" sx={{ mt: 1.5, opacity: 0.9 }}>
              Set up in under 10 minutes.
            </Typography>
          </Container>
        </Box>
      </Box>

      <Box component="footer" sx={{ bgcolor: '#08543C', color: '#fff', py: 4 }}>
        <Container maxWidth="lg">
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <LocalPharmacyIcon fontSize="small" />
              <Typography fontWeight={700}>Bizo Pharma</Typography>
            </Stack>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button size="small" component={RouterLink} to="/login" sx={{ color: '#fff' }}>
                Login
              </Button>
              <Button size="small" component={RouterLink} to={LANDING_SIGNUP_PATH} sx={{ color: '#fff' }}>
                Sign up
              </Button>
              <Button size="small" href="#plans" sx={{ color: '#fff' }}>
                Plans
              </Button>
            </Stack>
          </Stack>
          <Typography variant="caption" sx={{ display: 'block', mt: 2, opacity: 0.85 }}>
            Bizo Pharma is a website builder for pharmacies. It does not provide medical advice,
            diagnosis or treatment.
          </Typography>
          <Typography variant="caption" sx={{ display: 'block', mt: 0.5, opacity: 0.7 }}>
            © {new Date().getFullYear()} Bizo Pharma · DEMO product — not a live service yet.
          </Typography>
        </Container>
      </Box>
    </ThemeProvider>
  );
}
