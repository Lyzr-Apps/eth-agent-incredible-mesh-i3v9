'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import {
  getSchedule,
  getScheduleLogs,
  pauseSchedule,
  resumeSchedule,
  listSchedules,
  cronToHuman,
  type Schedule,
  type ExecutionLog,
} from '@/lib/scheduler'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  RiDashboardLine,
  RiHistoryLine,
  RiSettings4Line,
  RiMailLine,
  RiTimeLine,
  RiArrowUpLine,
  RiArrowDownLine,
  RiPulseLine,
  RiRefreshLine,
  RiPlayLine,
  RiPauseLine,
  RiCheckLine,
  RiCloseLine,
  RiAlertLine,
  RiCalendarLine,
  RiFilterLine,
  RiExpandUpDownLine,
  RiArrowRightLine,
  RiSignalTowerLine,
  RiShieldLine,
  RiSendPlaneLine,
} from 'react-icons/ri'
import { FaEthereum } from 'react-icons/fa'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MANAGER_AGENT_ID = '6998a2e844e76e643b8ffaa8'
const SCHEDULE_ID = '6998a2ee399dfadeac37d224'

const AGENTS = [
  { id: '6998a2e844e76e643b8ffaa8', name: 'Ethereum Briefing Coordinator', role: 'Manager / Orchestrator' },
  { id: '6998a2bce93837bc5486dff6', name: 'Ethereum Research Agent', role: 'Market Research (Perplexity)' },
  { id: '6998a2d4e93837bc5486e000', name: 'Email Briefing Agent', role: 'Email Delivery (Gmail)' },
]

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface BriefingResponse {
  status: string
  signal: string
  confidence: string
  briefing_summary: string
  signal_reasoning: string
  email_sent: boolean
  email_recipient: string
  full_briefing: string
}

interface StoredBriefing extends BriefingResponse {
  id: string
  date: string
}

interface Settings {
  email: string
  timezone: string
  deliveryHour: string
  deliveryMinute: string
  riskTolerance: string
}

type TabId = 'dashboard' | 'history' | 'settings'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function extractBriefingData(result: any): BriefingResponse | null {
  if (!result || !result.success) return null

  let data = result?.response?.result

  if (typeof data === 'string') {
    try {
      data = JSON.parse(data)
    } catch {
      // not JSON — treat the text as full_briefing
      return {
        status: 'completed',
        signal: 'HOLD',
        confidence: 'Medium',
        briefing_summary: '',
        signal_reasoning: '',
        email_sent: false,
        email_recipient: '',
        full_briefing: data,
      }
    }
  }

  if (data?.response?.result) {
    data = data.response.result
  }

  if (data && (data.signal || data.status || data.full_briefing || data.briefing_summary)) {
    return {
      status: data.status || 'completed',
      signal: (data.signal || 'HOLD').toUpperCase(),
      confidence: data.confidence || 'Medium',
      briefing_summary: data.briefing_summary || data.summary || '',
      signal_reasoning: data.signal_reasoning || data.reasoning || '',
      email_sent: data.email_sent === true || data.email_sent === 'true',
      email_recipient: data.email_recipient || '',
      full_briefing: data.full_briefing || data.briefing || '',
    }
  }

  // Fallback: check if there is a text or message field
  const text = result?.response?.result?.text || result?.response?.message || ''
  if (text) {
    return {
      status: 'completed',
      signal: 'HOLD',
      confidence: 'Medium',
      briefing_summary: '',
      signal_reasoning: '',
      email_sent: false,
      email_recipient: '',
      full_briefing: typeof text === 'string' ? text : JSON.stringify(text),
    }
  }

  return null
}

function getSignalColor(signal: string): string {
  switch (signal?.toUpperCase()) {
    case 'BUY':
      return 'hsl(160, 70%, 45%)'
    case 'SELL':
      return 'hsl(0, 75%, 55%)'
    default:
      return 'hsl(35, 85%, 55%)'
  }
}

function getSignalIcon(signal: string) {
  switch (signal?.toUpperCase()) {
    case 'BUY':
      return <RiArrowUpLine className="w-4 h-4" />
    case 'SELL':
      return <RiArrowDownLine className="w-4 h-4" />
    default:
      return <RiArrowRightLine className="w-4 h-4" />
  }
}

