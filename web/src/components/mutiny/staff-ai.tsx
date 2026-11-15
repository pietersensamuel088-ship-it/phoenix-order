import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Avatar,
  Badge,
  Box,
  Button,
  Card,
  Center,
  Divider,
  Group,
  Loader,
  Modal,
  Paper,
  PasswordInput,
  ScrollArea,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  ThemeIcon,
  Title,
  Tooltip,
} from '@mantine/core';
import {
  LuArrowLeft,
  LuBot,
  LuCheck,
  LuCircleAlert,
  LuCopy,
  LuCornerDownLeft,
  LuKey,
  LuLock,
  LuRefreshCw,
  LuSend,
  LuSettings,
  LuShieldAlert,
  LuShieldCheck,
  LuSparkles,
  LuTrash2,
  LuTriangleAlert,
  LuUser,
} from 'react-icons/lu';
import { api, Row } from '../../lib/api';
import { notify } from '../../app/ui';
import { BRAND_GRADIENT } from '../../app/theme';
import { MutinyMe } from './shared';

const DISCLAIMER_STORAGE_KEY = 'mutiny_staff_ai_disclaimer_accepted_v1';
const CHAT_HISTORY_KEY = 'mutiny_staff_ai_chat_history_v1';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: string;
}

const QUICK_STARTER_PROMPTS = [
  'How do I use bLogs to check if a raid advert was legal?',
  'How do I check active warnings in YAWS under 48 hours?',
  'What should I do if a player has 5 fading doors (fail base)?',
  'What should I do if a player is Mass RDMing (5+ kills)?',
  'How do I investigate LTAP with bLogs connection logs?',
  'Can staff offer or suggest compensation to players during a sit?',
];

