import type { ReactNode } from 'react'
import { buttonVariants } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Link } from './Link.tsx'

interface Props {
  icon: ReactNode
  title: string
  action: string
  children?: ReactNode
}

export function EmptyState({ icon, title, action, children }: Props) {
  return (
    <Empty className="py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        <EmptyTitle>
          <h1 className="text-xl">{title}</h1>
        </EmptyTitle>
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      <EmptyContent>
        <Link href="/" className={buttonVariants({ className: 'h-11 md:h-9' })}>
          {action}
        </Link>
      </EmptyContent>
    </Empty>
  )
}
