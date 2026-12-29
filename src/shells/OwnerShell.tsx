import { useEffect, useState } from 'react';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import CssBaseline from '@mui/material/CssBaseline';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import { ThemeProvider, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import MenuIcon from '@mui/icons-material/Menu';
import { NavLink, Outlet } from 'react-router-dom';
import { DemoBadge } from '../components/DemoBadge';
import { VerificationBanner } from '../components/VerificationBanner';
import { useSession } from '../auth/sessionContext';
import { getSupabase } from '../lib/supabase';
import { ownerNav } from '../routes/nav';
import { publicTheme } from '../theme/themes';

const DRAWER_WIDTH = 260;

function OwnerNavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <List>
      {ownerNav.map((item) => (
        <ListItemButton
          key={item.path}
          component={NavLink}
          to={item.path === '' ? '/owner' : `/owner/${item.path}`}
          onClick={onNavigate}
          sx={{
            '&.active': {
              bgcolor: 'primary.main',
              color: '#fff',
              '& .MuiListItemText-secondary': { color: 'rgba(255,255,255,0.75)' },
            },
          }}
        >
          <ListItemText primary={item.title} secondary={item.prd} />
        </ListItemButton>
      ))}
    </List>
  );
}

export function OwnerShell() {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { pharmacyId, displayName } = useSession();
  const [pharmacyName, setPharmacyName] = useState('');

  useEffect(() => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) return;
    let cancelled = false;
    supabase
      .from('pharmacies')
      .select('name')
      .eq('id', pharmacyId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data?.name) setPharmacyName(String(data.name));
      });
    return () => {
      cancelled = true;
    };
  }, [pharmacyId]);

  const title = pharmacyName || displayName || 'My Pharmacy';

  return (
    <ThemeProvider theme={publicTheme}>
      <Box sx={{ display: 'flex', minHeight: '100vh' }}>
        <CssBaseline />
        <AppBar
          position="fixed"
          color="primary"
          sx={{
            zIndex: (t) => t.zIndex.drawer + 1,
            width: isDesktop ? `calc(100% - ${DRAWER_WIDTH}px)` : '100%',
          }}
        >
          <Toolbar>
            {!isDesktop && (
              <IconButton
                edge="start"
                color="inherit"
                aria-label="open navigation"
                onClick={() => setDrawerOpen(true)}
              >
                <MenuIcon />
              </IconButton>
            )}
            <Typography variant="h6" noWrap sx={{ fontWeight: 700 }}>
              {pharmacyName || 'Pharmacy Owner'}
            </Typography>
            <DemoBadge />
          </Toolbar>
        </AppBar>

        <Box component="nav" sx={{ width: { md: DRAWER_WIDTH }, flexShrink: 0 }}>
          <Drawer
            variant={isDesktop ? 'permanent' : 'temporary'}
            open={isDesktop ? true : drawerOpen}
            onClose={() => setDrawerOpen(false)}
            ModalProps={{ keepMounted: true }}
            sx={{
              display: { xs: 'block', md: 'block' },
              '& .MuiDrawer-paper': {
                width: DRAWER_WIDTH,
                boxSizing: 'border-box',
                top: { xs: 0, md: 0 },
              },
            }}
          >
            <Toolbar>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                {title}
              </Typography>
            </Toolbar>
            <OwnerNavList onNavigate={() => setDrawerOpen(false)} />
          </Drawer>
        </Box>

        <Box
          component="main"
          sx={{
            flexGrow: 1,
            width: { md: `calc(100% - ${DRAWER_WIDTH}px)` },
            pt: { xs: 2, md: 3 },
            px: { xs: 2, md: 3 },
            pb: 4,
            bgcolor: 'background.default',
          }}
        >
          <Toolbar sx={{ display: { xs: 'flex', md: 'none' } }} />
          <VerificationBanner />
          <Outlet />
        </Box>
      </Box>
    </ThemeProvider>
  );
}