function formatDate(dateStr: string): string {
  try {
    const d = new Date(dateStr)
    return d.toLocaleDateString('en-US', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  } catch {
    return dateStr
  }
}

function formatDateTime(dateStr: string): string {
  try {
    const d = new Date(dateStr)
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return dateStr
  }
}

const DEFAULT_SETTINGS: Settings = {
  email: '',
  timezone: 'UTC',
  deliveryHour: '8',
  deliveryMinute: '0',
  riskTolerance: 'moderate',
}

// ---------------------------------------------------------------------------
// Markdown Renderer
// ---------------------------------------------------------------------------

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold text-foreground">
        {part}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1 text-foreground">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1 text-foreground">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2 text-foreground">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm text-muted-foreground">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm text-muted-foreground">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (line.startsWith('---') || line.startsWith('***'))
          return <Separator key={i} className="my-2" />
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm text-muted-foreground leading-relaxed">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sample Data
// ---------------------------------------------------------------------------

const SAMPLE_BRIEFINGS: StoredBriefing[] = [
  {
    id: '1',
    date: new Date(Date.now() - 0).toISOString(),
    status: 'completed',
    signal: 'BUY',
    confidence: 'High',
    briefing_summary: 'Ethereum shows strong bullish momentum with ETF inflows surging and Layer-2 TVL reaching new ATH.',
    signal_reasoning: 'ETH/BTC ratio recovering, institutional inflows up 340% WoW, Shanghai upgrade staking withdrawals declining, on-chain metrics showing accumulation pattern.',
    email_sent: true,
    email_recipient: 'analyst@example.com',
    full_briefing: '# Ethereum Daily Intelligence Briefing\n\n## Market Overview\n\nETH is trading at $3,847.23, up 4.2% in the last 24 hours. Trading volume has increased 67% to $18.4B.\n\n## Key Developments\n\n- **ETF Inflows**: Spot Ethereum ETFs saw $312M in net inflows yesterday, the highest single-day figure this month\n- **Layer-2 Growth**: Total Value Locked across L2s hit $47.8B, a new all-time high\n- **DeFi Activity**: Uniswap v4 deployment driving renewed DEX volume\n\n## Technical Analysis\n\n- RSI: 62 (neutral-bullish)\n- MACD: Bullish crossover on daily timeframe\n- Support: $3,620 | Resistance: $3,950\n\n## Sentiment\n\nFear & Greed Index: 71 (Greed)\nSocial sentiment: Predominantly bullish across CT and Reddit\n\n## Whale Activity\n\n- 3 wallets accumulated 15,000+ ETH in the past 24h\n- Exchange outflows dominate inflows (bullish signal)\n\n## Signal: BUY\n\nConfidence: High\nRisk Level: Moderate',
  },
  {
    id: '2',
    date: new Date(Date.now() - 86400000).toISOString(),
    status: 'completed',
    signal: 'HOLD',
    confidence: 'Medium',
    briefing_summary: 'Market consolidating around $3,650 with mixed signals. Await breakout confirmation.',
    signal_reasoning: 'Price range-bound, volume declining, upcoming FOMC meeting creating uncertainty, but on-chain fundamentals remain strong.',
    email_sent: true,
    email_recipient: 'analyst@example.com',
    full_briefing: '# Ethereum Daily Intelligence Briefing\n\n## Market Overview\n\nETH trading at $3,652.18, relatively flat at -0.3% over 24h. Volume declining to $12.1B.\n\n## Key Developments\n\n- **FOMC Anticipation**: Markets cautious ahead of Fed meeting\n- **Blob fees declining**: L2 data costs at multi-week low\n- **EIP-7702 discussion**: Account abstraction improvements being debated\n\n## Signal: HOLD\n\nConfidence: Medium',
  },
  {
    id: '3',
    date: new Date(Date.now() - 172800000).toISOString(),
    status: 'completed',
    signal: 'SELL',
    confidence: 'Low',
    briefing_summary: 'Short-term bearish pressure from regulatory FUD, but fundamentals intact.',
    signal_reasoning: 'SEC enforcement rumors causing fear, short-term momentum negative, but long-term thesis unchanged.',
    email_sent: true,
    email_recipient: 'analyst@example.com',
    full_briefing: '# Ethereum Daily Intelligence Briefing\n\n## Market Overview\n\nETH dropped to $3,410.55, down 3.8% in 24h on regulatory concerns.\n\n## Signal: SELL (short-term)\n\nConfidence: Low\nNote: Consider reducing exposure temporarily but maintain core position.',
  },
]

// ---------------------------------------------------------------------------
// ErrorBoundary
// ---------------------------------------------------------------------------

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-sm text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function SignalBadge({ signal, size = 'md' }: { signal: string; size?: 'sm' | 'md' | 'lg' }) {
  const color = getSignalColor(signal)
  const sizeClasses = size === 'lg' ? 'px-5 py-2.5 text-lg' : size === 'md' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs'
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold rounded-sm text-white ${sizeClasses}`}
      style={{ backgroundColor: color }}
    >
      {getSignalIcon(signal)}
      {signal?.toUpperCase() || 'HOLD'}
    </span>
  )
}

function ConfidenceBadge({ confidence }: { confidence: string }) {
  const confLower = (confidence || '').toLowerCase()
  const variant = confLower === 'high' ? 'default' : confLower === 'low' ? 'destructive' : 'secondary'
  return <Badge variant={variant} className="rounded-sm text-xs">{confidence || 'Medium'}</Badge>
}

function StatusDot({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-block w-2 h-2 rounded-full ${active ? 'bg-green-500' : 'bg-muted-foreground'}`}
    />
  )
}