export function StaffAiTab({
  me,
  onReturnHome,
}: {
  me: MutinyMe;
  onReturnHome: () => void;
}) {
  const [acceptedDisclaimer, setAcceptedDisclaimer] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISCLAIMER_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem(CHAT_HISTORY_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{
    configured: boolean;
    model: string;
    masked_key?: string;
    rate_limit_per_minute: number;
    is_owner: boolean;
  } | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [rateLimitTimer, setRateLimitTimer] = useState<number | null>(null);

  // Chat Mode: 'simple' (Fast step-by-step checklist) vs 'explanation' (In-depth analysis)
  const [chatMode, setChatMode] = useState<'simple' | 'explanation'>(() => {
    try {
      return (localStorage.getItem('mutiny_staff_ai_mode_v1') as 'simple' | 'explanation') || 'simple';
    } catch {
      return 'simple';
    }
  });

  // Owner Configuration Modal State
  const [configModalOpened, setConfigModalOpened] = useState(false);
  const [configKey, setConfigKey] = useState('');
  const [configModel, setConfigModel] = useState('gemini-flash-lite-latest');
  const [savingConfig, setSavingConfig] = useState(false);

  const scrollViewportRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Persist chat history
  useEffect(() => {
    try {
      localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(messages));
    } catch {
      // Ignore storage errors
    }
  }, [messages]);

  // Scroll to bottom on new messages
  const scrollToBottom = (smooth = true) => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    }
  };

  useEffect(() => {
    scrollToBottom(false);
  }, [acceptedDisclaimer]);

  useEffect(() => {
    scrollToBottom(true);
  }, [messages, loading]);

  // Handle rate limit countdown
  useEffect(() => {
    if (rateLimitTimer === null || rateLimitTimer <= 0) return;
    const interval = window.setInterval(() => {
      setRateLimitTimer(prev => {
        if (prev === null || prev <= 1) {
          clearInterval(interval);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [rateLimitTimer]);

  // Load backend status and access check
  const checkStatus = useCallback(async () => {
    setStatusLoading(true);
    setAccessDenied(null);
    try {
      const res = await api('/mutiny/staff-ai/status');
      setStatus(res);
      if (res.model) {
        setConfigModel(res.model);
      }
    } catch (e: any) {
      if (e.status === 403 || e.message?.includes('restricted')) {
        setAccessDenied(e.message || 'Access to Mutiny Staff AI is currently restricted to TTVRecod.');
      } else {
        notify.error(e.message || 'Failed to connect to Staff AI service');
      }
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      await api('/mutiny/staff-ai/config', {
        method: 'PUT',
        body: JSON.stringify({
          api_key: configKey.trim() || undefined,
          model: configModel.trim() || undefined,
        }),
      });
      notify.success('Staff AI configuration updated successfully!');
      setConfigModalOpened(false);
      setConfigKey('');
      await checkStatus();
    } catch (e: any) {
      notify.error(e.message || 'Failed to update Staff AI configuration');
    } finally {
      setSavingConfig(false);
    }
  };

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  const handleAcceptDisclaimer = () => {
    try {
      localStorage.setItem(DISCLAIMER_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    setAcceptedDisclaimer(true);
  };

  const handleDenyDisclaimer = () => {
    onReturnHome();
  };

  const handleClearChat = () => {
    if (messages.length === 0) return;
    if (window.confirm('Are you sure you want to clear your chat history?')) {
      setMessages([]);
      try {
        localStorage.removeItem(CHAT_HISTORY_KEY);
      } catch {
        // Ignore storage errors
      }
      notify.info('Chat history cleared');
    }
  };

  const handleCopyMessage = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
    notify.success('Copied AI response to clipboard!');
  };

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend || input).trim();
    if (!query || loading) return;

    if (rateLimitTimer !== null && rateLimitTimer > 0) {
      notify.error(`Please wait ${rateLimitTimer}s before sending another query.`);
      return;
    }

    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      role: 'user',
      content: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const newHistory = [...messages, userMsg];
    setMessages(newHistory);
    setInput('');
    setLoading(true);

    try {
      // Format payload for backend: max last 10 messages for conversational context
      const contextMessages = newHistory.slice(-10).map(m => ({
        role: m.role,
        content: m.content,
      }));

      const res = await api('/mutiny/staff-ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: contextMessages,
          mode: chatMode,
        }),
      });

      const aiMsg: ChatMessage = {
        id: `ai_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        role: 'model',
        content: res.response || 'No response generated.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages([...newHistory, aiMsg]);
    } catch (e: any) {
      if (e.status === 429 || e.message?.includes('Rate limit')) {
        // Extract retry seconds if available
        const match = e.message?.match(/wait (\d+) seconds/i);
        const retrySec = match ? parseInt(match[1], 10) : 60;
        setRateLimitTimer(retrySec);
        notify.error(`Rate limit exceeded (15 req/min). Please wait ${retrySec}s.`);
      } else {
        notify.error(e.message || 'Staff AI request failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Simple Markdown Styler for chat bubbles
  const renderFormattedContent = (content: string) => {
    // Split by code blocks first
    const parts = content.split(/(```[\s\S]*?```)/g);
    return parts.map((part, index) => {
      if (part.startsWith('```') && part.endsWith('```')) {
        const lines = part.slice(3, -3).trim().split('\n');
        const code = lines.join('\n');
        return (
          <Box
            key={index}
            my={8}
            p={10}
            className="u-background-090a0d"
            style={{
              borderRadius: 6,
              border: '1px solid rgba(255, 255, 255, 0.08)',
              fontFamily: 'monospace',
              fontSize: '12px',
              overflowX: 'auto',
              whiteSpace: 'pre-wrap',
            }}
          >
            {code}
          </Box>
        );
      }

      // Format basic markdown: **bold**, `inline code`, *italic*, bullet points
      const lines = part.split('\n');
      return (
        <span key={index}>
          {lines.map((line, lIdx) => {
            const isBullet = line.trim().startsWith('- ') || line.trim().startsWith('* ');
            const lineText = isBullet ? line.trim().substring(2) : line;

            // Simple parser for bold and inline code
            const formattedParts = lineText.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((sub, sIdx) => {
              if (sub.startsWith('`') && sub.endsWith('`')) {
                return (
                  <code
                    key={sIdx}
                    style={{
                      background: 'rgba(255, 255, 255, 0.1)',
                      padding: '2px 5px',
                      borderRadius: 4,
                      fontSize: '12px',
                    }}
                  >
                    {sub.slice(1, -1)}
                  </code>
                );
              }
              if (sub.startsWith('**') && sub.endsWith('**')) {
                return (
                  <strong key={sIdx} style={{ color: '#fff', fontWeight: 700 }}>
                    {sub.slice(2, -2)}
                  </strong>
                );
              }
              return sub;
            });

            return (
              <React.Fragment key={lIdx}>
                {isBullet ? (
                  <span style={{ display: 'block', paddingLeft: 12, margin: '3px 0' }}>
                    • {formattedParts}
                  </span>
                ) : (
                  <span>{formattedParts}</span>
                )}
                {lIdx < lines.length - 1 && <br />}
              </React.Fragment>
            );
          })}
        </span>
      );
    });
  };

  // 1. RENDER ACCESS DENIED SCREEN (if user is not TTVRecod)
  if (accessDenied) {
    return (
      <Center mih="65vh" p="md">
        <Paper p="xl" radius="md" withBorder maw={520} ta="center" className="index-2">
          <ThemeIcon size={64} radius="xl" color="red" variant="light" mx="auto" mb="md">
            <LuLock size={32} />
          </ThemeIcon>
          <Title order={2} mb="xs">
            Staff AI Access Restricted
          </Title>
          <Badge color="red" variant="filled" size="lg" mb="md">
            Owner Authorized Only
          </Badge>
          <Text c="dimmed" size="sm" mb="lg">
            {accessDenied}
          </Text>
          <Text size="xs" c="dimmed" mb="lg">
            The Mutiny Staff AI is currently undergoing security hardening and rate limit testing. Only{' '}
            <strong>TTVRecod</strong> has direct clearance to query the AI assistant.
          </Text>
          <Button variant="default" leftSection={<LuArrowLeft size={16} />} onClick={onReturnHome}>
            Return to Welcome Hub
          </Button>
        </Paper>
      </Center>
    );
  }

  // 2. RENDER DISCLAIMER AGREEMENT SCREEN (Accept / Deny)
  if (!acceptedDisclaimer) {
    return (
      <Center mih="65vh" p="md">
        <Paper p="xl" radius="md" withBorder maw={580} ta="center" className="index-2">
          <ThemeIcon size={64} radius="xl" variant="gradient" gradient={BRAND_GRADIENT} mx="auto" mb="md">
            <LuShieldAlert size={34} />
          </ThemeIcon>

          <Title order={2} mb={6} tt="uppercase" className="u-letter-spacing-1px">
            Staff AI Monitoring Agreement
          </Title>
          <Badge color="ember" variant="light" size="md" mb="md">
            Leadership Monitored • Rate Limited 15/min
          </Badge>

          <Text size="sm" c="dimmed" mb="md" className="u-line-height-1-6" ta="left">
            Before accessing the <strong>Mutiny Staff AI Assistant</strong>, you must acknowledge and accept our internal staff
            guidelines:
          </Text>

          <Stack gap="xs" mb="lg" ta="left">
            <Paper p="sm" radius="sm" withBorder className="u-background-transparent-white-02">
              <Group gap="sm" wrap="nowrap">
                <LuBot size={18} color="#ff5a1f" style={{ flexShrink: 0 }} />
                <Text size="xs">
                  <strong>Full Activity Monitoring:</strong> All queries, prompts, and generated responses are logged and
                  automatically dispatched to <strong>Phoenix Order Leadership</strong> via direct Discord alerts.
                </Text>
              </Group>
            </Paper>

            <Paper p="sm" radius="sm" withBorder className="u-background-transparent-white-02">
              <Group gap="sm" wrap="nowrap">
                <LuShieldCheck size={18} color="#20c997" style={{ flexShrink: 0 }} />
                <Text size="xs">
                  <strong>Authorized Purpose:</strong> This tool is strictly designed to assist staff with Mutiny DarkRP
                  server rules, base building legality (Rule 3.2), punishment formulas, and sit conflict resolution.
                </Text>
              </Group>
            </Paper>

            <Paper p="sm" radius="sm" withBorder className="u-background-transparent-white-02">
              <Group gap="sm" wrap="nowrap">
                <LuTriangleAlert size={18} color="#fab005" style={{ flexShrink: 0 }} />
                <Text size="xs">
                  <strong>Rate Limits:</strong> Each staff account is capped at <strong>15 requests per minute</strong> to
                  prevent API quota exhaustion. Abuse or injection attempts trigger instant security alerts.
                </Text>
              </Group>
            </Paper>
          </Stack>

          <Group justify="center" gap="md">
            <Button variant="default" size="md" leftSection={<LuArrowLeft size={16} />} onClick={handleDenyDisclaimer}>
              Deny & Return
            </Button>
            <Button
              variant="gradient"
              gradient={BRAND_GRADIENT}
              size="md"
              leftSection={<LuCheck size={16} />}
              onClick={handleAcceptDisclaimer}
            >
              Accept & Continue
            </Button>
          </Group>
        </Paper>
      </Center>
    );
  }

  // 3. RENDER CHAT INTERFACE
  return (
    <Box p="md" maw={1100} mx="auto" style={{ height: 'calc(100vh - 120px)', display: 'flex', flexDirection: 'column' }}>
      {/* Top Header Card */}
      <Paper p="sm" radius="md" withBorder mb="sm" className="u-background-gradient-subtle">
        <Group justify="space-between" align="center" wrap="nowrap">
          <Group gap="sm" align="center" wrap="nowrap">
            <ThemeIcon size={38} radius="md" variant="gradient" gradient={BRAND_GRADIENT}>
              <LuBot size={22} />
            </ThemeIcon>
            <Box>
              <Group gap="xs" align="center">
                <Text fw={700} fz="md">
                  Mutiny Staff AI Assistant
                </Text>
                <Badge size="xs" color={status?.configured ? 'teal' : 'red'} variant="light">
                  {status?.configured ? '● Online • Gemini' : '● Missing Key'}
                </Badge>
              </Group>
              <Text size="11px" c="dimmed">
                Trained on Mutiny Rules & bLogs •{' '}
                <strong style={{ color: chatMode === 'simple' ? '#ff6826' : '#fab005' }}>
                  {chatMode === 'simple' ? '⚡ Simple Action Steps' : '📖 Full Explanation Guide'}
                </strong>
              </Text>
            </Box>
          </Group>

          <Group gap="xs" wrap="wrap">
            <SegmentedControl
              size="xs"
              radius="md"
              value={chatMode}
              onChange={val => {
                const newMode = val as 'simple' | 'explanation';
                setChatMode(newMode);
                try {
                  localStorage.setItem('mutiny_staff_ai_mode_v1', newMode);
                } catch {}
              }}
              data={[
                { label: '⚡ Simple Mode', value: 'simple' },
                { label: '📖 Explanation Mode', value: 'explanation' },
              ]}
              color="ember"
              styles={{
                root: {
                  backgroundColor: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                },
              }}
            />
            {rateLimitTimer !== null && (
              <Badge color="orange" variant="filled" size="sm">
                Cooldown: {rateLimitTimer}s
              </Badge>
            )}
            <Badge color="gray" variant="outline" size="sm" visibleFrom="sm">
              15 req/min
            </Badge>
            {status?.is_owner && (
              <Tooltip label="Configure Gemini Key & Model">
                <ActionIcon
                  variant="subtle"
                  color="ember"
                  onClick={() => setConfigModalOpened(true)}
                  aria-label="Staff AI Settings"
                >
                  <LuSettings size={16} />
                </ActionIcon>
              </Tooltip>
            )}
            <Tooltip label="Clear Chat History">
              <ActionIcon variant="subtle" color="gray" onClick={handleClearChat} disabled={messages.length === 0}>
                <LuTrash2 size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>
      </Paper>

      {/* API Key Missing Alert (Owner Actionable) */}
      {status && !status.configured && (
        <Alert
          color="orange"
          title="Gemini API Key Required"
          icon={<LuTriangleAlert size={18} />}
          mb="sm"
          radius="md"
        >
          <Group justify="space-between" align="center" wrap="wrap" gap="xs">
            <Text size="xs">
              Staff AI requires a Google AI Studio API key to respond to questions.
              {status.is_owner ? ' As the owner, you can set the key directly from here.' : ''}
            </Text>
            {status.is_owner && (
              <Button
                size="xs"
                variant="filled"
                color="orange"
                leftSection={<LuKey size={14} />}
                onClick={() => setConfigModalOpened(true)}
              >
                Configure Key
              </Button>
            )}
          </Group>
        </Alert>
      )}

      {/* Main Chat Message Area */}
      <Paper
        p="md"
        radius="md"
        withBorder
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          background: 'rgba(9, 10, 13, 0.7)',
        }}
      >
        <ScrollArea viewportRef={scrollViewportRef} style={{ flex: 1 }} offsetScrollbars>
          {messages.length === 0 ? (
            <Center mih={320} p="lg">
              <Stack align="center" gap="sm" maw={640} ta="center">
                <ThemeIcon size={54} radius="xl" variant="light" color="ember">
                  <LuSparkles size={28} />
                </ThemeIcon>
                <Title order={3} fw={700}>
                  How can I assist your sit today?
                </Title>
                <Text size="xs" c="dimmed" mb="sm">
                  Ask any question regarding Mutiny DarkRP server rules, base building fading door spacing, raid
                  cooldowns, or punishment escalation guidelines.
                </Text>

                <Text size="xs" fw={700} c="ember" tt="uppercase" className="u-letter-spacing-1px">
                  Quick Starter Questions:
                </Text>
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" w="100%">
                  {QUICK_STARTER_PROMPTS.map((prompt, idx) => (
                    <Button
                      key={idx}
                      variant="default"
                      size="xs"
                      styles={{
                        root: {
                          textAlign: 'left',
                          justifyContent: 'flex-start',
                          height: 'auto',
                          padding: '8px 12px',
                          whiteSpace: 'normal',
                          lineHeight: 1.3,
                        },
                      }}
                      onClick={() => handleSendMessage(prompt)}
                    >
                      {prompt}
                    </Button>
                  ))}
                </SimpleGrid>
              </Stack>
            </Center>
          ) : (
            <Stack gap="md" py="xs">
              {messages.map(m => {
                const isUser = m.role === 'user';
                return (
                  <Group
                    key={m.id}
                    justify={isUser ? 'flex-end' : 'flex-start'}
                    align="flex-start"
                    wrap="nowrap"
                    gap="xs"
                  >
                    {!isUser && (
                      <ThemeIcon size={32} radius="xl" variant="gradient" gradient={BRAND_GRADIENT} mt={4}>
                        <LuBot size={18} />
                      </ThemeIcon>
                    )}

                    <Box maw={{ base: '88%', sm: '78%' }}>
                      <Paper
                        p="sm"
                        radius="md"
                        withBorder={!isUser}
                        style={{
                          background: isUser
                            ? 'linear-gradient(135deg, #d63a10 0%, #ff6826 100%)'
                            : 'rgba(255, 255, 255, 0.04)',
                          color: '#fff',
                          borderRadius: isUser ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                        }}
                      >
                        <Text size="sm" style={{ lineHeight: 1.6 }}>
                          {renderFormattedContent(m.content)}
                        </Text>
                      </Paper>

                      <Group justify={isUser ? 'flex-end' : 'space-between'} gap="xs" mt={4} px={4}>
                        <Text size="10px" c="dimmed">
                          {m.timestamp}
                        </Text>
                        {!isUser && (
                          <Tooltip label={copiedId === m.id ? 'Copied!' : 'Copy response'}>
                            <ActionIcon
                              size="xs"
                              variant="subtle"
                              color={copiedId === m.id ? 'green' : 'gray'}
                              onClick={() => handleCopyMessage(m.content, m.id)}
                            >
                              {copiedId === m.id ? <LuCheck size={12} /> : <LuCopy size={12} />}
                            </ActionIcon>
                          </Tooltip>
                        )}
                      </Group>
                    </Box>

                    {isUser && (
                      <Avatar
                        src={me.discord?.avatar_url || null}
                        alt={me.discord?.display_name || 'User'}
                        size={32}
                        radius="xl"
                        mt={4}
                      />
                    )}
                  </Group>
                );
              })}

              {loading && (
                <Group justify="flex-start" align="flex-start" wrap="nowrap" gap="xs">
                  <ThemeIcon size={32} radius="xl" variant="gradient" gradient={BRAND_GRADIENT} mt={4}>
                    <LuBot size={18} />
                  </ThemeIcon>
                  <Paper
                    p="sm"
                    radius="md"
                    withBorder
                    style={{
                      background: 'rgba(255, 255, 255, 0.04)',
                      borderRadius: '16px 16px 16px 4px',
                    }}
                  >
                    <Group gap="xs">
                      <Loader size="xs" color="ember" />
                      <Text size="xs" c="dimmed">
                        Staff AI is researching Mutiny server rules...
                      </Text>
                    </Group>
                  </Paper>
                </Group>
              )}

              <div ref={messagesEndRef} />
            </Stack>
          )}
        </ScrollArea>

        {/* Input Bar */}
        <Box pt="xs" style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
          <Group gap="xs" align="flex-end">
            <Textarea
              placeholder={
                chatMode === 'simple'
                  ? 'Ask for quick steps (e.g. Can a base have 5 fading doors? What to do for RDM?)...'
                  : 'Ask for full explanation, lore, & bLogs investigation steps...'
              }
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              minRows={1}
              maxRows={4}
              autosize
              disabled={loading || (rateLimitTimer !== null && rateLimitTimer > 0)}
              style={{ flex: 1 }}
              styles={{
                input: {
                  borderRadius: 12,
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                },
              }}
            />
            <Button
              variant="gradient"
              gradient={BRAND_GRADIENT}
              h={42}
              w={46}
              p={0}
              radius="md"
              loading={loading}
              disabled={!input.trim() || (rateLimitTimer !== null && rateLimitTimer > 0)}
              onClick={() => handleSendMessage()}
              aria-label="Send message"
            >
              <LuSend size={18} />
            </Button>
          </Group>

          <Group justify="space-between" mt={6} px={4}>
            <Text size="10px" c="dimmed">
              Press <kbd>Enter</kbd> to send, <kbd>Shift + Enter</kbd> for newline
            </Text>
            <Text size="10px" c="dimmed">
              Mode: <strong style={{ color: chatMode === 'simple' ? '#ff6826' : '#fab005' }}>{chatMode === 'simple' ? '⚡ Simple (Action Steps)' : '📖 Explanation (Full Sit Guide)'}</strong> • 15 req/min • Direct Discord DM Monitoring Active
            </Text>
          </Group>
        </Box>
      </Paper>

      {/* Owner Configuration Modal */}
      <Modal
        opened={configModalOpened}
        onClose={() => setConfigModalOpened(false)}
        title={
          <Group gap="xs">
            <ThemeIcon size={28} radius="md" color="ember" variant="light">
              <LuKey size={16} />
            </ThemeIcon>
            <Text fw={700}>Staff AI Configuration (Owner Only)</Text>
          </Group>
        }
        centered
        radius="md"
      >
        <Stack gap="md">
          <Text size="xs" c="dimmed">
            Configure your Google AI Studio (Gemini) API key and model. This saves directly to the database and takes effect immediately without needing server reboots or manual .env editing.
          </Text>

          <Paper p="xs" radius="sm" withBorder className="u-background-transparent-white-02">
            <Group justify="space-between">
              <Text size="xs" c="dimmed">
                Status:
              </Text>
              <Badge size="xs" color={status?.configured ? 'teal' : 'red'} variant="light">
                {status?.configured ? 'Configured' : 'Missing Key'}
              </Badge>
            </Group>
            {status?.masked_key && (
              <Group justify="space-between" mt={4}>
                <Text size="xs" c="dimmed">
                  Current Key:
                </Text>
                <Text size="xs" ff="monospace">
                  {status.masked_key}
                </Text>
              </Group>
            )}
            <Group justify="space-between" mt={4}>
              <Text size="xs" c="dimmed">
                Current Model:
              </Text>
              <Text size="xs" ff="monospace" c="ember">
                {status?.model || 'gemini-flash-lite-latest'}
              </Text>
            </Group>
          </Paper>

          <PasswordInput
            label="Gemini API Key"
            description="Enter your Google AI Studio API key (starts with AQ... or AIza...)"
            placeholder={status?.configured ? 'Enter new key to replace, or leave blank to keep' : 'Enter Gemini API key'}
            value={configKey}
            onChange={e => setConfigKey(e.target.value)}
          />

          <TextInput
            label="Model Identifier"
            description="Recommended: gemini-flash-lite-latest (fastest & free tier compatible)"
            value={configModel}
            onChange={e => setConfigModel(e.target.value)}
          />

          <Group justify="flex-end" gap="xs" mt="sm">
            <Button variant="default" onClick={() => setConfigModalOpened(false)}>
              Cancel
            </Button>
            <Button
              variant="gradient"
              gradient={BRAND_GRADIENT}
              loading={savingConfig}
              onClick={handleSaveConfig}
            >
              Save Configuration
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Box>
  );
}
