import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useSession } from '../../auth/sessionContext';
import { getSupabase } from '../../lib/supabase';

interface Ticket {
  id: string;
  subject: string;
  status: 'open' | 'pending' | 'closed';
  priority: 'low' | 'normal' | 'high';
  created_at: string;
  updated_at: string;
}

interface Message {
  id: string;
  body: string;
  is_admin: boolean;
  author_user_id: string | null;
  created_at: string;
}

const STATUS_COLOR: Record<Ticket['status'], 'success' | 'warning' | 'default'> = {
  open: 'success',
  pending: 'warning',
  closed: 'default',
};

const PRIORITY_LABEL: Record<Ticket['priority'], string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
};

/**
 * O14 — Support (PRD §4): raise a ticket, read the thread, reply.
 * RLS: owner inserts tickets/messages for their own pharmacy only.
 */
export function SupportPage() {
  const { pharmacyId, userId } = useSession();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high'>('normal');
  const [firstMessage, setFirstMessage] = useState('');
  const [creating, setCreating] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [reply, setReply] = useState('');
  const [replying, setReplying] = useState(false);

  const loadTickets = useCallback(async () => {
    if (!pharmacyId) return;
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const { data, error: fetchError } = await supabase
      .from('support_tickets')
      .select('id, subject, status, priority, created_at, updated_at')
      .eq('pharmacy_id', pharmacyId)
      .order('updated_at', { ascending: false });
    if (fetchError) setError(fetchError.message);
    else setTickets((data as unknown as Ticket[]) ?? []);
    setLoading(false);
  }, [pharmacyId]);

  useEffect(() => {
    void (async () => {
      await loadTickets();
    })();
  }, [loadTickets]);

  const loadMessages = useCallback(
    async (ticketId: string) => {
      const supabase = getSupabase();
      if (!supabase) {
        setMessagesLoading(false);
        return;
      }
      setMessagesLoading(true);
      const { data, error: fetchError } = await supabase
        .from('support_messages')
        .select('id, body, is_admin, author_user_id, created_at')
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: true });
      if (fetchError) setError(fetchError.message);
      else setMessages((data as unknown as Message[]) ?? []);
      setMessagesLoading(false);
    },
    [],
  );

  useEffect(() => {
    if (!selectedId) return;
    void (async () => {
      await loadMessages(selectedId);
    })();
  }, [selectedId, loadMessages]);

  async function createTicket() {
    if (!pharmacyId) return;
    const trimmedSubject = subject.trim();
    const trimmedBody = firstMessage.trim();
    if (trimmedSubject.length < 3) {
      setError('Subject must be at least 3 characters.');
      return;
    }
    if (trimmedBody.length < 1) {
      setError('Describe your issue before sending.');
      return;
    }
    setCreating(true);
    setError(null);
    const supabase = getSupabase();
    if (!supabase) {
      setCreating(false);
      return;
    }

    const { data: ticket, error: ticketError } = await supabase
      .from('support_tickets')
      .insert({
        pharmacy_id: pharmacyId,
        created_by: userId ?? null,
        subject: trimmedSubject,
        priority,
      })
      .select('id')
      .single();
    if (ticketError || !ticket) {
      setError(ticketError?.message ?? 'Could not create the ticket.');
      setCreating(false);
      return;
    }

    const { error: messageError } = await supabase.from('support_messages').insert({
      ticket_id: (ticket as { id: string }).id,
      pharmacy_id: pharmacyId,
      author_user_id: userId ?? null,
      is_admin: false,
      body: trimmedBody,
    });
    setCreating(false);
    if (messageError) {
      setError(messageError.message);
      return;
    }

    setCreateOpen(false);
    setSubject('');
    setFirstMessage('');
    setPriority('normal');
    setInfo('Ticket created — support will respond here.');
    await loadTickets();
    setSelectedId((ticket as { id: string }).id);
  }

  async function sendReply() {
    if (!pharmacyId || !selectedId) return;
    const trimmed = reply.trim();
    if (!trimmed) return;
    setReplying(true);
    setError(null);
    const supabase = getSupabase();
    if (!supabase) {
      setReplying(false);
      return;
    }
    const { error: insertError } = await supabase.from('support_messages').insert({
      ticket_id: selectedId,
      pharmacy_id: pharmacyId,
      author_user_id: userId ?? null,
      is_admin: false,
      body: trimmed,
    });
    setReplying(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setReply('');
    await loadMessages(selectedId);
    await loadTickets();
  }

  const selectedTicket = tickets.find((t) => t.id === selectedId) ?? null;

  return (
    <Box>
      <Stack
        direction="row"
        spacing={2}
        justifyContent="space-between"
        alignItems="flex-start"
        useFlexGap
        flexWrap="wrap"
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography variant="h5" fontWeight={700}>
            Support
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Raise an issue with the Bizo Pharma team and follow the replies here.
          </Typography>
        </Box>
        <Button variant="contained" onClick={() => setCreateOpen(true)}>
          New ticket
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {info && (
        <Alert severity="success" onClose={() => setInfo(null)} sx={{ mb: 2 }}>
          {info}
        </Alert>
      )}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '340px 1fr' }, gap: 2 }}>
        <Card>
          <CardContent sx={{ pt: 1 }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Your tickets
            </Typography>
            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                <CircularProgress size={28} aria-label="Loading tickets" />
              </Box>
            ) : tickets.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No tickets yet. Click “New ticket” to reach out.
              </Typography>
            ) : (
              <Stack spacing={1}>
                {tickets.map((ticket) => (
                  <Box
                    key={ticket.id}
                    onClick={() => setSelectedId(ticket.id)}
                    sx={{
                      p: 1.5,
                      border: 1,
                      borderColor: ticket.id === selectedId ? 'primary.main' : 'divider',
                      borderRadius: 1,
                      bgcolor: ticket.id === selectedId ? 'action.selected' : 'transparent',
                      cursor: 'pointer',
                    }}
                  >
                    <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                      <Typography variant="body2" fontWeight={600} noWrap sx={{ maxWidth: 180 }}>
                        {ticket.subject}
                      </Typography>
                      <Chip size="small" color={STATUS_COLOR[ticket.status]} label={ticket.status} />
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {PRIORITY_LABEL[ticket.priority]} · {new Date(ticket.updated_at).toLocaleDateString()}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            {!selectedTicket ? (
              <Typography variant="body2" color="text.secondary">
                Select a ticket to read the conversation.
              </Typography>
            ) : (
              <>
                <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                  <Typography variant="h6" sx={{ flexGrow: 1 }}>
                    {selectedTicket.subject}
                  </Typography>
                  <Chip size="small" color={STATUS_COLOR[selectedTicket.status]} label={selectedTicket.status} />
                  <Chip size="small" variant="outlined" label={PRIORITY_LABEL[selectedTicket.priority]} />
                </Stack>
                <Divider sx={{ my: 2 }} />

                {messagesLoading ? (
                  <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                    <CircularProgress size={28} aria-label="Loading messages" />
                  </Box>
                ) : (
                  <Stack spacing={1.5} sx={{ mb: 2 }}>
                    {messages.map((message) => (
                      <Box
                        key={message.id}
                        sx={{
                          p: 1.5,
                          borderRadius: 1,
                          bgcolor: message.is_admin ? 'primary.light' : 'grey.100',
                          border: 1,
                          borderColor: message.is_admin ? 'primary.main' : 'divider',
                        }}
                      >
                        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                          <Typography variant="caption" fontWeight={700}>
                            {message.is_admin ? 'Bizo Pharma support' : 'You'}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {new Date(message.created_at).toLocaleString()}
                          </Typography>
                        </Stack>
                        <Typography variant="body2" whiteSpace="pre-line">
                          {message.body}
                        </Typography>
                      </Box>
                    ))}
                    {messages.length === 0 && (
                      <Typography variant="body2" color="text.secondary">
                        No messages yet.
                      </Typography>
                    )}
                  </Stack>
                )}

                {selectedTicket.status !== 'closed' ? (
                  <Stack direction="row" spacing={1} alignItems="flex-start">
                    <TextField
                      size="small"
                      fullWidth
                      multiline
                      minRows={2}
                      label="Reply"
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                    />
                    <Button
                      variant="contained"
                      disabled={replying || !reply.trim()}
                      onClick={() => void sendReply()}
                      sx={{ mt: 1 }}
                    >
                      {replying ? 'Sending…' : 'Send'}
                    </Button>
                  </Stack>
                ) : (
                  <Alert severity="info">This ticket is closed — create a new one if you need more help.</Alert>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </Box>

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>New support ticket</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              autoFocus
              size="small"
              label="Subject"
              fullWidth
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              helperText="At least 3 characters"
            />
            <TextField
              select
              size="small"
              label="Priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'low' | 'normal' | 'high')}
            >
              <MenuItem value="low">Low</MenuItem>
              <MenuItem value="normal">Normal</MenuItem>
              <MenuItem value="high">High</MenuItem>
            </TextField>
            <TextField
              size="small"
              label="Describe your issue"
              multiline
              minRows={4}
              fullWidth
              value={firstMessage}
              onChange={(e) => setFirstMessage(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={creating} onClick={() => void createTicket()}>
            {creating ? 'Creating…' : 'Create ticket'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
