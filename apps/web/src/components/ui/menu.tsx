import { Check, ChevronRight, MoreHorizontal, type LucideIcon } from 'lucide-react';
import { ContextMenu, DropdownMenu } from 'radix-ui';
import type { ComponentType, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { IconButton, type IconButtonProps } from './icon-button';

export type MenuAction =
  | {
      kind?: 'item';
      id: string;
      label: string;
      icon?: LucideIcon;
      onSelect: () => void;
      disabled?: boolean;
      destructive?: boolean;
      /** Displays a check mark (e.g. current sort order). */
      checked?: boolean;
      shortcut?: string;
    }
  | { kind: 'separator'; id: string }
  | { kind: 'label'; id: string; label: string }
  | { kind: 'submenu'; id: string; label: string; icon?: LucideIcon; items: MenuAction[] };

interface PartProps {
  className?: string;
  children?: ReactNode;
}
interface MenuParts {
  Item: ComponentType<PartProps & { disabled?: boolean; onSelect?: (e: Event) => void }>;
  Separator: ComponentType<PartProps>;
  Label: ComponentType<PartProps>;
  Sub: ComponentType<{ children?: ReactNode }>;
  SubTrigger: ComponentType<PartProps>;
  SubContent: ComponentType<PartProps & { sideOffset?: number }>;
  Portal: ComponentType<{ children?: ReactNode }>;
}

const contentClass = cn(
  'z-50 min-w-[13rem] max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl bg-elevated p-1 text-sm text-foreground shadow-lift',
  'max-h-[var(--radix-dropdown-menu-content-available-height,var(--radix-context-menu-content-available-height))] overflow-y-auto',
  'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
  'forced-colors:border forced-colors:border-[CanvasText]',
);
const itemClass = cn(
  'relative flex min-h-10 cursor-default select-none items-center gap-3 rounded-lg px-3 py-2 outline-none touch:min-h-11',
  'data-[highlighted]:bg-foreground/[0.08] data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
  'forced-colors:data-[highlighted]:bg-[Highlight] forced-colors:data-[highlighted]:text-[HighlightText]',
  '[&_svg]:size-4 [&_svg]:shrink-0',
);

function renderItems(items: MenuAction[], P: MenuParts): ReactNode {
  return items.map((item) => {
    switch (item.kind) {
      case 'separator':
        return <P.Separator key={item.id} className="my-1 h-px bg-foreground/10" />;
      case 'label':
        return (
          <P.Label key={item.id} className="px-3 py-1.5 text-xs font-semibold text-muted">
            {item.label}
          </P.Label>
        );
      case 'submenu': {
        const Icon = item.icon;
        return (
          <P.Sub key={item.id}>
            <P.SubTrigger className={cn(itemClass, 'data-[state=open]:bg-foreground/[0.08]')}>
              {Icon && <Icon aria-hidden />}
              <span className="flex-1 truncate">{item.label}</span>
              <ChevronRight aria-hidden className="text-muted" />
            </P.SubTrigger>
            <P.Portal>
              <P.SubContent sideOffset={4} className={contentClass}>
                {renderItems(item.items, P)}
              </P.SubContent>
            </P.Portal>
          </P.Sub>
        );
      }
      default: {
        const Icon = item.icon;
        return (
          <P.Item
            key={item.id}
            disabled={item.disabled}
            onSelect={() => item.onSelect()}
            className={cn(itemClass, item.destructive && 'text-danger')}
          >
            {Icon && <Icon aria-hidden />}
            <span className="flex-1 truncate">{item.label}</span>
            {item.checked && <Check aria-label="Selected" className="text-accent-text" />}
            {item.shortcut && (
              <kbd className="ml-4 font-sans text-xs text-muted">{item.shortcut}</kbd>
            )}
          </P.Item>
        );
      }
    }
  });
}

const DROPDOWN_PARTS: MenuParts = {
  Item: DropdownMenu.Item,
  Separator: DropdownMenu.Separator,
  Label: DropdownMenu.Label,
  Sub: DropdownMenu.Sub,
  SubTrigger: DropdownMenu.SubTrigger,
  SubContent: DropdownMenu.SubContent,
  Portal: DropdownMenu.Portal,
};

const CONTEXT_PARTS: MenuParts = {
  Item: ContextMenu.Item,
  Separator: ContextMenu.Separator,
  Label: ContextMenu.Label,
  Sub: ContextMenu.Sub,
  SubTrigger: ContextMenu.SubTrigger,
  SubContent: ContextMenu.SubContent,
  Portal: ContextMenu.Portal,
};

export interface ActionMenuButtonProps extends Partial<
  Pick<IconButtonProps, 'size' | 'variant' | 'className'>
> {
  items: MenuAction[];
  /** Accessible name, e.g. "More options for Song Title". */
  label: string;
  icon?: ReactNode;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'right' | 'bottom' | 'left';
}

/** "…" button that opens the same actions as the context menu — the touch/keyboard path. */
export function ActionMenuButton({
  items,
  label,
  icon = <MoreHorizontal />,
  align = 'end',
  side = 'bottom',
  size = 'sm',
  variant = 'ghost',
  className,
}: ActionMenuButtonProps) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <IconButton label={label} icon={icon} size={size} variant={variant} className={className} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          side={side}
          sideOffset={6}
          collisionPadding={8}
          className={contentClass}
        >
          {renderItems(items, DROPDOWN_PARTS)}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Right-click (desktop) / long-press (touch) menu around any content. */
export function ContextMenuArea({
  items,
  children,
  disabled,
}: {
  items: MenuAction[];
  children: ReactNode;
  disabled?: boolean;
}) {
  if (disabled || items.length === 0) return <>{children}</>;
  return (
    <ContextMenu.Root modal={false}>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content collisionPadding={8} className={contentClass}>
          {renderItems(items, CONTEXT_PARTS)}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
