import { useState } from 'react';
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
import { adminNav } from '../routes/nav';
import { adminTheme } from '../theme/themes';

const DRAWER_WIDTH = 260;

function AdminNavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <List>
      {adminNav.map((item) => (
        <ListItemButton
          key={item.path}
          component={NavLink}
          to={item.path === '' ? '/admin' : `/admin/${item.path}`}
          onClick={onNavigate}
          sx={{
            '&.active': {
              bgcolor: 'primary.main',
              color: '#fff',
              '& .MuiListItemText.secondary': { color: 'rgba(255,255,255,0.75)' },
            },
          }}
        >
          <ListItemText primary={item.title} secondary={item.prd} />
        </ListItemButton>
      ))}
    </List>
  );
}

export function AdminShell() {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <ThemeProvider theme={adminTheme}>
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
              Bizo Pharma — Super Admin
            </Typography>
            <DemoBadge />
          </Toolbar>
        </AppBar>

        <Box component="nav" sx={{ width: { lg: DRAWER_WIDTH }, flexShrink: 0 }}>
          <Drawer
            variant={isDesktop ? 'permanent' : 'temporary'}
            open={isDesktop ? true : drawerOpen}
            onClose={() => setDrawerOpen(false)}
            ModalProps={{ keepMounted: true }}
            sx={{
              '& .MuiDrawer-paper': {
                width: DRAWER_WIDTH,
                boxSizing: 'border-box',
              },
            }}
          >
            <Toolbar>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                Platform Console
              </Typography>
            </Toolbar>
            <AdminNavList onNavigate={() => setDrawerOpen(false)} />
          </Drawer>
        </Box>

        <Box
          component="main"
          sx={{
            flexGrow: 1,
            width: { lg: `calc(100% - ${DRAWER_WIDTH}px)` },
            pt: { xs: 2, md: 3 },
            px: { xs: 2, md: 3 },
            pb: 4,
            bgcolor: 'background.default',
          }}
        >
          <Toolbar sx={{ display: { xs: 'flex', lg: 'none' } }} />
          <Outlet />
        </Box>
      </Box>
    </ThemeProvider>
  );
}