function LoadingOverlay({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-4">
      <div className="relative">
        <FaEthereum className="w-12 h-12 text-primary animate-pulse" />
        <div className="absolute inset-0 w-12 h-12 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
      </div>
      <div className="text-center">
        <p className="text-sm font-medium text-foreground">{message}</p>
        <p className="text-xs text-muted-foreground mt-1">This may take 30-60 seconds as multiple agents work together</p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Dashboard Tab
// ---------------------------------------------------------------------------

function DashboardView({
  briefings,
  loading,
  scheduleData,
  activeAgentId,
  onGenerate,
  statusMessage,
  showSample,
}: {
  briefings: StoredBriefing[]
  loading: boolean
  scheduleData: Schedule | null
  activeAgentId: string | null
  onGenerate: () => void
  statusMessage: string
  showSample: boolean
}) {
  const displayBriefings = showSample && briefings.length === 0 ? SAMPLE_BRIEFINGS : briefings
  const latest = displayBriefings.length > 0 ? displayBriefings[0] : null

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">Dashboard</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Ethereum intelligence at a glance</p>
        </div>
        <Button
          onClick={onGenerate}
          disabled={loading}
          className="rounded-sm gap-2"
        >
          {loading ? (
            <>
              <RiRefreshLine className="w-4 h-4 animate-spin" />
              Generating...
            </>
          ) : (
            <>
              <RiPulseLine className="w-4 h-4" />
              Generate Briefing Now
            </>
          )}
        </Button>
      </div>

      {/* Status Message */}
      {statusMessage && (
        <div className="px-3 py-2 rounded-sm border border-border bg-secondary text-xs text-secondary-foreground">
          {statusMessage}
        </div>
      )}

      {/* Loading State */}
      {loading && <LoadingOverlay message="Researching Ethereum markets..." />}

      {/* Latest Briefing Signal */}
      {!loading && latest && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Signal Card */}
          <Card className="rounded-sm border-border md:col-span-1">
            <CardContent className="p-4 flex flex-col items-center justify-center gap-3">
              <p className="text-xs text-muted-foreground uppercase tracking-wider">Current Signal</p>
              <SignalBadge signal={latest.signal} size="lg" />
              <div className="flex items-center gap-2">
                <ConfidenceBadge confidence={latest.confidence} />
                <span className="text-xs text-muted-foreground">confidence</span>
              </div>
              <p className="text-xs text-muted-foreground">{formatDate(latest.date)}</p>
            </CardContent>
          </Card>

          {/* Summary Card */}
          <Card className="rounded-sm border-border md:col-span-2">
            <CardHeader className="p-3 pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <RiPulseLine className="w-4 h-4 text-primary" />
                Latest Briefing Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 pt-0 space-y-3">
              <p className="text-sm text-foreground leading-relaxed">{latest.briefing_summary || 'No summary available'}</p>
              <Separator />
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wider">Signal Reasoning</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{latest.signal_reasoning || 'N/A'}</p>
              </div>
              {latest.email_sent && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <RiMailLine className="w-3.5 h-3.5 text-green-500" />
                  <span>Delivered to {latest.email_recipient || 'configured email'}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Empty state */}
      {!loading && !latest && (
        <Card className="rounded-sm border-border border-dashed">
          <CardContent className="p-8 flex flex-col items-center justify-center text-center gap-3">
            <FaEthereum className="w-10 h-10 text-muted-foreground" />
            <div>
              <p className="text-sm font-medium text-foreground">No briefings yet</p>
              <p className="text-xs text-muted-foreground mt-1">
                Click "Generate Briefing Now" to get your first Ethereum intelligence report, or configure your email in Settings for automated daily delivery.
              </p>
            </div>
            <Button onClick={onGenerate} disabled={loading} className="rounded-sm gap-2 mt-2" variant="outline">
              <RiPlayLine className="w-4 h-4" />
              Generate First Briefing
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Status Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Card className="rounded-sm border-border">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="p-2 rounded-sm bg-secondary">
              <RiCalendarLine className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Next Scheduled Run</p>
              <p className="text-sm font-medium text-foreground">
                {scheduleData?.next_run_time ? formatDateTime(scheduleData.next_run_time) : 'Not scheduled'}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-sm border-border">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="p-2 rounded-sm bg-secondary">
              <RiMailLine className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Gmail Connection</p>
              <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                <StatusDot active={true} />
                Connected
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-sm border-border">
          <CardContent className="p-3 flex items-center gap-3">
            <div className="p-2 rounded-sm bg-secondary">
              <RiTimeLine className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Last Delivery</p>
              <p className="text-sm font-medium text-foreground">
                {scheduleData?.last_run_at ? formatDateTime(scheduleData.last_run_at) : 'Never'}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Agent Status */}
      <Card className="rounded-sm border-border">
        <CardHeader className="p-3 pb-2">
          <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <RiSignalTowerLine className="w-3.5 h-3.5" />
            Agent Pipeline
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 pt-0">
          <div className="flex flex-col gap-1.5">
            {AGENTS.map((agent) => (
              <div key={agent.id} className="flex items-center justify-between py-1">
                <div className="flex items-center gap-2">
                  <StatusDot active={activeAgentId === agent.id || (!activeAgentId && !loading)} />
                  <span className="text-xs font-medium text-foreground">{agent.name}</span>
                </div>
                <span className="text-xs text-muted-foreground">{agent.role}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------------------
// History Tab
// ---------------------------------------------------------------------------

function HistoryView({
  briefings,
  showSample,
}: {
  briefings: StoredBriefing[]
  showSample: boolean
}) {
  const [filter, setFilter] = useState<string>('ALL')
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const displayBriefings = showSample && briefings.length === 0 ? SAMPLE_BRIEFINGS : briefings

  const filtered = filter === 'ALL'
    ? displayBriefings
    : Array.isArray(displayBriefings)
      ? displayBriefings.filter((b) => b.signal?.toUpperCase() === filter)
      : []

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">Briefing History</h1>
          <p className="text-xs text-muted-foreground mt-0.5">{Array.isArray(displayBriefings) ? displayBriefings.length : 0} briefings recorded</p>
        </div>
        <div className="flex items-center gap-2">
          <RiFilterLine className="w-4 h-4 text-muted-foreground" />
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-28 h-8 rounded-sm text-xs">
              <SelectValue placeholder="Filter" />
            </SelectTrigger>
            <SelectContent className="rounded-sm">
              <SelectItem value="ALL">All Signals</SelectItem>
              <SelectItem value="BUY">BUY</SelectItem>
              <SelectItem value="HOLD">HOLD</SelectItem>
              <SelectItem value="SELL">SELL</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {Array.isArray(filtered) && filtered.length === 0 && (
        <Card className="rounded-sm border-border border-dashed">
          <CardContent className="p-8 text-center">
            <RiHistoryLine className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              {filter === 'ALL' ? 'No briefings recorded yet.' : `No ${filter} signals found.`}
            </p>
          </CardContent>
        </Card>
      )}

      <ScrollArea className="h-[calc(100vh-200px)]">
        <div className="space-y-2 pr-3">
          {Array.isArray(filtered) &&
            filtered.map((briefing) => {
              const isExpanded = expandedId === briefing.id
              return (
                <Collapsible
                  key={briefing.id}
                  open={isExpanded}
                  onOpenChange={() => setExpandedId(isExpanded ? null : briefing.id)}
                >
                  <Card className="rounded-sm border-border">
                    <CollapsibleTrigger className="w-full text-left">
                      <CardContent className="p-3 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <SignalBadge signal={briefing.signal} size="sm" />
                          <div>
                            <p className="text-sm font-medium text-foreground">{formatDate(briefing.date)}</p>
                            <p className="text-xs text-muted-foreground line-clamp-1 max-w-md">{briefing.briefing_summary || 'No summary'}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <ConfidenceBadge confidence={briefing.confidence} />
                          {briefing.email_sent && <RiMailLine className="w-3.5 h-3.5 text-green-500" />}
                          <RiExpandUpDownLine className="w-4 h-4 text-muted-foreground" />
                        </div>
                      </CardContent>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <Separator />
                      <CardContent className="p-3 space-y-3">
                        {briefing.signal_reasoning && (
                          <div>
                            <p className="text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wider">Signal Reasoning</p>
                            <p className="text-sm text-foreground leading-relaxed">{briefing.signal_reasoning}</p>
                          </div>
                        )}
                        {briefing.full_briefing && (
                          <div>
                            <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wider">Full Briefing</p>
                            <div className="bg-secondary/50 rounded-sm p-3 border border-border">
                              {renderMarkdown(briefing.full_briefing)}
                            </div>
                          </div>
                        )}
                        {briefing.email_sent && (
                          <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
                            <RiCheckLine className="w-3.5 h-3.5 text-green-500" />
                            <span>Email delivered to {briefing.email_recipient || 'N/A'}</span>
                          </div>
                        )}
                      </CardContent>
                    </CollapsibleContent>
                  </Card>
                </Collapsible>
              )
            })}
        </div>
      </ScrollArea>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Settings Tab
// ---------------------------------------------------------------------------

function SettingsView({
  settings,
  onSave,
  scheduleData,
  onRefreshSchedule,
  executionLogs,
  logsLoading,
  scheduleLoading,
}: {
  settings: Settings
  onSave: (s: Settings) => void
  scheduleData: Schedule | null
  onRefreshSchedule: () => Promise<void>
  executionLogs: ExecutionLog[]
  logsLoading: boolean
  scheduleLoading: boolean
}) {
  const [form, setForm] = useState<Settings>(settings)
  const [saved, setSaved] = useState(false)
  const [toggleLoading, setToggleLoading] = useState(false)

  useEffect(() => {
    setForm(settings)
  }, [settings])

  const handleSave = () => {
    onSave(form)
    setSaved(true)
    const timer = setTimeout(() => setSaved(false), 2000)
    return () => clearTimeout(timer)
  }

  const handleToggleSchedule = async () => {
    if (!scheduleData) return
    setToggleLoading(true)
    if (scheduleData.is_active) {
      await pauseSchedule(SCHEDULE_ID)
    } else {
      await resumeSchedule(SCHEDULE_ID)
    }
    await onRefreshSchedule()
    setToggleLoading(false)
  }

  const hours = Array.from({ length: 24 }, (_, i) => i.toString())
  const minutes = ['0', '15', '30', '45']

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-foreground tracking-tight">Settings</h1>
        <p className="text-xs text-muted-foreground mt-0.5">Configure your briefing preferences</p>
      </div>

      {/* Email Configuration */}
      <Card className="rounded-sm border-border">
        <CardHeader className="p-3 pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <RiMailLine className="w-4 h-4 text-primary" />
            Email Configuration
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 pt-0 space-y-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Recipient Email</label>
            <Input
              type="email"
              placeholder="you@example.com"
              className="rounded-sm h-8 text-sm"
              value={form.email}
              onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
            />
            <p className="text-xs text-muted-foreground mt-1">Daily briefings will be sent to this address</p>
          </div>
        </CardContent>
      </Card>

      {/* Schedule Configuration */}
      <Card className="rounded-sm border-border">
        <CardHeader className="p-3 pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <RiCalendarLine className="w-4 h-4 text-primary" />
            Schedule Configuration
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 pt-0 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Delivery Hour</label>
              <Select
                value={form.deliveryHour}
                onValueChange={(v) => setForm((prev) => ({ ...prev, deliveryHour: v }))}
              >
                <SelectTrigger className="rounded-sm h-8 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-sm max-h-48">
                  {hours.map((h) => (
                    <SelectItem key={h} value={h}>
                      {h.padStart(2, '0')}:00
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Delivery Minute</label>
              <Select
                value={form.deliveryMinute}
                onValueChange={(v) => setForm((prev) => ({ ...prev, deliveryMinute: v }))}
              >
                <SelectTrigger className="rounded-sm h-8 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-sm">
                  {minutes.map((m) => (
                    <SelectItem key={m} value={m}>
                      :{m.padStart(2, '0')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Timezone</label>
            <Select
              value={form.timezone}
              onValueChange={(v) => setForm((prev) => ({ ...prev, timezone: v }))}
            >
              <SelectTrigger className="rounded-sm h-8 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-sm">
                <SelectItem value="UTC">UTC</SelectItem>
                <SelectItem value="America/New_York">Eastern (ET)</SelectItem>
                <SelectItem value="America/Chicago">Central (CT)</SelectItem>
                <SelectItem value="America/Denver">Mountain (MT)</SelectItem>
                <SelectItem value="America/Los_Angeles">Pacific (PT)</SelectItem>
                <SelectItem value="Europe/London">London (GMT)</SelectItem>
                <SelectItem value="Europe/Berlin">Berlin (CET)</SelectItem>
                <SelectItem value="Asia/Tokyo">Tokyo (JST)</SelectItem>
                <SelectItem value="Asia/Singapore">Singapore (SGT)</SelectItem>
                <SelectItem value="Asia/Kolkata">India (IST)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Risk Tolerance */}
      <Card className="rounded-sm border-border">
        <CardHeader className="p-3 pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <RiShieldLine className="w-4 h-4 text-primary" />
            Risk Tolerance
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 pt-0">
          <div className="flex gap-2">
            {(['conservative', 'moderate', 'aggressive'] as const).map((level) => (
              <button
                key={level}
                onClick={() => setForm((prev) => ({ ...prev, riskTolerance: level }))}
                className={`flex-1 px-3 py-2 rounded-sm text-xs font-medium border transition-colors ${form.riskTolerance === level ? 'bg-primary text-primary-foreground border-primary' : 'bg-secondary text-secondary-foreground border-border hover:bg-muted'}`}
              >
                {level.charAt(0).toUpperCase() + level.slice(1)}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            {form.riskTolerance === 'conservative'
              ? 'Signals favor caution; BUY only on strong confluence.'
              : form.riskTolerance === 'aggressive'
                ? 'Signals favor action; lower threshold for BUY/SELL.'
                : 'Balanced approach; moderate confluence required.'}
          </p>
        </CardContent>
      </Card>

      {/* Save */}
      <div className="flex items-center gap-3">
        <Button onClick={handleSave} className="rounded-sm gap-2">
          <RiCheckLine className="w-4 h-4" />
          Save Settings
        </Button>
        {saved && (
          <span className="text-xs text-green-500 flex items-center gap-1">
            <RiCheckLine className="w-3.5 h-3.5" />
            Settings saved
          </span>
        )}
      </div>

      <Separator />

      {/* Schedule Status */}
      <Card className="rounded-sm border-border">
        <CardHeader className="p-3 pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <RiTimeLine className="w-4 h-4 text-primary" />
            Schedule Status
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 pt-0 space-y-3">
          {scheduleData ? (
            <>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Schedule</p>
                  <p className="font-medium text-foreground">
                    {scheduleData.cron_expression ? cronToHuman(scheduleData.cron_expression) : 'N/A'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Status</p>
                  <p className="font-medium flex items-center gap-1.5">
                    <StatusDot active={scheduleData.is_active} />
                    <span className="text-foreground">{scheduleData.is_active ? 'Active' : 'Paused'}</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Next Run</p>
                  <p className="font-medium text-foreground">{scheduleData.next_run_time ? formatDateTime(scheduleData.next_run_time) : 'N/A'}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Last Run</p>
                  <p className="font-medium text-foreground">{scheduleData.last_run_at ? formatDateTime(scheduleData.last_run_at) : 'Never'}</p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-muted-foreground">
                  {scheduleData.is_active ? 'Pause automated briefings' : 'Resume automated briefings'}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-sm gap-1.5 h-7 text-xs"
                  onClick={handleToggleSchedule}
                  disabled={toggleLoading || scheduleLoading}
                >
                  {toggleLoading ? (
                    <RiRefreshLine className="w-3.5 h-3.5 animate-spin" />
                  ) : scheduleData.is_active ? (
                    <>
                      <RiPauseLine className="w-3.5 h-3.5" />
                      Pause Schedule
                    </>
                  ) : (
                    <>
                      <RiPlayLine className="w-3.5 h-3.5" />
                      Resume Schedule
                    </>
                  )}
                </Button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              {scheduleLoading ? (
                <>
                  <RiRefreshLine className="w-4 h-4 animate-spin" />
                  Loading schedule...
                </>
              ) : (
                <>
                  <RiAlertLine className="w-4 h-4" />
                  Unable to load schedule data
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Execution Logs */}
      <Card className="rounded-sm border-border">
        <CardHeader className="p-3 pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <RiHistoryLine className="w-4 h-4 text-primary" />
            Recent Execution History
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 pt-0">
          {logsLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
              <RiRefreshLine className="w-4 h-4 animate-spin" />
              Loading logs...
            </div>
          ) : Array.isArray(executionLogs) && executionLogs.length > 0 ? (
            <div className="space-y-1.5">
              {executionLogs.slice(0, 10).map((log) => (
                <div key={log.id} className="flex items-center justify-between py-1.5 border-b border-border last:border-0">
                  <div className="flex items-center gap-2">
                    {log.success ? (
                      <RiCheckLine className="w-3.5 h-3.5 text-green-500 flex-shrink-0" />
                    ) : (
                      <RiCloseLine className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />
                    )}
                    <span className="text-xs text-foreground">
                      {log.executed_at ? formatDateTime(log.executed_at) : 'Unknown time'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      Attempt {log.attempt ?? 1}/{log.max_attempts ?? 1}
                    </span>
                    <Badge variant={log.success ? 'default' : 'destructive'} className="rounded-sm text-xs">
                      {log.success ? 'Success' : 'Failed'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground py-2">No execution logs found</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sidebar
// ---------------------------------------------------------------------------

function Sidebar({
  activeTab,
  onTabChange,
  scheduleActive,
}: {
  activeTab: TabId
  onTabChange: (tab: TabId) => void
  scheduleActive: boolean | null
}) {
  const navItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <RiDashboardLine className="w-4 h-4" /> },
    { id: 'history', label: 'History', icon: <RiHistoryLine className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <RiSettings4Line className="w-4 h-4" /> },
  ]

  return (
    <div className="w-56 h-screen flex flex-col border-r border-border bg-[hsl(220,24%,8%)] flex-shrink-0">
      {/* Logo */}
      <div className="p-4 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-sm bg-primary/10">
            <FaEthereum className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-foreground tracking-tight">EtherPulse</h1>
            <p className="text-[10px] text-muted-foreground">Intelligence & Briefings</p>
          </div>
        </div>
      </div>

      <Separator className="bg-[hsl(220,18%,15%)]" />

      {/* Nav */}
      <nav className="flex-1 p-2 space-y-0.5">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => onTabChange(item.id)}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-sm text-xs font-medium transition-colors ${activeTab === item.id ? 'bg-[hsl(220,15%,15%)] text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-[hsl(220,15%,15%)]/50'}`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </nav>

      {/* Bottom */}
      <div className="p-3 border-t border-[hsl(220,18%,15%)]">
        <div className="flex items-center gap-2 px-1">
          <StatusDot active={scheduleActive === true} />
          <span className="text-[10px] text-muted-foreground">
            Schedule: {scheduleActive === null ? 'Loading...' : scheduleActive ? 'Active' : 'Paused'}
          </span>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page Component
// ---------------------------------------------------------------------------

export default function Page() {
  // State
  const [activeTab, setActiveTab] = useState<TabId>('dashboard')
  const [briefings, setBriefings] = useState<StoredBriefing[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [loading, setLoading] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [scheduleData, setScheduleData] = useState<Schedule | null>(null)
  const [scheduleLoading, setScheduleLoading] = useState(true)
  const [executionLogs, setExecutionLogs] = useState<ExecutionLog[]>([])
  const [logsLoading, setLogsLoading] = useState(false)
  const [showSample, setShowSample] = useState(false)
  const [mounted, setMounted] = useState(false)

  // Mount + localStorage
  useEffect(() => {
    setMounted(true)
    try {
      const savedBriefings = localStorage.getItem('etherpulse_briefings')
      if (savedBriefings) {
        const parsed = JSON.parse(savedBriefings)
        if (Array.isArray(parsed)) setBriefings(parsed)
      }
    } catch {}
    try {
      const savedSettings = localStorage.getItem('etherpulse_settings')
      if (savedSettings) {
        const parsed = JSON.parse(savedSettings)
        if (parsed && typeof parsed === 'object') setSettings({ ...DEFAULT_SETTINGS, ...parsed })
      }
    } catch {}
  }, [])

  // Persist briefings
  useEffect(() => {
    if (mounted && briefings.length > 0) {
      localStorage.setItem('etherpulse_briefings', JSON.stringify(briefings))
    }
  }, [briefings, mounted])

  // Load schedule
  const loadSchedule = useCallback(async () => {
    setScheduleLoading(true)
    try {
      const result = await getSchedule(SCHEDULE_ID)
      if (result.success && result.schedule) {
        setScheduleData(result.schedule)
      }
    } catch {}
    setScheduleLoading(false)
  }, [])

  const refreshSchedule = useCallback(async () => {
    setScheduleLoading(true)
    try {
      const result = await listSchedules()
      if (result.success && Array.isArray(result.schedules)) {
        const found = result.schedules.find((s) => s.id === SCHEDULE_ID)
        if (found) {
          setScheduleData(found)
        }
      }
    } catch {}
    setScheduleLoading(false)
  }, [])

  useEffect(() => {
    loadSchedule()
  }, [loadSchedule])

  // Load logs
  const loadLogs = useCallback(async () => {
    setLogsLoading(true)
    try {
      const result = await getScheduleLogs(SCHEDULE_ID, { limit: 10 })
      if (result.success && Array.isArray(result.executions)) {
        setExecutionLogs(result.executions)
      }
    } catch {}
    setLogsLoading(false)
  }, [])

  useEffect(() => {
    if (activeTab === 'settings') {
      loadLogs()
    }
  }, [activeTab, loadLogs])

  // Save settings
  const handleSaveSettings = (newSettings: Settings) => {
    setSettings(newSettings)
    localStorage.setItem('etherpulse_settings', JSON.stringify(newSettings))
  }

  // Generate briefing
  const generateBriefing = async () => {
    setLoading(true)
    setStatusMessage('')
    setActiveAgentId(MANAGER_AGENT_ID)
    setActiveTab('dashboard')

    const email = settings.email || 'user@example.com'
    const message = `Generate the daily Ethereum briefing. Research the latest 24-hour Ethereum market data including price movements, sentiment, ecosystem events, protocol upgrades, regulatory news, and whale activity. Then synthesize into a structured briefing email with BUY/HOLD/SELL signal and send to ${email}. Risk tolerance: ${settings.riskTolerance}.`

    try {
      const result = await callAIAgent(message, MANAGER_AGENT_ID)

      const briefing = extractBriefingData(result)
      if (briefing) {
        const newBriefing: StoredBriefing = {
          id: Date.now().toString(),
          date: new Date().toISOString(),
          ...briefing,
        }
        setBriefings((prev) => [newBriefing, ...prev])
        setStatusMessage('Briefing generated successfully')
      } else {
        setStatusMessage('Briefing generated but response format was unexpected. Check History.')
        // Still try to store raw
        const rawText = result?.response?.result?.text || result?.response?.message || ''
        if (rawText) {
          const fallback: StoredBriefing = {
            id: Date.now().toString(),
            date: new Date().toISOString(),
            status: 'completed',
            signal: 'HOLD',
            confidence: 'Medium',
            briefing_summary: 'Briefing received (unstructured)',
            signal_reasoning: '',
            email_sent: false,
            email_recipient: '',
            full_briefing: typeof rawText === 'string' ? rawText : JSON.stringify(rawText, null, 2),
          }
          setBriefings((prev) => [fallback, ...prev])
        }
      }
    } catch (err: any) {
      setStatusMessage(`Error: ${err?.message || 'Failed to generate briefing'}`)
    }

    setActiveAgentId(null)
    setLoading(false)
  }

  if (!mounted) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <FaEthereum className="w-8 h-8 text-primary animate-pulse" />
      </div>
    )
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex">
        {/* Sidebar */}
        <Sidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          scheduleActive={scheduleData ? scheduleData.is_active : null}
        />

        {/* Main Content */}
        <div className="flex-1 min-h-screen overflow-hidden">
          {/* Top bar */}
          <div className="h-11 border-b border-border flex items-center justify-between px-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <FaEthereum className="w-3.5 h-3.5 text-primary" />
              <span>EtherPulse</span>
              <span className="text-border">/</span>
              <span className="text-foreground font-medium capitalize">{activeTab}</span>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <span>Sample Data</span>
                <Switch
                  checked={showSample}
                  onCheckedChange={setShowSample}
                />
              </label>
            </div>
          </div>

          {/* Page Content */}
          <ScrollArea className="h-[calc(100vh-44px)]">
            <div className="p-4 max-w-4xl">
              {activeTab === 'dashboard' && (
                <DashboardView
                  briefings={briefings}
                  loading={loading}
                  scheduleData={scheduleData}
                  activeAgentId={activeAgentId}
                  onGenerate={generateBriefing}
                  statusMessage={statusMessage}
                  showSample={showSample}
                />
              )}

              {activeTab === 'history' && (
                <HistoryView
                  briefings={briefings}
                  showSample={showSample}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  settings={settings}
                  onSave={handleSaveSettings}
                  scheduleData={scheduleData}
                  onRefreshSchedule={refreshSchedule}
                  executionLogs={executionLogs}
                  logsLoading={logsLoading}
                  scheduleLoading={scheduleLoading}
                />
              )}
            </div>
          </ScrollArea>
        </div>
      </div>
    </ErrorBoundary>
  )
}
