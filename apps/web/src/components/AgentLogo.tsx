"use client"

import { cn } from '@/lib/utils'

type AgentLogoAsset = {
  src: string
  alt: string
  imageClassName?: string
}

const AGENT_LOGOS: Partial<Record<string, AgentLogoAsset>> = {
  hermes: { src: '/brand-logos/hermes.png', alt: 'Hermes Agent' },
  codex_plus: { src: '/brand-logos/codex-openai.png', alt: 'Codex Plus' },
  openclaw: { src: '/brand-logos/openclaw.jpg', alt: 'OpenClaw' },
  antigravity: {
    src: '/brand-logos/antigravity.svg',
    alt: 'Google Antigravity',
    imageClassName: '!object-cover !object-left p-0.5',
  },
  graphify: { src: '/brand-logos/graphify.png', alt: 'Graphify' },
  logseq: { src: '/brand-logos/logseq.png', alt: 'Logseq' },
  supabase: {
    src: '/brand-logos/supabase.svg',
    alt: 'Supabase',
    imageClassName: 'p-1.5',
  },
}

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part.charAt(0))
    .join('')
    .toUpperCase()
}

export function AgentLogo({
  agentId,
  name,
  className,
  imageClassName,
}: {
  agentId: string
  name: string
  className?: string
  imageClassName?: string
}) {
  const asset = AGENT_LOGOS[agentId]

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-background/80 shadow-sm',
        className,
      )}
      title={name}
    >
      {asset ? (
        <img
          src={asset.src}
          alt=""
          aria-hidden="true"
          className={cn('h-full w-full object-contain p-1.5', asset.imageClassName, imageClassName)}
          loading="lazy"
          decoding="async"
        />
      ) : (
        <span className="px-1 text-[10px] font-semibold tracking-tight text-muted-foreground">
          {getInitials(name)}
        </span>
      )}
    </span>
  )
}
